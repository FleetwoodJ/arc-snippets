// Bridge between the dashboard / popup pages and the main process. Pages get window.arcPlatform
// (the same interface the extension and the web preview provide) and, in the popup, window.arcPopup.
const { contextBridge, ipcRenderer } = require('electron');

const versionArg = process.argv.find((a) => a.startsWith('--arc-version='));
const os = process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'win' : 'linux';

const listen = (channel, cb) => {
  const h = (e, ...args) => cb(...args);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('arcPlatform', {
  kind: 'desktop',
  os,
  version: versionArg ? versionArg.split('=')[1] : '',
  load: () => ipcRenderer.invoke('lib:load'),
  save: (lib) => ipcRenderer.invoke('lib:save', lib),
  onChange: (cb) => listen('lib:changed', cb),
  // Why saving is failing ('' when it works), now and whenever that changes.
  onSaveStatus: (cb) => {
    ipcRenderer.invoke('lib:save-status').then(cb, () => {});
    return listen('lib:save-status', cb);
  },
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  fetchUrl: (req) => ipcRenderer.invoke('net:fetch', req),
  aiComplete: ({ system, prompt }) => ipcRenderer.invoke('ai:complete', { system, prompt }),
  allowHost: (host) => ipcRenderer.invoke('hosts:allow', host),
  setAiKey: (key) => ipcRenderer.invoke('ai:setKey', key),
  openExternal: (url) => ipcRenderer.invoke('shell:open', url),
  saveFile: (name, text) => ipcRenderer.invoke('file:save', { name, text }),
  openFile: (accept) => ipcRenderer.invoke('file:open', accept),
  syncShared: () => ipcRenderer.invoke('shared:sync'),
  diagnostics: () => ipcRenderer.invoke('app:diagnostics'),
  desktop: {
    status: () => ipcRenderer.invoke('desktop:status'),
    requestAccessibility: () => ipcRenderer.invoke('desktop:requestAccessibility'),
    pickSharedLibrary: (mode, opts) => ipcRenderer.invoke('desktop:pickShared', mode, opts),
    expanders: () => ipcRenderer.invoke('desktop:expanders'),
    backup: {
      status: () => ipcRenderer.invoke('backup:status'),
      choose: () => ipcRenderer.invoke('backup:choose'),
      off: () => ipcRenderer.invoke('backup:off'),
      onChange: (cb) => listen('backup:changed', cb),
    },
    pairing: () => ipcRenderer.invoke('desktop:pairing'),
    resetPairing: () => ipcRenderer.invoke('desktop:resetPairing'),
  },
  updates: {
    status: () => ipcRenderer.invoke('updates:status'),
    check: () => ipcRenderer.invoke('updates:check'),
    install: () => ipcRenderer.invoke('updates:install'),
    openPage: () => ipcRenderer.invoke('updates:page'),
    onChange: (cb) => listen('updates:changed', cb),
  },
});

contextBridge.exposeInMainWorld('arcPopup', {
  onShow: (cb) => listen('popup:show', cb),
  insert: (steps, meta) => ipcRenderer.invoke('popup:insert', steps, meta),
  cancel: () => ipcRenderer.invoke('popup:cancel'),
  openDashboard: (route) => ipcRenderer.invoke('popup:dashboard', route),
  saveSelection: () => ipcRenderer.invoke('popup:save-selection'),
  notify: (msg) => ipcRenderer.invoke('popup:notify', msg),
  resize: (height) => ipcRenderer.invoke('popup:resize', height),
});
