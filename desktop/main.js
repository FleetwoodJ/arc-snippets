// Arc Snippets desktop app (Windows and macOS).
// Listens for shortcuts in every app, shows forms, types snippets, and hosts the dashboard.
import {
  app,
  BrowserWindow,
  ipcMain,
  globalShortcut,
  Tray,
  Menu,
  nativeImage,
  clipboard,
  dialog,
  shell,
  screen,
  systemPreferences,
  Notification,
  nativeTheme,
} from 'electron';
import { join, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';
import { uIOhook } from 'uiohook-napi';
import {
  normaliseLibrary,
  emptyLibrary,
  recordUsage,
  mergeLibraries,
  uid,
  PRODUCT_NAME,
  checkSnippetUrl,
  hostOf,
  unapprovedHosts,
  withoutDeviceSecrets,
  notifyAllowed,
  saveSnippet,
  unrecordUsage,
  snippetFromSelection,
} from '../core/library.js';
import { buildIndex, matchShortcut, folderAllowedHere } from '../core/matcher.js';
import { renderSnippet, buildInsertion, canInsert, newState, undoLength } from '../core/render.js';
import { draftWithClaude } from '../shared/ai-client.js';
import { makeCharMap, LETTER_CODES, MODIFIER_CODES, RESET_CODES, K } from './keymap.js';
import { foregroundApp, focusApp, isBrowser, isExcluded, windowTitle, isGoogleCanvasEditor, warmUp, shutdown } from './foreground.js';
import { runSteps, deleteChars, saveClipboard, restoreClipboard, readClipboard } from './inserter.js';
import { runStartCheck } from './startcheck.js';
import { readJson, writeJson, writeFileAtomic, newToken } from './storage.js';
import { startSyncServer } from './syncserver.js';
import { findExpanders } from './expanders.js';
import { storeAiKey, readAiKey } from './aikey.js';
import { fetchUrl } from './network.js';
import { backupToFolder } from './backup.js';
import { initSharedLibraries, syncAllShared, writeSharedLibraries, watchSharedLibraries, pickSharedLibrary } from './shared.js';
import { checkForUpdates, installUpdate, openReleasePage, updateState, onUpdateChange, startUpdateChecks } from './updater.js';

const isMac = process.platform === 'darwin';
const OS = isMac ? 'mac' : process.platform === 'win32' ? 'win' : 'linux';
// The last few problems, for "Copy diagnostics" in Settings. Kept in memory only.
const problems = [];
const UI = join(__dirname, '..', 'ui');
const ICONS = join(UI, 'icons');
const PRELOAD = join(__dirname, 'preload.cjs');

// The start-up check runs on a throwaway data folder, so it never sees or changes a real library.
// ARC_START_CHECK holds that folder's path.
if (process.env.ARC_START_CHECK) app.setPath('userData', process.env.ARC_START_CHECK);
if (!app.requestSingleInstanceLock()) app.quit();
if (process.platform === 'win32') app.setAppUserModelId('uk.co.arcsystems.arcsnippets');

/* ---------------- state ---------------- */
let lib = null;
let index = [];
let dashboard = null;
let popup = null;
let tray = null;
let hookRunning = false;
let typed = '';
let capsLock = false;
let busy = false;
// The snippet that just went in, so Backspace straight after it can put the shortcut back.
/** @type {{ remove: number, put: string, snippetId: string, chars: number, at: number } | null} */
let lastInsert = null;
let charMap = makeCharMap('uk');
let pairing = null;
let extensionSeenAt = 0;
let registeredHotkey = null;
let popupContext = null; // { app, deleteCount, delimiter, snippetId }

// The shared libraries module (shared.js) works on the library through these.
initSharedLibraries({
  lib: () => lib,
  setLib: (next) => setLib(next),
  notify: (message, kind) => notify(message, kind),
  dashboard: () => dashboard,
});

/* ---------------- library ---------------- */
function loadLib() {
  const raw = readJson('library.json', null);
  if (raw?.settings?.ai?.apiKey) {
    // older versions kept the AI key in the library file: move it into encrypted storage
    try {
      storeAiKey(raw.settings.ai.apiKey);
    } catch (e) {
      console.error('could not move the AI key', e.message);
    }
  }
  lib = normaliseLibrary(raw || emptyLibrary());
  lib.settings.ai.hasKey = !!readAiKey();
  saveLib(); // first run: keep ids stable; also rewrites an old file without the key
  index = buildIndex(lib);
  charMap = makeCharMap(lib.settings.keyboardLayout);
}

// Light and Dark in Settings change only the app's own pages. What macOS and Windows draw for the app
// (title bars, menus, the menu bar and the taskbar) always follows the computer, so nativeTheme is never set.
// The window's first colour matches the page it is about to show, so it does not flash the other colour.
const windowBackground = () => {
  const t = lib.settings.theme;
  const dark = t === 'dark' || (t !== 'light' && nativeTheme.shouldUseDarkColors);
  return dark ? '#302A32' : '#FFFFFF';
};

let saveTimer = null;
let saveError = ''; // why the last save failed, or '' when saving works
function saveLib() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    let err = '';
    try {
      writeJson('library.json', lib);
    } catch (e) {
      console.error('save failed', e);
      err = saveFailureText(e);
    }
    if (err === saveError) return;
    // Tell open windows straight away, and the person once, so changes are never lost silently.
    if (err && !saveError) notify(`Your changes are not being saved. ${err}`, 'problem');
    saveError = err;
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('lib:save-status', saveError);
  }, 150);
}

