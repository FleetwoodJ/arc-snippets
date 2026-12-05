// The snippet library: folders, snippets, settings, usage. Plain JSON so it can be stored anywhere.

export const PRODUCT_NAME = 'Arc Snippets';
export const LIBRARY_VERSION = 1;
export const EXPORT_KIND = 'arc-snippets-folder';

export function uid(prefix = '') {
  const r = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : Math.random().toString(36).slice(2, 18);
  return prefix + r;
}

// Time saved assumes an average typing speed: 200 characters a minute, about 40 words.
export const TYPING_SPEED = 200;

export const DEFAULT_SETTINGS = {
  locale: 'en-GB',
  keyboardLayout: 'uk',
  theme: 'system',
  expansionEnabled: true,
  assistantHotkey: 'CommandOrControl+Shift+/',
  restoreClipboard: true,
  backspaceUndo: true, // Backspace straight after a snippet goes in puts the shortcut back
  excludedApps: [], // desktop: process names where expansion is off
  ignoreBrowsersWhenExtensionConnected: true,
  launchAtLogin: true,
  packs: { randomize: false, gmail: false, linkedin: false, text: false }, // all off until switched on in Settings
  ai: { model: 'claude-haiku-5-5', hasKey: false }, // the key itself is kept outside the library, on each device
  siteBlocklist: [], // extension: hostnames where expansion is off
  allowedHosts: [], // web hosts that {urlload} and {urlsend} may contact, approved by the user
  notifications: 'all', // 'all', 'problems' (only things that went wrong or need you) or 'off'
  checkUpdates: true, // desktop: look for new versions on the public releases page
  backupFolder: '', // desktop: a folder to keep a copy of the library in every day; off until one is chosen
  settingsVersion: 3, // raised when a stored setting needs a one-off change on update
};

/**
 * @typedef {{ id: string, name: string, order?: number, trigger?: string, caseSensitive?: boolean, disabled?: boolean,
 *   created?: number, updated?: number, readOnly?: boolean, subscriptionId?: string, onlyIn?: string[], icon?: string, colour?: string }} Folder
 */
export function emptyLibrary() {
  const now = Date.now();
  const folderId = uid('f_');
  return {
    version: LIBRARY_VERSION,
    updatedAt: now,
    folders: /** @type {Folder[]} */ ([
      { id: folderId, name: 'My snippets', trigger: 'start', caseSensitive: false, disabled: false, order: 0, created: now },
    ]),
    snippets: [],
    settings: structuredClone(DEFAULT_SETTINGS),
    profile: { name: '', email: '', props: {} },
    usage: { daily: {}, perSnippet: {} },
    counters: {},
    lastUsed: {}, // snippet id -> when it was last used; kept when time saved is reset
    subscriptions: [], // shared libraries: { id, url|path, folderIds, role, access, lastSync, etag }
    notifications: [],
    onboarded: false,
  };
}

