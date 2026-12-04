// Arc Snippets extension service worker: storage, clipboard, desktop sync,
// shared library links, right-click menu, address bar search and the search hotkey.
import {
  emptyLibrary,
  normaliseLibrary,
  recordUsage,
  unrecordUsage,
  snippetFromSelection,
  applySharedUpdate,
  uid,
  EXPORT_KIND,
  checkSnippetUrl,
  hostOf,
  withoutDeviceSecrets,
  notifyAllowed,
} from '../core/library.js';
import { searchSnippets } from '../core/matcher.js';

const SYNC = 'http://127.0.0.1:47321';

async function getLib() {
  const { library } = await chrome.storage.local.get('library');
  if (library?.settings?.ai?.apiKey || library?.settings?.ai?.hasKey) {
    // AI drafting is in the desktop app only: clear any key an older version of the extension kept
    library.settings.ai = { model: library.settings.ai.model };
    await chrome.storage.local.set({ library });
  }
  if (library) return normaliseLibrary(library);
  const fresh = emptyLibrary();
  await chrome.storage.local.set({ library: fresh });
  return fresh;
}
async function setLib(lib) {
  await chrome.storage.local.set({ library: lib });
}

// Older versions could keep an Anthropic API key here. AI drafting is now desktop-only, so remove it.
chrome.storage.local.remove('aiKey');

// Serialise read-modify-write so two tabs recording usage at once do not lose an update.
let chain = Promise.resolve();
function mutate(fn) {
  chain = chain
    .then(async () => {
      const lib = await getLib();
      fn(lib);
      lib.updatedAt = Date.now();
      await setLib(lib);
      return lib;
    })
    .catch((e) => console.error(e));
  return chain;
}

/* ---------- clipboard via an offscreen document ---------- */
async function readClipboard() {
  const has = await chrome.offscreen.hasDocument?.();
  if (!has)
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['CLIPBOARD'],
      justification: 'Read the clipboard for {clipboard} in snippets',
    });
  return chrome.runtime.sendMessage({ target: 'offscreen', type: 'read-clipboard' });
}

/* ---------- network ---------- */
// For {urlload} and {urlsend} in snippets: only hosts the user has approved.
async function snippetFetch(req) {
  checkSnippetUrl((await getLib()).settings, req.url);
  return fetchUrl(req);
}

/** @param {{ url: string, method?: string, headers?: Record<string, string>, body?: any }} request */
async function fetchUrl({ url, method = 'GET', headers = {}, body }) {
  if (!/^https?:\/\//i.test(url)) throw new Error('Only http and https addresses can be loaded');
  const res = await fetch(url, { method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : body, credentials: 'omit' });
  return { body: await res.text(), status: res.status };
}

/* ---------- desktop sync ---------- */
async function desktopState() {
  return (await chrome.storage.local.get('desktop')).desktop || {};
}
async function setDesktopState(patch) {
  const d = { ...(await desktopState()), ...patch };
  await chrome.storage.local.set({ desktop: d });
  return d;
}

let syncing = false;
let lastSyncedJson = '';
async function syncDesktop() {
  const d = await desktopState();
  if (!d.token || syncing) return d;
  syncing = true;
  try {
    const lib = await getLib();
    const res = await fetch(`${SYNC}/v1/library`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'x-arc-token': d.token },
      body: JSON.stringify(withoutDeviceSecrets(lib)),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setDesktopState({ connected: false, error: data.error || `The desktop app answered ${res.status}` });
    const merged = normaliseLibrary(data);
    // keep this browser's own settings: the sites list never comes from the desktop, and AI stays desktop-only
    merged.settings = { ...merged.settings, siteBlocklist: lib.settings.siteBlocklist, ai: lib.settings.ai };
    // links to shared libraries stay per device; shared files on disk belong to the desktop app
    merged.subscriptions = lib.subscriptions;
    const json = JSON.stringify(merged);
    if (json !== JSON.stringify(lib)) {
      lastSyncedJson = json;
      await setLib(merged);
    }
    return setDesktopState({ connected: true, error: '', lastSync: Date.now() });
  } catch {
    return setDesktopState({ connected: false, error: 'The desktop app is not running, or is not reachable.' });
  } finally {
    syncing = false;
  }
}

let syncTimer = null;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.library) return;
  if (JSON.stringify(changes.library.newValue) === lastSyncedJson) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncDesktop, 1500);
});

/* ---------- shared library links ---------- */
async function syncShared() {
  const lib = await getLib();
  let changed = false;
  for (const sub of lib.subscriptions.filter((s) => s.url)) {
    try {
      const r = await fetchUrl({ url: sub.url });
      if (r.status >= 400) throw new Error(`The link answered ${r.status}`);
      const data = JSON.parse(r.body);
      if (data.kind !== EXPORT_KIND) throw new Error('That link is not an Arc Snippets library file');
      const changes = applySharedUpdate(lib, sub, data);
      sub.error = '';
      if (changes.length) {
        const at = Date.now();
        lib.notifications = [
          ...changes.map((text) => ({ id: uid('n_'), text: `${sub.name}: ${text}`, at, read: false })),
          ...lib.notifications,
        ].slice(0, 200);
        if (notifyAllowed(lib.settings, 'info'))
          chrome.notifications?.create({
            type: 'basic',
            iconUrl: 'icons/icon-128.png',
            title: 'Arc Snippets',
            message: `${sub.name}: ${changes.slice(0, 3).join('; ')}`,
          });
      }
    } catch (e) {
      sub.error = e.message;
    }
    changed = true;
  }
  if (changed) {
    lib.updatedAt = Date.now();
    await setLib(lib);
  }
}

