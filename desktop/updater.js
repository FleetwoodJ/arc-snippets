// Checks the public releases repository for a newer version, downloads the installer for this computer,
// checks it against the size and SHA-256 that GitHub publishes, then installs it.
//   macOS: a small shell script waits for the app to quit, swaps the app bundle for the new one and reopens it.
//   Windows: the installer is started and the app quits so the installer can replace it.
//   Windows portable: the new copy is saved next to the current one.
import { app, shell, Notification } from 'electron';
import { createWriteStream, mkdtempSync, rmSync, accessSync, copyFileSync, constants as fsc } from 'node:fs';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { LATEST_RELEASE_API, readRelease } from '../core/updates.js';
import { readJson, writeJson } from './storage.js';
import { PRODUCT_NAME } from '../core/library.js';

const FIRST_CHECK_MS = 10_000; // shortly after launch, once the app has settled
const CHECK_EVERY_MS = 24 * 60 * 60_000; // then once a day, as the app usually stays open for days
const HEADERS = { Accept: 'application/vnd.github+json', 'User-Agent': 'Arc-Snippets-updater' };

const isMac = process.platform === 'darwin';
const portableFile = process.env.PORTABLE_EXECUTABLE_FILE || '';
const device = () => ({ os: isMac ? 'mac' : process.platform === 'win32' ? 'win' : 'linux', arch: process.arch, portable: !!portableFile });

let release = null;
let state = {
  status: 'idle',
  current: app.getVersion(),
  latest: null,
  checkedAt: 0,
  progress: 0,
  error: null,
  message: null,
  canInstall: false,
};
const listeners = new Set();

export const updateState = () => ({ ...state });
export const onUpdateChange = (fn) => listeners.add(fn);
function set(patch) {
  state = { ...state, ...patch };
  for (const fn of listeners) {
    try {
      fn(updateState());
    } catch {
      /* ignore */
    }
  }
}

// The .app bundle this copy runs from, when it can be replaced in place.
function macBundle() {
  if (!isMac || !app.isPackaged) return null;
  const bundle = dirname(dirname(dirname(process.execPath)));
  if (!bundle.endsWith('.app')) return null;
  try {
    accessSync(dirname(bundle), fsc.W_OK);
    accessSync(bundle, fsc.W_OK);
  } catch {
    return null;
  }
  return bundle;
}
const canInstallHere = () => (isMac ? !!macBundle() : process.platform === 'win32' && app.isPackaged);

export async function checkForUpdates() {
  if (['checking', 'downloading', 'installing'].includes(state.status)) return updateState();
  set({ status: 'checking', error: null, message: null });
  try {
    const res = await fetch(LATEST_RELEASE_API, { headers: HEADERS, signal: AbortSignal.timeout(15_000) });
    if (res.status === 404) throw new Error('No versions have been published yet.');
    if (!res.ok) throw new Error(`The update server answered ${res.status}. Try again later.`);
    release = readRelease(await res.json(), app.getVersion(), device());
    set({
      status: release.available ? 'available' : 'current',
      latest: release.latest,
      checkedAt: Date.now(),
      canInstall: !!release.download && canInstallHere(),
    });
  } catch (e) {
    const offline = e.name === 'TimeoutError' || e.cause?.code === 'ENOTFOUND' || e.message === 'fetch failed';
    set({
      status: 'error',
      checkedAt: Date.now(),
      error: offline ? 'Could not reach the update server. Check your internet connection.' : e.message,
    });
  }
  return updateState();
}

export function openReleasePage() {
  shell.openExternal(release?.page || 'https://github.com/FleetwoodJ/arc-snippets/releases/latest');
}