export function normaliseLibrary(lib) {
  const base = emptyLibrary();
  if (!lib || typeof lib !== 'object') return base;
  const out = { ...base, ...lib };
  out.settings = { ...DEFAULT_SETTINGS, ...(lib.settings || {}) };
  out.settings.packs = { ...DEFAULT_SETTINGS.packs, ...(lib.settings?.packs || {}) };
  out.settings.ai = { ...DEFAULT_SETTINGS.ai, ...(lib.settings?.ai || {}) };
  out.profile = { name: '', email: '', props: {}, ...(lib.profile || {}) };
  out.usage = { daily: {}, perSnippet: {}, ...(lib.usage || {}) };
  out.folders = Array.isArray(lib.folders) && lib.folders.length ? lib.folders : base.folders;
  out.snippets = Array.isArray(lib.snippets) ? lib.snippets.map((s) => ({ history: [], comments: [], rich: false, ...s })) : base.snippets;
  out.subscriptions = Array.isArray(lib.subscriptions) ? lib.subscriptions : [];
  out.notifications = Array.isArray(lib.notifications) ? lib.notifications : [];
  out.counters = lib.counters || {};
  out.lastUsed = lib.lastUsed && typeof lib.lastUsed === 'object' ? lib.lastUsed : {};
  out.settings.allowedHosts = Array.isArray(out.settings.allowedHosts)
    ? out.settings.allowedHosts.filter((h) => typeof h === 'string')
    : [];
  delete out.settings.ai.apiKey;
  if (!['all', 'problems', 'off'].includes(out.settings.notifications)) out.settings.notifications = 'all';
  if (lib.settings?.notifyOnSharedChanges === false && !lib.settings?.notifications) out.settings.notifications = 'problems';
  delete out.settings.notifyOnSharedChanges;
  // Time saved no longer asks for a typing speed or works out a money value.
  delete out.settings.typingSpeed;
  delete out.settings.hourlyRate;
  delete out.settings.currency;
  if (!['system', 'light', 'dark'].includes(out.settings.theme)) out.settings.theme = 'system';
  // 1.2.7: follow the computer's light or dark setting again, once, for libraries saved before it.
  if (!(lib.settings?.settingsVersion >= 2)) out.settings.theme = 'system';
  // 1.3.6: AI drafting recommends Haiku, which uses far less of a person's Anthropic usage. Opus was the
  // default before, so it moves to Haiku once; anyone who wants Opus can choose it again.
  if (!(lib.settings?.settingsVersion >= 3) && out.settings.ai.model === 'claude-opus-5-5') out.settings.ai.model = 'claude-haiku-5-5';
  out.settings.settingsVersion = DEFAULT_SETTINGS.settingsVersion;
  delete out.settings.insertMethod;
  delete out.settings.showTrayIcon;
  return out;
}

/* ---------- web hosts that snippets may contact ---------- */
// Snippets can come from shared libraries and imported files, so a snippet may only load from or send to
// a web host after the user has approved that host once.
export const HOST_NOT_ALLOWED = 'HOST_NOT_ALLOWED:';

export function hostOf(url) {
  try {
    const u = new URL(String(url));
    return /^https?:$/.test(u.protocol) ? u.host.toLowerCase() : '';
  } catch {
    return '';
  }
}

export const hostAllowed = (settings, url) => {
  const host = hostOf(url);
  return !!host && (settings?.allowedHosts || []).includes(host);
};

/** Throws a recognisable error when a snippet may not contact this address. */
export function checkSnippetUrl(settings, url) {
  if (!/^https?:\/\//i.test(String(url))) throw new Error('Only http and https addresses can be loaded');
  if (!hostAllowed(settings, url)) throw new Error(HOST_NOT_ALLOWED + hostOf(url));
}

/** Hosts a rendered snippet wants to contact that the user has not approved yet. */
export function unapprovedHosts(result, settings) {
  const hosts = new Set();
  for (const s of result?.segments || []) {
    if (s.t === 'action' && s.action === 'urlsend' && hostOf(s.url) && !hostAllowed(settings, s.url)) hosts.add(hostOf(s.url));
    if (s.t === 'error' && String(s.msg).includes(HOST_NOT_ALLOWED))
      hosts.add(String(s.msg).split(HOST_NOT_ALLOWED)[1].trim().split(/\s/)[0]);
  }
  return [...hosts].filter(Boolean);
}

/** Settings that stay on one device and are never synced between the desktop app and the extension. */
export function withoutDeviceSecrets(lib) {
  const { ai, ...settings } = lib.settings || {};
  return { ...lib, settings: { ...settings, ai: { model: ai?.model || DEFAULT_SETTINGS.ai.model } } };
}

const HISTORY_LIMIT = 50;

/**
 * @param {any} lib
 * @param {any} snippet
 * @param {{ author?: string }} [options]
 */
export function saveSnippet(lib, snippet, { author } = {}) {
  const now = Date.now();
  const idx = lib.snippets.findIndex((s) => s.id === snippet.id);
  if (idx < 0) {
    lib.snippets.push({ history: [], comments: [], created: now, ...snippet, updated: now });
  } else {
    const prev = lib.snippets[idx];
    const changed =
      prev.content !== snippet.content || prev.name !== snippet.name || prev.shortcut !== snippet.shortcut || prev.rich !== snippet.rich;
    const history = prev.history ? prev.history.slice() : [];
    if (changed && (!history.length || now - (history[0].at || 0) > 60_000 || history[0].content !== prev.content)) {
      history.unshift({
        at: prev.updated || now,
        name: prev.name,
        shortcut: prev.shortcut,
        content: prev.content,
        rich: prev.rich,
        author: prev.author || '',
      });
    }
    lib.snippets[idx] = {
      ...prev,
      ...snippet,
      history: history.slice(0, HISTORY_LIMIT),
      updated: changed ? now : prev.updated,
      author: changed ? author || prev.author || '' : prev.author,
    };
  }
  lib.updatedAt = now;
  return lib;
}

export function recordUsage(lib, snippet, chars) {
  const day = new Date().toISOString().slice(0, 10);
  const d = lib.usage.daily[day] || { count: 0, chars: 0 };
  d.count++;
  d.chars += chars;
  lib.usage.daily[day] = d;
  const p = lib.usage.perSnippet[snippet.id] || { count: 0, chars: 0 };
  p.count++;
  p.chars += chars;
  p.last = Date.now();
  lib.usage.perSnippet[snippet.id] = p;
  // kept apart from the figures, so resetting time saved does not make every snippet look unused
  lib.lastUsed = { ...(lib.lastUsed || {}), [snippet.id]: p.last };
  // keep a year of daily rows
  const keys = Object.keys(lib.usage.daily).sort();
  while (keys.length > 400) delete lib.usage.daily[keys.shift()];
  // counters used by {counter}
  const m = /\{counter:[^}]*name=([^;}]+)/.exec(snippet.content || '');
  if (m) {
    const name = m[1].trim();
    const start = Number((/start=(\d+)/.exec(snippet.content) || [])[1] || 1);
    lib.counters[name] = lib.counters[name] !== undefined ? lib.counters[name] + 1 : start;
  }
  return lib;
}

