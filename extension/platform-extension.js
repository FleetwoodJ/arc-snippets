// window.arcPlatform for extension pages (the dashboard as the options page, and the toolbar popup).
// The library lives in chrome.storage.local; the service worker does desktop sync and shared libraries.
// AI drafting is desktop-only, so there is no aiComplete or setAiKey here.
const ask = (msg) =>
  new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (res) => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      if (res && res.error) return reject(new Error(res.error));
      resolve(res && 'value' in res ? res.value : res);
    });
  });

const os = /Mac/.test(navigator.platform) ? 'mac' : /Win/.test(navigator.platform) ? 'win' : 'linux';

window.arcPlatform = {
  kind: 'extension',
  os,
  version: chrome.runtime.getManifest().version,
  async load() {
    return (await chrome.storage.local.get('library')).library || ask({ type: 'get-library' });
  },
  async save(lib) {
    try {
      await chrome.storage.local.set({ library: lib });
    } catch (e) {
      throw new Error(
        /quota/i.test(e?.message || '') ? 'The browser has no room left for your snippets.' : 'The browser would not store your snippets.',
        { cause: e },
      );
    }
  },
  onChange(cb) {
    const h = (changes, area) => {
      if (area === 'local' && changes.library && changes.library.newValue) cb(changes.library.newValue);
    };
    chrome.storage.onChanged.addListener(h);
    return () => chrome.storage.onChanged.removeListener(h);
  },
  async readClipboard() {
    try {
      return await navigator.clipboard.readText();
    } catch {
      return ask({ type: 'clipboard-read' });
    }
  },
  fetchUrl: (req) => ask({ type: 'fetch', req }),
  allowHost: (host) => ask({ type: 'allow-host', host }),
  openExternal(url) {
    chrome.tabs.create({ url });
  },
  async saveFile(name, text, mime = 'application/json') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  openFile(accept = '.json') {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.onchange = async () => {
        const f = input.files[0];
        resolve(f ? { name: f.name, text: await f.text() } : null);
      };
      input.click();
    });
  },
  syncShared: () => ask({ type: 'sync-shared' }),
  extension: {
    connectDesktop: (token) => ask({ type: 'desktop-connect', token }),
    desktopStatus: () => ask({ type: 'desktop-status' }),
    disconnectDesktop: () => ask({ type: 'desktop-disconnect' }),
  },
};
