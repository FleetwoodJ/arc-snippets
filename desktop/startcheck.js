// Start-up check, used by the automatic Windows checks on GitHub (scripts/checks/start-check.mjs).
// Runs only when ARC_START_CHECK is set: the app starts as normal, then this tries the parts that
// differ by system, prints one line of results and quits. The clipboard is put back afterwards.
// With ARC_START_CHECK_PAIRING set as well, it also pairs with the browser extension, which
// scripts/checks/pairing-check.mjs runs in a browser at the same time.
import { app, clipboard } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { uIOhook, UiohookKey as K } from 'uiohook-napi';
import { saveClipboard, restoreClipboard, writeSnippet } from './inserter.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A plain text window, for systems without Notepad. Saves its text to ARC_TEXT_WINDOW_FILE on every change,
// and its window handle next to it, so the check can bring it to the front.
const TEXT_WINDOW = [
  'Add-Type -AssemblyName System.Windows.Forms',
  '$f = New-Object System.Windows.Forms.Form',
  "$f.Text = 'Arc Snippets check'",
  '$f.TopMost = $true',
  '$t = New-Object System.Windows.Forms.TextBox',
  '$t.Multiline = $true',
  "$t.Dock = 'Fill'",
  '$t.Add_TextChanged({ [IO.File]::WriteAllText($env:ARC_TEXT_WINDOW_FILE, $t.Text) })',
  '$f.Controls.Add($t)',
  "$f.Add_Shown({ [IO.File]::WriteAllText($env:ARC_TEXT_WINDOW_FILE + '.window', [string]$f.Handle); $f.Activate(); [void]$t.Focus() })",
  '[void][System.Windows.Forms.Application]::Run($f)',
].join('; ');
const SHELL_PANELS = /^(SearchHost|SearchApp|WWAHost|ShellExperienceHost|StartMenuExperienceHost)$/i;

const report = (r) => {
  console.log('ARC_START_CHECK ' + JSON.stringify(r));
  // Stop the keyboard listener first, as a normal quit does: a key event arriving while the app
  // closes would otherwise stop it with a crash report.
  try {
    uIOhook.stop();
  } catch {
    /* not running */
  }
  app.exit(r.every((x) => x.ok) ? 0 : 1);
};