/**
 * A new snippet from text selected in another app or a web page. It goes in the first folder of your own
 * (not a shared, read-only one), named after its first line, with no shortcut yet.
 * @param {any} lib
 * @param {{ text: string, html?: string | null }} selection html already cleaned
 */
export function snippetFromSelection(lib, { text, html }) {
  const plain = String(text || '').replace(/\r\n?/g, '\n');
  if (!plain.trim()) return null;
  let folder = [...lib.folders].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).find((f) => !f.readOnly && !f.subscriptionId);
  if (!folder) {
    folder = {
      id: uid('f_'),
      name: 'My snippets',
      trigger: 'start',
      caseSensitive: false,
      disabled: false,
      order: lib.folders.length,
      created: Date.now(),
    };
    lib.folders.push(folder);
  }
  const first = plain.trim().split('\n')[0].replace(/\s+/g, ' ');
  const name = first.length > 40 ? first.slice(0, 40).replace(/\s+\S*$/, '') + '…' : first;
  const snippet = { id: uid('s_'), folderId: folder.id, name: name || 'New snippet', shortcut: '', content: html || plain, rich: !!html };
  saveSnippet(lib, snippet);
  return snippet;
}

/** Takes one use back off the figures, when Backspace undoes a snippet straight after it went in. */
export function unrecordUsage(lib, snippet, chars) {
  const day = new Date().toISOString().slice(0, 10);
  for (const row of [lib.usage.daily[day], lib.usage.perSnippet[snippet.id]]) {
    if (!row) continue;
    row.count = Math.max(0, row.count - 1);
    row.chars = Math.max(0, row.chars - chars);
  }
  return lib;
}

/** When a snippet was last used: kept across resets of time saved, with older libraries' usage as a fallback. */
export function lastUsedAt(lib, id) {
  return lib.lastUsed?.[id] || lib.usage?.perSnippet?.[id]?.last || 0;
}

/**
 * Snippets not used for a while (90 days by default), oldest first, so they can be tidied away. Snippets
 * made recently and those in shared, read-only folders are left out.
 */