function saveFailureText(e) {
  if (e?.code === 'ENOSPC') return 'The disk is full.';
  if (e?.code === 'EACCES' || e?.code === 'EPERM')
    return process.platform === 'win32'
      ? 'Windows is blocking the file. Check Controlled folder access or your antivirus.'
      : 'The app is not allowed to write its file.';
  return 'The file could not be written.';
}

/** Replace the library (from a window or the extension) and react to setting changes. */
function setLib(next, { from = null, broadcast = true } = {}) {
  const prev = lib;
  lib = normaliseLibrary(next);
  lib.settings.ai.hasKey = !!readAiKey();
  index = buildIndex(lib);
  saveLib();
  if (prev.settings.keyboardLayout !== lib.settings.keyboardLayout) charMap = makeCharMap(lib.settings.keyboardLayout);
  if (prev.settings.assistantHotkey !== lib.settings.assistantHotkey) registerHotkey();
  if (prev.settings.launchAtLogin !== lib.settings.launchAtLogin) applyLoginItem();
  if (prev.settings.theme !== lib.settings.theme && dashboard && !dashboard.isDestroyed()) dashboard.setBackgroundColor(windowBackground());
  updateTray();
  writeSharedLibraries();
  watchSharedLibraries();
  if (broadcast)
    for (const w of BrowserWindow.getAllWindows()) if (w.webContents !== from && !w.isDestroyed()) w.webContents.send('lib:changed', lib);
}

function mutate(fn) {
  fn(lib);
  lib.updatedAt = Date.now();
  setLib(lib);
}

/* ---------------- windows ---------------- */
const webPrefs = {
  preload: PRELOAD,
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  spellcheck: true,
  additionalArguments: [`--arc-version=${app.getVersion()}`],
};

function lockDown(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) || /^mailto:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (isAppPage(url)) return;
    e.preventDefault();
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
  });
}

// Our windows may only show the app's own pages: not other files on the computer, and not
// file://host/... addresses, which Windows treats as network paths and signs in to.
function isAppPage(url) {
  try {
    if (new URL(url).protocol !== 'file:' || new URL(url).host) return false;
    const rel = relative(UI, fileURLToPath(url));
    return !!rel && !rel.startsWith('..') && !isAbsolute(rel);
  } catch {
    return false;
  }
}

function showDashboard(route) {
  if (!dashboard || dashboard.isDestroyed()) {
    dashboard = new BrowserWindow({
      width: 1280,
      height: 820,
      minWidth: 900,
      minHeight: 600,
      show: false,
      title: PRODUCT_NAME,
      backgroundColor: windowBackground(),
      icon: join(ICONS, 'icon-256.png'),
      autoHideMenuBar: true,
      webPreferences: webPrefs,
    });
    lockDown(dashboard);
    dashboard.loadFile(join(UI, 'dashboard.html'), { hash: route ? '/' + route : '' });
    dashboard.once('ready-to-show', () => dashboard.show());
    dashboard.on('close', (e) => {
      if (!app.isQuitting) {
        e.preventDefault();
        dashboard.hide();
        if (isMac) app.dock?.hide();
      }
    });
  } else {
    if (route) dashboard.webContents.executeJavaScript(`location.hash = ${JSON.stringify('#/' + route)}`).catch(() => {});
    dashboard.show();
  }
  if (isMac) app.dock?.show();
  dashboard.focus();
}

