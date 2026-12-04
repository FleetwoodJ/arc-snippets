// Automatic backups to a folder the person chooses, such as one in OneDrive. Off until a folder is chosen.
// One copy a day, the last 14 kept. Only this app's own dated backup files are ever removed.
import { readdirSync, unlinkSync, existsSync, statSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

// Written beside the file, then renamed into place, so a half-written copy never replaces a good one.
function writeFileAtomic(file, text) {
  const tmp = file + '.' + randomBytes(3).toString('hex') + '.tmp';
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

const NAME = /^Arc Snippets backup \d{4}-\d{2}-\d{2}\.json$/;
export const KEEP = 14;

const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Writes today's copy, unless there is one already (or force), then removes copies beyond the last 14.
 * Throws when the folder cannot be written to, for example a network drive that is not connected.
 * @param {string} folder
 * @param {any} lib the library, without anything that belongs only to this device
 * @param {{ now?: Date, force?: boolean }} [options]
 */
export function backupToFolder(folder, lib, { now = new Date(), force = false } = {}) {
  if (!folder) return { skipped: 'off' };
  if (!existsSync(folder) || !statSync(folder).isDirectory()) throw new Error('The backup folder is not there. Is its drive connected?');
  const file = join(folder, `Arc Snippets backup ${localDay(now)}.json`);
  if (!force && existsSync(file)) return { skipped: 'done today', file };
  writeFileAtomic(file, JSON.stringify(lib, null, 2));
  const ours = readdirSync(folder)
    .filter((n) => NAME.test(n))
    .sort();
  for (const old of ours.slice(0, Math.max(0, ours.length - KEEP))) unlinkSync(join(folder, old));
  return { file };
}
