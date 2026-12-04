// The Anthropic API key for Draft with AI, encrypted with the system keychain (macOS) or Windows data
// protection (DPAPI), in secrets.json in the app's data folder. Never synced, backed up or shared.
import { safeStorage } from 'electron';
import { readJson, writeJson } from './storage.js';

export function storeAiKey(key) {
  if (!key) {
    writeJson('secrets.json', {});
    return;
  }
  if (!safeStorage.isEncryptionAvailable()) throw new Error('This computer cannot encrypt the key, so it was not saved.');
  writeJson('secrets.json', { aiKey: safeStorage.encryptString(key).toString('base64') });
}

export function readAiKey() {
  const enc = readJson('secrets.json', {})?.aiKey;
  if (!enc) return '';
  try {
    return safeStorage.decryptString(Buffer.from(enc, 'base64'));
  } catch {
    return '';
  }
}
