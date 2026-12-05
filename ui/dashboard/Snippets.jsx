import { useState, useMemo, useRef } from 'preact/hooks';
import { Editor } from './Editor.jsx';
import { Modal, Resizer, useStoredNumber } from './ui.jsx';
import { go } from './store.js';
import { findConflicts, searchSnippets } from '../../core/matcher.js';
import {
  uid,
  saveSnippet,
  deleteSnippet,
  deleteFolder,
  restoreDeleted,
  exportFolders,
  moveSnippets,
  unmoveSnippets,
  moveFolder,
} from '../../core/library.js';
import { askText } from './dialogs.jsx';
import { getPlatform } from '../platform.js';
import { importFromFile } from './importer.js';
import { FOLDER_ICONS, FOLDER_COLOURS, FolderIcon } from './folderIcons.jsx';

const TRIGGERS = [
  ['start', 'Started by a word break', 'Fires when the shortcut starts a word. "/go" fires in "time to /go" but not "do/go". The default.'],
  [
    'both',
    'Started and ended by a word break',
    'Fires after you type a space or punctuation following the shortcut. Lets you use plain words like "addr".',
  ],
  ['anywhere', 'Anywhere, even inside words', 'Fires as soon as the shortcut is typed. Handy for accents such as \\e for é.'],
];

function FolderDialog({ lib, folder, update, onClose, toast }) {
  const [f, setF] = useState({ ...folder });
  const [onlyIn, setOnlyIn] = useState((folder.onlyIn || []).join('\n'));
  const count = lib.snippets.filter((s) => s.folderId === folder.id).length;
  const save = () => {
    update((l) => {
      const x = l.folders.find((y) => y.id === folder.id);
      const list = onlyIn
        .split('\n')
        .map((v) => v.trim())
        .filter(Boolean);
      Object.assign(x, f, { onlyIn: list, updated: Date.now() });
    });
    onClose();
  };
  const exportIt = async () => {
    const data = exportFolders(lib, [folder.id]);
    await getPlatform().saveFile(`${folder.name.replace(/[^\w -]/g, '')}.arcsnippets.json`, JSON.stringify(data, null, 2));
  };
  // No "are you sure": the toast offers Undo instead.
  const del = () => {
    const gone = { folder: { ...folder }, snippets: lib.snippets.filter((s) => s.folderId === folder.id).map((s) => ({ ...s })) };
    update((l) => deleteFolder(l, folder.id), { immediate: true });
    onClose();
    go('snippets');
    toast({
      text: `Deleted "${folder.name}" and its ${count} snippet${count === 1 ? '' : 's'}`,
      action: {
        label: 'Undo',
        run: () => {
          let ids = {};
          update((l) => (ids = restoreDeleted(l, gone)), { immediate: true });
          go('snippets', ids[folder.id]);
        },
      },
    });
  };
  return (
    <Modal
      title="Folder settings"
      onClose={onClose}
      foot={
        <>
          {!folder.readOnly && lib.folders.length > 1 && (
            <button class="ab-btn danger" onClick={del}>
              Delete folder
            </button>
          )}
          <button class="ab-btn ghost" onClick={exportIt}>
            Export
          </button>
          <span class="spacer" />
          <button class="ab-btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button class="ab-btn" onClick={save}>
            Save
          </button>
        </>
      }
    >
      <label class="lbl">
        Name
        <input class="input" value={f.name} readOnly={folder.readOnly} onInput={(e) => setF({ ...f, name: e.currentTarget.value })} />
      </label>
      <fieldset class="icon-pick" disabled={folder.readOnly}>
        <legend>Icon</legend>
        {Object.entries(FOLDER_ICONS).map(([id, [label]]) => (
          <label class={'icon-choice' + ((f.icon || 'folder') === id ? ' on' : '')} title={label}>
            <input
              type="radio"
              name="folder-icon"
              class="sr-only"
              checked={(f.icon || 'folder') === id}
              onChange={() => setF({ ...f, icon: id })}
              aria-label={label}
            />
            <FolderIcon name={id} colour={f.colour} />
          </label>
        ))}
      </fieldset>
      <fieldset class="icon-pick" disabled={folder.readOnly}>
        <legend>Colour</legend>
        {[['', 'No colour'], ...Object.entries(FOLDER_COLOURS)].map(([id, label]) => (
          <label class={'icon-choice' + ((f.colour || '') === id ? ' on' : '')} title={label}>
            <input
              type="radio"
              name="folder-colour"
              class="sr-only"
              checked={(f.colour || '') === id}
              onChange={() => setF({ ...f, colour: id || undefined })}
              aria-label={label}
            />
            <FolderIcon name={f.icon} colour={id} />
          </label>
        ))}
      </fieldset>
      <h3>When shortcuts fire</h3>
      {TRIGGERS.map(([v, label, help]) => (
        <label class="check">
          <input type="radio" name="trigger" checked={(f.trigger || 'start') === v} onChange={() => setF({ ...f, trigger: v })} />
          <span>
            <strong>{label}</strong>
            <br />
            <span class="muted small">{help}</span>
          </span>
        </label>
      ))}
      <h3>Options</h3>
      <label class="check">
        <input type="checkbox" checked={!!f.caseSensitive} onChange={(e) => setF({ ...f, caseSensitive: e.currentTarget.checked })} />
        <span>
          Match case exactly
          <br />
          <span class="muted small">
            Off by default, so /TY and /ty both fire. Use {'{snippet: trigger}'} to react to how it was typed.
          </span>
        </span>
      </label>
      <label class="check">
        <input type="checkbox" checked={!!f.outsideTextBoxes} onChange={(e) => setF({ ...f, outsideTextBoxes: e.currentTarget.checked })} />
        <span>
          Enable outside text boxes (browser)
          <br />
          <span class="muted small">
            Snippets that start with {'{click}'} can run from the assistant or the right-click menu without a text box.
          </span>
        </span>
      </label>
      <label class="check">
        <input type="checkbox" checked={!f.disabled} onChange={(e) => setF({ ...f, disabled: !e.currentTarget.checked })} />
        <span>Shortcuts in this folder are on</span>
      </label>
      <h3>Where shortcuts work</h3>
      <label class="lbl">
        Only in these apps and websites
        <textarea
          class="input"
          rows={3}
          placeholder={'Outlook\nautotask.net'}
          value={onlyIn}
          onInput={(e) => setOnlyIn(e.currentTarget.value)}
          aria-describedby="folder-only-hint"
        />
        <span id="folder-only-hint" class="muted small">
          One per line. Empty means everywhere. Websites are checked by the browser extension.
        </span>
      </label>
      {folder.subscriptionId && (
        <p class="pill">
          <span class="led" />
          Part of a shared library{folder.readOnly ? ', read only' : ''}
        </p>
      )}
    </Modal>
  );
}