/* ---------- messages ---------- */
const handlers = {
  'get-library': () => getLib(),
  'clipboard-read': () => readClipboard(),
  fetch: (m) => snippetFetch(m.req),
  'allow-host': async (m) => {
    const host = hostOf('https://' + String(m.host || '')) === String(m.host || '').toLowerCase() ? String(m.host).toLowerCase() : '';
    if (!host) throw new Error('That is not a web address');
    await mutate((lib) => {
      if (!lib.settings.allowedHosts.includes(host)) lib.settings.allowedHosts = [...lib.settings.allowedHosts, host];
    });
    return true;
  },
  'record-usage': async (m) => {
    await mutate((lib) => {
      const s = lib.snippets.find((x) => x.id === m.snippetId);
      if (s) recordUsage(lib, s, m.chars || 0);
    });
    return true;
  },
  'save-selection': async (m) => {
    let made = null;
    await mutate((lib) => {
      made = snippetFromSelection(lib, { text: String(m.text || ''), html: typeof m.html === 'string' ? m.html : null });
    });
    if (made) handlers['open-dashboard']({ route: `snippets/${made.folderId}/${made.id}` });
    return !!made;
  },
  'unrecord-usage': async (m) => {
    await mutate((lib) => {
      const s = lib.snippets.find((x) => x.id === m.snippetId);
      if (s) unrecordUsage(lib, s, m.chars || 0);
    });
    return true;
  },
  'open-dashboard': (m) => chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') + (m.route ? '#/' + m.route : '') }),
  'sync-shared': () => syncShared(),
  'desktop-connect': async (m) => {
    await setDesktopState({ token: m.token.trim().toUpperCase() });
    return syncDesktop();
  },
  'desktop-status': () => desktopState(),
  'desktop-disconnect': () => chrome.storage.local.set({ desktop: {} }).then(() => ({})),
  notify: async (m) => {
    const { library } = await chrome.storage.local.get('library');
    if (!notifyAllowed(library?.settings, 'problem')) return;
    chrome.notifications?.create({ type: 'basic', iconUrl: 'icons/icon-128.png', title: 'Arc Snippets', message: String(m.message) });
  },
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target === 'offscreen') return false;
  const h = handlers[msg?.type];
  if (!h) return false;
  Promise.resolve()
    .then(() => h(msg, sender))
    .then(
      (value) => sendResponse({ value }),
      (e) => sendResponse({ error: e.message || String(e) }),
    );
  return true;
});

/* ---------- menus, hotkey, omnibox ---------- */
function setupMenus() {
  if (!chrome.contextMenus) return;
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'insert', title: 'Insert a snippet', contexts: ['editable'] });
    chrome.contextMenus.create({ id: 'from-selection', title: 'New snippet from selected text', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'dashboard', title: 'Open Arc Snippets', contexts: ['action'] });
  });
}

chrome.contextMenus?.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'insert' && tab)
    chrome.tabs.sendMessage(tab.id, { type: 'open-assistant' }, { frameId: info.frameId }).catch(() => {});
  if (info.menuItemId === 'dashboard') handlers['open-dashboard']({});
  if (info.menuItemId === 'from-selection') {
    // the page's own copy of the selection keeps line breaks and formatting; the menu's has neither
    const fromPage = tab?.id
      ? await chrome.tabs.sendMessage(tab.id, { type: 'get-selection' }, { frameId: info.frameId }).catch(() => null)
      : null;
    await handlers['save-selection'](fromPage?.text?.trim() ? fromPage : { text: info.selectionText || '', html: null });
  }
});

chrome.commands?.onCommand.addListener(async (command) => {
  if (command !== 'open-assistant') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: 'open-assistant' }).catch(() => chrome.action.openPopup?.());
});

chrome.omnibox?.setDefaultSuggestion({ description: 'Search your Arc Snippets snippets' });
chrome.omnibox?.onInputChanged.addListener(async (text, suggest) => {
  const lib = await getLib();
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  suggest(
    searchSnippets(lib, text, 6).map((r) => ({
      content: 'snippet:' + r.snippet.id,
      description: `<match>${esc(r.snippet.name)}</match> <dim>${esc(r.snippet.shortcut || '')}</dim>`,
    })),
  );
});
chrome.omnibox?.onInputEntered.addListener(async (text) => {
  const lib = await getLib();
  const id = text.startsWith('snippet:') ? text.slice(8) : searchSnippets(lib, text, 1)[0]?.snippet.id;
  const s = lib.snippets.find((x) => x.id === id);
  handlers['open-dashboard']({ route: s ? `snippets/${s.folderId}/${s.id}` : 'snippets' });
});

/* ---------- lifecycle ---------- */
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  setupMenus();
  await getLib();
  chrome.alarms?.create('sync', { periodInMinutes: 1 });
  chrome.alarms?.create('shared', { periodInMinutes: 15 });
  if (reason === 'install') handlers['open-dashboard']({ route: 'home' });
});
chrome.runtime.onStartup.addListener(() => {
  setupMenus();
  syncDesktop();
});
chrome.alarms?.onAlarm.addListener((a) => {
  if (a.name === 'sync') syncDesktop();
  if (a.name === 'shared') syncShared();
});