function ensurePopup() {
  if (popup && !popup.isDestroyed()) return popup;
  popup = new BrowserWindow({
    width: 600,
    height: 520,
    show: false,
    frame: false,
    resizable: true,
    minWidth: 420,
    minHeight: 160,
    alwaysOnTop: true,
    skipTaskbar: true,
    fullscreenable: false,
    minimizable: false,
    maximizable: false,
    backgroundColor: '#302A32',
    title: PRODUCT_NAME,
    webPreferences: webPrefs,
  });
  lockDown(popup);
  popup.setAlwaysOnTop(true, 'floating');
  if (isMac) popup.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  popup.loadFile(join(UI, 'popup.html'));
  popup.on('blur', () => {
    if (popup.isVisible() && popupContext && popupContext.mode === 'assistant') hidePopup();
  });
  popup.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      cancelPopup();
    }
  });
  return popup;
}

const POPUP_MAX_HEIGHT = 540;
let popupSized = null;

async function showPopup(payload, size) {
  const win = ensurePopup();
  const cursor = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(cursor).workArea;
  const [w, h] = size;
  win.setBounds({
    width: w,
    height: h,
    x: Math.round(area.x + (area.width - w) / 2),
    y: Math.round(area.y + Math.max(40, (area.height - h) / 3)),
  });
  // A form tells us its natural height (popup:resize); wait briefly for that so it opens at the right size.
  const sized =
    payload.mode === 'form'
      ? new Promise((resolve) => {
          popupSized = resolve;
          setTimeout(resolve, 300);
        })
      : null;
  const send = () => win.webContents.send('popup:show', payload);
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
  else send();
  if (sized) {
    await sized;
    popupSized = null;
  }
  if (isMac) app.focus({ steal: true });
  win.show();
  win.focus();
}

function hidePopup() {
  if (popup && !popup.isDestroyed() && popup.isVisible()) popup.hide();
}

async function cancelPopup() {
  const ctx = popupContext;
  popupContext = null;
  hidePopup();
  if (ctx?.app) await focusApp(ctx.app);
}

/* ---------------- expansion ---------------- */
// Rich snippets can come from shared libraries and imported files, so their HTML is cleaned before it is
// typed, as it is everywhere else. The main process has no page to do that in, so the popup window (loaded
// at start-up and reused) does it. If it cannot, only the plain text is typed.
async function cleanSteps(steps) {
  if (!steps.some((s) => s.type === 'insert' && s.html)) return steps;
  try {
    const wc = ensurePopup().webContents;
    if (wc.isLoading())
      await new Promise((resolve) => {
        wc.once('did-finish-load', resolve);
        setTimeout(resolve, 3000);
      });
    const clean = await wc.executeJavaScript(`window.arcSanitizeSteps(${JSON.stringify(steps)})`);
    if (Array.isArray(clean) && clean.length === steps.length) return clean;
  } catch {
    /* fall through to plain text */
  }
  return steps.map((s) => (s.type === 'insert' && s.html ? { ...s, html: null } : s));
}

async function onMatch(m, text) {
  const settings = lib.settings;
  const limited = !!m.folder?.onlyIn?.length;
  const front = settings.excludedApps.length || extensionConnected() || limited ? await foregroundApp() : null;
  if (front && isExcluded(front, settings.excludedApps)) return;
  // A folder that only works in some apps: here, another snippet with a matching shortcut may still fit
  if (limited) {
    const where = { app: front, browser: isBrowser(front) };
    if (!folderAllowedHere(m.folder, where)) {
      m = matchShortcut(index, text, (e) => folderAllowedHere(e.folder, where));
      if (!m) return;
    }
  }
  if (front && settings.ignoreBrowsersWhenExtensionConnected && extensionConnected() && isBrowser(front)) {
    // the extension handles the browser, except Google Docs and Slides, which only real keystrokes can reach
    if (!isGoogleCanvasEditor(await windowTitle(front))) return;
  }

  busy = true;
  try {
    const clip = await clipboard.readText().catch(() => '');
    const env = renderEnv(clip);
    let result;
    try {
      result = renderSnippet(m.snippet, { state: newState(), env, library: lib, trigger: m.trigger });
    } catch {
      result = null;
    }
    if (result && !result.hasForm && canInsert(result) && !unapprovedHosts(result, settings).length) {
      const steps = await cleanSteps(buildInsertion(result));
      await deleteChars(m.deleteCount);
      if (m.delimiter) steps.push({ type: 'insert', text: m.delimiter, html: null, cursorBack: 0, hasCursor: false });
      const chars = await runSteps(steps, { restoreClipboard: settings.restoreClipboard, notify, checkUrl });
      mutate((l) => recordUsage(l, m.snippet, chars));
      rememberInsert(steps, m.trigger, m.snippet.id, chars);
    } else {
      // the shortcut stays typed until the form is inserted, so cancelling leaves the text as it was
      popupContext = {
        mode: 'form',
        app: front || (await foregroundApp()),
        delimiter: m.delimiter,
        snippetId: m.snippet.id,
        deleteCount: m.deleteCount,
        trigger: m.trigger,
      };
      await showPopup({ mode: 'form', snippetId: m.snippet.id, trigger: m.trigger, clipboard: clip }, [600, 540]);
    }
  } finally {
    setTimeout(() => {
      busy = false;
      typed = '';
    }, 120);
  }
}

