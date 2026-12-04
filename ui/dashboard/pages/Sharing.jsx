// Sharing: shared libraries, export and import, and the printable list of shortcuts.
import { useState } from 'preact/hooks';
import { H1, Modal } from '../ui.jsx';
import { go } from '../store.js';
import { exportFolders, uid, PRODUCT_NAME } from '../../../core/library.js';
import { stripHtml } from '../../../core/render.js';
import { getPlatform } from '../../platform.js';
import { importFromFile } from '../importer.js';
import { ask, askText } from '../dialogs.jsx';

export function SharingPage({ lib, update, toast }) {
  const p = getPlatform();
  const [sel, setSel] = useState(() => new Set());
  const [creating, setCreating] = useState(false);
  const own = lib.folders.filter((f) => !f.subscriptionId);
  const toggle = (id) => {
    const n = new Set(sel);
    n.has(id) ? n.delete(id) : n.add(id);
    setSel(n);
  };
  const doExport = async () => {
    const ids = sel.size ? [...sel] : own.map((f) => f.id);
    await p.saveFile(
      `arc-snippets-${new Date().toISOString().slice(0, 10)}.arcsnippets.json`,
      JSON.stringify(exportFolders(lib, ids), null, 2),
    );
    toast('Exported');
  };
  const doImport = () => importFromFile(update, toast);
  const subscribeUrl = async () => {
    const url = await askText({
      title: 'Subscribe to a web link',
      message: 'Your copy updates whenever the file at this address changes. You can read the snippets but not change them.',
      label: 'Web address of the library file (.arcsnippets.json)',
      placeholder: 'https://',
      confirmLabel: 'Subscribe',
      validate: (v) => (/^https?:\/\/\S+$/i.test(v.trim()) ? '' : 'Start with https://, or http:// for an intranet address'),
    });
    if (!url) return;
    update(
      (l) => {
        l.subscriptions.push({ id: uid('sub_'), name: 'Shared library', url, role: 'viewer', lastSync: 0 });
      },
      { immediate: true },
    );
    p.syncShared && p.syncShared();
    toast('Subscribed. Snippets will appear shortly.');
  };
  const connectFile = async () => {
    const r = await p.desktop.pickSharedLibrary('open');
    if (r) {
      toast(`Connected to ${r.name}`);
    }
  };
  return (
    <div class="page">
      <H1>Sharing</H1>
      <p class="lede">Share folders with your team, so everyone uses the same wording and gets every update.</p>

      <section class="panel wide">
        <h3>Shared libraries</h3>
        <p class="muted small">
          A shared library is one file in a synced OneDrive or SharePoint folder, or on a network drive. No account or server needed.
        </p>
        {lib.subscriptions.length === 0 && <p class="empty-note">You are not connected to any shared libraries yet.</p>}
        {lib.subscriptions.length > 0 && (
          <table class="tbl">
            <thead>
              <tr>
                <th>Library</th>
                <th>Location</th>
                <th>Your role</th>
                <th>Last updated</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lib.subscriptions.map((s) => (
                <tr>
                  <td>
                    {s.name}
                    <div class="small muted">
                      {lib.folders
                        .filter((f) => f.subscriptionId === s.id)
                        .map((f) => f.name)
                        .join(', ') || 'No folders yet'}
                    </div>
                  </td>
                  <td class="small mono" style="word-break:break-all">
                    {s.path || s.url}
                  </td>
                  <td>
                    <select
                      class="select"
                      value={s.role}
                      disabled={!!s.url}
                      onChange={(e) => {
                        const role = e.currentTarget.value;
                        update((l) => {
                          const x = l.subscriptions.find((y) => y.id === s.id);
                          x.role = role;
                          l.folders
                            .filter((f) => f.subscriptionId === s.id)
                            .forEach((f) => {
                              f.readOnly = role === 'viewer';
                            });
                        });
                      }}
                    >
                      <option value="owner">Owner</option>
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  </td>
                  <td class="small">
                    {s.error ? <span class="warn">{s.error}</span> : s.lastSync ? new Date(s.lastSync).toLocaleString() : 'Waiting'}
                  </td>
                  <td>
                    <button
                      class="ab-btn small ghost"
                      onClick={async () => {
                        const ok = await ask({
                          title: `Disconnect ${s.name}?`,
                          message: 'Its folders are removed from your snippets. The shared file itself is not changed, so you can connect again later.',
                          confirmLabel: 'Disconnect',
                          danger: true,
                        });
                        if (ok)
                          update(
                            (l) => {
                              l.folders
                                .filter((f) => f.subscriptionId === s.id)
                                .forEach((f) => {
                                  l.snippets = l.snippets.filter((x) => x.folderId !== f.id);
                                });
                              l.folders = l.folders.filter((f) => f.subscriptionId !== s.id);
                              l.subscriptions = l.subscriptions.filter((x) => x.id !== s.id);
                            },
                            { immediate: true },
                          );
                      }}
                    >
                      Disconnect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div class="row" style="margin-top:14px">
          {p.desktop && (
            <button class="ab-btn" onClick={() => setCreating(true)}>
              Create a shared library
            </button>
          )}
          {p.desktop && (
            <button class="ab-btn ghost" onClick={connectFile}>
              Connect to a library file
            </button>
          )}
          <button class="ab-btn ghost" onClick={subscribeUrl}>
            Subscribe to a web link
          </button>
          {p.syncShared && lib.subscriptions.length > 0 && (
            <button
              class="ab-btn ghost"
              onClick={() => {
                p.syncShared();
                toast('Checking for updates');
              }}
            >
              Check for updates now
            </button>
          )}
        </div>
        {!p.desktop && (
          <p class="small muted" style="margin-top:8px">
            Creating a shared library needs the desktop app.
          </p>
        )}
      </section>

      <section class="panel wide">
        <h3>Export and import</h3>
        <p class="muted small">Send folders to someone as a file. Leave every folder unticked to export them all.</p>
        <div class="grid cols-3" style="margin-bottom:12px">
          {own.map((f) => (
            <label class="check">
              <input type="checkbox" checked={sel.has(f.id)} onChange={() => toggle(f.id)} />
              <span>
                {f.name} <span class="muted small">({lib.snippets.filter((s) => s.folderId === f.id).length})</span>
              </span>
            </label>
          ))}
        </div>
        <div class="row">
          <button class="ab-btn" onClick={doExport}>
            Export {sel.size ? `${sel.size} folder${sel.size > 1 ? 's' : ''}` : 'all folders'}
          </button>
          <button class="ab-btn ghost" onClick={doImport}>
            Import from a file
          </button>
        </div>
      </section>

      <section class="panel wide">
        <div class="panel-row">
          <div>
            <h3>Print your shortcuts</h3>
            <p class="muted small">A one-page cheat sheet of every shortcut, grouped by folder.</p>
          </div>
          <button class="ab-btn ghost" onClick={() => go('print')}>
            Open printable list
          </button>
        </div>
      </section>

      {lib.notifications.length > 0 && (
        <>
          <h2>Recent changes</h2>
          <ul class="arrows">
            {lib.notifications.slice(0, 30).map((n) => (
              <li>
                {n.text} <span class="muted small">{new Date(n.at).toLocaleString()}</span>
              </li>
            ))}
          </ul>
          <button
            class="ab-btn small ghost"
            onClick={() =>
              update((l) => {
                l.notifications = [];
              })
            }
          >
            Clear
          </button>
        </>
      )}
      {creating && <CreateSharedDialog lib={lib} onClose={() => setCreating(false)} toast={toast} />}
    </div>
  );
}

function CreateSharedDialog({ lib, onClose, toast }) {
  const own = lib.folders.filter((f) => !f.subscriptionId);
  const [sel, setSel] = useState(() => new Set(own.slice(0, 1).map((f) => f.id)));
  const [name, setName] = useState('Team snippets');
  const go2 = async () => {
    const r = await getPlatform().desktop.pickSharedLibrary('create', { name, folderIds: [...sel] });
    if (r) {
      toast(`Shared library saved to ${r.name}`);
      onClose();
    }
  };
  return (
    <Modal
      title="Create a shared library"
      onClose={onClose}
      foot={
        <>
          <span class="spacer" />
          <button class="ab-btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button class="ab-btn" disabled={!sel.size} onClick={go2}>
            Choose where to save
          </button>
        </>
      }
    >
      <p class="muted">
        Pick the folders to share, then save the library file somewhere your team can reach, such as a synced SharePoint or OneDrive folder
        or a network drive. You become its owner, and your changes are saved to the file straight away.
      </p>
      <label class="lbl">
        Library name
        <input class="input" value={name} onInput={(e) => setName(e.currentTarget.value)} />
      </label>
      <h3>Folders</h3>
      {own.map((f) => (
        <label class="check">
          <input
            type="checkbox"
            checked={sel.has(f.id)}
            onChange={() => {
              const n = new Set(sel);
              n.has(f.id) ? n.delete(f.id) : n.add(f.id);
              setSel(n);
            }}
          />
          <span>{f.name}</span>
        </label>
      ))}
      <p class="small muted">
        Teammates then choose Connect to a library file and pick the same file. Their copy updates whenever the file changes, and{' '}
        <code>{'{user: name}'}</code> fills in from each person's own Profile. To stop someone editing, give them read-only access to the
        folder in SharePoint or Windows.
      </p>
    </Modal>
  );
}

export function PrintPage({ lib }) {
  return (
    <div class="page print-sheet">
      <div class="row no-print" style="margin-bottom:16px">
        <button class="ab-btn" onClick={() => window.print()}>
          Print
        </button>
        <button class="ab-btn ghost" onClick={() => go('sharing')}>
          Back
        </button>
      </div>
      <H1>My shortcuts</H1>
      <p class="muted">
        {PRODUCT_NAME} · {lib.profile.name || ''} ·{' '}
        {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
      </p>
      {lib.folders.map((f) => {
        const items = lib.snippets.filter((s) => s.folderId === f.id && s.shortcut).sort((a, b) => a.shortcut.localeCompare(b.shortcut));
        if (!items.length) return null;
        return (
          <>
            <h2>{f.name}</h2>
            <table class="tbl">
              <thead>
                <tr>
                  <th style="width:160px">Shortcut</th>
                  <th>Snippet</th>
                  <th>Starts with</th>
                </tr>
              </thead>
              <tbody>
                {items.map((s) => (
                  <tr>
                    <td class="mono">{s.shortcut}</td>
                    <td>{s.name}</td>
                    <td class="muted small">{(s.rich ? stripHtml(s.content) : s.content).replace(/\{[^}]*\}/g, '…').slice(0, 70)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        );
      })}
    </div>
  );
}
