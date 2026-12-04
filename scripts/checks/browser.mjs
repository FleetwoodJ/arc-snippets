// Starts Google Chrome or Microsoft Edge with a throwaway profile, headless, and drives it over the
// DevTools pipe. Both browsers no longer accept --load-extension, so extensions load over the pipe.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const PATHS = {
  Chrome: {
    darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
    win32: ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'],
    linux: ['/usr/bin/google-chrome'],
  },
  Edge: {
    darwin: ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
    win32: [
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ],
    linux: ['/usr/bin/microsoft-edge'],
  },
};

/** The browser's program on this computer, or null if it is not installed. */
export const findBrowser = (name) => (PATHS[name][process.platform] || []).find((p) => existsSync(p)) || null;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Starts the browser. Returns { send, open, loadExtension, close }. */
export function launchBrowser(program, work) {
  const browser = spawn(
    program,
    [
      '--headless=new',
      `--user-data-dir=${join(work, 'profile')}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-pipe',
      '--enable-unsafe-extension-debugging',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  );
  const toBrowser = browser.stdio[3],
    fromBrowser = browser.stdio[4];
  let n = 0,
    buf = '';
  const waiting = new Map();
  fromBrowser.on('data', (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\0')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (m.id && waiting.has(m.id)) {
        waiting.get(m.id)(m);
        waiting.delete(m.id);
      }
    }
  });
  // A browser that stops answering fails the check instead of hanging it.
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++n;
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new Error(`the browser did not answer ${method}`));
      }, 60_000);
      waiting.set(id, (m) => {
        clearTimeout(timer);
        resolve(m);
      });
      toBrowser.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
    });
  const open = async (url) => {
    const {
      result: { targetId },
    } = await send('Target.createTarget', { url });
    const {
      result: { sessionId },
    } = await send('Target.attachToTarget', { targetId, flatten: true });
    const ev = async (expression) =>
      (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId)).result?.result?.value;
    return { ev, send: (m, p) => send(m, p, sessionId) };
  };
  const loadExtension = async (dir) => {
    const loaded = await send('Extensions.loadUnpacked', { path: dir });
    if (!loaded.result) throw new Error('the browser would not load the extension: ' + JSON.stringify(loaded.error));
    return loaded.result.id;
  };
  const close = () => browser.kill();
  return { send, open, loadExtension, close };
}