function renderEnv(clip) {
  return {
    locale: lib.settings.locale,
    user: { name: lib.profile.name, email: lib.profile.email, props: lib.profile.props || {} },
    clipboard: clip,
    fetch: snippetFetch,
    packs: lib.settings.packs,
    counters: lib.counters,
    platform: OS,
    notify,
    onAsync: () => {},
  };
}

async function openAssistant() {
  if (popup && popup.isVisible()) {
    cancelPopup();
    return;
  }
  const front = await foregroundApp();
  popupContext = { mode: 'assistant', app: front, delimiter: '' };
  await showPopup({ mode: 'assistant', clipboard: await clipboard.readText().catch(() => '') }, [640, 440]);
}

async function insertFromPopup(steps, meta) {
  const ctx = popupContext;
  popupContext = null;
  hidePopup();
  busy = true;
  try {
    if (ctx?.app) await focusApp(ctx.app);
    await new Promise((r) => setTimeout(r, isMac ? 220 : 160));
    if (ctx?.deleteCount) await deleteChars(ctx.deleteCount);
    if (ctx?.delimiter) steps = [...steps, { type: 'insert', text: ctx.delimiter, html: null, cursorBack: 0, hasCursor: false }];
    const chars = await runSteps(steps, { restoreClipboard: lib.settings.restoreClipboard, notify, checkUrl });
    const snippet = lib.snippets.find((s) => s.id === meta?.snippetId);
    if (snippet) mutate((l) => recordUsage(l, snippet, chars));
    // a form opened by a shortcut can be undone too; a snippet picked in search has no shortcut to put back
    if (snippet && ctx?.deleteCount) rememberInsert(steps, ctx.trigger || snippet.shortcut, snippet.id, chars);
  } finally {
    setTimeout(() => {
      busy = false;
      typed = '';
    }, 120);
  }
}

function rememberInsert(steps, trigger, snippetId, chars) {
  const remove = undoLength(steps);
  lastInsert = remove && trigger ? { remove, put: trigger, snippetId, chars, at: Date.now() } : null;
}

// The person's Backspace has already taken out one character; take out the rest and type the shortcut back.
async function undoInsert(u) {
  busy = true;
  try {
    await deleteChars(u.remove - 1);
    await runSteps([{ type: 'insert', text: u.put, html: null, cursorBack: 0, hasCursor: false }], {
      restoreClipboard: lib.settings.restoreClipboard,
    });
    const snippet = lib.snippets.find((s) => s.id === u.snippetId);
    if (snippet) mutate((l) => unrecordUsage(l, snippet, u.chars));
  } finally {
    setTimeout(() => {
      busy = false;
      typed = '';
    }, 120);
  }
}

// "Save selected text" in search: copy the selection in the app that was in front, put the clipboard
// back, and open the new snippet in the dashboard.
async function saveSelection() {
  const ctx = popupContext;
  popupContext = null;
  hidePopup();
  busy = true;
  let text = '';
  let html = '';
  try {
    if (ctx?.app) await focusApp(ctx.app);
    await new Promise((r) => setTimeout(r, isMac ? 260 : 200));
    const saved = await saveClipboard();
    clipboard.clear();
    uIOhook.keyTap(K.C, [isMac ? K.Meta : K.Ctrl]);
    for (let i = 0; i < 12 && !text; i++) {
      await new Promise((r) => setTimeout(r, 60));
      ({ text, html } = await readClipboard());
    }
    await restoreClipboard(saved);
  } finally {
    setTimeout(() => {
      busy = false;
      typed = '';
    }, 120);
  }
  if (!text.trim()) {
    notify('Nothing was selected. Select some text, then open search and choose Save selected text.');
    return;
  }
  let clean = null;
  if (html) {
    try {
      clean = await ensurePopup().webContents.executeJavaScript(`window.arcCleanHtml(${JSON.stringify(html)})`);
    } catch {
      clean = null;
    }
  }
  /** @type {any} */
  let made = null;
  mutate((l) => {
    made = snippetFromSelection(l, { text, html: typeof clean === 'string' ? clean : null });
  });
  if (made) showDashboard(`snippets/${made.folderId}/${made.id}`);
}