export function unusedSnippets(lib, days = 90, now = Date.now()) {
  const cutoff = now - days * 864e5;
  const ro = new Set(lib.folders.filter((f) => f.readOnly).map((f) => f.id));
  return (
    lib.snippets
      .filter((s) => !ro.has(s.folderId) && (s.created || 0) < cutoff)
      .map((s) => ({ snippet: s, last: lastUsedAt(lib, s.id) }))
      .filter((x) => x.last < cutoff)
      // used at a time not recorded (figures from before dates were kept, or a recent reset): not known to be unused
      .filter((x) => x.last || (!(lib.usage?.perSnippet?.[x.snippet.id]?.count > 0) && !((lib.usage?.resetAt || 0) > cutoff)))
      .sort((a, b) => a.last - b.last || (a.snippet.created || 0) - (b.snippet.created || 0))
  );
}

export function usageSummary(lib, days = 30) {
  let count = 0,
    chars = 0;
  for (const d of Object.values(lib.usage.daily)) {
    count += d.count;
    chars += d.chars;
  }
  const minutes = chars / TYPING_SPEED;
  const hours = minutes / 60;
  const series = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    series.push({ date: key, ...(lib.usage.daily[key] || { count: 0, chars: 0 }) });
  }
  const top = Object.entries(lib.usage.perSnippet)
    .map(([id, u]) => ({ snippet: lib.snippets.find((x) => x.id === id), ...u }))
    .filter((x) => x.snippet)
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
  return { count, chars, hours, series, top };
}

// ---- export / import of folders ----
export function exportFolders(lib, folderIds) {
  const folders = lib.folders.filter((f) => folderIds.includes(f.id));
  return {
    kind: EXPORT_KIND,
    version: LIBRARY_VERSION,
    exportedAt: new Date().toISOString(),
    folders: folders.map((f) => ({ ...f, snippets: lib.snippets.filter((s) => s.folderId === f.id).map(({ history, ...s }) => s) })),
  };
}

/**
 * Reads the snippet files we can import into one shape: { folders: [{ name, snippets: [{ name, shortcut, content, rich }] }] }.
 * Accepts Arc Snippets exports, the common folders-of-snippets JSON format where each snippet has
 * type "text" or "html" with text and html fields, a { snippets: [...] } object, or a bare array of snippets.
 */
export function readImportFile(data) {
  if (data && data.kind === EXPORT_KIND && Array.isArray(data.folders)) return data;
  const snippet = (s) => {
    if (!s || typeof s !== 'object') return null;
    const html = s.type === 'html' || (s.rich && typeof s.content === 'string');
    const content = s.type === 'html' ? s.html : s.type === 'text' ? s.text : (s.content ?? s.text ?? '');
    if (typeof content !== 'string') return null;
    return { name: String(s.name || '').slice(0, 200), shortcut: String(s.shortcut || '').slice(0, 80), content, rich: !!html };
  };
  const folder = (f, fallback) => ({
    name: String(f?.name || fallback).slice(0, 200),
    snippets: (Array.isArray(f?.snippets) ? f.snippets : []).map(snippet).filter(Boolean),
  });
  if (data && Array.isArray(data.folders)) return { folders: data.folders.map((f) => folder(f, 'Imported snippets')) };
  if (data && Array.isArray(data.snippets)) return { folders: [folder(data, 'Imported snippets')] };
  if (Array.isArray(data)) return { folders: [folder({ snippets: data }, 'Imported snippets')] };
  throw new Error('This file has no snippets we can read. Import accepts Arc Snippets exports and JSON files with folders of snippets.');
}

export function importFolders(lib, data, { asNew = true, subscriptionId = null, readOnly = false, cleanHtml = null } = {}) {
  data = readImportFile(data);
  if (cleanHtml)
    data = {
      ...data,
      folders: data.folders.map((f) => ({
        ...f,
        snippets: (f.snippets || []).map((s) => (s.rich ? { ...s, content: cleanHtml(s.content) } : s)),
      })),
    };
  const created = [];
  for (const f of data.folders) {
    const folderId = asNew ? uid('f_') : f.id;
    const existing = lib.folders.find((x) => x.id === folderId);
    const folder = {
      trigger: 'start',
      caseSensitive: false,
      disabled: false,
      ...f,
      id: folderId,
      subscriptionId,
      readOnly,
      order: lib.folders.length,
    };
    delete folder.snippets;
    if (existing) Object.assign(existing, folder);
    else lib.folders.push(folder);
    for (const s of f.snippets || []) {
      const snip = {
        history: [],
        comments: [],
        rich: false,
        ...s,
        id: asNew ? uid('s_') : s.id,
        folderId,
        created: s.created || Date.now(),
        updated: s.updated || Date.now(),
      };
      const i = lib.snippets.findIndex((x) => x.id === snip.id);
      if (i >= 0) lib.snippets[i] = { ...lib.snippets[i], ...snip, history: lib.snippets[i].history };
      else lib.snippets.push(snip);
    }
    created.push(folderId);
  }
  lib.updatedAt = Date.now();
  return created;
}