export function SnippetsPage({ lib, update, route, toast }) {
  const [, folderSel, snippetId] = route;
  const [q, setQ] = useState('');
  const [closed, setClosed] = useState(() => new Set());
  const [folderDlg, setFolderDlg] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const workspace = useRef(null);
  const [treeWidth, setTreeWidth] = useStoredNumber('arc-tree-width', 300);
  const [dropOn, setDropOn] = useState(null);
  const lastPick = useRef(null);
  const dragging = useRef(null);
  const conflicts = useMemo(() => findConflicts(lib), [lib.snippets, lib.folders]);
  const snippet = lib.snippets.find((s) => s.id === snippetId);
  const folders = useMemo(() => [...lib.folders].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [lib.folders]);
  // One pass over the library, not one per folder, so large libraries stay quick.
  const byFolder = useMemo(() => {
    const m = new Map(lib.folders.map((f) => [f.id, []]));
    for (const s of lib.snippets) m.get(s.folderId)?.push(s);
    for (const list of m.values()) list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    return m;
  }, [lib.snippets, lib.folders]);
  const results = q.trim() ? searchSnippets(lib, q, 200) : null;

  const newSnippet = (folderId) => {
    const fid = folderId || snippet?.folderId || folderSel || folders.find((f) => !f.readOnly)?.id;
    const target = lib.folders.find((f) => f.id === fid && !f.readOnly) || lib.folders.find((f) => !f.readOnly);
    if (!target) {
      toast('Create a folder first');
      return;
    }
    const id = uid('s_');
    update((l) => saveSnippet(l, { id, folderId: target.id, name: 'New snippet', shortcut: '', content: '', rich: false }), {
      immediate: true,
    });
    go('snippets', target.id, id);
  };
  const newFolder = async () => {
    const name = await askText({ title: 'New folder', label: 'Folder name', value: 'New folder', confirmLabel: 'Create folder' });
    if (!name) return;
    const id = uid('f_');
    update(
      (l) => {
        l.folders.push({
          id,
          name,
          trigger: 'start',
          caseSensitive: false,
          disabled: false,
          order: l.folders.length,
          created: Date.now(),
          updated: Date.now(),
        });
      },
      { immediate: true },
    );
    go('snippets', id);
  };
  const duplicate = () => {
    const id = uid('s_');
    const target = lib.folders.find((f) => f.id === snippet.folderId && !f.readOnly) || lib.folders.find((f) => !f.readOnly);
    update(
      (l) =>
        saveSnippet(l, {
          ...snippet,
          id,
          folderId: target.id,
          name: snippet.name + ' (copy)',
          shortcut: snippet.shortcut ? snippet.shortcut + '2' : '',
          history: [],
          comments: [],
        }),
      { immediate: true },
    );
    go('snippets', target.id, id);
    toast('Snippet duplicated');
  };
  const del = () => {
    const gone = { ...snippet };
    update((l) => deleteSnippet(l, snippet.id), { immediate: true });
    go('snippets', snippet.folderId);
    toast({
      text: `Deleted "${snippet.name || 'Untitled snippet'}"`,
      action: {
        label: 'Undo',
        run: () => {
          let ids = {};
          update((l) => (ids = restoreDeleted(l, { snippets: [gone] })), { immediate: true });
          go('snippets', gone.folderId, ids[gone.id]);
        },
      },
    });
  };
  const toggle = (id) => {
    const n = new Set(closed);
    n.has(id) ? n.delete(id) : n.add(id);
    setClosed(n);
  };

  /* ----- selecting several snippets, moving them, and putting folders in order ----- */
  const readOnly = useMemo(() => new Set(lib.folders.filter((f) => f.readOnly).map((f) => f.id)), [lib.folders]);
  const visible = results ? results.map((r) => r.snippet) : folders.flatMap((f) => (closed.has(f.id) ? [] : byFolder.get(f.id) || []));
  const exists = new Set(lib.snippets.map((s) => s.id));
  const chosen = [...picked].filter((id) => exists.has(id));
  const pickable = (s) => !readOnly.has(s.folderId);
  const pick = (s, e) => {
    const from = lastPick.current;
    lastPick.current = s.id;
    // Works from the latest selection, so quick presses in a row all count.
    setPicked((prev) => {
      const n = new Set([...prev].filter((id) => exists.has(id)));
      if (e.shiftKey && from) {
        const ids = visible.map((x) => x.id);
        const [a, b] = [ids.indexOf(from), ids.indexOf(s.id)].sort((x, y) => x - y);
        if (a >= 0)
          visible
            .slice(a, b + 1)
            .filter(pickable)
            .forEach((x) => n.add(x.id));
      } else n.has(s.id) ? n.delete(s.id) : n.add(s.id);
      return n;
    });
  };
  const clearPicks = () => setPicked(new Set());
  const moveTo = (ids, folderId) => {
    const target = lib.folders.find((f) => f.id === folderId);
    let was = {};
    update((l) => (was = moveSnippets(l, ids, folderId)), { immediate: true });
    const n = Object.keys(was).length;
    clearPicks();
    if (!n) return;
    toast({
      text: `Moved ${n} snippet${n === 1 ? '' : 's'} to ${target.name}`,
      action: { label: 'Undo', run: () => update((l) => unmoveSnippets(l, was), { immediate: true }) },
    });
  };
  const deletePicked = () => {
    const gone = lib.snippets.filter((s) => chosen.includes(s.id)).map((s) => ({ ...s }));
    update((l) => gone.forEach((s) => deleteSnippet(l, s.id)), { immediate: true });
    clearPicks();
    if (chosen.includes(snippetId)) go('snippets', folderSel);
    toast({
      text: `Deleted ${gone.length} snippet${gone.length === 1 ? '' : 's'}`,
      action: { label: 'Undo', run: () => update((l) => restoreDeleted(l, { snippets: gone }), { immediate: true }) },
    });
  };
  const placeFolder = (id, index) => update((l) => moveFolder(l, id, index), { immediate: true });
  const dragOver = (f) => (e) => {
    const d = dragging.current;
    const ok = d && (d.kind === 'snippets' ? !f.readOnly : d.id !== f.id && !f.subscriptionId);
    if (!ok) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dropOn !== f.id) setDropOn(f.id);
  };
  const drop = (f) => (e) => {
    e.preventDefault();
    const d = dragging.current;
    dragging.current = null;
    setDropOn(null);
    if (!d) return;
    if (d.kind === 'snippets') moveTo(d.ids, f.id);
    else
      placeFolder(
        d.id,
        folders.findIndex((x) => x.id === f.id),
      );
  };
  const mod = getPlatform().os === 'mac' ? 'Cmd' : 'Ctrl';

  const row = (s) => (
    <div
      class={
        'snip-row' + (s.id === snippetId ? ' active' : '') + (s.disabled ? ' disabled' : '') + (chosen.includes(s.id) ? ' picked' : '')
      }
      onClick={(e) => {
        if (pickable(s) && (e.metaKey || e.ctrlKey || (e.shiftKey && chosen.length))) return pick(s, e);
        clearPicks();
        go('snippets', s.folderId, s.id);
      }}
      role="button"
      tabIndex={0}
      title={pickable(s) ? `${mod}-click or press Space to select several. Drag onto a folder to move.` : undefined}
      draggable={pickable(s)}
      onDragStart={(e) => {
        const ids = chosen.includes(s.id) ? chosen : [s.id];
        dragging.current = { kind: 'snippets', ids };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', `${ids.length} snippet${ids.length === 1 ? '' : 's'}`);
      }}
      onDragEnd={() => {
        dragging.current = null;
        setDropOn(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') go('snippets', s.folderId, s.id);
        else if (e.key === ' ' && pickable(s)) {
          e.preventDefault();
          pick(s, e);
        } else if (e.key === 'Escape' && chosen.length) clearPicks();
      }}
    >
      <span class="nm">
        {s.name || 'Untitled snippet'}
        {chosen.includes(s.id) && <span class="sr-only"> (selected)</span>}
      </span>
      {s.shortcut && <span class="sc">{s.shortcut}</span>}
      {conflicts.has(s.id) && <span class="conflict">Shortcut clash</span>}
    </div>
  );

  return (
    <div class="workspace" ref={workspace} style={{ '--tree-w': `${treeWidth}px` }}>
      {/* The page heading, for screen readers; the snippet name below is an editable field. */}
      <h1 class="sr-only">Snippets</h1>
      <aside class="tree" aria-label="Folders and snippets">
        <div class="tree-head">
          <input
            class="search"
            type="search"
            placeholder="Search snippets"
            aria-label="Search snippets"
            value={q}
            onInput={(e) => setQ(e.currentTarget.value)}
          />
          {chosen.length > 0 ? (
            <div class="row select-bar" role="toolbar" aria-label="Selected snippets">
              <strong aria-live="polite">{chosen.length} selected</strong>
              <select
                class="select small"
                aria-label="Move the selected snippets to"
                value=""
                onChange={(e) => e.currentTarget.value && moveTo(chosen, e.currentTarget.value)}
              >
                <option value="">Move to…</option>
                {folders
                  .filter((f) => !f.readOnly)
                  .map((f) => (
                    <option value={f.id}>{f.name}</option>
                  ))}
              </select>
              <button class="ab-btn small ghost" onClick={deletePicked}>
                Delete
              </button>
              <button class="ab-linkbtn" onClick={clearPicks}>
                Cancel
              </button>
            </div>
          ) : (
            <div class="row">
              <button class="ab-btn small" onClick={() => newSnippet()}>
                New snippet
              </button>
              <button class="ab-btn small ghost" onClick={newFolder}>
                New folder
              </button>
              <button class="ab-btn small ghost" onClick={() => importFromFile(update, toast)} title="Import snippets from a JSON file">
                Import
              </button>
            </div>
          )}
        </div>
        <div class="tree-body">
          {results ? (
            results.length ? (
              results.map((r) => row(r.snippet))
            ) : (
              <p class="empty-note">No snippets match.</p>
            )
          ) : (
            folders.map((f) => {
              const items = byFolder.get(f.id) || [];
              const open = !closed.has(f.id);
              return (
                <div>
                  <div
                    class={'folder-row' + (open ? ' open' : '') + (dropOn === f.id ? ' drop' : '')}
                    onClick={() => toggle(f.id)}
                    draggable={!f.subscriptionId}
                    onDragStart={(e) => {
                      dragging.current = { kind: 'folder', id: f.id };
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', f.name);
                    }}
                    onDragEnd={() => {
                      dragging.current = null;
                      setDropOn(null);
                    }}
                    onDragOver={dragOver(f)}
                    onDragLeave={(e) => !e.currentTarget.contains(/** @type {Node} */ (e.relatedTarget)) && setDropOn(null)}
                    onDrop={drop(f)}
                  >
                    <button
                      class="folder-toggle"
                      aria-expanded={open}
                      aria-keyshortcuts={f.subscriptionId ? undefined : 'Alt+ArrowUp Alt+ArrowDown'}
                      title={f.subscriptionId ? undefined : 'Drag, or press Alt and an arrow key, to change the order'}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(f.id);
                      }}
                      onKeyDown={(e) => {
                        if (!e.altKey || f.subscriptionId || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                        e.preventDefault();
                        const at = folders.findIndex((x) => x.id === f.id) + (e.key === 'ArrowUp' ? -1 : 1);
                        if (at < 0 || at >= folders.length) return;
                        placeFolder(f.id, at);
                        toast(`Moved ${f.name} ${e.key === 'ArrowUp' ? 'up' : 'down'}`);
                        const el = e.currentTarget;
                        setTimeout(() => el.focus(), 0);
                      }}
                    >
                      <span class="caret" aria-hidden="true" />
                      <FolderIcon name={f.icon} colour={f.colour} />
                      <span>{f.name}</span>
                    </button>
                    {f.subscriptionId && <span class="tag">Shared</span>}
                    {f.disabled && <span class="tag">Off</span>}
                    <span class="count">{items.length}</span>
                    <button
                      class="gear"
                      title="Folder settings"
                      aria-label={`Settings for ${f.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFolderDlg(f);
                      }}
                    >
                      ⋯
                    </button>
                  </div>
                  {open && items.map(row)}
                  {open && !items.length && !f.readOnly && (
                    <button class="ab-linkbtn tree-add" onClick={() => newSnippet(f.id)}>
                      Add a snippet
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
      <Resizer
        label="Width of the snippet list"
        value={treeWidth}
        min={220}
        max={560}
        step={20}
        unit=" pixels"
        fromPointer={(x) => x - workspace.current.getBoundingClientRect().left}
        onChange={setTreeWidth}
        onReset={() => setTreeWidth(300)}
      />
      {snippet ? (
        <Editor
          key={snippet.id}
          lib={lib}
          update={update}
          snippet={snippet}
          conflicts={conflicts}
          toast={toast}
          onDelete={del}
          onDuplicate={duplicate}
        />
      ) : (
        <div class="main">
          <div class="empty empty-editor">
            <div class="empty-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M4 6h16M4 12h10M4 18h7" />
                <path d="M17 15l3 3-3 3" />
              </svg>
            </div>
            <h2>{lib.snippets.length ? 'Pick a snippet to edit' : 'Make your first snippet'}</h2>
            <p class="muted">
              {lib.snippets.length ? 'Or make a new one.' : 'Text you type often, saved with a short shortcut.'}
              <br />
              Press <kbd>{getPlatform().os === 'mac' ? 'Cmd' : 'Ctrl'}</kbd> <kbd>Shift</kbd>{' '}
              <kbd>{getPlatform().kind === 'extension' ? 'Space' : '/'}</kbd>{' '}
              {getPlatform().kind === 'extension' ? 'in the browser' : 'in any app'} to search your snippets.
            </p>
            <div class="row">
              <button class="ab-btn" onClick={() => newSnippet()}>
                New snippet
              </button>
              <button class="ab-btn ghost" onClick={() => importFromFile(update, toast)}>
                Import from a file
              </button>
            </div>
          </div>
        </div>
      )}
      {folderDlg && <FolderDialog lib={lib} folder={folderDlg} update={update} toast={toast} onClose={() => setFolderDlg(null)} />}
    </div>
  );
}
