// Automatic copies of the whole library, kept on this device only (in the dashboard's browser storage)
// and put back from Settings, Your data:
//   - before anything that replaces or adds a lot at once: restoring a backup, importing, starting again
//     (the last five are kept)
//   - once a day, the first time the dashboard opens that day (the last seven are kept)
// The two kinds are counted separately, so a week of daily copies never pushes out an import copy.
const DB = 'arc-snippets-safety';
const STORE = 'copies';
const KEEP = { event: 5, daily: 7 };
const DAY = 20 * 3600 * 1000; // a little under a day, so a copy is made at the same time each morning

function db() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'at' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run(mode, fn) {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const tx = d.transaction(STORE, mode);
        const out = fn(tx.objectStore(STORE));
        tx.oncomplete = () => {
          d.close();
          resolve(out && 'result' in out ? out.result : undefined);
        };
        tx.onerror = () => reject(tx.error);
      }),
  );
}

/** Keeps a copy of the library. Never throws: a copy that cannot be made must not block the action. */
export async function keepCopy(lib, reason, kind = 'event') {
  try {
    const copy = JSON.parse(JSON.stringify(lib));
    await run('readwrite', (s) => s.put({ at: Date.now(), reason, kind, snippets: copy.snippets.length, library: copy }));
    const old = (await listCopies()).filter((c) => c.kind === kind).slice(KEEP[kind]);
    if (old.length) await run('readwrite', (s) => old.forEach((c) => s.delete(c.at)));
    return true;
  } catch {
    return false;
  }
}

/** Keeps the day's copy, unless one was kept in the last day or the library is empty. */
export async function keepDailyCopy(lib) {
  if (!lib?.snippets?.length) return false;
  const last = (await listCopies()).find((c) => c.kind === 'daily');
  if (last && Date.now() - last.at < DAY) return false;
  return keepCopy(lib, 'Daily copy', 'daily');
}

/** Newest first, without the library itself: { at, reason, snippets }. */
export async function listCopies() {
  try {
    const all = (await run('readonly', (s) => s.getAll())) || [];
    return all.map(({ at, reason, snippets, kind }) => ({ at, reason, snippets, kind: kind || 'event' })).sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

export async function getCopy(at) {
  const c = await run('readonly', (s) => s.get(at));
  return c && c.library;
}
