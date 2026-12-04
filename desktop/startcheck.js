// Start-up check, used by the automatic Windows checks on GitHub (scripts/checks/start-check.mjs).
// Runs only when ARC_START_CHECK is set: the app starts as normal, then this tries the parts that
// differ by system, prints one line of results and quits. The clipboard is put back afterwards.
import { app, clipboard } from 'electron';
import { spawn } from 'node:child_process';
import { uIOhook, UiohookKey as K } from 'uiohook-napi';
import { saveClipboard, restoreClipboard, writeSnippet } from './inserter.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

export function runStartCheck({ showDashboard, getDashboard, hookRunning, foregroundApp, addSnippet, setTheme, frameTheme }) {
  const fail = (e) => report([{ name: 'the app runs without an uncaught error', ok: false, detail: String(e?.stack || e).slice(0, 400) }]);
  process.on('uncaughtException', fail);
  process.on('unhandledRejection', fail);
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
    // The whole path on Windows: a shortcut typed into Notepad is replaced with the snippet.
    if (process.platform === 'win32') {
      await check('a shortcut typed in Notepad is replaced with the snippet', async () => {
        const text = 'Hello from Arc Snippets';
        addSnippet({ shortcut: '/arcz', content: text });
        const original = await saveClipboard();
        const notepad = spawn('notepad.exe', [], { stdio: 'ignore' });
        try {
          let front = null;
          for (let i = 0; i < 20; i++) {
            await sleep(500);
            front = await foregroundApp();
            if (/notepad/i.test(front?.name || '')) break;
          }
          if (!/notepad/i.test(front?.name || '')) return `Notepad did not come to the front (front: ${JSON.stringify(front)})`;
          for (const key of [K.Slash, K.A, K.R, K.C, K.Z]) {
            uIOhook.keyTap(key);
            await sleep(60);
          }
          await sleep(2500);
          await writeSnippet('nothing copied', '');
          uIOhook.keyTap(K.A, [K.Ctrl]);
          await sleep(150);
          uIOhook.keyTap(K.C, [K.Ctrl]);
          await sleep(500);
          const got = await clipboard.readText();
          return got === text || `Notepad holds ${JSON.stringify(got)}`;
        } finally {
          notepad.kill();
          await restoreClipboard(original);
        }
      });
    }
    await check('the window frame follows the Light and Dark setting', async () => {
      const seen = [];
      for (const theme of ['dark', 'light', 'system']) {
        setTheme(theme);
        seen.push(frameTheme());
      }
      return seen.join() === 'dark,light,system' || seen.join();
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
    report(results);
  }, 4000);
}
