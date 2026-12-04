// Shortcut matching for typed text.
// Folder trigger modes (as in the dashboard):
//   'start'    Started by a word break (default). The character before the shortcut must not be a letter or digit.
//   'both'     Started and ended by a word break. Fires when a non-word character is typed after the shortcut.
//   'anywhere' Fires anywhere, even inside a word.

const WORD = /[\p{L}\p{N}_]/u;

export function buildIndex(library) {
  const folders = new Map((library.folders || []).map((f) => [f.id, f]));
  const entries = [];
  for (const s of library.snippets || []) {
    if (!s.shortcut || s.disabled) continue;
    const f = folders.get(s.folderId);
    if (f && f.disabled) continue;
    entries.push({
      snippet: s,
      folder: f,
      shortcut: s.shortcut,
      lower: s.shortcut.toLowerCase(),
      mode: (f && f.trigger) || 'start',
      caseSensitive: !!(f && f.caseSensitive),
    });
  }
  // longest first so "/sig2" beats "/sig"
  entries.sort((a, b) => b.shortcut.length - a.shortcut.length);
  return entries;
}

// Friendly app names and the programs they run as, for folders limited to some apps.
const APP_NAMES = {
  outlook: ['outlook', 'olk', 'com.microsoft.outlook'],
  teams: ['teams', 'ms-teams', 'msteams', 'com.microsoft.teams2'],
  word: ['winword', 'microsoft word', 'com.microsoft.word'],
  excel: ['excel', 'microsoft excel', 'com.microsoft.excel'],
  edge: ['msedge', 'microsoft edge', 'com.microsoft.edgemac'],
  chrome: ['chrome', 'google chrome', 'com.google.chrome'],
};
const BROWSER_WORDS = /^(edge|msedge|microsoft edge|chrome|google chrome|browser|browsers)$/i;
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .trim()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\.(exe|app)$/, '');
/** An entry with a dot in it is a website (autotask.net); anything else is an app (Outlook). */
export const isWebsiteEntry = (x) => /\./.test(norm(x)) && !/\.(exe|app)$/i.test(String(x).trim());

/**
 * Whether a folder's shortcuts work here. A folder with no list works everywhere.
 * where.app: the app in front ({ name, id }), in the desktop app; where.host: the web page's host, in the
 * extension; where.browser: the app in front is a web browser (the desktop app cannot see which website).
 * @param {{ onlyIn?: string[] } | undefined} folder
 * @param {{ app?: { name?: string, id?: string } | null, host?: string, browser?: boolean }} where
 */
export function folderAllowedHere(folder, where) {
  const list = (folder?.onlyIn || []).map((x) => String(x).trim()).filter(Boolean);
  if (!list.length) return true;
  const host = norm(where.host);
  const names = where.app ? [norm(where.app.name), norm(where.app.id)].filter(Boolean) : [];
  return list.some((entry) => {
    const e = norm(entry);
    if (isWebsiteEntry(entry)) {
      if (host) return host === e || host.endsWith('.' + e);
      return !!where.browser; // the desktop app in a browser: the website cannot be told, so it counts
    }
    if (host || where.browser) if (BROWSER_WORDS.test(e)) return true;
    const aliases = APP_NAMES[e] || [e];
    return names.some((n) => aliases.some((a) => n === a || (a.length >= 5 && n.includes(a))));
  });
}

// text is everything typed before the caret (only the tail matters).
// Returns { snippet, folder, trigger, deleteCount, delimiter } or null.
// allowed: optional filter, for folders that only work in some apps or websites.
/** @param {any[]} index @param {string} text @param {(entry: any) => boolean} [allowed] */
export function matchShortcut(index, text, allowed) {
  if (!text) return null;
  const last = text[text.length - 1];
  const lowerText = text.toLowerCase();
  for (const e of index) {
    if (allowed && !allowed(e)) continue;
    if (e.mode === 'both') {
      // need a delimiter after the shortcut
      if (WORD.test(last)) continue;
      const body = text.slice(0, -1);
      if (!matchesEnd(body, lowerText.slice(0, -1), e)) continue;
      const before = body[body.length - e.shortcut.length - 1];
      if (before !== undefined && WORD.test(before) && WORD.test(e.shortcut[0])) continue;
      return {
        snippet: e.snippet,
        folder: e.folder,
        trigger: body.slice(-e.shortcut.length),
        deleteCount: e.shortcut.length + 1,
        delimiter: last,
      };
    }
    if (!matchesEnd(text, lowerText, e)) continue;
    if (e.mode === 'start') {
      const before = text[text.length - e.shortcut.length - 1];
      if (before !== undefined && WORD.test(before) && WORD.test(e.shortcut[0])) continue;
    }
    return { snippet: e.snippet, folder: e.folder, trigger: text.slice(-e.shortcut.length), deleteCount: e.shortcut.length, delimiter: '' };
  }
  return null;
}

function matchesEnd(text, lowerText, e) {
  if (text.length < e.shortcut.length) return false;
  return e.caseSensitive ? text.endsWith(e.shortcut) : lowerText.endsWith(e.lower);
}

