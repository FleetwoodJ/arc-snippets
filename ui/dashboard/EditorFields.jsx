// The editor's text areas (code view with highlighting, rich text view) and its toolbar menus.
import { useState, useEffect, useRef, useMemo } from 'preact/hooks';
import { sanitizeHtml } from '../sanitize.js';
import { COMMANDS, COMMAND_GROUPS } from '../commandDefs.js';
import { findCommandEnd } from '../../core/template.js';
import { escapeHtml } from '../../core/render.js';
import { tell } from './dialogs.jsx';

export const MAX_IMAGE = 1.5e6; // bytes; pictures are stored inside the snippet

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
export function CodeEditor({ value, onChange, textareaRef, readOnly }) {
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

export function RichEditor({ value, onChange, editorRef, readOnly }) {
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

export function InsertMenu({ onPick }) {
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

export function MoreMenu({ items }) {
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
