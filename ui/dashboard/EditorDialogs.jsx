// The editor's dialogs: insert a command, version history, comments and writing with AI.
import { useState } from 'preact/hooks';
import { FormView } from '../components/FormView.jsx';
import { buildCommand } from '../commandDefs.js';
import { stripHtml } from '../../core/render.js';
import { getPlatform } from '../platform.js';
import { buildEnv } from '../env.js';
import { Modal } from './ui.jsx';
import { CodeEditor } from './EditorFields.jsx';
import { aiSystemPrompt } from './ai.js';

export function CommandDialog({ def, onInsert, onClose }) {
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

export function HistoryDialog({ snippet, onRestore, onClose }) {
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

export function CommentsDialog({ snippet, author, onAdd, onClose }) {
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

export function AiDialog({ lib, onUse, onClose }) {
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
