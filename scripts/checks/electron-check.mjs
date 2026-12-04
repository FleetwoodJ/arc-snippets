// Runs inside Electron (see scripts/check.mjs). Opens every dashboard page with a made-up library and
// fails on any console error, then checks the desktop form popup sizes itself to its contents.
import { app, BrowserWindow } from 'electron';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { demoLibrary } from './demo-library.mjs';

const ROOT = process.env.ARC_ROOT;
const UI = join(ROOT, 'build', 'ui');
const fileUrl = (p) => 'file://' + encodeURI(p);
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
  'analytics',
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

app.whenReady().then(async () => {
  const lib = demoLibrary();
  const partition = 'arc-check-' + Date.now();
  const win = new BrowserWindow({ width: 1280, height: 800, show: false, webPreferences: { partition } });
  const errors = [];
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') errors.push(e.message);
  });
  await win.loadURL(fileUrl(join(UI, 'popup.css')));
  await win.webContents.executeJavaScript(`localStorage.setItem('arc-snippets-library', ${JSON.stringify(JSON.stringify(lib))}); 1`);

  const first = lib.snippets[0];
  const unnamed = [];
  for (const route of [...ROUTES, `snippets/${first.folderId}/${first.id}`]) {
    errors.length = 0;
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/' + route);
    await sleep(700);
    const text = await win.webContents.executeJavaScript('document.body.innerText.length');
    const name = route.startsWith('snippets/') ? 'snippets/<snippet>' : route;
    check(`dashboard #/${name} renders without errors`, text > 50 && errors.length === 0, errors.slice(0, 2).join(' | '));
    unnamed.push(...(await win.webContents.executeJavaScript(UNNAMED)).map((x) => `#/${name}: ${x}`));
  }
  check('every field, button and link has a name screen readers can read', unnamed.length === 0, unnamed.slice(0, 4).join(' | '));

  // The light or dark button by the logo: changes the page colours straight away and is remembered.
  await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/snippets');
  await sleep(600);
  const themeAfterClick = async () => {
    await win.webContents.executeJavaScript(`document.querySelector('.theme-toggle').click(); 1`);
    await sleep(900);
    return win.webContents.executeJavaScript(
      `({ checked: String(document.querySelector('.theme-toggle').getAttribute('aria-label') === 'Switch to light mode'), bg: getComputedStyle(document.body).backgroundColor, saved: JSON.parse(localStorage.getItem('arc-snippets-library')).settings.theme })`,
    );
  };
  const before = await win.webContents.executeJavaScript(
    `String(document.querySelector('.theme-toggle').getAttribute('aria-label') === 'Switch to light mode')`,
  );
  const a = await themeAfterClick();
  const b = await themeAfterClick();
  const darkFirst = before === 'false' ? a : b,
    lightAfter = before === 'false' ? b : a;
  check(
    'light and dark button changes the theme and remembers it',
    darkFirst.checked === 'true' &&
      darkFirst.saved === 'dark' &&
      darkFirst.bg === 'rgb(48, 42, 50)' &&
      lightAfter.checked === 'false' &&
      lightAfter.saved === 'light' &&
      lightAfter.bg === 'rgb(255, 255, 255)',
    JSON.stringify({ before, a, b }),
  );

  // Search: Ctrl+K opens it, typing a shortcut finds the snippet, Enter opens it.
  await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/analytics');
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
});
