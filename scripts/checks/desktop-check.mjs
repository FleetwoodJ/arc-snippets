// Runs inside the desktop runtime (see scripts/check.mjs). Opens every dashboard page with a made-up library and
// fails on any console error, then checks the desktop form popup sizes itself to its contents.
import { app, BrowserWindow } from 'electron';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { demoLibrary } from './demo-library.mjs';

const ROOT = process.env.ARC_ROOT;
const UI = join(ROOT, 'build', 'ui');
// pathToFileURL handles Windows drive letters and backslashes.
const fileUrl = (p) => pathToFileURL(p).href;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
// Lists fields, buttons and links on the page that a screen reader could not name.
const UNNAMED = `[...document.querySelectorAll('input:not([type=hidden]), select, textarea, button, a[href], [role=switch], [tabindex="0"]')]
  .filter((el) => el.getClientRects().length)
  .filter((el) => {
    const t = (el.getAttribute('aria-label') || '').trim() || (el.getAttribute('title') || '').trim();
    const by = el.getAttribute('aria-labelledby');
    const lab = el.labels && [...el.labels].some((l) => l.textContent.trim());
    const own = ['BUTTON', 'A'].includes(el.tagName) || el.getAttribute('role') === 'switch' || el.getAttribute('role') === 'button' ? el.textContent.trim() : '';
    return !(t || (by && document.getElementById(by)?.textContent.trim()) || lab || own);
  })
  .map((el) => el.outerHTML.slice(0, 90))`;
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

const ROUTES = [
  'snippets',
  'sharing',
  'home',
  'settings/general',
  'settings/profile',
  'settings/packs',
  'settings/ai',
  'settings/data',
  'help/start',
  'help/guide',
  'help/apps',
  'print',
];

