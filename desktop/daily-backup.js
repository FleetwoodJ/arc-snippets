// Runs the daily backup to the folder the person chose (see backup.js), keeps its status for Settings,
// and warns once a day when the folder cannot be reached.
import { dialog, ipcMain } from 'electron';
import { withoutDeviceSecrets } from '../core/library.js';
import { backupToFolder } from './backup.js';

/** @type {{ lib: () => any, mutate: (fn: (lib: any) => void) => void, notify: (message: string) => void, dashboard: () => any }} */
let ctx;
let status = { at: 0, error: '' };
let warnedOn = '';

export function runBackup(force = false) {
  const lib = ctx.lib();
  const folder = lib.settings.backupFolder;
  if (!folder) return status;
  try {
    const r = backupToFolder(folder, withoutDeviceSecrets(lib), { force });
    if ((r.file && !r.skipped) || !status.at) status = { at: Date.now(), error: '' };
  } catch (e) {
    status = { ...status, error: e.message };
    const today = new Date().toDateString();
    if (warnedOn !== today) {
      warnedOn = today;
      ctx.notify(`Could not back up your snippets to ${folder}. ${e.message}`);
    }
  }
  const win = ctx.dashboard();
  if (win && !win.isDestroyed()) win.webContents.send('backup:changed', status);
  return status;
}

/** Sets a new backup folder and backs up to it straight away. */
export function backupTo(folder) {
  ctx.mutate((l) => {
    l.settings.backupFolder = folder;
  });
  return runBackup(true);
}

/** Answers Settings about backups. */
export function initDailyBackups(context) {
  ctx = context;
  ipcMain.handle('backup:status', () => status);
  ipcMain.handle('backup:choose', async () => {
    const r = await dialog.showOpenDialog(ctx.dashboard(), {
      title: 'Choose a folder for daily backups',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    return backupTo(r.filePaths[0]);
  });
  ipcMain.handle('backup:off', () => {
    ctx.mutate((l) => {
      l.settings.backupFolder = '';
    });
    status = { at: 0, error: '' };
    return status;
  });
}

/** Backs up now, then every hour (one copy a day is kept). */
export function startDailyBackups() {
  runBackup();
  setInterval(() => runBackup(), 60 * 60_000);
}
