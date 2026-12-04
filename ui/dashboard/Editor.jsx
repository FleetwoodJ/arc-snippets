// The snippet editor page: name, shortcut, body, preview and actions. Its text areas and menus
// are in EditorFields.jsx and its dialogs in EditorDialogs.jsx.
import { useState, useEffect, useRef, useMemo } from 'preact/hooks';
import { FormView } from '../components/FormView.jsx';
import { buildCommand } from '../commandDefs.js';
import { newState, stripHtml, escapeHtml } from '../../core/render.js';
import { getPlatform } from '../platform.js';
import { buildEnv } from '../env.js';
import { saveSnippet } from '../../core/library.js';
import { freeShortcut, suggestShortcuts } from '../../core/matcher.js';
import { ask, askText } from './dialogs.jsx';
import { Resizer, useStoredNumber } from './ui.jsx';
import { MAX_IMAGE, CodeEditor, RichEditor, InsertMenu, MoreMenu } from './EditorFields.jsx';
import { CommandDialog, HistoryDialog, CommentsDialog, AiDialog } from './EditorDialogs.jsx';

export function Editor({ lib, update, snippet, conflicts, toast, onDelete, onDuplicate }) {
  const folder = lib.folders.find((f) => f.id === snippet.folderId);
  const readOnly = !!folder?.readOnly;
  const [draft, setDraft] = useState(snippet);
  const [dialog, setDialog] = useState(null);
  const [previewKey, setPreviewKey] = useState(0);
  const splitRef = useRef(null);
  const [split, setSplit] = useStoredNumber('arc-editor-split', 50);
  const stateRef = useRef(newState());
  const taRef = useRef(null);
  const richRef = useRef(null);
  const saveTimer = useRef(null);
  const pending = useRef(null); // the latest edit, until it is written
  const [saveState, setSaveState] = useState(''); // '', 'saving' or 'saved'
  const savedSel = useRef(null);

  useEffect(() => {
    setDraft(snippet);
    stateRef.current = newState();
    setPreviewKey((k) => k + 1);
  }, [snippet.id]);
  // Changes made elsewhere (Undo, a shared library update) show here, unless there is an unsaved edit.
  useEffect(() => {
    if (pending.current) return;
    if (['content', 'name', 'shortcut', 'rich', 'folderId', 'disabled'].some((k) => snippet[k] !== draft[k])) setDraft(snippet);
  }, [snippet.updated, snippet.folderId, snippet.disabled]);
  // Write the latest edit now, rather than lose it when another snippet is opened.
  const flush = () => {
    clearTimeout(saveTimer.current);
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    // pinning is saved on its own (togglePin), so an edit never puts back an older pin
    const { pinned: _pinned, ...edit } = next;
    update((l) => saveFns.save(l, edit, lib.profile?.name), { immediate: true });
  };
  useEffect(() => flush, []);

  const commit = (next) => {
    setDraft(next);
    pending.current = next;
    setSaveState('saving');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      flush();
      setSaveState('saved');
    }, 500);
  };
  const set = (patch) => {
    if (!readOnly) commit({ ...draft, ...patch });
  };

  // Pinned snippets come first in search, before anything is typed. Kept on the snippet, so it syncs.
  const togglePin = () =>
    update((l) => {
      const x = l.snippets.find((y) => y.id === snippet.id);
      if (!x) return;
      x.pinned = !x.pinned;
      x.updated = Date.now();
    });

  const insertText = (text) => {
    if (readOnly) return;
    if (draft.rich) {
      const el = richRef.current;
      el.focus();
      const sel = window.getSelection();
      if (savedSel.current) {
        sel.removeAllRanges();
        sel.addRange(savedSel.current);
      }
      document.execCommand('insertText', false, text);
      set({ content: el.innerHTML });
    } else {
      const ta = taRef.current;
      ta.focus();
      if (savedSel.current && typeof savedSel.current.start === 'number')
        ta.setSelectionRange(savedSel.current.start, savedSel.current.end);
      if (!document.execCommand('insertText', false, text)) {
        const s = ta.selectionStart,
          e = ta.selectionEnd;
        set({ content: draft.content.slice(0, s) + text + draft.content.slice(e) });
      }
    }
  };
  const rememberSelection = () => {
    if (draft.rich) {
      const sel = window.getSelection();
      if (sel.rangeCount && richRef.current?.contains(sel.anchorNode)) savedSel.current = sel.getRangeAt(0).cloneRange();
    } else if (taRef.current) savedSel.current = { start: taRef.current.selectionStart, end: taRef.current.selectionEnd };
  };

  const toggleRich = async () => {
    if (draft.rich) {
      const ok = await ask({
        title: 'Switch to plain text?',
        message: 'Formatting such as bold, links, tables and images will be removed.',
        confirmLabel: 'Switch to plain text',
        danger: true,
      });
      if (!ok) return;
      set({ rich: false, content: stripHtml(draft.content) });
    } else {
      set({ rich: true, content: escapeHtml(draft.content).replace(/\n/g, '<br>') });
    }
  };
  const fmt = (cmd, arg) => {
    richRef.current?.focus();
    // A dialog may have taken the selection away: put it back where it was
    if (savedSel.current instanceof Range && richRef.current?.contains(savedSel.current.startContainer)) {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedSel.current);
    }
    document.execCommand(cmd, false, arg);
    set({ content: richRef.current.innerHTML });
  };
  const addLink = async () => {
    const url = await askText({
      title: 'Add a link',
      label: 'Link address',
      placeholder: 'https://',
      confirmLabel: 'Add link',
      validate: (v) => (/^(https?:|mailto:|tel:)/i.test(v.trim()) ? '' : 'Start with https://, mailto: or tel:'),
    });
    if (url) fmt('createLink', url);
  };
  const addImage = async () => {
    const choice = await askText({
      title: 'Add an image',
      label: 'Image address',
      message: 'Paste the address of an image, or leave this blank to choose a file.',
      placeholder: 'https://',
      confirmLabel: 'Continue',
      required: false,
    });
    if (choice === null) return;
    if (choice) return fmt('insertImage', choice);
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const f = input.files[0];
      if (!f) return;
      if (f.size > MAX_IMAGE) {
        toast('Choose an image under 1.5 MB');
        return;
      }
      const r = new FileReader();
      r.onload = () => fmt('insertImage', r.result);
      r.readAsDataURL(f);
    };
    input.click();
  };
  const addTable = () =>
    fmt('insertHTML', '<table><tr><th>Heading</th><th>Heading</th></tr><tr><td>Cell</td><td>Cell</td></tr></table><br>');

  const conflict = conflicts.get(snippet.id);
  // Shortcut ideas from the name, none of which clashes, while the snippet has no shortcut
  const ideas = useMemo(() => (draft.shortcut ? [] : suggestShortcuts(lib, draft)), [draft.shortcut, draft.name, lib.snippets]);
  const suggestion = useMemo(() => (conflict ? freeShortcut(lib, draft) : ''), [conflict, draft.shortcut, lib.snippets]);
  const env = useMemo(
    () => buildEnv(lib, getPlatform(), { notify: toast }),
    [lib.settings.locale, lib.profile, lib.settings.packs, previewKey],
  );

  return (
    <div class="editor">
      <div class="editor-top">
        <div class="editor-title">
          <input
            class="name"
            value={draft.name}
            placeholder="Snippet name"
            aria-label="Snippet name"
            readOnly={readOnly}
            onInput={(e) => set({ name: e.currentTarget.value })}
          />
          <span class="save-state" aria-live="polite">
            {readOnly ? '' : saveState === 'saving' ? 'Saving' : saveState === 'saved' ? 'Saved' : ''}
          </span>
          <span class="editor-actions">
            <button class="ab-btn small ghost" onClick={() => setDialog({ kind: 'history' })} title="Change history">
              History{draft.history?.length ? ` (${draft.history.length})` : ''}
            </button>
            <button class="ab-btn small ghost" onClick={() => setDialog({ kind: 'comments' })}>
              Comments{draft.comments?.length ? ` (${draft.comments.length})` : ''}
            </button>
            <MoreMenu
              items={[
                !readOnly && [snippet.pinned ? 'Unpin from search' : 'Pin to the top of search', togglePin],
                ['Duplicate', onDuplicate],
                !readOnly && ['Delete snippet', onDelete, true],
              ]}
            />
          </span>
        </div>
        <div class="editor-meta">
          <label class="lbl">
            Shortcut
            <input
              class="input mono w-shortcut"

              value={draft.shortcut}
              placeholder="/shortcut"
              readOnly={readOnly}
              onInput={(e) => set({ shortcut: e.currentTarget.value.replace(/\s/g, '') })}
            />
          </label>
          <label class="lbl">
            Folder
            <select class="select" value={draft.folderId} disabled={readOnly} onChange={(e) => set({ folderId: e.currentTarget.value })}>
              {lib.folders
                .filter((f) => !f.readOnly || f.id === draft.folderId)
                .map((f) => (
                  <option value={f.id}>{f.name}</option>
                ))}
            </select>
          </label>
          <label class={'ab-toggle field-toggle' + (draft.disabled ? '' : ' on')}>
            <input
              type="checkbox"
              checked={!draft.disabled}
              disabled={readOnly}
              onChange={(e) => set({ disabled: !e.currentTarget.checked })}
            />
            <span class="ab-switch" aria-hidden="true" />
            {draft.disabled ? 'Shortcut off' : 'Shortcut on'}
          </label>
          {conflict && (
            <span class="warn field-note clash-note">
              <span>
                Clashes with{' '}
                {conflict.map((c, i) => (
                  <>
                    {i > 0 && ', '}
                    <a href={`#/snippets/${c.folderId}/${c.id}`} title={`Open ${c.name || 'that snippet'}`}>
                      {c.shortcut}
                    </a>
                  </>
                ))}
                . Shortcuts must be unique and not the start of another.
              </span>
              {suggestion && !readOnly && (
                <button class="ab-linkbtn" onClick={() => set({ shortcut: suggestion })}>
                  Use {suggestion}
                </button>
              )}
            </span>
          )}
          {!draft.shortcut && !readOnly && ideas.length > 0 && (
            <span class="field-note shortcut-ideas">
              <span class="muted">Try</span>
              {ideas.map((c) => (
                <button type="button" class="ab-btn ghost small mono" onClick={() => set({ shortcut: c })}>
                  {c}
                </button>
              ))}
            </span>
          )}
          {readOnly && (
            <span class="pill field-note">
              <span class="led off" />
              Shared with you as viewer, read only
            </span>
          )}
        </div>
      </div>
      {!readOnly && (
        <div class="toolbar" onMouseDown={rememberSelection}>
          <InsertMenu
            onPick={(def) => {
              rememberSelection();
              if (!def.fields.length) insertText(buildCommand(def, {}));
              else setDialog({ kind: 'cmd', def });
            }}
          />
          <span class="sep" />
          <button
            class={'tb' + (draft.rich ? ' on' : '')}
            onClick={toggleRich}
            title="Rich text keeps bold, links, lists, tables and images"
            aria-pressed={!!draft.rich}
          >
            Rich text
          </button>
          {draft.rich && (
            <>
              <button class="tb" onClick={() => fmt('bold')} title="Bold">
                <b>B</b>
              </button>
              <button class="tb" onClick={() => fmt('italic')} title="Italic (in your snippet text)">
                I
              </button>
              <button class="tb" onClick={() => fmt('underline')} title="Underline">
                <u>U</u>
              </button>
              <button class="tb" onClick={() => fmt('insertUnorderedList')}>
                List
              </button>
              <button class="tb" onClick={() => fmt('insertOrderedList')}>
                1. List
              </button>
              <button class="tb" onClick={addLink}>
                Link
              </button>
              <button class="tb" onClick={addImage}>
                Image
              </button>
              <button class="tb" onClick={addTable}>
                Table
              </button>
              <button class="tb" onClick={() => fmt('removeFormat')}>
                Clear
              </button>
            </>
          )}
          <span class="spacer" />
          {getPlatform().aiComplete && lib.settings.ai?.hasKey && (
            <button class="tb" onClick={() => setDialog({ kind: 'ai' })}>
              Draft with AI
            </button>
          )}
        </div>
      )}
      <div class="split resizable" ref={splitRef} style={{ '--split-left': `${split}%` }}>
        <Resizer
          label="Width of the snippet and preview"
          value={split}
          min={25}
          max={75}
          step={5}
          unit=" percent for the snippet"
          fromPointer={(x) => {
            const r = splitRef.current.getBoundingClientRect();
            return ((x - r.left) / r.width) * 100;
          }}
          onChange={setSplit}
          onReset={() => setSplit(50)}
        />
        <div class="pane">
          <div class="pane-head">Snippet</div>
          <div class="pane-body">
            {draft.rich ? (
              <RichEditor value={draft.content} editorRef={richRef} readOnly={readOnly} onChange={(c) => set({ content: c })} />
            ) : (
              <CodeEditor value={draft.content} textareaRef={taRef} readOnly={readOnly} onChange={(c) => set({ content: c })} />
            )}
          </div>
        </div>
        <div class="pane preview-pane">
          <div class="pane-head">
            Preview <span class="spacer" />
            <button
              class="ab-linkbtn pane-note"
              onClick={() => {
                stateRef.current = newState();
                setPreviewKey((k) => k + 1);
              }}
            >
              Reset form
            </button>
          </div>
          <div class="pane-body">
            <FormView
              key={previewKey}
              snippet={draft}
              library={lib}
              env={env}
              trigger={draft.shortcut}
              state={stateRef.current}
              showHead={false}
              showHint={false}
              autoFocus={false}
              onInsert={(steps) => {
                const text = steps
                  .filter((s) => s.type === 'insert')
                  .map((s) => s.text)
                  .join('');
                navigator.clipboard.writeText(text).then(
                  () => toast('Copied the result to the clipboard'),
                  () => toast('Could not copy'),
                );
              }}
              insertLabel="Copy result"
            />
          </div>
        </div>
      </div>
      {dialog?.kind === 'cmd' && (
        <CommandDialog
          def={dialog.def}
          onClose={() => setDialog(null)}
          onInsert={(t) => {
            setDialog(null);
            setTimeout(() => insertText(t), 0);
          }}
        />
      )}
      {dialog?.kind === 'history' && (
        <HistoryDialog
          snippet={draft}
          onClose={() => setDialog(null)}
          onRestore={(h) => {
            if (readOnly) return;
            const before = { content: draft.content, name: draft.name, shortcut: draft.shortcut, rich: !!draft.rich };
            commit({ ...draft, content: h.content, name: h.name, shortcut: h.shortcut, rich: !!h.rich });
            flush();
            setSaveState('saved');
            setDialog(null);
            const id = draft.id;
            toast({
              text: 'Version restored',
              action: {
                label: 'Undo',
                run: () =>
                  update(
                    (l) => {
                      const cur = l.snippets.find((x) => x.id === id);
                      if (cur) saveFns.save(l, { ...cur, ...before }, lib.profile?.name);
                    },
                    { immediate: true },
                  ),
              },
            });
          }}
        />
      )}
      {dialog?.kind === 'comments' && (
        <CommentsDialog
          snippet={draft}
          author={lib.profile?.name}
          onClose={() => setDialog(null)}
          onAdd={(text) => {
            const comments = [...(draft.comments || []), { at: Date.now(), author: lib.profile?.name || '', text }];
            const next = { ...draft, comments, updated: Date.now() };
            setDraft(next);
            update((l) => {
              const s = l.snippets.find((x) => x.id === draft.id);
              if (s) {
                s.comments = comments;
                s.updated = Date.now();
              }
            });
          }}
        />
      )}
      {dialog?.kind === 'ai' && (
        <AiDialog
          lib={lib}
          onClose={() => setDialog(null)}
          onUse={(t) => {
            set({ content: draft.rich ? escapeHtml(t).replace(/\n/g, '<br>') : t });
            setDialog(null);
            toast('Draft added. Check it in the preview.');
          }}
        />
      )}
    </div>
  );
}

// indirection so tests and callers can swap the save logic
const saveFns = { save: (l, s, author) => saveSnippet(l, s, { author }) };
