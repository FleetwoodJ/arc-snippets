// Automatic copies of the whole library, taken before anything that replaces or adds a lot at once:
// restoring a backup, importing a file, starting again. The last five are kept on this device only
// (in the browser storage of the dashboard), and can be put back from Settings, Your data.
const DB = 'arc-snippets-safety';
const STORE = 'copies';
const KEEP = 5;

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
export async function keepCopy(lib, reason) {
  try {
    const copy = JSON.parse(JSON.stringify(lib));
    await run('readwrite', (s) => s.put({ at: Date.now(), reason, snippets: copy.snippets.length, library: copy }));
    const all = await listCopies();
    if (all.length > KEEP) await run('readwrite', (s) => all.slice(KEEP).forEach((c) => s.delete(c.at)));
    return true;
  } catch {
    return false;
  }
}

/** Newest first, without the library itself: { at, reason, snippets }. */
export async function listCopies() {
  try {
    const all = (await run('readonly', (s) => s.getAll())) || [];
    return all.map(({ at, reason, snippets }) => ({ at, reason, snippets })).sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

export async function getCopy(at) {
  const c = await run('readonly', (s) => s.get(at));
  return c && c.library;
}
