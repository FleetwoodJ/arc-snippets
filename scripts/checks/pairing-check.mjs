// The browser half of the pairing check, run by start-check.mjs while the desktop app runs in check
// mode with ARC_START_CHECK_PAIRING set. Loads the built extension into Microsoft Edge (Google Chrome if
// Edge is not installed), pairs it with the desktop app using the code from the app's throwaway data
// folder, and checks that a snippet made on each side reaches the other.
// The desktop app's half is in desktop/startcheck.js. The two meet through files in the data folder:
//   check-pairing-ready  written by the app once it has added /fromdesk
//   check-pairing-done   written here once this half has finished, so the app can check its side
import { connect } from 'node:net';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { findBrowser, launchBrowser, sleep } from './browser.mjs';

export const SYNC_PORT = 47321;

/** True when nothing (such as Arc Snippets itself) answers on the port the extension connects to. */
export const syncPortFree = () =>
  new Promise((resolve) => {
    const c = connect(SYNC_PORT, '127.0.0.1')
      .once('connect', () => {
        c.destroy();
        resolve(false);
      })
      .once('error', () => resolve(true));
    c.setTimeout(2000, () => {
      c.destroy();
      resolve(false);
    });
  });

export const pairingBrowser = () =>
  findBrowser('Edge')
    ? { name: 'Edge', program: findBrowser('Edge') }
    : findBrowser('Chrome') && { name: 'Chrome', program: findBrowser('Chrome') };

const waitFor = async (test, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (test()) return true;
  return test();
};

/** stopped(): true once the desktop app has quit, so this half does not wait for nothing. */
export async function pairWithDesktop({ root, data, browser: { name, program }, stopped }) {
  const results = [];
  const check = (what, ok, detail = '') =>
    results.push({ name: `pairing with ${name}: ${what}`, ok: !!ok, detail: ok ? '' : String(detail) });
  const work = mkdtempSync(join(tmpdir(), 'arc-pairing-check-'));
  let b = null;
  try {
    const ready = await waitFor(() => existsSync(join(data, 'check-pairing-ready')) || stopped(), 60_000);
    if (!ready || stopped()) throw new Error('the desktop app did not get ready to pair');
    const { token } = JSON.parse(readFileSync(join(data, 'pairing.json'), 'utf8'));

    cpSync(join(root, 'build', 'extension'), join(work, 'ext'), { recursive: true });
    b = launchBrowser(program, work);
    const ext = await b.loadExtension(join(work, 'ext'));
    await sleep(1200);
    const dash = await b.open(`chrome-extension://${ext}/dashboard.html`);
    await sleep(1500);

    // A snippet made in the extension before pairing, as someone who used the extension first would have.
    const added = await dash.ev(`chrome.storage.local.get('library').then(async ({ library }) => {
      const now = Date.now();
      library.snippets.push({ id: 's_fromext', folderId: library.folders[0].id, name: 'From the browser', shortcut: '/fromext',
        content: 'Made in the browser', rich: false, created: now, updated: now, history: [], comments: [] });
      await chrome.storage.local.set({ library });
      return library.snippets.length;
    })`);
    if (!added) throw new Error('the extension has no library to add to');

    const reply = await dash.ev(
      `new Promise((r) => chrome.runtime.sendMessage({ type: 'desktop-connect', token: ${JSON.stringify(token)} }, (res) => { void chrome.runtime.lastError; r(res?.value ?? null); }))`,
    );
    check('the extension connects with the pairing code', reply?.connected === true, JSON.stringify(reply));

    const shortcuts = async () =>
      (await dash.ev(`chrome.storage.local.get('library').then(({ library }) => library.snippets.map((s) => s.shortcut))`)) || [];
    let got = [];
    for (let i = 0; i < 20 && !got.includes('/fromdesk'); i++) {
      got = await shortcuts();
      if (!got.includes('/fromdesk')) await sleep(500);
    }
    check('a snippet made in the desktop app reaches the extension', got.includes('/fromdesk'), `the extension has ${JSON.stringify(got)}`);
    check('the extension keeps its own snippet', got.includes('/fromext'), `the extension has ${JSON.stringify(got)}`);

    // A wrong code is turned away, and the extension says so.
    const wrong = await dash.ev(
      `new Promise((r) => chrome.runtime.sendMessage({ type: 'desktop-connect', token: 'WRONG-CODE' }, (res) => { void chrome.runtime.lastError; r(res?.value ?? null); }))`,
    );
    check('a wrong pairing code is refused', wrong && wrong.connected === false && wrong.error, JSON.stringify(wrong));
    // Pair again with the right code, so the desktop half sees the extension as connected.
    await dash.ev(
      `new Promise((r) => chrome.runtime.sendMessage({ type: 'desktop-connect', token: ${JSON.stringify(token)} }, (res) => { void chrome.runtime.lastError; r(res?.value ?? null); }))`,
    );
  } catch (e) {
    check('the extension pairs with the desktop app', false, e.message);
  } finally {
    // Always tell the desktop half to go on, even after a failure here.
    try {
      writeFileSync(join(data, 'check-pairing-done'), '1');
    } catch {
      /* the app has quit and its folder is gone */
    }
    b?.close();
    await sleep(500);
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  }
  return results;
}
