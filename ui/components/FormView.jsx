import { useState, useEffect, useRef, useMemo } from 'preact/hooks';
import { renderSnippet, buildInsertion, canInsert, clickButton, newState } from '../../core/render.js';
import { sanitizeHtml, sanitizeSteps } from '../sanitize.js';
import { unapprovedHosts, HOST_NOT_ALLOWED } from '../../core/library.js';

// Turns the flat segment list into nested groups for notes, links and toggles.
function nest(segments) {
  const root = { kind: 'root', children: [] };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  for (const s of segments) {
    if (s.t === 'notestart') {
      const n = { kind: 'note', seg: s, children: [] };
      top().children.push(n);
      stack.push(n);
    } else if (s.t === 'linkstart') {
      const n = { kind: 'link', seg: s, children: [] };
      top().children.push(n);
      stack.push(n);
    } else if (s.t === 'groupstart') {
      const n = { kind: 'group', seg: s, children: [] };
      top().children.push(n);
      stack.push(n);
    } else if (
      (s.t === 'noteend' && top().kind === 'note') ||
      (s.t === 'linkend' && top().kind === 'link') ||
      (s.t === 'groupend' && top().kind === 'group')
    )
      stack.pop();
    else if (s.t !== 'noteend' && s.t !== 'linkend' && s.t !== 'groupend') top().children.push({ kind: 'seg', seg: s });
  }
  return root.children;
}

const KEY_LABELS = {
  tab: 'Tab',
  enter: 'Enter',
  space: 'Space',
  backspace: 'Backspace',
  leftarrow: '←',
  rightarrow: '→',
  uparrow: '↑',
  downarrow: '↓',
};

function Field({ seg, onChange, autoFocus, first }) {
  const ref = useRef(null);
  useEffect(() => {
    if (autoFocus && first && ref.current) {
      ref.current.focus();
      if (ref.current.select && seg.kind === 'text') ref.current.select();
    }
  }, []);
  const invalid = seg.error ? ' invalid' : '';
  const label = seg.name || undefined;
  let el;
  switch (seg.kind) {
    case 'text': {
      const size = Math.max(4, Math.min(80, seg.cols || Math.max(String(seg.value || '').length + 2, (seg.name || '').length + 2, 10)));
      el = (
        <input
          ref={ref}
          class={'ab-field' + invalid}
          aria-label={label}
          placeholder={seg.name || ''}
          size={size}
          value={seg.value}
          onInput={(e) => onChange(seg.id, e.currentTarget.value)}
          data-field="1"
        />
      );
      break;
    }
    case 'paragraph':
      el = (
        <textarea
          ref={ref}
          class={'ab-field' + invalid}
          aria-label={label}
          placeholder={seg.name || ''}
          rows={seg.rows || 3}
          cols={seg.cols || 40}
          value={seg.value}
          onInput={(e) => onChange(seg.id, e.currentTarget.value)}
          data-field="1"
        />
      );
      break;
    case 'menu':
      if (seg.multiple) {
        const vals = Array.isArray(seg.value) ? seg.value : [];
        el = (
          <span class="ab-multi" role="group" aria-label={label}>
            {seg.options.map((o, i) => {
              const on = vals.includes(o);
              return (
                <button
                  type="button"
                  ref={i === 0 ? ref : undefined}
                  class={'ab-chip' + (on ? ' on' : '')}
                  aria-pressed={on}
                  onClick={() => onChange(seg.id, on ? vals.filter((v) => v !== o) : [...vals, o])}
                >
                  {seg.optionLabels ? seg.optionLabels[i] : o}
                </button>
              );
            })}
          </span>
        );
      } else {
        el = (
          <select
            ref={ref}
            class={'ab-field' + invalid}
            aria-label={label}
            value={seg.value}
            onChange={(e) => onChange(seg.id, e.currentTarget.value)}
            data-field="1"
            style={seg.cols ? `width:${seg.cols}ch` : undefined}
          >
            {!seg.options.includes(seg.value) && <option value={seg.value}>{seg.value}</option>}
            {seg.options.map((o, i) => (
              <option value={o}>{seg.optionLabels ? seg.optionLabels[i] : o}</option>
            ))}
          </select>
        );
      }
      break;
    case 'date': {
      const type = seg.mode === 'time' ? 'time' : seg.mode === 'datetime' ? 'datetime-local' : 'date';
      el = (
        <input
          ref={ref}
          type={type}
          class={'ab-field' + invalid}
          aria-label={label}
          value={seg.value}
          min={seg.start}
          max={seg.end}
          onInput={(e) => e.currentTarget.value && onChange(seg.id, e.currentTarget.value)}
          data-field="1"
          title={seg.display}
        />
      );
      break;
    }
    case 'toggle':
      el = (
        <label class={'ab-toggle' + (seg.value ? ' on' : '')}>
          <input ref={ref} type="checkbox" checked={seg.value} onChange={(e) => onChange(seg.id, e.currentTarget.checked)} data-field="1" />
          <span class="ab-switch" aria-hidden="true" />
          {seg.name || 'Include'}
        </label>
      );
      break;
    default:
      el = null;
  }
  if (seg.error)
    return (
      <span class="ab-field-wrap">
        {el}
        <span class="ab-field-err">{seg.error}</span>
      </span>
    );
  return el;
}

