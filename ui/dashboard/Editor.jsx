import { useState, useEffect, useRef, useMemo } from 'preact/hooks';
import { sanitizeHtml } from '../sanitize.js';
import { FormView } from '../components/FormView.jsx';
import { COMMANDS, COMMAND_GROUPS, buildCommand } from '../commandDefs.js';
import { findCommandEnd } from '../../core/template.js';
import { newState, stripHtml, escapeHtml } from '../../core/render.js';
import { getPlatform } from '../platform.js';
import { buildEnv } from '../env.js';
import { saveSnippet } from '../../core/library.js';
import { freeShortcut } from '../../core/matcher.js';
import { ask, askText, tell } from './dialogs.jsx';
import { Modal, Resizer, useStoredNumber } from './ui.jsx';
import { aiSystemPrompt } from './ai.js';

const MAX_IMAGE = 1.5e6; // bytes; pictures are stored inside the snippet

const FORM_CMDS = /^\{\s*(formtext|formparagraph|formmenu|formdate|formtoggle|endformtoggle)\b/;
const RULE_CMDS = /^\{\s*(if|elseif|else|endif|repeat|endrepeat|error|=|run|button|[A-Za-z_][\w]*=)/;

function highlight(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const j = text.indexOf('{', i);
    if (j < 0) {
      out += escapeHtml(text.slice(i));
      break;
    }
    if (j > 0 && text[j - 1] === '\\') {
      out += escapeHtml(text.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    out += escapeHtml(text.slice(i, j));
    const end = findCommandEnd(text, j);
    if (end < 0) {
      out += escapeHtml(text.slice(j));
      break;
    }
    const cmd = text.slice(j, end);
    const cls = FORM_CMDS.test(cmd) ? 'cmd cmd-form' : RULE_CMDS.test(cmd) ? 'cmd cmd-rule' : 'cmd';
    out += `<span class="${cls}">${escapeHtml(cmd)}</span>`;
    i = end;
  }
  return out + '\n';
}

/** @param {{ value: string, onChange: (text: string) => void, textareaRef?: any, readOnly?: boolean }} props */
function CodeEditor({ value, onChange, textareaRef, readOnly }) {
  const preRef = useRef(null);
  const html = useMemo(() => highlight(value), [value]);
  const sync = (e) => {
    if (preRef.current) {
      preRef.current.scrollTop = e.currentTarget.scrollTop;
    }
  };
  const onKeyDown = (e) => {
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      document.execCommand('insertText', false, '  ');
    }
  };
  return (
    <div class="code">
      <pre ref={preRef} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />
      <textarea
        ref={textareaRef}
        value={value}
        readOnly={readOnly}
        spellcheck={false}
        aria-label="Snippet text"
        onInput={(e) => onChange(e.currentTarget.value)}
        onScroll={sync}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}

function RichEditor({ value, onChange, editorRef, readOnly }) {
  const last = useRef(value);
  useEffect(() => {
    if (editorRef.current && value !== last.current) {
      editorRef.current.innerHTML = sanitizeHtml(value);
      last.current = value;
    }
  }, [value]);
  useEffect(() => {
    if (editorRef.current) editorRef.current.innerHTML = sanitizeHtml(value);
  }, []);
  const emit = () => {
    const h = editorRef.current.innerHTML;
    last.current = h;
    onChange(h);
  };
  // Pictures are kept inside the snippet, so very large ones would make the whole library slow to save and share.
  const tooBig = (data) => {
    const big = [...(data?.files || [])].some((f) => f.type.startsWith('image/') && f.size > MAX_IMAGE);
    const html = data?.getData('text/html') || '';
    if (!big && html.length <= MAX_IMAGE * 1.4) return false;
    tell({
      title: 'That picture is too large',
      message:
        'Pictures are saved inside the snippet, so keep each one under 1.5 MB. Make it smaller, or add it with Image and a web address.',
    });
    return true;
  };
  const onDrop = (e) => {
    if (tooBig(e.dataTransfer)) e.preventDefault();
  };
  const onPaste = (e) => {
    if (tooBig(e.clipboardData)) return e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    if (html) {
      e.preventDefault();
      document.execCommand('insertHTML', false, sanitizeHtml(html));
    }
  };
  return (
    <div
      ref={editorRef}
      class="rich-edit ab-user-content"
      contentEditable={!readOnly}
      onInput={emit}
      onBlur={emit}
      onPaste={onPaste}
      onDrop={onDrop}
      role="textbox"
      aria-multiline="true"
      aria-label="Snippet text"
    />
  );
}

// A small dropdown that closes when you click elsewhere or press Escape.
function useDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const esc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return /** @type {[boolean, (v: boolean) => void, any]} */ ([open, setOpen, ref]);
}

function InsertMenu({ onPick }) {
  const [open, setOpen, ref] = useDropdown();
  return (
    <div class="menu-wrap" ref={ref}>
      <button type="button" class={'tb' + (open ? ' on' : '')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span class="plus" aria-hidden="true">
          +
        </span>
        Insert command <span class="chev" aria-hidden="true" />
      </button>
      {open && (
        <div class="menu wide" role="menu">
          {COMMAND_GROUPS.map((g) => (
            <div class="menu-group">
              <div class="menu-head">{g.label}</div>
              {COMMANDS.filter((c) => c.group === g.id).map((c) => (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onPick(c);
                  }}
                >
                  <strong>{c.label}</strong>
                  <span>{c.desc}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MoreMenu({ items }) {
  const [open, setOpen, ref] = useDropdown();
  return (
    <div class="menu-wrap" ref={ref}>
      <button
        type="button"
        class="ab-btn small ghost icon-btn"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        ⋯
      </button>
      {open && (
        <div class="menu right" role="menu">
          {items.filter(Boolean).map(([label, fn, danger]) => (
            <button
              type="button"
              role="menuitem"
              class={danger ? 'danger' : ''}
              onClick={() => {
                setOpen(false);
                fn();
              }}
            >
              <strong>{label}</strong>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CommandDialog({ def, onInsert, onClose }) {
  const [vals, setVals] = useState(() =>
    Object.fromEntries(def.fields.filter((f) => f.default !== undefined).map((f) => [f.key, f.default])),
  );
  const text = buildCommand(def, vals);
  const set = (k, v) => setVals({ ...vals, [k]: v });
  return (
    <Modal
      title={def.label}
      onClose={onClose}
      foot={
        <>
          <span class="spacer" />
          <button class="ab-btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button class="ab-btn" onClick={() => onInsert(text)}>
            Insert
          </button>
        </>
      }
    >
      <p class="muted">{def.desc}</p>
      <div class="form-grid one-col">
        {def.fields.map((f) => (
          <label class="lbl">
            {f.label}
            {f.type === 'bool' ? (
              <span class="check">
                <input
                  type="checkbox"
                  checked={vals[f.key] === 'yes' || vals[f.key] === true}
                  onChange={(e) => set(f.key, e.currentTarget.checked ? 'yes' : 'no')}
                />{' '}
                <span>{f.help || 'Yes'}</span>
              </span>
            ) : f.type === 'select' ? (
              <select class="select" value={vals[f.key] ?? ''} onChange={(e) => set(f.key, e.currentTarget.value)}>
                {f.options.map((o) => (
                  <option value={o}>{o || 'None'}</option>
                ))}
              </select>
            ) : f.type === 'list' || f.type === 'textarea' ? (
              <textarea
                class={'input' + (f.formula ? ' mono' : '')}
                rows={4}
                value={vals[f.key] ?? ''}
                placeholder={f.placeholder}
                onInput={(e) => set(f.key, e.currentTarget.value)}
              />
            ) : (
              <input
                class={'input' + (f.formula ? ' mono' : '')}
                type={/** @type {any} */ (f.type === 'number' ? 'number' : 'text')}
                value={vals[f.key] ?? ''}
                placeholder={f.placeholder}
                onInput={(e) => set(f.key, e.currentTarget.value)}
              />
            )}
            {f.help && f.type !== 'bool' && <span class="small muted plain">{f.help}</span>}
          </label>
        ))}
      </div>
      <h3>Command</h3>
      <pre class="block">{text}</pre>
    </Modal>
  );
}

function HistoryDialog({ snippet, onRestore, onClose }) {
  const items = snippet.history || [];
  return (
    <Modal title="Change history" wide onClose={onClose}>
      {items.length === 0 && (
        <p class="empty-note">No earlier versions yet. One is kept each time you change this snippet, up to the last 50.</p>
      )}
      {items.map((h) => (
        <div class="history-item">
          <div class="row">
            <strong>{new Date(h.at).toLocaleString()}</strong>
            {h.author && <span class="muted">by {h.author}</span>}
            <span class="spacer" />
            <span class="mono muted">{h.shortcut}</span>
            <button class="ab-btn small ghost" onClick={() => onRestore(h)}>
              Restore this version
            </button>
          </div>
          <pre class="block">{h.rich ? stripHtml(h.content) : h.content}</pre>
        </div>
      ))}
    </Modal>
  );
}

function CommentsDialog({ snippet, author, onAdd, onClose }) {
  const [text, setText] = useState('');
  return (
    <Modal
      title="Comments"
      onClose={onClose}
      foot={
        <>
          <span class="spacer" />
          <button
            class="ab-btn"
            disabled={!text.trim()}
            onClick={() => {
              onAdd(text.trim());
              setText('');
            }}
          >
            Add comment
          </button>
        </>
      }
    >
      <p class="muted small">Comments travel with the snippet, so everyone using a shared folder sees them.</p>
      {(snippet.comments || []).length === 0 && <p class="empty-note">No comments yet.</p>}
      {(snippet.comments || []).map((c) => (
        <div class="comment">
          <div class="small">
            <strong>{c.author || 'Someone'}</strong> <span class="muted">{new Date(c.at).toLocaleString()}</span>
          </div>
          <div class="pre-wrap">{c.text}</div>
        </div>
      ))}
      <textarea
        class="input full gap-top"
        aria-label="Add a comment"
        rows={3}

        placeholder={`Comment as ${author || 'you'}`}
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
      />
    </Modal>
  );
}

function AiDialog({ lib, onUse, onClose, toast }) {
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState('');
  const hasKey = !!getPlatform().aiComplete && !!lib.settings.ai?.hasKey;
  const run = async () => {
    setBusy(true);
    setErr('');
    try {
      const text = await getPlatform().aiComplete({ settings: lib.settings.ai, system: aiSystemPrompt(), prompt });
      setDraft(text.replace(/^```[a-z]*\n?|```$/g, '').trim());
    } catch (e) {
      setErr(e.message || String(e));
    }
    setBusy(false);
  };
  return (
    <Modal
      title="Draft a template with AI"
      wide
      onClose={onClose}
      foot={
        <>
          <span class="spacer" />
          <button class="ab-btn ghost" onClick={onClose}>
            Close
          </button>
          {draft && (
            <button class="ab-btn" onClick={() => onUse(draft)}>
              Use this draft
            </button>
          )}
        </>
      }
    >
      {!hasKey && <p class="warn">Add your Anthropic API key in Settings first. It stays on this device.</p>}
      <p class="muted">
        Describe the message and the details that change each time. The draft uses form fields, menus, dates and rules for you.
      </p>
      <textarea
        class="input full"
        rows={4}
        aria-label="Describe the snippet you want"

        placeholder="A reply to a customer whose laptop repair is delayed, with a menu for the reason, the new date, and an optional discount line"
        value={prompt}
        onInput={(e) => setPrompt(e.currentTarget.value)}
      />
      <div class="row gap-y">
        <button class="ab-btn" disabled={!prompt.trim() || busy || !hasKey} onClick={run}>
          {busy ? 'Drafting…' : draft ? 'Draft again' : 'Draft template'}
        </button>
        {err && <span class="warn">{err}</span>}
      </div>
      {draft && (
        <div class="split boxed-split">
          <div class="pane">
            <div class="pane-head">Template</div>
            <div class="pane-body">
              <CodeEditor value={draft} onChange={setDraft} />
            </div>
          </div>
          <div class="pane preview-pane">
            <div class="pane-head">Preview</div>
            <div class="pane-body">
              <FormView
                key={draft}
                snippet={{ name: 'Draft', content: draft }}
                library={lib}
                env={buildEnv(lib, getPlatform(), { clipboard: '' })}
                showHead={false}
                showFoot={false}
                autoFocus={false}
              />
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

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
    update((l) => saveFns.save(l, next, lib.profile?.name), { immediate: true });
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
            <MoreMenu items={[['Duplicate', onDuplicate], !readOnly && ['Delete snippet', onDelete, true]]} />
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
          toast={toast}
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