async function download(dir) {
  const { url, name, size, sha256 } = release.download;
  const file = join(dir, name);
  const res = await fetch(url, {
    headers: { 'User-Agent': HEADERS['User-Agent'] },
    redirect: 'follow',
    signal: AbortSignal.timeout(30 * 60_000),
  });
  if (!res.ok || !res.body) throw new Error(`the server answered ${res.status}`);
  const total = Number(res.headers.get('content-length')) || size;
  const hash = createHash('sha256');
  const out = createWriteStream(file);
  let got = 0;
  let shown = -1;
  try {
    for await (const chunk of res.body) {
      hash.update(chunk);
      got += chunk.length;
      if (!out.write(chunk)) await once(out, 'drain');
      const pct = total ? Math.min(99, Math.floor((got / total) * 100)) : 0;
      if (pct !== shown) {
        shown = pct;
        set({ progress: pct });
      }
    }
  } finally {
    await new Promise((resolve) => out.end(resolve));
  }
  if (size && got !== size) throw new Error('the download was incomplete');
  if (!sha256 || hash.digest('hex') !== sha256) throw new Error('the file did not match the published version');
  return file;
}

// Runs after the app has quit: put the new app in place, or reopen the old one if anything goes wrong.
const MAC_SWAP = `
while kill -0 "$APP_PID" 2>/dev/null; do sleep 0.3; done
fail() { [ -n "$MOUNT" ] && hdiutil detach -quiet "$MOUNT"; rm -rf "$TARGET.updating"; open "$TARGET"; open "$DMG"; exit 1; }
MOUNT=$(hdiutil attach -nobrowse -readonly -noautoopen "$DMG" | awk -F '\\t' '/\\/Volumes\\//{print $NF}' | tail -n 1)
[ -d "$MOUNT/$APP_NAME" ] || fail
rm -rf "$TARGET.updating"
ditto "$MOUNT/$APP_NAME" "$TARGET.updating" || fail
rm -rf "$TARGET" || fail
mv "$TARGET.updating" "$TARGET" || fail
hdiutil detach -quiet "$MOUNT"
rm -rf "$WORK"
open "$TARGET"
`;

export async function installUpdate() {
  if (!release?.available) return updateState();
  if (!release.download || !canInstallHere()) {
    openReleasePage();
    return updateState();
  }
  if (['downloading', 'installing'].includes(state.status)) return updateState();
  set({ status: 'downloading', progress: 0, error: null });
  const work = mkdtempSync(join(tmpdir(), 'arc-snippets-update-'));
  let file;
  try {
    file = await download(work);
  } catch (e) {
    rmSync(work, { recursive: true, force: true });
    set({ status: 'available', error: `The download did not finish: ${e.message}. Try again.` });
    return updateState();
  }

  if (portableFile) {
    const dest = join(dirname(portableFile), release.download.name);
    try {
      copyFileSync(file, dest);
    } catch (e) {
      set({ status: 'available', error: `Could not save the new version: ${e.message}` });
      return updateState();
    }
    rmSync(work, { recursive: true, force: true });
    shell.showItemInFolder(dest);
    set({
      status: 'saved',
      progress: 100,
      message: `Saved ${release.download.name} next to this copy. Quit this one and open the new file.`,
    });
    return updateState();
  }

  set({ status: 'installing', progress: 100 });
  if (isMac) {
    const target = macBundle();
    spawn('/bin/sh', ['-c', MAC_SWAP], {
      detached: true,
      stdio: 'ignore',
      env: {
        PATH: '/usr/bin:/bin:/usr/sbin:/sbin',
        APP_PID: String(process.pid),
        DMG: file,
        TARGET: target,
        WORK: work,
        APP_NAME: target.split('/').pop(),
      },
    }).unref();
  } else {
    spawn(file, [], { detached: true, stdio: 'ignore' }).unref();
  }
  setTimeout(() => {
    app.isQuitting = true;
    app.quit();
  }, 400);
  return updateState();
}

/** Checks shortly after launch and then once a day, and tells the user once about each new version. */
export function startUpdateChecks({ enabled, mayNotify = () => true, onOpen }) {
  const run = async () => {
    if (!enabled()) return;
    const s = await checkForUpdates();
    if (s.status !== 'available') return;
    const seen = readJson('updates.json', {});
    if (seen.notified === s.latest) return;
    writeJson('updates.json', { notified: s.latest });
    if (!Notification.isSupported() || !mayNotify()) return;
    const n = new Notification({ title: PRODUCT_NAME, body: `Version ${s.latest} is ready. Click to update.`, silent: true });
    n.on('click', onOpen);
    n.show();
  };
  setTimeout(run, FIRST_CHECK_MS);
  setInterval(run, CHECK_EVERY_MS);
}