// A {cursor} between two pieces of rich text would otherwise break the paragraph it sits in, so it
// rides inside the neighbouring HTML as a private-use marker that is swapped in after sanitising.
const CURSOR_MARK = '\uE000';
const CURSOR_HTML = '<span class="ab-cursor" title="Cursor ends here"></span>';
const isHtml = (n) => n && n.kind === 'seg' && n.seg.t === 'text' && n.seg.html;
function foldCursors(nodes) {
  const out = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.kind === 'seg' && n.seg.t === 'cursor') {
      const prev = out[out.length - 1];
      if (isHtml(prev)) {
        out[out.length - 1] = { ...prev, seg: { ...prev.seg, v: prev.seg.v + CURSOR_MARK } };
        continue;
      }
      if (isHtml(nodes[i + 1])) {
        nodes = nodes.slice();
        nodes[i + 1] = { ...nodes[i + 1], seg: { ...nodes[i + 1].seg, v: CURSOR_MARK + nodes[i + 1].seg.v } };
        continue;
      }
    }
    out.push(n);
  }
  return out;
}

function Nodes({ nodes, rich, onChange, onButton, autoFocus, firstFieldId }) {
  return foldCursors(nodes).map((n) => {
    if (n.kind === 'note') {
      const s = n.seg;
      if (!s.preview) return null;
      return (
        <span class={`ab-note ${s.color || ''}`} title={s.insert ? 'Note: inserted' : 'Note: shown here only, not inserted'}>
          <Nodes nodes={n.children} rich={rich} onChange={onChange} onButton={onButton} autoFocus={autoFocus} firstFieldId={firstFieldId} />
        </span>
      );
    }
    if (n.kind === 'link')
      return (
        <a href={n.seg.url} target="_blank" rel="noreferrer" onClick={(e) => e.preventDefault()}>
          <Nodes nodes={n.children} rich={rich} onChange={onChange} onButton={onButton} autoFocus={autoFocus} firstFieldId={firstFieldId} />
        </a>
      );
    if (n.kind === 'group')
      return (
        <span class={'ab-group' + (n.seg.on ? '' : ' off')}>
          <Nodes nodes={n.children} rich={rich} onChange={onChange} onButton={onButton} autoFocus={autoFocus} firstFieldId={firstFieldId} />
        </span>
      );
    const s = n.seg;
    switch (s.t) {
      case 'text':
        return s.html ? (
          <span class="ab-user-content" dangerouslySetInnerHTML={{ __html: sanitizeHtml(s.v).split(CURSOR_MARK).join(CURSOR_HTML) }} />
        ) : (
          <span class="ab-t">{s.v}</span>
        );
      case 'field':
        return <Field key={s.id} seg={s} onChange={onChange} autoFocus={autoFocus} first={s.id === firstFieldId} />;
      case 'error':
        if (String(s.msg).includes(HOST_NOT_ALLOWED))
          return <span class="ab-err warning">Waiting for you to allow {String(s.msg).split(HOST_NOT_ALLOWED)[1]}</span>;
        return (
          <span class={`ab-err ${s.type || 'error'}`} role={s.type === 'error' ? 'alert' : undefined}>
            {s.msg}
          </span>
        );
      case 'cursor':
        return <span class="ab-cursor" title="Cursor ends here" />;
      case 'action': {
        if (s.action === 'key')
          return (
            <span class="ab-action">
              Key:{' '}
              {s.combo
                .split('-')
                .map((k) => KEY_LABELS[k] || k)
                .join(' + ')}
            </span>
          );
        if (s.action === 'wait') return <span class="ab-action">Wait {s.ms >= 1000 ? `${s.ms / 1000}s` : `${s.ms}ms`}</span>;
        if (s.action === 'click') return <span class="ab-action">Click {s.selector || s.xpath || 'focused element'}</span>;
        if (s.action === 'urlsend') return <span class="ab-action">Send to {s.url}</span>;
        return null;
      }
      case 'button':
        return (
          <button type="button" class="ab-btn small ghost" disabled={s.disabled} onClick={() => onButton(s.id)}>
            {s.label}
          </button>
        );
      case 'image':
        return <img src={s.src} width={s.width || undefined} height={s.height || undefined} alt={s.alt || ''} />;
      case 'loading':
        return <span class="ab-loading">{s.label}</span>;
      default:
        return null;
    }
  });
}

