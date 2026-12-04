// The dashboard talks to its host through window.arcPlatform:
//   desktop app  -> set by the Electron preload
//   extension    -> set by extension/platform-extension.js
//   plain browser-> this fallback, which keeps the library in localStorage (handy for testing)
import { normaliseLibrary, emptyLibrary, checkSnippetUrl } from '../core/library.js';

function webPlatform() {
  const KEY = 'arc-snippets-library';
  const listeners = new Set();
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && e.newValue) {
      try {
        const lib = JSON.parse(e.newValue);
        listeners.forEach((l) => l(lib));
      } catch {
        /* ignore */
      }
    }
  });
  return {
    kind: 'web',
    os: /Mac/.test(navigator.platform) ? 'mac' : /Win/.test(navigator.platform) ? 'win' : 'linux',
    version: 'dev',
    async load() {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) return JSON.parse(raw);
      } catch {
        /* ignore */
      }
      const fresh = emptyLibrary(); // save straight away so ids stay stable across reloads
      try {
        localStorage.setItem(KEY, JSON.stringify(fresh));
      } catch {
        /* ignore */
      }
      return fresh;
    },
    async save(lib) {
      try {
        localStorage.setItem(KEY, JSON.stringify(lib));
      } catch {
        throw new Error('This browser has no room left for your snippets.');
      }
    },
    onChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    async readClipboard() {
      try {
        return await navigator.clipboard.readText();
      } catch {
        return '';
      }
    },
    async fetchUrl({ url, method, headers, body }) {
      checkSnippetUrl(normaliseLibrary(await this.load()).settings, url);
      const res = await fetch(url, { method, headers, body: method === 'GET' ? undefined : body });
      return { body: await res.text(), status: res.status };
    },
    async allowHost(host) {
      const lib = normaliseLibrary(await this.load());
      if (!lib.settings.allowedHosts.includes(host)) lib.settings.allowedHosts.push(host);
      await this.save(lib);
      listeners.forEach((l) => l(lib));
    },
    openExternal(url) {
      window.open(url, '_blank', 'noopener');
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
  };
}

export function getPlatform() {
  if (!window.arcPlatform) window.arcPlatform = webPlatform();
  return window.arcPlatform;
}

export async function loadLibrary() {
  const p = getPlatform();
  return normaliseLibrary(await p.load());
}
