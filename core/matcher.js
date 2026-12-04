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

// text is everything typed before the caret (only the tail matters).
// Returns { snippet, trigger, deleteCount, delimiter } or null.
export function matchShortcut(index, text) {
  if (!text) return null;
  const last = text[text.length - 1];
  const lowerText = text.toLowerCase();
  for (const e of index) {
    if (e.mode === 'both') {
      // need a delimiter after the shortcut
      if (WORD.test(last)) continue;
      const body = text.slice(0, -1);
      if (!matchesEnd(body, lowerText.slice(0, -1), e)) continue;
      const before = body[body.length - e.shortcut.length - 1];
      if (before !== undefined && WORD.test(before) && WORD.test(e.shortcut[0])) continue;
      return { snippet: e.snippet, trigger: body.slice(-e.shortcut.length), deleteCount: e.shortcut.length + 1, delimiter: last };
    }
    if (!matchesEnd(text, lowerText, e)) continue;
    if (e.mode === 'start') {
      const before = text[text.length - e.shortcut.length - 1];
      if (before !== undefined && WORD.test(before) && WORD.test(e.shortcut[0])) continue;
    }
    return { snippet: e.snippet, trigger: text.slice(-e.shortcut.length), deleteCount: e.shortcut.length, delimiter: '' };
  }
  return null;
}

function matchesEnd(text, lowerText, e) {
  if (text.length < e.shortcut.length) return false;
  return e.caseSensitive ? text.endsWith(e.shortcut) : lowerText.endsWith(e.lower);
}

// Conflicts: identical shortcuts, or one shortcut that is a prefix of another in the same trigger mode
export function findConflicts(library) {
  const list = (library.snippets || []).filter((s) => s.shortcut);
  const folders = new Map((library.folders || []).map((f) => [f.id, f]));
  const out = new Map();
  for (const a of list) {
    for (const b of list) {
      if (a === b) continue;
      const la = a.shortcut.toLowerCase(),
        lb = b.shortcut.toLowerCase();
      const modeB = folders.get(b.folderId)?.trigger || 'start';
      if (la === lb || (lb.startsWith(la) && modeB !== 'both' && (folders.get(a.folderId)?.trigger || 'start') !== 'both')) {
        if (!out.has(a.id)) out.set(a.id, []);
        out.get(a.id).push(b);
      }
    }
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
    scored.push({ snippet: s, folder: folders.get(s.folderId), score });
  }
  scored.sort((a, b) => b.score - a.score || (a.snippet.name || '').localeCompare(b.snippet.name || ''));
  return scored.slice(0, limit);
}