const sameName = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Who may change a shared library, as its owner set it. Saved in the shared file.
 * others: what everyone who connects may do. editors: names that may edit even when others only view,
 * as each person entered their name in Settings, Profile. owner: the owner's name. at: when it was set.
 * @typedef {{ others: 'view' | 'edit', editors?: string[], owner?: string, at?: number }} SharedAccess
 */

/**
 * The role a person has in a shared library with this access.
 * @param {SharedAccess} access
 * @param {string} [name] the person's own name from their Profile
 * @param {boolean} [writable] false when the person cannot write to the file itself
 * @returns {'owner' | 'editor' | 'viewer'}
 */
export function accessRole(access, name, writable = true) {
  // Names are typed by each person, so they only count for someone who can write to the file anyway:
  // the folder's own permissions are the real lock.
  if (!writable) return 'viewer';
  if (sameName(access.owner, name)) return 'owner';
  if (access.others === 'edit' || (access.editors || []).some((e) => sameName(e, name))) return 'editor';
  return 'viewer';
}

const ROLE_CHANGED = {
  owner: 'You are an owner of this library',
  editor: 'You can now edit these snippets',
  viewer: 'You can now view these snippets but not change them',
};

// Apply a shared library (subscription) update. Returns a list of change descriptions.
// A shared library only ever changes its own folders and the snippets in them: a folder or snippet id
// that already belongs to the person, or to another shared library, is left alone.
// The person's role follows the access the owner saved in the file. Web links are always view only.
export function applySharedUpdate(lib, sub, data, { writable = true } = {}) {
  const changes = [];
  if (data.access && (data.access.at || 0) > (sub.access?.at || 0)) sub.access = data.access;
  let role = sub.role;
  if (sub.url) role = 'viewer';
  // The owner's choice stands on the owner's computer, unless the file can no longer be written to there.
  else if (sub.access && (sub.role !== 'owner' || !writable)) role = accessRole(sub.access, lib.profile?.name, writable);
  if (role !== sub.role) {
    if (sub.lastSync) changes.push(ROLE_CHANGED[role]);
    sub.role = role;
  }
  const incoming = data.folders || [];
  const keepIds = new Set();
  const ownedBySub = (folderId) => lib.folders.some((x) => x.id === folderId && x.subscriptionId === sub.id);
  for (const f of incoming) {
    let folder = lib.folders.find((x) => x.id === f.id);
    // Not reported as a change: it would come back on every sync.
    if (folder && folder.subscriptionId !== sub.id) continue;
    keepIds.add(f.id);
    if (!folder) {
      folder = {
        trigger: 'start',
        caseSensitive: false,
        disabled: false,
        ...f,
        subscriptionId: sub.id,
        readOnly: sub.role === 'viewer',
        order: lib.folders.length,
      };
      delete folder.snippets;
      lib.folders.push(folder);
      changes.push(`New shared folder "${f.name}"`);
    } else {
      const { snippets, ...rest } = f;
      Object.assign(folder, rest, { subscriptionId: sub.id, readOnly: sub.role === 'viewer' });
    }
    const incomingSnips = new Map((f.snippets || []).map((s) => [s.id, s]));
    for (const s of f.snippets || []) {
      const i = lib.snippets.findIndex((x) => x.id === s.id);
      if (i < 0) {
        lib.snippets.push({ history: [], comments: [], rich: false, ...s, folderId: f.id });
        changes.push(`Added "${s.name}"`);
      } else {
        const cur = lib.snippets[i];
        if (!ownedBySub(cur.folderId)) continue; // someone else's snippet with the same id
        if ((s.updated || 0) > (cur.updated || 0) && (cur.content !== s.content || cur.name !== s.name || cur.shortcut !== s.shortcut)) {
          const history = [
            { at: cur.updated, name: cur.name, shortcut: cur.shortcut, content: cur.content, rich: cur.rich, author: cur.author || '' },
            ...(cur.history || []),
          ].slice(0, HISTORY_LIMIT);
          lib.snippets[i] = { ...cur, ...s, folderId: f.id, history };
          changes.push(`Updated "${s.name}"${s.author ? ` (by ${s.author})` : ''}`);
        } else if ((s.comments || []).length > (cur.comments || []).length) {
          lib.snippets[i] = { ...cur, comments: s.comments };
          changes.push(`New comment on "${s.name}"`);
        }
      }
    }
    for (const s of lib.snippets.filter((x) => x.folderId === f.id && !incomingSnips.has(x.id))) {
      if ((s.updated || 0) <= (sub.lastSync || 0)) {
        lib.snippets = lib.snippets.filter((x) => x !== s);
        changes.push(`Removed "${s.name}"`);
      }
    }
  }
  for (const folder of lib.folders.filter((x) => x.subscriptionId === sub.id && !keepIds.has(x.id))) {
    lib.folders = lib.folders.filter((x) => x !== folder);
    lib.snippets = lib.snippets.filter((x) => x.folderId !== folder.id);
    changes.push(`Folder "${folder.name}" is no longer shared with you`);
  }
  sub.lastSync = Date.now();
  if (changes.length) lib.updatedAt = Date.now();
  return changes;
}