/**
 * Live form for a snippet. The parent owns `state` (from newState()) so it survives re-renders.
 */
/**
 * @param {{ snippet: any, library: any, env: any, trigger?: string, state?: any, onInsert?: (steps: any, meta?: any) => void,
 *   onCancel?: () => void, showHead?: boolean, showFoot?: boolean, showHint?: boolean, autoFocus?: boolean,
 *   insertLabel?: string, onResult?: (result: any) => void }} props
 */
export function FormView({
  snippet,
  library,
  env,
  trigger,
  state: externalState,
  onInsert,
  onCancel,
  showHead = true,
  showFoot = true,
  showHint = true,
  autoFocus = true,
  insertLabel = 'Insert',
  onResult,
}) {
  const [, setVer] = useState(0); // bumped to draw the form again
  const stateRef = useRef(externalState || newState());
  useEffect(() => {
    if (externalState) stateRef.current = externalState;
  }, [externalState]);
  const state = externalState || stateRef.current;
  const fullEnv = useMemo(() => ({ ...env, onAsync: () => setVer((v) => v + 1), notify: env?.notify }), [env]);

  let result;
  try {
    result = renderSnippet(snippet, { state, env: fullEnv, library, trigger });
  } catch (e) {
    result = { segments: [{ t: 'error', msg: e.message }], fields: [], errors: [{ msg: e.message }], pending: false, rich: false };
  }
  useEffect(() => {
    onResult && onResult(result);
  });

  const onChange = (id, value) => {
    state.values.set(id, value);
    state.touched.add(id);
    setVer((v) => v + 1);
  };
  const onButton = (id) => {
    try {
      clickButton(snippet, { state, env: fullEnv, library, trigger }, id);
    } catch (e) {
      fullEnv.notify && fullEnv.notify(e.message);
    }
    setVer((v) => v + 1);
  };
  // web hosts this snippet wants to contact that the user has not allowed yet
  const [allowed, setAllowed] = useState([]);
  const hosts = unapprovedHosts(result, library?.settings).filter((h) => !allowed.includes(h));
  const allowHost = async (host) => {
    try {
      await env.allowHost(host);
    } catch (e) {
      fullEnv.notify && fullEnv.notify(e.message);
      return;
    }
    setAllowed((a) => [...a, host]);
    for (const [k, e] of state.cache) if (e.status === 'error' && String(e.error).includes(HOST_NOT_ALLOWED + host)) state.cache.delete(k);
    setVer((v) => v + 1);
  };
  const ok = canInsert(result) && hosts.length === 0;
  const doInsert = () => {
    if (ok && onInsert) onInsert(sanitizeSteps(buildInsertion(result)), result);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape' && onCancel) {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      doInsert();
    } else if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && onInsert) {
      e.preventDefault();
      doInsert();
    }
  };

  const blockMsg = hosts.length
    ? 'Allow the web address above, or cancel'
    : result.pending
      ? 'Waiting for data to load'
      : result.segments.find((s) => s.t === 'error' && (!s.user || s.block))?.msg ||
        (result.fields.find((f) => f.error) ? 'Fix the highlighted field' : '');
  const firstFieldId = result.fields[0]?.id;

  return (
    <div class="ab-form ab-root" onKeyDown={onKeyDown}>
      {showHead && (
        <div class="ab-form-head">
          <div class="ab-form-title">{snippet.name || 'Snippet'}</div>
          {snippet.shortcut && <span class="ab-form-shortcut">{snippet.shortcut}</span>}
        </div>
      )}
      <div class="ab-form-body">
        {hosts.length > 0 && (
          <div class="ab-hostbar" role="alert">
            <p>
              This snippet wants to contact {hosts.length === 1 ? 'a web address' : 'web addresses'} you have not used before. Allow only
              addresses you trust, as the snippet can send what you type there.
            </p>
            <div class="ab-hostbar-row">
              {hosts.map((h) =>
                env?.allowHost ? (
                  <button type="button" class="ab-btn small" onClick={() => allowHost(h)}>
                    Allow {h}
                  </button>
                ) : (
                  <span class="ab-form-shortcut">{h}</span>
                ),
              )}
            </div>
          </div>
        )}
        <div class={'ab-preview' + (result.rich ? ' rich' : '')}>
          <Nodes
            nodes={nest(result.segments)}
            rich={result.rich}
            onChange={onChange}
            onButton={onButton}
            autoFocus={autoFocus}
            firstFieldId={firstFieldId}
          />
        </div>
      </div>
      {showFoot && (
        <div class="ab-form-foot">
          {ok ? (
            !showHint ? (
              <span class="ab-hint" />
            ) : (
              <span class="ab-hint">
                <span class="ab-kbd">{/Mac/.test(navigator.platform) ? 'Cmd' : 'Ctrl'}</span> + <span class="ab-kbd">Enter</span> to insert
                · <span class="ab-kbd">Esc</span> to cancel
              </span>
            )
          ) : (
            <span class="ab-block" role="status">
              {blockMsg || 'This snippet cannot be inserted yet'}
            </span>
          )}
          {onCancel && (
            <button type="button" class="ab-btn ghost" onClick={onCancel}>
              Cancel
            </button>
          )}
          {onInsert && (
            <button type="button" class="ab-btn" disabled={!ok} onClick={doInsert}>
              {insertLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Snippet search used by the assistant (desktop hotkey, extension hotkey and popup). */
/**
 * @param {{ library: any, search: (library: any, query: string, limit?: number) => any[], onChoose: (snippet: any) => void,
 *   onClose: () => void, onOpenDashboard?: () => void, onSaveSelection?: () => void, hotkeyLabel?: string }} props
 */
export function Assistant({ library, search, onChoose, onClose, onOpenDashboard, onSaveSelection, hotkeyLabel }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  useEffect(() => {
    inputRef.current && inputRef.current.focus();
  }, []);
  const results = useMemo(() => search(library, q, 60), [library, q]);
  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    const el = listRef.current && listRef.current.querySelectorAll('.ab-assist-item')[active];
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [active]);
  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[active]) onChoose(results[active].snippet);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose && onClose();
    }
  };
  const preview = (s) =>
    (s.content || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\{[^}]*\}/g, previewOf)
      .replace(/\s+/g, ' ')
      .replace(/(…\s*)+/g, '… ')
      .trim()
      .slice(0, 140);
  return (
    <div class="ab-assist ab-root">
      <div class="ab-assist-search">
        <svg class="ab-assist-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" />
        </svg>
        <input
          ref={inputRef}
          value={q}
          placeholder="Search snippets by name, shortcut or text"
          aria-label="Search snippets"
          onInput={(e) => setQ(e.currentTarget.value)}
          onKeyDown={onKey}
        />
      </div>
      <ul class="ab-assist-list" ref={listRef} role="listbox">
        {results.length === 0 && <li class="ab-assist-empty">No snippets match "{q}".</li>}
        {results.map((r, i) => [
          // Before anything is typed: Pinned and Recent come first, under small headings
          r.group !== results[i - 1]?.group && (r.group || i > 0) && (
            <li class="ab-assist-group" role="presentation">
              {r.group || 'All snippets'}
            </li>
          ),
          <li
            class={'ab-assist-item' + (i === active ? ' active' : '')}
            role="option"
            aria-selected={i === active}
            onMouseEnter={() => setActive(i)}
            onMouseDown={(e) => {
              e.preventDefault();
              onChoose(r.snippet);
            }}
          >
            <span class="ab-assist-name">{r.snippet.name || 'Untitled snippet'}</span>
            <span class="ab-assist-sc">{r.snippet.shortcut}</span>
            <span class="ab-assist-sub">
              {r.folder ? r.folder.name + ' · ' : ''}
              {preview(r.snippet)}
            </span>
          </li>,
        ])}
      </ul>
      <div class="ab-assist-foot">
        <span>
          <span class="ab-kbd">↑</span> <span class="ab-kbd">↓</span> to move
        </span>
        <span>
          <span class="ab-kbd">Enter</span> to insert
        </span>
        <span class="spacer" />
        {hotkeyLabel && <span>{hotkeyLabel}</span>}
        {onSaveSelection && (
          <button type="button" class="ab-linkbtn" onClick={onSaveSelection}>
            Save selected text
          </button>
        )}
        {onOpenDashboard && (
          <button type="button" class="ab-linkbtn" onClick={onOpenDashboard}>
            Open dashboard
          </button>
        )}
      </div>
    </div>
  );
}

// What a command looks like in a one-line preview: a field shows its default (or first choice, or its
// name), commands that insert nothing are left out, and anything else is an ellipsis.
const SILENT = /^(end\w*|if|elseif|else|note|key|wait|click|repeat|cursor|site|urlsend)$/;
function previewOf(cmd) {
  const m = cmd.match(/^\{\s*(=|[\w-]+)\s*:?([\s\S]*)\}$/);
  if (!m) return '…';
  const [, id, rest] = m;
  if (SILENT.test(id)) return ' ';
  const parts = rest
    .split(/(?<!\\);/)
    .map((p) => p.trim())
    .filter(Boolean);
  const setting = (key) => parts.find((p) => new RegExp(`^${key}\\s*=`).test(p))?.replace(/^[\w ]+=\s*/, '');
  if (!id.startsWith('form')) return '…';
  return setting('default') || parts.find((p) => !/^[\w ]+=/.test(p)) || setting('name') || '…';
}
