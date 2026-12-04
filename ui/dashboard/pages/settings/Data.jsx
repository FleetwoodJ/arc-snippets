// Settings, Your data: backups, safety copies, import, export and starting afresh.
import { useState, useEffect } from 'preact/hooks';
import { normaliseLibrary, emptyLibrary } from '../../../../core/library.js';
import { getPlatform } from '../../../platform.js';
import { ask, tell } from '../../dialogs.jsx';
import { keepCopy, listCopies, getCopy } from '../../safety.js';
import { Group, Setting, named } from './rows.jsx';

// Desktop: a copy of the library every day in a folder you choose, such as one in OneDrive. Off by default.
function FolderBackupRow({ lib, toast }) {
  const api = getPlatform().desktop.backup;
  const [status, setStatus] = useState({ at: 0, error: '' });
  useEffect(() => {
    api.status().then(setStatus, () => {});
    return api.onChange(setStatus);
  }, []);
  const folder = lib.settings.backupFolder;
  const choose = async () => {
    const r = await api.choose();
    if (r) {
      setStatus(r);
      if (!r.error) toast('Backed up to the folder');
    }
  };
  const hint = !folder ? (
    'Off. A copy a day, the last 14 kept. A OneDrive folder keeps them off this computer.'
  ) : status.error ? (
    <span class="warn">{status.error}</span>
  ) : (
    <>
      <span class="mono break-all">{folder}</span>
      {status.at
        ? ` · last copy ${new Date(status.at).toLocaleString(lib.settings.locale, { dateStyle: 'medium', timeStyle: 'short' })}`
        : ''}
    </>
  );
  return (
    <Setting id="set-folder-backup" title="Back up every day to a folder" hint={hint}>
      <span class="row">
        <button class="ab-btn ghost" onClick={choose} {...named('set-folder-backup')}>
          {folder ? 'Change' : 'Choose folder'}
        </button>
        {folder && (
          <button class="ab-btn ghost" onClick={() => api.off().then(setStatus)}>
            Turn off
          </button>
        )}
      </span>
    </Setting>
  );
}

export function DataSettings({ lib, update, toast }) {
  const p = getPlatform();
  const [copies, setCopies] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const refresh = () => listCopies().then(setCopies);
  useEffect(() => {
    refresh();
  }, []);

  // Swaps in a whole library, keeping a copy of the current one first. The AI key and allowed web
  // addresses are this device's own choices, so they are kept.
  const replaceWith = async (data, reason, done) => {
    await keepCopy(lib, reason);
    update(
      (l) => {
        Object.keys(l).forEach((k) => delete l[k]);
        Object.assign(l, data, { settings: { ...data.settings, ai: lib.settings.ai, allowedHosts: lib.settings.allowedHosts } });
      },
      { immediate: true },
    );
    toast(done);
    refresh();
  };

  const restoreFile = async () => {
    const f = await p.openFile('.json');
    if (!f) return;
    let data;
    try {
      data = normaliseLibrary(JSON.parse(f.text));
    } catch (e) {
      tell({ title: 'Could not read that backup', message: e.message });
      return;
    }
    const ok = await ask({
      title: 'Replace your library with this backup?',
      message: `Your library is replaced with the ${data.snippets.length} snippets in ${f.name}. A copy of your current library is kept below, under Automatic copies.`,
      confirmLabel: 'Restore backup',
      danger: true,
    });
    if (ok) replaceWith(data, 'Before restoring ' + f.name, 'Backup restored');
  };

  const putBack = async (c) => {
    const ok = await ask({
      title: 'Put this copy back?',
      message: `Your library is replaced with the copy from ${when(c.at)}, which has ${c.snippets} snippets. A copy of your current library is kept first.`,
      confirmLabel: 'Put back',
      danger: true,
    });
    if (!ok) return;
    const data = await getCopy(c.at);
    if (data) replaceWith(normaliseLibrary(data), 'Before putting back an earlier copy', 'Copy put back');
  };

  const reset = async () => {
    const ok = await ask({
      title: 'Start again?',
      message:
        'Every snippet, folder and setting on this device is deleted. A copy is kept below, under Automatic copies, in case you change your mind.',
      confirmLabel: 'Delete everything',
      danger: true,
    });
    if (!ok) return;
    await keepCopy(lib, 'Before starting again');
    if (lib.settings.ai.hasKey && p.setAiKey) p.setAiKey('').catch(() => {});
    update(
      (l) => {
        const fresh = emptyLibrary();
        Object.keys(l).forEach((k) => delete l[k]);
        Object.assign(l, fresh);
      },
      { immediate: true },
    );
    refresh();
  };

  const shown = copies && (showAll ? copies : copies.slice(0, 4));
  return (
    <>
      <Group title="Backups" note="Your library is stored on this device, and is only sent anywhere if you share it.">
        <Setting
          id="set-backup"
          title="Download a full backup"
          hint={`Every snippet and setting${p.kind === 'desktop' ? ', but never your AI key' : ''}.`}
        >
          <button
            class="ab-btn ghost"
            onClick={() => p.saveFile(`arc-snippets-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(lib, null, 2))}
            {...named('set-backup')}
          >
            Download
          </button>
        </Setting>
        {p.kind === 'desktop' && <FolderBackupRow lib={lib} toast={toast} />}
        <Setting id="set-restore" title="Restore a backup" hint="Replaces your library. A copy of the current one is kept first.">
          <button class="ab-btn ghost" onClick={restoreFile} {...named('set-restore')}>
            Restore
          </button>
        </Setting>
      </Group>

      <Group
        title="Automatic copies"
        note="Kept on this device once a day, and before a restore, an import or starting again."
        listClass="copy-list"
      >
        {copies && copies.length === 0 && <p class="set-empty">None yet.</p>}
        {shown &&
          shown.map((c, i) => (
            <Setting id={'set-copy-' + i} title={c.reason} hint={`${when(c.at)} · ${c.snippets} snippet${c.snippets === 1 ? '' : 's'}`}>
              <button class="ab-btn small ghost" onClick={() => putBack(c)} {...named('set-copy-' + i)}>
                Put back
              </button>
            </Setting>
          ))}
        {copies && copies.length > 4 && (
          <div class="set-more">
            <button class="ab-btn small ghost" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer' : `Show all ${copies.length}`}
            </button>
          </div>
        )}
      </Group>

      <Group title="Start again">
        <Setting id="set-reset" title="Delete everything" hint="Every snippet, folder and setting on this device. A copy is kept first.">
          <button class="ab-btn danger" onClick={reset} {...named('set-reset')}>
            Reset everything
          </button>
        </Setting>
      </Group>
    </>
  );
}

const when = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