// Data for writing a shared library back (editors and owners).
export function sharedPayload(lib, sub) {
  const ids = lib.folders.filter((f) => f.subscriptionId === sub.id).map((f) => f.id);
  const data = exportFolders(lib, ids);
  data.name = sub.name || 'Shared library';
  if (sub.access) data.access = sub.access;
  data.updatedAt = Date.now();
  return data;
}

// Clears the time saved figures. resetAt makes the reset win when the desktop app and the extension sync.
export function resetUsage(lib, at = Date.now()) {
  lib.usage = { daily: {}, perSnippet: {}, resetAt: at };
}

// Merge two copies of a library (desktop app and browser extension). Newest wins per snippet and folder.
export function mergeLibraries(a, b) {
  const pick = (x, y) => ((y?.updated || y?.created || 0) > (x?.updated || x?.created || 0) ? y : x);
  const out = { ...(a.updatedAt >= b.updatedAt ? a : b) };
  const folders = new Map(a.folders.map((f) => [f.id, f]));
  for (const f of b.folders) folders.set(f.id, folders.has(f.id) ? pick(folders.get(f.id), f) : f);
  const snippets = new Map(a.snippets.map((s) => [s.id, s]));
  for (const s of b.snippets) snippets.set(s.id, snippets.has(s.id) ? pick(snippets.get(s.id), s) : s);
  const deleted = new Set([...(a.deleted || []), ...(b.deleted || [])]);
  out.deleted = [...deleted].slice(-2000);
  out.folders = [...folders.values()].filter((f) => !deleted.has(f.id));
  out.snippets = [...snippets.values()].filter((s) => !deleted.has(s.id) && folders.has(s.folderId) && !deleted.has(s.folderId));
  // Usage: the larger count of each day. A reset (resetAt) on either side wins: figures from a copy that
  // has not seen the newest reset are left out, so a reset in one app is not undone by the other.
  const resetAt = Math.max(a.usage.resetAt || 0, b.usage.resetAt || 0);
  const fresh = (u) => ((u.resetAt || 0) === resetAt ? u : { daily: {}, perSnippet: {} });
  const ua = fresh(a.usage);
  const ub = fresh(b.usage);
  const daily = { ...ua.daily };
  for (const [k, v] of Object.entries(ub.daily)) daily[k] = !daily[k] || v.count > daily[k].count ? v : daily[k];
  const per = { ...ua.perSnippet };
  for (const [k, v] of Object.entries(ub.perSnippet)) per[k] = !per[k] || v.count > per[k].count ? v : per[k];
  out.usage = { daily, perSnippet: per, ...(resetAt ? { resetAt } : {}) };
  out.lastUsed = { ...(a.lastUsed || {}) };
  for (const [k, v] of Object.entries(b.lastUsed || {})) if (!(out.lastUsed[k] >= v)) out.lastUsed[k] = v;
  out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0);
  return out;
}

