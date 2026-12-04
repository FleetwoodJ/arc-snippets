// Looks for other text expanders on this computer (see core/expanders.js for why and which).
// Reads only names: running programs, installed apps, and the names of extensions in Chrome and Edge.
// Nothing is changed, kept or sent anywhere. Every source is optional: one that fails is skipped.
import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { groupExpanders } from '../core/expanders.js';

const run = (cmd, args) =>
  new Promise((resolve) => {
    execFile(cmd, args, { timeout: 8000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, out) => resolve(err ? '' : String(out)));
  });
const names = (dir) => readdir(dir).catch(() => []);

async function running() {
  if (process.platform === 'win32') {
    // "Image Name","PID",... one program a line
    const out = await run('tasklist', ['/fo', 'csv', '/nh']);
    return out.split(/\r?\n/).map((l) => l.split('","')[0].replace(/^"/, ''));
  }
  if (process.platform === 'darwin') return (await run('ps', ['-axco', 'comm='])).split('\n');
  return [];
}

async function installed() {
  if (process.platform === 'win32') {
    const e = process.env;
    const dirs = [e.ProgramFiles, e['ProgramFiles(x86)'], e.LOCALAPPDATA && join(e.LOCALAPPDATA, 'Programs')].filter(Boolean);
    return (await Promise.all(dirs.map(names))).flat();
  }
  if (process.platform === 'darwin') return (await Promise.all(['/Applications', join(homedir(), 'Applications')].map(names))).flat();
  return [];
}

// The folders where Chrome and Edge keep each profile's extensions.
function browserRoots() {
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA;
    if (!local) return [];
    return [
      ['Chrome', join(local, 'Google', 'Chrome', 'User Data')],
      ['Edge', join(local, 'Microsoft', 'Edge', 'User Data')],
    ];
  }
  if (process.platform === 'darwin') {
    const support = join(homedir(), 'Library', 'Application Support');
    return [
      ['Chrome', join(support, 'Google', 'Chrome')],
      ['Edge', join(support, 'Microsoft Edge')],
    ];
  }
  return [];
}

// An extension's name, from its manifest, or from its English messages when the manifest names a message.
async function extensionName(dir) {
  try {
    const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
    const m = /^__MSG_(\w+)__$/.exec(manifest.name || '');
    if (!m) return manifest.name || '';
    for (const locale of [manifest.default_locale, 'en', 'en_GB', 'en_US'].filter(Boolean)) {
      try {
        const messages = JSON.parse(await readFile(join(dir, '_locales', locale, 'messages.json'), 'utf8'));
        const key = Object.keys(messages).find((k) => k.toLowerCase() === m[1].toLowerCase());
        if (key) return messages[key].message || '';
      } catch {
        /* try the next language */
      }
    }
  } catch {
    /* not an extension folder */
  }
  return '';
}

async function browserExtensions() {
  const found = [];
  for (const [browser, root] of browserRoots()) {
    const profiles = (await names(root)).filter((n) => n === 'Default' || /^Profile \d+$/.test(n));
    for (const profile of profiles) {
      const base = join(root, profile, 'Extensions');
      for (const id of await names(base)) {
        const versions = await names(join(base, id));
        if (!versions.length) continue;
        const name = await extensionName(join(base, id, versions.sort().at(-1)));
        if (name) found.push({ name, where: browser });
      }
    }
  }
  return found;
}

// [{ name: 'Text Blaze', where: ['running', 'Chrome'] }], or [] if none were found.
export async function findExpanders() {
  const [procs, apps, exts] = await Promise.all([
    running().catch(() => []),
    installed().catch(() => []),
    browserExtensions().catch(() => []),
  ]);
  return groupExpanders([
    ...procs.map((name) => ({ name, where: 'running' })),
    ...apps.map((name) => ({ name, where: 'installed' })),
    ...exts,
  ]);
}