// Conflicts: identical shortcuts, or one shortcut that is a prefix of another in the same trigger mode
export function findConflicts(library) {
  const folders = new Map((library.folders || []).map((f) => [f.id, f]));
  const mode = (s) => folders.get(s.folderId)?.trigger || 'start';
  // Sorted by lower-case shortcut, everything that starts with a shortcut sits right after it, so each
  // shortcut is compared with its neighbours only. Order inside each list follows the library order.
  const list = (library.snippets || [])
    .map((s, i) => ({ s, i, low: s.shortcut ? s.shortcut.toLowerCase() : '' }))
    .filter((x) => x.low)
    .sort((x, y) => (x.low < y.low ? -1 : x.low > y.low ? 1 : x.i - y.i));
  const found = new Map();
  const add = (a, b) => {
    if (!found.has(a.s.id)) found.set(a.s.id, []);
    found.get(a.s.id).push(b);
  };
  for (let x = 0; x < list.length; x++) {
    const a = list[x];
    for (let y = x + 1; y < list.length && list[y].low.startsWith(a.low); y++) {
      const b = list[y];
      if (a.low === b.low) {
        add(a, b);
        add(b, a);
      } else if (mode(a.s) !== 'both' && mode(b.s) !== 'both') add(a, b);
    }
  }
  const out = new Map();
  for (const [id, hits] of found)
    out.set(
      id,
      hits.sort((p, q) => p.i - q.i).map((h) => h.s),
    );
  return out;
}

/** A shortcut close to `wanted` that clashes with no other snippet, or '' if none of the few tried is free. */
/** Whether a shortcut can be used by this snippet without clashing with another one. */
export function shortcutFree(library, snippet, candidate) {
  const folders = new Map((library.folders || []).map((f) => [f.id, f]));
  const mode = (s) => folders.get(s.folderId)?.trigger || 'start';
  const lc = String(candidate || '').toLowerCase();
  if (!lc) return false;
  return (library.snippets || []).every((s) => {
    if (s.id === snippet.id || !s.shortcut) return true;
    const ls = s.shortcut.toLowerCase();
    if (ls === lc) return false;
    if (mode(s) === 'both' || mode(snippet) === 'both') return true;
    return !ls.startsWith(lc) && !lc.startsWith(ls);
  });
}

export function freeShortcut(library, snippet, wanted = snippet.shortcut) {
  const free = (c) => shortcutFree(library, snippet, c);
  const base = String(wanted || '');
  if (!base) return '';
  const tries = [];
  for (let d = 2; d <= 9; d++) tries.push(base + d);
  if (base.length > 2) for (let d = 2; d <= 9; d++) tries.push(base.slice(0, -1) + d);
  return tries.find(free) || '';
}

/**
 * Up to three shortcuts made from a snippet's name, none of which clashes with another snippet:
 * "Ticket update" gives /tu, /tick and /ticket. Uses the prefix of the other shortcuts, "/" if none.
 */
export function suggestShortcuts(library, snippet, name = snippet.name) {
  const words = String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (!words.length) return [];
  const counts = {};
  for (const s of library.snippets || []) {
    const m = /^[^a-z0-9]+/i.exec(s.shortcut || '');
    if (m) counts[m[0]] = (counts[m[0]] || 0) + 1;
  }
  const prefix = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || '/';
  const ideas = [];
  if (words.length > 1)
    ideas.push(
      words
        .slice(0, 4)
        .map((w) => w[0])
        .join(''),
    );
  ideas.push(words[0].slice(0, 4), words[0].slice(0, 8), words.slice(0, 2).join('').slice(0, 8));
  const out = [];
  for (const idea of ideas) {
    if (idea.length < 2) continue;
    let c = prefix + idea;
    if (!shortcutFree(library, snippet, c)) c = freeShortcut(library, snippet, c);
    if (c && !out.includes(c)) out.push(c);
    if (out.length === 3) break;
  }
  return out;
}

// Snippet search for the assistant palette.
export function searchSnippets(library, query, limit = 50) {
  const q = query.trim().toLowerCase();
  const folders = new Map((library.folders || []).map((f) => [f.id, f]));
  const usage = library.usage?.perSnippet || {};
  const scored = [];
  for (const s of library.snippets || []) {
    if (s.disabled) continue;
    const name = (s.name || '').toLowerCase();
    const sc = (s.shortcut || '').toLowerCase();
    const body = (s.content || '').toLowerCase().replace(/<[^>]+>/g, '');
    let score = 0;
    if (!q) score = 1;
    else if (sc === q) score = 100;
    else if (sc.startsWith(q)) score = 80;
    else if (name.startsWith(q)) score = 70;
    else if (name.includes(q)) score = 50;
    else if (sc.includes(q)) score = 45;
    else if (q.split(/\s+/).every((w) => name.includes(w) || body.includes(w))) score = 20;
    else if (body.includes(q)) score = 10;
    if (!score) continue;
    score += Math.min(20, (usage[s.id]?.count || 0) / 5);
    if (s.pinned) score += q ? 15 : 0;
    scored.push({ snippet: s, folder: folders.get(s.folderId), score, group: undefined });
  }
  if (!q) {
    // Before anything is typed: pinned snippets, then the five used most recently, then the rest
    const last = (s) => library.lastUsed?.[s.id] || usage[s.id]?.last || 0;
    const recent = scored
      .filter((r) => !r.snippet.pinned && last(r.snippet))
      .sort((a, b) => last(b.snippet) - last(a.snippet))
      .slice(0, 5);
    const recentIds = new Map(recent.map((r, i) => [r.snippet.id, i]));
    for (const r of scored) {
      if (r.snippet.pinned) r.group = 'Pinned';
      else if (recentIds.has(r.snippet.id)) r.group = 'Recent';
    }
    const rank = (r) => (r.group === 'Pinned' ? 0 : r.group === 'Recent' ? 1 : 2);
    scored.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (a.group === 'Recent' ? recentIds.get(a.snippet.id) - recentIds.get(b.snippet.id) : 0) ||
        b.score - a.score ||
        (a.snippet.name || '').localeCompare(b.snippet.name || ''),
    );
    return scored.slice(0, limit);
  }
  scored.sort((a, b) => b.score - a.score || (a.snippet.name || '').localeCompare(b.snippet.name || ''));
  return scored.slice(0, limit);
}