/* ---------------- daily backup to a chosen folder ---------------- */
let backupStatus = { at: 0, error: '' };
let backupWarnedOn = '';
function runBackup(force = false) {
  const folder = lib.settings.backupFolder;
  if (!folder) return backupStatus;
  try {
    const r = backupToFolder(folder, withoutDeviceSecrets(lib), { force });
    if (r.file && !r.skipped) backupStatus = { at: Date.now(), error: '' };
    else if (!backupStatus.at) backupStatus = { at: Date.now(), error: '' };
  } catch (e) {
    backupStatus = { ...backupStatus, error: e.message };
    const today = new Date().toDateString();
    if (backupWarnedOn !== today) {
      backupWarnedOn = today;
      notify(`Could not back up your snippets to ${folder}. ${e.message}`);
    }
  }
  if (dashboard && !dashboard.isDestroyed()) dashboard.webContents.send('backup:changed', backupStatus);
  return backupStatus;
}

function ourWindowFocused() {
  const w = BrowserWindow.getFocusedWindow();
  return !!w && !w.isDestroyed();
}

function onKeyDown(e) {
  if (busy) return;
  const code = e.keycode;
  if (code === K.CapsLock) {
    capsLock = !capsLock;
    return;
  }
  if (MODIFIER_CODES.has(code)) return;
  // Backspace straight after a snippet went in: any other key, or a click, keeps the snippet
  const undo = lastInsert;
  lastInsert = null;
  if (
    undo &&
    code === K.Backspace &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !e.shiftKey &&
    lib.settings.backspaceUndo !== false &&
    Date.now() - undo.at < 60000
  ) {
    undoInsert(undo).catch((err) => console.error(err));
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) {
    typed = '';
    return;
  }
  if (code === K.Backspace) {
    typed = typed.slice(0, -1);
    return;
  }
  if (code === K.Enter || code === K.NumpadEnter) {
    typed = (typed + '\n').slice(-80);
    return;
  }
  if (RESET_CODES.has(code)) {
    typed = '';
    return;
  }
  const pair = charMap.get(code);
  if (!pair) {
    typed = '';
    return;
  }
  let ch = pair[e.shiftKey ? 1 : 0];
  if (capsLock && LETTER_CODES.has(code)) ch = e.shiftKey ? ch.toLowerCase() : ch.toUpperCase();
  typed = (typed + ch).slice(-80);
  if (!lib.settings.expansionEnabled || ourWindowFocused()) return;
  const m = matchShortcut(index, typed);
  if (m) {
    const text = typed;
    typed = '';
    onMatch(m, text).catch((err) => {
      console.error(err);
      busy = false;
    });
  }
}

function accessibilityOk() {
  return !isMac || systemPreferences.isTrustedAccessibilityClient(false);
}

function startHook() {
  if (hookRunning) return;
  if (!accessibilityOk()) {
    setTimeout(startHook, 2500);
    return;
  }
  try {
    uIOhook.on('keydown', onKeyDown);
    uIOhook.on('mousedown', () => {
      typed = '';
      lastInsert = null;
    });
    uIOhook.start();
    hookRunning = true;
    updateTray();
  } catch (e) {
    console.error('keyboard hook failed', e);
    setTimeout(startHook, 5000);
  }
}

/* ---------------- hotkey, tray, login ---------------- */
function registerHotkey() {
  if (registeredHotkey) {
    try {
      globalShortcut.unregister(registeredHotkey);
    } catch {
      /* ignore */
    }
    registeredHotkey = null;
  }
  const key = lib.settings.assistantHotkey;
  if (!key) return;
  try {
    if (globalShortcut.register(key, () => openAssistant())) registeredHotkey = key;
    else notify(`The hotkey ${key} is used by another app. Pick another in Settings.`);
  } catch {
    notify(`"${key}" is not a valid hotkey. Change it in Settings.`);
  }
}

