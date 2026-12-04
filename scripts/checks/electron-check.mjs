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
  for (const route of [...ROUTES, `snippets/${first.folderId}/${first.id}`]) {
    errors.length = 0;
    await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/' + route);
    await sleep(700);
    const text = await win.webContents.executeJavaScript('document.body.innerText.length');
    check(
      `dashboard #/${route.startsWith('snippets/') ? 'snippets/<snippet>' : route} renders without errors`,
      text > 50 && errors.length === 0,
      errors.slice(0, 2).join(' | '),
    );
  }

  // The sidebar's Dark mode switch: changes the page colours straight away and is remembered.
  await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + '#/snippets');
  await sleep(600);
  const themeAfterClick = async () => {
    await win.webContents.executeJavaScript(
      `[...document.querySelectorAll('.nav-switch')].find((b) => b.textContent.includes('Dark mode')).click(); 1`,
    );
    await sleep(900);
    return win.webContents.executeJavaScript(
      `({ checked: [...document.querySelectorAll('.nav-switch')].find((b) => b.textContent.includes('Dark mode')).getAttribute('aria-checked'), bg: getComputedStyle(document.body).backgroundColor, saved: JSON.parse(localStorage.getItem('arc-snippets-library')).settings.theme })`,
    );
  };
  const before = await win.webContents.executeJavaScript(
    `[...document.querySelectorAll('.nav-switch')].find((b) => b.textContent.includes('Dark mode')).getAttribute('aria-checked')`,
  );
  const a = await themeAfterClick();
  const b = await themeAfterClick();
  const darkFirst = before === 'false' ? a : b,
    lightAfter = before === 'false' ? b : a;
  check(
    'dark mode switch changes the theme and remembers it',
    darkFirst.checked === 'true' &&
      darkFirst.saved === 'dark' &&
      darkFirst.bg === 'rgb(48, 42, 50)' &&
      lightAfter.checked === 'false' &&
      lightAfter.saved === 'light' &&
      lightAfter.bg === 'rgb(255, 255, 255)',
    JSON.stringify({ before, a, b }),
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