export function runStartCheck({
  showDashboard,
  getDashboard,
  hookRunning,
  foregroundApp,
  addSnippet,
  setTheme,
  systemTheme,
  extensionConnected,
  shortcuts,
  focusApp,
  addSharedLibrary,
  syncShared,
  library,
  backupTo,
}) {
  const fail = (e) => report([{ name: 'the app runs without an uncaught error', ok: false, detail: String(e?.stack || e).slice(0, 400) }]);
  process.on('uncaughtException', fail);
  process.on('unhandledRejection', fail);
  // Pairing: a snippet for the extension to receive, then the browser half is told it can start.
  const data = process.env.ARC_START_CHECK;
  const pairing = !!process.env.ARC_START_CHECK_PAIRING;
  if (pairing) {
    addSnippet({ shortcut: '/fromdesk', content: 'Made in the desktop app' });
    writeFileSync(join(data, 'check-pairing-ready'), '1');
  }
  setTimeout(async () => {
    const results = [];
    const check = async (name, fn) => {
      try {
        const detail = await fn();
        results.push({ name, ok: detail === true, detail: detail === true ? '' : String(detail) });
      } catch (e) {
        results.push({ name, ok: false, detail: String(e?.message || e).slice(0, 300) });
      }
    };
    // On a Mac the listener waits for Accessibility permission, which a check run does not have.
    if (process.platform !== 'darwin') await check('the keyboard listener starts', () => hookRunning() || 'not running');
    await check('the app in front can be read', async () => {
      const fg = await foregroundApp();
      return (fg && typeof fg.name === 'string') || JSON.stringify(fg);
    });
    await check('the clipboard keeps formatting and is put back afterwards', async () => {
      const original = await saveClipboard();
      try {
        await writeSnippet('Before', '<b>Before</b>');
        const saved = await saveClipboard();
        await writeSnippet('Hello Sam', '<b>Hello</b> Sam');
        const during = await clipboard.readText();
        const html = (await clipboard.read()).some((i) => i.types.includes('text/html'));
        await restoreClipboard(saved);
        const after = await clipboard.readText();
        return (during === 'Hello Sam' && html && after === 'Before') || JSON.stringify({ during, html, after });
      } finally {
        await restoreClipboard(original);
      }
    });
    // The whole path on Windows: a shortcut typed into another app is replaced with the snippet.
    // The app is Notepad, or, where this Windows has no Notepad (the Windows on ARM runner), a plain
    // text window made by Windows PowerShell, which saves what it holds to the check's data folder.
    if (process.platform === 'win32') {
      const text = 'Hello from Arc Snippets';
      addSnippet({ shortcut: '/arcz', content: text });
      const saved = join(process.env.ARC_START_CHECK, 'text-window.txt');
      const editors = [
        {
          name: 'Notepad',
          front: /^notepad$/i,
          start: () => spawn('notepad.exe', [], { stdio: 'ignore' }),
          // Select all and copy, then read the clipboard.
          read: async () => {
            await writeSnippet('nothing copied', '');
            uIOhook.keyTap(K.A, [K.Ctrl]);
            await sleep(150);
            uIOhook.keyTap(K.C, [K.Ctrl]);
            await sleep(500);
            return clipboard.readText();
          },
        },
        {
          name: 'a plain text window',
          front: /^powershell$/i,
          start: () =>
            spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', TEXT_WINDOW], {
              stdio: 'ignore',
              env: { ...process.env, ARC_TEXT_WINDOW_FILE: saved },
            }),
          read: async () => (existsSync(saved) ? readFileSync(saved, 'utf8') : ''),
          window: () => (existsSync(saved + '.window') ? readFileSync(saved + '.window', 'utf8').trim() : null),
        },
      ];
      const original = await saveClipboard();
      let outcome = null;
      /** @type {{ ok: boolean, detail: string } | null} */
      let undone = null;
      const missed = [];
      try {
        for (const editor of editors) {
          const proc = editor.start();
          try {
            let front = null;
            for (let i = 0; i < 20 && !editor.front.test(front?.name || ''); i++) {
              await sleep(500);
              front = await foregroundApp();
              if (i < 4) continue;
              // A Windows panel (Search, Start, a sign-in prompt) in front keeps the app behind it: close it.
              if (SHELL_PANELS.test(front?.name || '')) uIOhook.keyTap(K.Escape);
              // Windows lets an app bring another window to the front just after a key press, as the
              // app does after a form. Used where a new window is left behind the desktop.
              const id = editor.window?.();
              if (id) {
                uIOhook.keyTap(K.Alt);
                await focusApp({ id });
              }
            }
            if (!editor.front.test(front?.name || '')) {
              missed.push(`${editor.name} did not come to the front (front: ${JSON.stringify(front)})`);
              continue;
            }
            for (const key of [K.Slash, K.A, K.R, K.C, K.Z]) {
              uIOhook.keyTap(key);
              await sleep(60);
            }
            await sleep(2500);
            const got = await editor.read();
            outcome = { editor: editor.name, ok: got === text, detail: `${editor.name} holds ${JSON.stringify(got)}` };
            // Backspace straight after puts the shortcut back. In Notepad the text is still selected after
            // reading it, so the first key typed replaces it.
            if (outcome.ok) {
              for (const key of [K.Slash, K.A, K.R, K.C, K.Z]) {
                uIOhook.keyTap(key);
                await sleep(60);
              }
              await sleep(2500);
              uIOhook.keyTap(K.Backspace);
              await sleep(1500);
              const back = await editor.read();
              undone = { ok: back.endsWith('/arcz') && !back.endsWith(text), detail: `${editor.name} holds ${JSON.stringify(back)}` };
            }
            break;
          } finally {
            proc.kill();
          }
        }
      } finally {
        await restoreClipboard(original);
      }
      // The Windows on ARM runner on GitHub lets no new window come to the front (its desktop is held by
      // first sign-in windows), so its job sets ARC_START_CHECK_NO_FRONT and the check is skipped there
      // when no app could be brought forward. Anywhere else that is a failure.
      const noFront = !outcome && !!process.env.ARC_START_CHECK_NO_FRONT;
      results.push({
        name: `a shortcut typed in ${outcome?.editor || 'Notepad'} is replaced with the snippet`,
        ok: noFront || !!outcome?.ok,
        skipped: noFront || undefined,
        detail: noFront
          ? 'this computer lets no new window come to the front: ' + missed.join('; ')
          : outcome?.ok
            ? ''
            : outcome?.detail || missed.join('; '),
      });
      if (outcome?.ok)
        results.push({
          name: `Backspace straight after puts the shortcut back in ${outcome.editor}`,
          ok: !!undone?.ok,
          detail: undone?.ok ? '' : undone?.detail || 'not tried',
        });
    }
    await check('Light and Dark change only the app, not what macOS or Windows draw', async () => {
      const seen = [];
      for (const theme of ['dark', 'light', 'system']) {
        setTheme(theme);
        seen.push(systemTheme());
      }
      return seen.join() === 'system,system,system' || seen.join();
    });
    await check('a daily backup is written to the chosen folder', async () => {
      const folder = join(data, 'check-backups');
      mkdirSync(folder, { recursive: true });
      const status = backupTo(folder);
      const files = readdirSync(folder).filter((n) => /^Arc Snippets backup \d{4}-\d{2}-\d{2}\.json$/.test(n));
      const copy = files[0] ? JSON.parse(readFileSync(join(folder, files[0]), 'utf8')) : null;
      return (
        (files.length === 1 && !status.error && copy?.snippets?.length === library().snippets.length) || JSON.stringify({ files, status })
      );
    });
    await check('a shared library file is read, and a change to it arrives', async () => {
      const file = join(data, 'check-team.arcsnippets.json');
      const write = (content) =>
        writeFileSync(
          file,
          JSON.stringify({
            kind: 'arc-snippets-folder',
            version: 1,
            folders: [
              {
                id: 'f_check_team',
                name: 'Check team',
                snippets: [
                  {
                    id: 's_check_team',
                    folderId: 'f_check_team',
                    name: 'Team',
                    shortcut: '/team',
                    content,
                    rich: false,
                    updated: Date.now(),
                  },
                ],
              },
            ],
          }),
        );
      const text = () => library().snippets.find((x) => x.id === 's_check_team')?.content;
      write('First text');
      addSharedLibrary(file);
      await syncShared();
      if (text() !== 'First text') return `after connecting, the snippet says ${JSON.stringify(text())}`;
      await sleep(1100); // so the file's change time moves on
      write('Second text');
      // The file is checked every 4 seconds, as change events are unreliable on network drives.
      for (let i = 0; i < 30; i++) {
        await sleep(500);
        if (text() === 'Second text') return true;
      }
      return `the change to the file did not arrive (the snippet says ${JSON.stringify(text())})`;
    });
    await check('the dashboard opens and draws', async () => {
      showDashboard();
      const wc = getDashboard().webContents;
      // Page errors are kept, so a failure says why.
      const errors = [];
      wc.on('console-message', (e) => {
        if (e.level === 'error') errors.push(String(e.message).slice(0, 200));
      });
      if (wc.isLoading()) await new Promise((r) => wc.once('did-finish-load', r));
      for (let i = 0; i < 40; i++) {
        const h1 = await wc.executeJavaScript(`document.querySelector('h1')?.textContent || ''`);
        if (h1) return true;
        await new Promise((r) => setTimeout(r, 250));
      }
      const shown = await wc.executeJavaScript(`location.hash + ' ' + document.body.innerText.slice(0, 120)`).catch(() => '');
      return `no heading drawn (page: ${JSON.stringify(shown)}; errors: ${JSON.stringify(errors.slice(0, 3))})`;
    });
    if (pairing) {
      // Waits for the browser half, which runs at the same time as the checks above.
      for (let i = 0; i < 360 && !existsSync(join(data, 'check-pairing-done')); i++) await sleep(250);
      await check('the desktop app sees the extension as connected', () => extensionConnected() || 'not connected');
      await check('a snippet made in the extension reaches the desktop app', () => {
        const got = shortcuts();
        return got.includes('/fromext') || `the desktop app has ${JSON.stringify(got)}`;
      });
    }
    report(results);
  }, 4000);
}
