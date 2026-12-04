// Library and small settings files in the user's profile folder, written atomically.
import { app } from 'electron';
import { readFileSync, writeFileSync, renameSync, existsSync, copyFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { randomBytes } from 'node:crypto';

const dir = () => app.getPath('userData');

export function readJson(name, fallback) {
  const file = join(dir(), name);
  try {
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    /* fall through */
  }
  // a damaged file falls back to the last good copy
  try {
    if (existsSync(file + '.bak')) return JSON.parse(readFileSync(file + '.bak', 'utf8'));
  } catch {
    /* ignore */
  }
  return fallback;
}

export function writeJson(name, data) {
  const file = join(dir(), name);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  writeFileSync(tmp, JSON.stringify(data));
  if (existsSync(file)) {
    try {
      copyFileSync(file, file + '.bak');
    } catch {
      /* ignore */
    }
  }
  renameSync(tmp, file);
}

export function writeFileAtomic(file, text) {
  const tmp = file + '.' + randomBytes(3).toString('hex') + '.tmp';
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

export function newToken() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(20);
  let s = '';
  for (let i = 0; i < 20; i++) s += alphabet[bytes[i] % alphabet.length];
  return s.replace(/(.{5})(?=.)/g, '$1-');
}