app
  .whenReady()
  .then(async () => {
    const lib = demoLibrary();
    // A second, empty folder to move snippets into and reorder.
    lib.folders.push({ id: 'f_second', name: 'Second folder', trigger: 'start', order: 1, created: Date.now(), updated: Date.now() });
    // Made-up details, which Copy diagnostics must leave out.
    lib.profile = { name: 'Sam Patel', email: 'sam.patel@example.com', props: {} };
    // One earlier version, so History has something to restore.
    lib.snippets[0].history = [
      { at: Date.now() - 86400000, name: lib.snippets[0].name, shortcut: lib.snippets[0].shortcut, content: 'Old text', rich: false },
    ];
    const partition = 'arc-check-' + Date.now();
    const win = new BrowserWindow({ width: 1280, height: 800, show: false, webPreferences: { partition } });
    // A hidden window on Windows does not fully update, so there it is shown (without taking focus), as in real use.
    if (process.platform === 'win32') win.showInactive();
    const errors = [];
    win.webContents.on('console-message', (e) => {
      if (e.level === 'error') errors.push(e.message);
    });
    await win.loadURL(fileUrl(join(UI, 'popup.css')));
    await win.webContents.executeJavaScript(`localStorage.setItem('arc-snippets-library', ${JSON.stringify(JSON.stringify(lib))}); 1`);

    const first = lib.snippets[0];
    const unnamed = [];
    const headings = [];
    for (const route of [...ROUTES, `snippets/${first.folderId}/${first.id}`]) {
      errors.length = 0;
      await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/' + route);
      await sleep(700);
      const text = await win.webContents.executeJavaScript('document.body.innerText.length');
      const name = route.startsWith('snippets/') ? 'snippets/<snippet>' : route;
      check(`dashboard #/${name} renders without errors`, text > 50 && errors.length === 0, errors.slice(0, 2).join(' | '));
      unnamed.push(...(await win.webContents.executeJavaScript(UNNAMED)).map((x) => `#/${name}: ${x}`));
      const h1s = await win.webContents.executeJavaScript(`document.querySelectorAll('h1').length`);
      if (h1s !== 1 && route !== 'print') headings.push(`#/${name}: ${h1s}`);
    }
    check('every field, button and link has a name screen readers can read', unnamed.length === 0, unnamed.slice(0, 4).join(' | '));
    check('every page has one main heading', headings.length === 0, headings.join(' | '));

    // The light or dark button by the logo: changes the page colours straight away and is remembered.
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/snippets');
    await sleep(600);
    // What the window really drew, from a picture of the main area (a hidden window may not repaint on Windows).
    const drawn = async () => {
      // Windows does not allow a picture of a hidden window.
      const img = await win.webContents.capturePage({ x: 1200, y: 760, width: 4, height: 4 }).catch(() => null);
      if (!img) return 'no picture of a hidden window on this system';
      const px = img.isEmpty() ? null : img.toBitmap();
      return px ? `rgb(${px[2]}, ${px[1]}, ${px[0]})` : 'nothing drawn';
    };
    const themeAfterClick = async () => {
      await win.webContents.executeJavaScript(`document.querySelector('.theme-toggle').click(); 1`);
      await sleep(900);
      const seen = await drawn();
      return {
        seen,
        ...(await win.webContents.executeJavaScript(
          `({ checked: String(document.querySelector('.theme-toggle').getAttribute('aria-label') === 'Switch to light mode'), bg: getComputedStyle(document.body).backgroundColor, token: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), bodyToken: getComputedStyle(document.body).getPropertyValue('--bg').trim(), attr: document.documentElement.dataset.theme || '', saved: JSON.parse(localStorage.getItem('arc-snippets-library')).settings.theme })`,
        )),
      };
    };
    const before = await win.webContents.executeJavaScript(
      `String(document.querySelector('.theme-toggle').getAttribute('aria-label') === 'Switch to light mode')`,
    );
    // Windows High Contrast replaces page colours on purpose, so there only the theme setting itself is checked.
    const forced = await win.webContents.executeJavaScript(`matchMedia('(forced-colors: active)').matches`);
    const a = await themeAfterClick();
    const b = await themeAfterClick();
    const darkFirst = before === 'false' ? a : b,
      lightAfter = before === 'false' ? b : a;
    check(
      'light and dark button changes the theme and remembers it',
      darkFirst.checked === 'true' &&
        ['dark', 'system'].includes(darkFirst.saved) &&
        darkFirst.token === '#302a32' &&
        lightAfter.checked === 'false' &&
        ['light', 'system'].includes(lightAfter.saved) &&
        lightAfter.saved !== darkFirst.saved &&
        lightAfter.token === (forced ? lightAfter.token : '#ffffff'),
      JSON.stringify({ forced, before, a, b }),
    );
    // Not a pass or fail: what the page background was and what was drawn, to compare across systems.
    results.push({
      name: 'page colours in each theme (for information)',
      ok: true,
      skipped: true,
      detail: JSON.stringify({ dark: [darkFirst.bg, darkFirst.bodyToken, darkFirst.seen], light: [lightAfter.bg, lightAfter.seen] }),
    });

    // A failed save is shown, and the message goes once saving works again.
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/settings/general');
    await sleep(600);
    const saveAlert = async (fail) => {
      await win.webContents.executeJavaScript(`(() => {
      window.__realSet = window.__realSet || Storage.prototype.setItem;
      Storage.prototype.setItem = ${fail} ? function () { throw new Error('QuotaExceededError'); } : window.__realSet;
      document.querySelector('.theme-toggle').click();
      return 1;
    })()`);
      await sleep(900);
      return win.webContents.executeJavaScript(`document.querySelector('.save-alert')?.textContent || ''`);
    };
    const failing = await saveAlert(true);
    const working = await saveAlert(false);
    check(
      'a failed save shows a lasting message, which goes once saving works',
      failing.includes('not being saved') && working === '',
      JSON.stringify({ failing, working }),
    );

    // Undo after restoring an old version, and after resetting time saved; a daily copy is kept.
    const stored = `JSON.parse(localStorage.getItem('arc-snippets-library'))`;
    const first0 = lib.snippets[0];
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + `#/snippets/${first0.folderId}/${first0.id}`);
    await sleep(700);
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll('button')].find((b) => b.textContent.startsWith('History')).click(); 1`,
    );
    await sleep(300);
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Restore this version')).click(); 1`,
    );
    await sleep(600);
    const restored = await win.webContents.executeJavaScript(`${stored}.snippets.find((s) => s.id === '${first0.id}').content`);
    await win.webContents.executeJavaScript(`document.querySelector('.toast-action').click(); 1`);
    await sleep(800);
    const undone = await win.webContents.executeJavaScript(
      `({ saved: ${stored}.snippets.find((s) => s.id === '${first0.id}').content, shown: document.querySelector('.editor').innerText.includes('An update on ticket') })`,
    );
    check(
      'Undo after restoring an old version puts the newer text back, on screen too',
      restored === 'Old text' && undone.saved === first0.content && undone.shown,
      JSON.stringify({ restored, undone }),
    );
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/home');
    await sleep(600);
    // Home: typing a shortcut in the Try a shortcut box gives the snippet, and the brand links back to Home.
    const tried = await win.webContents.executeJavaScript(`(async () => {
      const box = document.querySelector('textarea.tryit');
      box.value = 'Hello /ty';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
      return { text: box.value, brand: document.querySelector('.nav a.brand')?.getAttribute('href') };
    })()`);
    check(
      'Home: a shortcut typed in Try a shortcut becomes the snippet, and the name at the top goes to Home',
      tried.text === 'Hello Thank you for getting in touch.' && tried.brand === '#/home',
      JSON.stringify(tried),
    );
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Reset time saved')).click(); 1`,
    );
    await sleep(600);
    const cleared = await win.webContents.executeJavaScript(`Object.keys(${stored}.usage.daily).length`);
    await win.webContents.executeJavaScript(`document.querySelector('.toast-action').click(); 1`);
    await sleep(800);
    const back = await win.webContents.executeJavaScript(`Object.keys(${stored}.usage.daily).length`);
    check('Undo after resetting time saved brings the figures back', cleared === 0 && back > 0, JSON.stringify({ cleared, back }));
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/settings/data');
    await sleep(900);
    const copies = await win.webContents.executeJavaScript(`document.querySelector('.copy-list')?.innerText || ''`);
    check('a daily copy of the library is kept', copies.includes('Daily copy'), copies.slice(0, 80));

    // Importing a file on the Snippets page shows its folder and snippets straight away (made-up data).
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/snippets');
    await sleep(700);
    const importFile = {
      kind: 'arc-snippets-folder',
      folders: [
        {
          id: 'f_imported',
          name: 'Imported replies',
          snippets: [{ id: 's_imported', name: 'Imported thanks', shortcut: '/impthx', content: 'Thanks, Sam Patel', rich: false }],
        },
      ],
    };
    const shown = await win.webContents.executeJavaScript(`(async () => {
      window.arcPlatform.openFile = async () => ({ name: 'replies.json', text: ${JSON.stringify(JSON.stringify(importFile))} });
      document.querySelector('button[title="Import snippets from a JSON file"]').click();
      await new Promise((r) => setTimeout(r, 500));
      const tree = document.querySelector('.tree')?.innerText || '';
      return { folder: tree.includes('Imported replies'), snippet: tree.includes('Imported thanks') };
    })()`);
    check('an imported file shows on Snippets straight away', shown.folder && shown.snippet, JSON.stringify(shown));

    // Selecting several snippets, moving them with Undo, and reordering folders from the keyboard.
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/snippets');
    await sleep(700);
    const folderOf = (id) => `${stored}.snippets.find((s) => s.id === '${id}').folderId`;
    const [s1, s2] = [lib.snippets[1], lib.snippets[2]];
    await win.webContents.executeJavaScript(`(() => {
    const rows = [...document.querySelectorAll('.snip-row')];
    for (const name of ['${s1.name}', '${s2.name}']) {
      const r = rows.find((x) => x.querySelector('.nm').textContent.startsWith(name));
      r.focus();
      r.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    }
    return 1;
  })()`);
    await sleep(300);
    const bar = await win.webContents.executeJavaScript(`document.querySelector('.select-bar')?.textContent || ''`);
    await win.webContents.executeJavaScript(`(() => {
    const sel = document.querySelector('.select-bar select');
    sel.value = 'f_second';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    return 1;
  })()`);
    await sleep(500);
    const moved = await win.webContents.executeJavaScript(`[${folderOf(s1.id)}, ${folderOf(s2.id)}]`);
    await win.webContents.executeJavaScript(`document.querySelector('.toast-action').click(); 1`);
    await sleep(600);
    const movedBack = await win.webContents.executeJavaScript(`[${folderOf(s1.id)}, ${folderOf(s2.id)}]`);
    check(
      'two snippets can be selected, moved to another folder, and moved back with Undo',
      bar.includes('2 selected') && moved.every((f) => f === 'f_second') && movedBack.every((f) => f === s1.folderId),
      JSON.stringify({ bar, moved, movedBack }),
    );
    await win.webContents.executeJavaScript(`(() => {
    const t = document.querySelector('.folder-toggle');
    t.focus();
    t.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    return 1;
  })()`);
    await sleep(500);
    const order = await win.webContents.executeJavaScript(`[...${stored}.folders].sort((a, b) => a.order - b.order).map((f) => f.name)`);
    check('Alt+Down moves a folder down the list', order[0] === 'Second folder', JSON.stringify(order));

    // Resizing: the arrow keys widen the snippet list and the snippet pane, the sizes are remembered,
    // and double-clicking puts them back.
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + `#/snippets/${first.folderId}/${first.id}`);
    await sleep(700);
    const sizes = await win.webContents.executeJavaScript(`(async () => {
      const wait = () => new Promise((r) => setTimeout(r, 150));
      const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      const [tree, split] = document.querySelectorAll('.resizer');
      const listWidth = () => Math.round(document.querySelector('.tree').getBoundingClientRect().width);
      const paneWidth = () => Math.round(document.querySelector('.split.resizable .pane').getBoundingClientRect().width);
      const before = { list: listWidth(), pane: paneWidth() };
      key(tree, 'ArrowRight'); await wait(); key(tree, 'ArrowRight'); await wait();
      key(split, 'ArrowLeft'); await wait();
      const after = { list: listWidth(), pane: paneWidth(), savedList: localStorage.getItem('arc-tree-width'), savedSplit: localStorage.getItem('arc-editor-split') };
      tree.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); split.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await wait();
      const reset = { list: listWidth(), savedList: localStorage.getItem('arc-tree-width'), savedSplit: localStorage.getItem('arc-editor-split') };
      return { before, after, reset, names: [tree.getAttribute('aria-label'), split.getAttribute('aria-label')] };
    })()`);
    check(
      'the snippet list and the snippet pane can be resized from the keyboard, are remembered, and reset on double-click',
      sizes.after.list === sizes.before.list + 40 &&
        sizes.after.pane < sizes.before.pane &&
        sizes.after.savedList === '340' &&
        sizes.after.savedSplit === '45' &&
        sizes.reset.list === sizes.before.list &&
        sizes.reset.savedList === null &&
        sizes.reset.savedSplit === null,
      JSON.stringify(sizes),
    );

    // Search: Ctrl+K opens it, typing a shortcut finds the snippet, Enter opens it.
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/home');
    await sleep(600);
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] });
    await sleep(300);
    const opened = await win.webContents.executeJavaScript(`!!document.querySelector('dialog.palette[open]')`);
    await win.webContents.executeJavaScript(
      `(() => { const i = document.querySelector('.palette-input'); i.value = '${lib.snippets[1].shortcut}'; i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`,
    );
    await sleep(300);
    await win.webContents.executeJavaScript(
      `document.querySelector('.palette-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); 1`,
    );
    await sleep(500);
    const landed = await win.webContents.executeJavaScript(`location.hash`);
    check(
      'search opens with Ctrl+K and finds a snippet by its shortcut',
      opened && landed.endsWith(lib.snippets[1].id),
      `opened ${opened}, went to ${landed}`,
    );

    // Copy diagnostics: a stand-in clipboard catches the text, so the real clipboard is left alone.
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/settings/general');
    await sleep(600);
    const diag = await win.webContents.executeJavaScript(`(async () => {
    let copied = '';
    Object.defineProperty(navigator.clipboard, 'writeText', { value: async (t) => { copied = t; } });
    window.dispatchEvent(new ErrorEvent('error', { message: 'Could not read /Users/sam/Library/file.json for sam.patel@example.com' }));
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Copy diagnostics').click();
    for (let i = 0; i < 20 && !copied; i++) await new Promise((r) => setTimeout(r, 50));
    return copied;
  })()`);
    check(
      'Copy diagnostics gives the version, library and recent problems, without names, email addresses or home folders',
      /Arc Snippets/.test(diag) &&
        /Library: \d+ snippets/.test(diag) &&
        /Recent problems:\n→/.test(diag) &&
        !/Sam|sam\.patel|\/Users\/sam/.test(diag),
      diag.slice(0, 300),
    );

    // Desktop popup: the form should report a height that fits it, well under the 540px maximum for one field.
    const pop = new BrowserWindow({ width: 600, height: 540, show: false, frame: false, webPreferences: { partition } });
    const page = join(UI, '_check-popup.html');
    for (const [label, snippet, max] of [
      ['one field', lib.snippets.find((s) => s.shortcut === '/one'), 260],
      ['several fields', lib.snippets.find((s) => s.shortcut === '/tkt'), 540],
    ]) {
      writeFileSync(
        page,
        `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="popup.css"></head><body><div id="root"></div><script>window.__h=[];let cb;window.arcPopup={onShow:(f)=>{cb=f;return()=>{}},insert(){},cancel(){},openDashboard(){},notify(){},resize:(h)=>window.__h.push(h)};setTimeout(()=>cb({mode:'form',snippetId:${JSON.stringify(snippet.id)},trigger:${JSON.stringify(snippet.shortcut)},clipboard:''}),150);</script><script src="popup.js"></script></body></html>`,
      );
      pop.setContentSize(600, 540);
      await pop.loadURL('about:blank');
      await pop.loadURL(fileUrl(page));
      await sleep(1000);
      const heights = await pop.webContents.executeJavaScript('window.__h');
      const h = heights[heights.length - 1];
      pop.setContentSize(600, Math.round(Math.min(540, Math.max(160, h))));
      await sleep(300);
      const clipped = await pop.webContents.executeJavaScript(
        `(() => { const b = document.querySelector('.ab-form-body'); return b.scrollHeight - b.clientHeight; })()`,
      );
      check(`desktop popup fits a form with ${label}`, h > 140 && h <= max && clipped <= 1, `asked for ${h}px, ${clipped}px hidden`);
    }
    rmSync(page, { force: true });
    await win.webContents.session.clearStorageData();
    console.log(JSON.stringify(results));
    app.quit();
  })
  .catch((e) => {
    // A step that throws must fail the run, not leave it waiting forever.
    check('every step of the dashboard checks ran', false, String(e?.message || e).slice(0, 200));
    console.log(JSON.stringify(results));
    app.exit(1);
  });
