// Shared libraries: a library file on OneDrive, SharePoint or a network drive, or a web link, that several
// people subscribe to. Pulls changes in, writes owners' and editors' changes back, and watches the files.
import { app, BrowserWindow, dialog } from 'electron';
import { join } from 'node:path';
import { readFileSync, existsSync, watchFile, unwatchFile, accessSync, constants as fsc } from 'node:fs';
import { applySharedUpdate, sharedPayload, uid, EXPORT_KIND, PRODUCT_NAME } from '../core/library.js';
import { writeFileAtomic } from './storage.js';
import { fetchUrl } from './network.js';

const sharedWritten = new Map(); // subscription id -> what was last written: folders and access
const writtenKey = (data) => JSON.stringify([data.folders, data.access || null]);
const watched = new Set();

// What this module needs from the app: the library, a way to save it, notifications and the dashboard window.
/** @type {{ lib: () => any, setLib: (lib: any) => void, notify: (message: string, kind?: string) => void, dashboard: () => any }} */
let ctx;
export function initSharedLibraries(context) {
  ctx = context;
}

function readSharedFile(path) {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  if (!data || data.kind !== EXPORT_KIND) throw new Error('This is not an Arc Snippets library file');
  return data;
}

function canWrite(path) {
  try {
    accessSync(path, fsc.W_OK);
    return true;
  } catch {
    return false;
  }
}

function pullShared(sub, data) {
  const lib = ctx.lib();
  const changes = applySharedUpdate(lib, sub, data, { writable: canWrite(sub.path) });
  sub.error = '';
  if (changes.length) {
    const at = Date.now();
    lib.notifications = [
      ...changes.map((text) => ({ id: uid('n_'), text: `${sub.name}: ${text}`, at, read: false })),
      ...lib.notifications,
    ].slice(0, 200);
    if (changes.length)
      ctx.notify(`${sub.name}: ${changes.slice(0, 3).join('; ')}${changes.length > 3 ? ` and ${changes.length - 3} more` : ''}`, 'info');
  }
  sharedWritten.set(sub.id, writtenKey(sharedPayload(lib, sub)));
  return changes;
}

function syncFileSub(sub) {
  try {
    pullShared(sub, readSharedFile(sub.path));
  } catch (e) {
    sub.error = existsSync(sub.path) ? e.message : 'File not found. Is the shared drive connected?';
  }
}

async function syncUrlSub(sub) {
  try {
    const r = await fetchUrl({ url: sub.url });
    if (r.status >= 400) throw new Error(`The link answered ${r.status}`);
    const data = JSON.parse(r.body);
    if (data.kind !== EXPORT_KIND) throw new Error('That link is not an Arc Snippets library file');
    pullShared(sub, data);
  } catch (e) {
    sub.error = e.message;
  }
}

export async function syncAllShared() {
  const lib = ctx.lib();
  for (const sub of lib.subscriptions) {
    if (sub.path) syncFileSub(sub);
    else if (sub.url) await syncUrlSub(sub);
  }
  lib.updatedAt = Date.now();
  ctx.setLib(lib);
}

/** Owners and editors: write our copy of shared folders back to the file when it changed. */
export function writeSharedLibraries() {
  const lib = ctx.lib();
  for (const sub of lib.subscriptions) {
    if (!sub.path || sub.role === 'viewer') continue;
    const payload = sharedPayload(lib, sub);
    const key = writtenKey(payload);
    if (sharedWritten.get(sub.id) === key) continue;
    try {
      // take in anyone else's changes first, newest edit wins per snippet
      if (existsSync(sub.path)) applySharedUpdate(lib, sub, readSharedFile(sub.path));
      const merged = sharedPayload(lib, sub);
      writeFileAtomic(sub.path, JSON.stringify(merged, null, 2));
      sharedWritten.set(sub.id, writtenKey(merged));
      sub.lastSync = Date.now();
      sub.error = '';
    } catch (e) {
      sub.error = 'Could not save to the shared file: ' + e.message;
    }
  }
}

export function watchSharedLibraries() {
  const lib = ctx.lib();
  const paths = new Set(lib.subscriptions.filter((s) => s.path).map((s) => s.path));
  for (const p of watched)
    if (!paths.has(p)) {
      unwatchFile(p);
      watched.delete(p);
    }
  for (const p of paths) {
    if (watched.has(p)) continue;
    watched.add(p);
    // polling works on network drives and OneDrive / SharePoint sync folders, where change events are unreliable
    watchFile(p, { interval: 4000 }, (cur, prev) => {
      if (cur.mtimeMs === prev.mtimeMs) return;
      const lib = ctx.lib(); // the library as it is now, not when watching started
      const sub = lib.subscriptions.find((s) => s.path === p);
      if (!sub) return;
      let data;
      try {
        data = readSharedFile(p);
      } catch {
        return;
      }
      if (writtenKey(data) === sharedWritten.get(sub.id)) return; // our own write
      pullShared(sub, data);
      lib.updatedAt = Date.now();
      ctx.setLib(lib);
    });
  }
}

export async function pickSharedLibrary(mode, opts = {}) {
  const lib = ctx.lib();
  const parent = BrowserWindow.getFocusedWindow() || ctx.dashboard();
  if (mode === 'create') {
    const r = await dialog.showSaveDialog(parent, {
      title: 'Save the shared library',
      buttonLabel: 'Save shared library',
      defaultPath: join(app.getPath('documents'), `${(opts.name || 'Team snippets').replace(/[\\/:*?"<>|]/g, '')}.arcsnippets.json`),
      filters: [{ name: 'Arc Snippets library', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return null;
    const access = { others: opts.others === 'edit' ? 'edit' : 'view', editors: [], owner: lib.profile?.name || '', at: Date.now() };
    const sub = { id: uid('sub_'), name: opts.name || 'Team snippets', path: r.filePath, role: 'owner', access, lastSync: Date.now() };
    lib.subscriptions.push(sub);
    for (const f of lib.folders)
      if ((opts.folderIds || []).includes(f.id)) {
        f.subscriptionId = sub.id;
        f.readOnly = false;
      }
    const payload = sharedPayload(lib, sub);
    writeFileAtomic(sub.path, JSON.stringify(payload, null, 2));
    sharedWritten.set(sub.id, writtenKey(payload));
    lib.updatedAt = Date.now();
    ctx.setLib(lib);
    return { name: r.filePath.split(/[\\/]/).pop() };
  }
  const r = await dialog.showOpenDialog(parent, {
    title: 'Connect to a shared library',
    properties: ['openFile'],
    filters: [{ name: 'Arc Snippets library', extensions: ['json'] }],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const path = r.filePaths[0];
  if (lib.subscriptions.some((s) => s.path === path)) return { name: path.split(/[\\/]/).pop() };
  let data;
  try {
    data = readSharedFile(path);
  } catch (e) {
    dialog.showErrorBox(PRODUCT_NAME, e.message);
    return null;
  }
  const sub = {
    id: uid('sub_'),
    name:
      data.name ||
      path
        .split(/[\\/]/)
        .pop()
        .replace(/\.arcsnippets\.json$|\.json$/, ''),
    path,
    role: canWrite(path) ? 'editor' : 'viewer',
    lastSync: 0,
  };
  lib.subscriptions.push(sub);
  pullShared(sub, data);
  lib.updatedAt = Date.now();
  ctx.setLib(lib);
  return { name: sub.name };
}
