// macOS Accessibility permission, which the app needs to see shortcuts and type snippets.
// The app is not signed with a developer certificate, so macOS ties the permission to one exact build:
// after an update, the switch in System Settings can still show as on while it belongs to the old
// version. Asking again therefore clears the app's own entry first, so macOS asks for the version
// that is running, and an update that lost the permission is noticed and asked about straight away.
import { app, systemPreferences, shell } from 'electron';
import { execFile } from 'node:child_process';
import { readJson, writeJson } from './storage.js';
import { permissionStep } from '../core/updates.js';

const isMac = process.platform === 'darwin';
const BUNDLE_ID = 'uk.co.arcsystems.arcsnippets'; // build.appId in package.json
const STATE = 'accessibility.json'; // { allowed: version macOS last allowed, askedFor: version asked about }
const SETTINGS_PANE = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility';

export const accessibilityOk = () => !isMac || systemPreferences.isTrustedAccessibilityClient(false);

// Only this app's own entry, and only when it is not working anyway. tccutil needs no admin rights for this.
function clearOwnEntry() {
  return new Promise((resolve) => {
    if (!isMac || !app.isPackaged) return resolve(undefined);
    execFile('/usr/bin/tccutil', ['reset', 'Accessibility', BUNDLE_ID], () => resolve(undefined));
  });
}

/** Asks macOS for the permission: its own dialog, and System Settings when openSettings. */
export async function requestAccessibility({ openSettings = true } = {}) {
  if (!isMac) return;
  if (!accessibilityOk()) await clearOwnEntry();
  systemPreferences.isTrustedAccessibilityClient(true);
  if (openSettings) shell.openExternal(SETTINGS_PANE);
}

/** Records which version macOS allowed, and gives true when this version should ask again (see above). */
export function permissionLostInUpdate({ usedBefore = false } = {}) {
  if (!isMac || !app.isPackaged) return false;
  const step = permissionStep(readJson(STATE, {}) || {}, { version: app.getVersion(), ok: accessibilityOk(), usedBefore });
  if (step.save) writeJson(STATE, step.save);
  return step.ask;
}