/**
 * Moves snippets to another folder. Returns where each one was, for Undo. Read-only folders are
 * left alone on both sides. `updated` changes so the move wins when libraries are merged.
 */
export function moveSnippets(lib, ids, folderId) {
  const ro = new Set(lib.folders.filter((f) => f.readOnly).map((f) => f.id));
  if (ro.has(folderId) || !lib.folders.some((f) => f.id === folderId)) return {};
  const now = Date.now();
  const was = {};
  const want = new Set(ids);
  lib.snippets = lib.snippets.map((s) => {
    if (!want.has(s.id) || s.folderId === folderId || ro.has(s.folderId)) return s;
    was[s.id] = s.folderId;
    return { ...s, folderId, updated: now };
  });
  if (Object.keys(was).length) lib.updatedAt = now;
  return was;
}

/** Puts back what moveSnippets returned. */
export function unmoveSnippets(lib, was) {
  const now = Date.now();
  lib.snippets = lib.snippets.map((s) =>
    was[s.id] && lib.folders.some((f) => f.id === was[s.id]) ? { ...s, folderId: was[s.id], updated: now } : s,
  );
  lib.updatedAt = now;
}

/** Moves a folder to `index` in the folder order (0 is the top). */
export function moveFolder(lib, id, index) {
  const list = [...lib.folders].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const from = list.findIndex((f) => f.id === id);
  if (from < 0) return;
  const [f] = list.splice(from, 1);
  list.splice(Math.max(0, Math.min(index, list.length)), 0, f);
  const now = Date.now();
  const order = new Map(list.map((x, i) => [x.id, i]));
  lib.folders = lib.folders.map((x) => (x.order === order.get(x.id) ? x : { ...x, order: order.get(x.id), updated: now }));
  lib.updatedAt = now;
}

export function deleteSnippet(lib, id) {
  lib.snippets = lib.snippets.filter((s) => s.id !== id);
  lib.deleted = [...(lib.deleted || []), id].slice(-2000);
  lib.updatedAt = Date.now();
}

/**
 * Puts back deleted snippets, and the folder they were in, for Undo. They get new ids, because the
 * deletion may already have reached the desktop app, the extension or a shared library, and those
 * would delete the old ids again. Usage counts move to the new ids. Returns { oldId: newId }.
 */
export function restoreDeleted(lib, { folder = null, snippets = [] }) {
  const ids = {};
  const now = Date.now();
  let folderId = null;
  if (folder) {
    folderId = uid('f_');
    ids[folder.id] = folderId;
    lib.folders.push({ ...folder, id: folderId, updated: now });
  }
  for (const s of snippets) {
    const id = uid('s_');
    ids[s.id] = id;
    const home = folderId || (lib.folders.some((f) => f.id === s.folderId) ? s.folderId : lib.folders.find((f) => !f.readOnly)?.id);
    lib.snippets.push({ ...s, id, folderId: home, updated: now });
    const used = lib.usage?.perSnippet?.[s.id];
    if (used) {
      lib.usage.perSnippet[id] = used;
      delete lib.usage.perSnippet[s.id];
    }
  }
  lib.updatedAt = now;
  return ids;
}

/** Whether a system notification may show. kind is 'problem' (something went wrong or needs you) or 'info'. */
export function notifyAllowed(settings, kind) {
  const level = settings?.notifications || 'all';
  return kind === 'problem' ? level !== 'off' : level === 'all';
}

export function deleteFolder(lib, id) {
  const ids = lib.snippets.filter((s) => s.folderId === id).map((s) => s.id);
  lib.snippets = lib.snippets.filter((s) => s.folderId !== id);
  lib.folders = lib.folders.filter((f) => f.id !== id);
  lib.deleted = [...(lib.deleted || []), id, ...ids].slice(-2000);
  lib.updatedAt = Date.now();
}