function applyLoginItem() {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: !!lib.settings.launchAtLogin, args: ['--hidden'] });
}

function trayImage() {
  const file = isMac ? join(ICONS, 'trayTemplate.png') : join(ICONS, 'tray.png');
  const img = existsSync(file) ? nativeImage.createFromPath(file) : nativeImage.createEmpty();
  if (isMac) img.setTemplateImage(true);
  return img;
}

let trayKey = '';
function updateTray() {
  if (!tray) return;
  const on = lib.settings.expansionEnabled;
  const hk = (lib.settings.assistantHotkey || '').replace('CommandOrControl', isMac ? 'Cmd' : 'Ctrl');
  const broken = lib.subscriptions.filter((s) => s.error);
  // Rebuild only when something shown in the menu has changed
  const key = JSON.stringify([on, hk, updateState().status, updateState().latest, broken.map((s) => s.name)]);
  if (key === trayKey) return;
  trayKey = key;
  tray.setToolTip(`${PRODUCT_NAME}: ${on ? 'shortcuts on' : 'paused'}${broken.length ? '. A shared library needs attention' : ''}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      ...(broken.length
        ? [
            {
              label: `${broken.length === 1 ? broken[0].name : 'Shared libraries'}: problem. Open Sharing`,
              click: () => showDashboard('sharing'),
            },
            { type: /** @type {const} */ ('separator') },
          ]
        : []),
      { label: 'Open Arc Snippets', click: () => showDashboard() },
      { label: `Search snippets${hk ? `  (${hk})` : ''}`, click: () => openAssistant() },
      { label: 'New snippet', click: () => showDashboard('snippets') },
      { type: 'separator' },
      updateState().status === 'available'
        ? { label: `Update to version ${updateState().latest}...`, click: () => showDashboard('settings/general') }
        : {
            label: 'Check for updates',
            click: () =>
              checkForUpdates().then((s) =>
                notify(
                  s.status === 'available'
                    ? `Version ${s.latest} is ready. Open Settings to update.`
                    : s.status === 'current'
                      ? `You have the latest version, ${s.current}.`
                      : s.error,
                  'problem', // an answer to a click, so it shows unless notifications are off
                ),
              ),
          },
      {
        label: on ? 'Pause shortcuts' : 'Turn shortcuts back on',
        click: () =>
          mutate((l) => {
            l.settings = { ...l.settings, expansionEnabled: !on };
          }),
      },
      ...(isMac && !accessibilityOk() ? [{ label: 'Allow Accessibility access...', click: requestAccessibility }] : []),
      ...(!hookRunning && accessibilityOk() ? [{ label: 'Keyboard listener not running', enabled: false }] : []),
      { type: 'separator' },
      {
        label: 'Quit Arc Snippets',
        click: () => {
          app.isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
}

function requestAccessibility() {
  systemPreferences.isTrustedAccessibilityClient(true);
  shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
}

// kind: 'problem' for things that went wrong or need the person, 'info' for news such as shared changes.
// Settings, General, Notifications decides which show.
function notify(message, kind = 'problem') {
  if (message && kind === 'problem') {
    problems.push({ at: Date.now(), message: String(message).slice(0, 300) });
    if (problems.length > 10) problems.shift();
  }
  if (!message || !notifyAllowed(lib?.settings, kind)) return;
  if (Notification.isSupported()) new Notification({ title: PRODUCT_NAME, body: String(message), silent: true }).show();
}

// {urlload} and {urlsend} in snippets may only contact hosts the user has allowed.
const checkUrl = (url) => checkSnippetUrl(lib.settings, url);
async function snippetFetch(req) {
  checkUrl(req?.url);
  return fetchUrl(req);
}

/* ---------------- extension pairing ---------------- */
function loadPairing() {
  pairing = readJson('pairing.json', null);
  if (!pairing?.token) {
    pairing = { token: newToken() };
    writeJson('pairing.json', pairing);
  }
}
const extensionConnected = () => Date.now() - extensionSeenAt < 90_000;

/* ---------------- IPC ---------------- */
function registerIpc() {
  const fromPopup = (e) => popup && !popup.isDestroyed() && e.sender === popup.webContents;
  const popupOnly =
    (fn) =>
    (e, ...args) => {
      if (!fromPopup(e)) throw new Error('Not allowed');
      return fn(e, ...args);
    };
  ipcMain.handle('lib:load', () => lib);
  ipcMain.handle('lib:save-status', () => saveError);
  ipcMain.handle('lib:save', (e, next) => {
    setLib(next, { from: e.sender });
    return true;
  });
  ipcMain.handle('clipboard:read', () => clipboard.readText());
  ipcMain.handle('net:fetch', (e, req) => snippetFetch(req));
  ipcMain.handle('hosts:allow', (e, host) => {
    const h = String(host || '').toLowerCase();
    if (!h || hostOf('https://' + h) !== h) throw new Error('That is not a web address');
    if (!lib.settings.allowedHosts.includes(h))
      mutate((l) => {
        l.settings = { ...l.settings, allowedHosts: [...l.settings.allowedHosts, h] };
      });
    return true;
  });
  ipcMain.handle('ai:setKey', (e, key) => {
    storeAiKey(String(key || '').trim());
    mutate(() => {});
    return true;
  });
  ipcMain.handle('ai:complete', (e, { system, prompt }) =>
    draftWithClaude({ apiKey: readAiKey(), model: lib.settings.ai?.model, system, prompt }),
  );
  ipcMain.handle('shell:open', (e, url) => {
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
  });
  ipcMain.handle('file:save', async (e, { name, text }) => {
    const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: join(app.getPath('documents'), name) });
    if (r.canceled || !r.filePath) return false;
    writeFileAtomic(r.filePath, text);
    return true;
  });
  ipcMain.handle('file:open', async (e, accept) => {
    const exts = String(accept || '.json')
      .split(',')
      .map((x) => x.trim().replace(/^\./, ''))
      .filter(Boolean);
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), {
      properties: ['openFile'],
      filters: [{ name: 'Files', extensions: exts }],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    return { name: r.filePaths[0].split(/[\\/]/).pop(), text: readFileSync(r.filePaths[0], 'utf8') };
  });
  ipcMain.handle('desktop:status', () => ({ os: OS, accessibility: accessibilityOk(), hookRunning }));
  ipcMain.handle('desktop:requestAccessibility', () => requestAccessibility());
  ipcMain.handle('desktop:pickShared', (e, mode, opts) => pickSharedLibrary(mode, opts));
  ipcMain.handle('desktop:expanders', () => findExpanders());
  ipcMain.handle('backup:status', () => backupStatus);
  ipcMain.handle('backup:choose', async () => {
    const r = await dialog.showOpenDialog(dashboard, {
      title: 'Choose a folder for daily backups',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    mutate((l) => {
      l.settings.backupFolder = r.filePaths[0];
    });
    return runBackup(true);
  });
  ipcMain.handle('backup:off', () => {
    mutate((l) => {
      l.settings.backupFolder = '';
    });
    backupStatus = { at: 0, error: '' };
    return backupStatus;
  });
  ipcMain.handle('desktop:pairing', () => ({ token: pairing.token, connected: extensionConnected() }));
  ipcMain.handle('desktop:resetPairing', () => {
    pairing = { token: newToken() };
    writeJson('pairing.json', pairing);
    extensionSeenAt = 0;
    return { token: pairing.token, connected: false };
  });
  ipcMain.handle('shared:sync', () => syncAllShared());
  ipcMain.handle('app:diagnostics', () => ({
    os: OS,
    osVersion: process.getSystemVersion(),
    arch: process.arch,
    electron: process.versions.electron,
    accessibility: OS === 'mac' ? accessibilityOk() : null,
    hookRunning,
    extensionConnected: extensionConnected(),
    saveError,
    update: updateState(),
    problems,
  }));
  ipcMain.handle('updates:status', () => updateState());
  ipcMain.handle('updates:check', () => checkForUpdates());
  ipcMain.handle('updates:install', () => installUpdate());
  ipcMain.handle('updates:page', () => openReleasePage());
  ipcMain.handle(
    'popup:insert',
    popupOnly((e, steps, meta) => insertFromPopup(Array.isArray(steps) ? steps : [], meta)),
  );
  ipcMain.handle(
    'popup:cancel',
    popupOnly(() => cancelPopup()),
  );
  ipcMain.handle(
    'popup:dashboard',
    popupOnly((e, route) => {
      cancelPopup();
      showDashboard(typeof route === 'string' ? route : '');
    }),
  );
  ipcMain.handle(
    'popup:save-selection',
    popupOnly(() => saveSelection()),
  );
  ipcMain.handle(
    'popup:notify',
    popupOnly((e, msg) => notify(msg)),
  );
  ipcMain.handle(
    'popup:resize',
    popupOnly((e, height) => {
      const h = Math.round(Math.min(POPUP_MAX_HEIGHT, Math.max(160, Number(height) || POPUP_MAX_HEIGHT)));
      const b = popup.getBounds();
      if (b.height !== h) popup.setBounds({ ...b, height: h });
      if (popupSized) popupSized();
    }),
  );
}

/* ---------------- start ---------------- */
app.on('second-instance', () => showDashboard());
app.on('activate', () => showDashboard());
// Listening is enough to keep the app running in the tray when every window is closed.
app.on('window-all-closed', () => {});
app.on('before-quit', () => {
  app.isQuitting = true;
});
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  try {
    uIOhook.stop();
  } catch {
    /* ignore */
  }
  shutdown();
  try {
    clearTimeout(saveTimer);
    writeJson('library.json', lib);
  } catch {
    /* ignore */
  }
});

app.whenReady().then(() => {
  loadLib();
  loadPairing();
  registerIpc();
  tray = new Tray(trayImage());
  tray.on('click', () => {
    if (!isMac) showDashboard();
  });
  updateTray();
  registerHotkey();
  applyLoginItem();
  startHook();
  warmUp();
  ensurePopup();
  watchSharedLibraries();
  syncAllShared();
  runBackup();
  setInterval(() => runBackup(), 60 * 60_000);
  setInterval(() => {
    if (lib.subscriptions.some((s) => s.url)) syncAllShared();
  }, 15 * 60_000);
  onUpdateChange((s) => {
    updateTray();
    if (dashboard && !dashboard.isDestroyed()) dashboard.webContents.send('updates:changed', s);
  });
  startUpdateChecks({
    enabled: () => lib.settings.checkUpdates !== false,
    mayNotify: () => notifyAllowed(lib.settings, 'info'),
    onOpen: () => showDashboard('settings/general'),
  });
  startSyncServer({
    token: () => pairing.token,
    version: app.getVersion(),
    seen: () => {
      extensionSeenAt = Date.now();
    },
    getLibrary: () => withoutDeviceSecrets(lib),
    putLibrary: (incoming) => {
      const merged = mergeLibraries(lib, normaliseLibrary(incoming));
      merged.settings = { ...merged.settings, ...pickDesktopSettings(lib.settings) };
      // shared libraries stay as this computer set them up: the extension cannot add files to read or write
      merged.subscriptions = lib.subscriptions;
      setLib(merged);
      return withoutDeviceSecrets(lib);
    },
  });
  const hidden = process.argv.includes('--hidden') || app.getLoginItemSettings().wasOpenedAtLogin;
  if (!hidden) showDashboard('home');
  else if (isMac) app.dock?.hide();
  if (isMac && !accessibilityOk() && hidden)
    notify('Allow Arc Snippets under Privacy and Security, Accessibility, so your shortcuts work.');
  if (process.env.ARC_START_CHECK)
    runStartCheck({
      showDashboard,
      getDashboard: () => dashboard,
      hookRunning: () => hookRunning,
      foregroundApp,
      addSnippet: (s) => mutate((l) => saveSnippet(l, { id: uid('s_'), folderId: l.folders[0].id, name: 'Check', rich: false, ...s })),
      setTheme: (theme) =>
        mutate((l) => {
          l.settings.theme = theme;
        }),
      systemTheme: () => nativeTheme.themeSource,
      addSharedLibrary: (path) =>
        mutate((l) => {
          l.subscriptions.push({ id: uid('sub_'), name: 'Check team', path, role: 'viewer', lastSync: 0 });
        }),
      syncShared: () => syncAllShared(),
      library: () => lib,
      extensionConnected,
      shortcuts: () => lib.snippets.map((s) => s.shortcut),
      focusApp,
      backupTo: (folder) => {
        mutate((l) => {
          l.settings.backupFolder = folder;
        });
        return runBackup(true);
      },
    });
});

// Settings that belong to this computer stay as they are when the extension sends its copy.
function pickDesktopSettings(s) {
  const {
    assistantHotkey,
    keyboardLayout,
    launchAtLogin,
    restoreClipboard,
    excludedApps,
    ignoreBrowsersWhenExtensionConnected,
    checkUpdates,
    ai,
    backupFolder,
  } = s;
  return {
    backupFolder,
    assistantHotkey,
    keyboardLayout,
    launchAtLogin,
    restoreClipboard,
    excludedApps,
    ignoreBrowsersWhenExtensionConnected,
    checkUpdates,
    ai,
  };
}
