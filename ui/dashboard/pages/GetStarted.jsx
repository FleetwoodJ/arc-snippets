// Help, Get started: the Mac permission, the three steps and where to go next. The box to try
// shortcuts in (TryIt) is on Home.
import { useState, useEffect } from 'preact/hooks';
import { go } from '../store.js';
import { FormView } from '../../components/FormView.jsx';
import { uid, saveSnippet, unapprovedHosts, PRODUCT_NAME } from '../../../core/library.js';
import { renderSnippet, buildInsertion, canInsert, newState } from '../../../core/render.js';
import { getPlatform } from '../../platform.js';
import { importFromFile } from '../importer.js';
import { buildEnv } from '../../env.js';
import { modKey } from './common.jsx';
import { Icon } from '../ui.jsx';

export function GetStarted({ lib, update, toast }) {
  const p = getPlatform();
  const newSnippet = () => {
    const folder = lib.folders.find((f) => !f.readOnly) || lib.folders[0];
    const id = uid('s_');
    update((l) => saveSnippet(l, { id, folderId: folder.id, name: 'New snippet', shortcut: '', content: '', rich: false }), {
      immediate: true,
    });
    go('snippets', folder.id, id);
  };
  return (
    <>
      {p.kind === 'desktop' && p.desktop && <AccessibilityCard />}
      <p class="lede">
        Save text you type often as a snippet with a short shortcut. Type the shortcut in any app and {PRODUCT_NAME} types the text for you.
      </p>
      <div class="steps">
        <div class="step">
          <h3>Make a snippet</h3>
          <p class="muted">Write the text once, or import snippets you already have from a JSON file.</p>
        </div>
        <div class="step">
          <h3>Give it a shortcut</h3>
          <p class="muted">
            Something short you would never type by accident, such as <code>/ty</code> for a thank-you note.
          </p>
        </div>
        <div class="step">
          <h3>Type it anywhere</h3>
          <p class="muted">
            Outlook, Teams, Word, your browser or ticketing system. Or press <span class="ab-kbd">{modKey()}</span> +{' '}
            <span class="ab-kbd">Shift</span> + <span class="ab-kbd">/</span> to search.
          </p>
        </div>
      </div>
      <div class="row gap-top-l">
        <button class="ab-btn" onClick={newSnippet}>
          Make your first snippet
        </button>
        <button class="ab-btn ghost" onClick={() => importFromFile(update, toast).then((ids) => ids && go('snippets', ids[0]))}>
          Import from a file
        </button>
      </div>
      <h2>Next steps</h2>
      <div class="grid cols-3">
        <a class="card help-card link-card" href="#/home">
          <span class="help-icon">
            <Icon name="keyboard" />
          </span>
          <h3>Try a shortcut</h3>
          <p class="muted small">Home has a box to try your shortcuts in, and shows the time they save you.</p>
        </a>
        <a class="card help-card link-card" href="#/help/guide">
          <span class="help-icon">
            <Icon name="snippets" />
          </span>
          <h3>Add fields and dates</h3>
          <p class="muted small">The Guide shows every command, from form fields to dates that fill themselves in.</p>
        </a>
        <a class="card help-card link-card" href="#/sharing">
          <span class="help-icon">
            <Icon name="sharing" />
          </span>
          <h3>Share with your team</h3>
          <p class="muted small">Share folders of snippets so everyone types the same, up-to-date text.</p>
        </a>
      </div>
      {!lib.onboarded && (
        <div class="row gap-top-l">
          <button
            class="ab-btn ghost"
            onClick={() => {
              update((l) => {
                l.onboarded = true;
              });
              go('snippets');
            }}
          >
            Done, show my snippets
          </button>
        </div>
      )}
    </>
  );
}

export function AccessibilityCard() {
  const [status, setStatus] = useState(null);
  const [askedAt, setAskedAt] = useState(0);
  const d = getPlatform().desktop;
  useEffect(() => {
    d.status().then(setStatus);
    const t = setInterval(() => d.status().then(setStatus), 3000);
    return () => clearInterval(t);
  }, []);
  if (!status) return null;
  if (status.os !== 'mac')
    return status.hookRunning ? null : (
      <p class="notice bad" role="alert">
        The keyboard listener is not running, so shortcuts will not work. Restart {PRODUCT_NAME}.
      </p>
    );
  if (status.accessibility) return null;
  return (
    <section class="notice" aria-labelledby="mac-permission">
      <h3 id="mac-permission">One step left: allow {PRODUCT_NAME} on this Mac</h3>
      <p>
        macOS needs you to allow {PRODUCT_NAME} under Privacy and Security, Accessibility, so it can see your shortcuts and type snippets.
        After an update, macOS asks again.
      </p>
      <div class="row">
        <button
          class="ab-btn"
          onClick={() => {
            setAskedAt(Date.now());
            d.requestAccessibility();
          }}
        >
          Allow access
        </button>
        <span class="muted small">Switch {PRODUCT_NAME} on in the list. This page notices by itself.</span>
      </div>
      {askedAt > 0 && Date.now() - askedAt > 20000 && (
        <p class="small gap-top-s">
          Still not working? In the list, select {PRODUCT_NAME}, remove it with the minus button, then choose Allow access again.
        </p>
      )}
    </section>
  );
}

// A built-in example, so the box works before the user has any snippets. Never saved to the library.
const DEMO = {
  id: 'demo',
  name: 'Hello',
  shortcut: '/hello',
  content: 'Hello, thanks for getting in touch. I will come back to you shortly.',
};

export function TryIt({ lib }) {
  const [text, setText] = useState('');
  const [form, setForm] = useState(null);
  const own = lib.snippets.filter((s) => s.shortcut && !s.disabled);
  const list = own.length ? own : [DEMO];
  const examples = list.slice(0, 3).map((s) => s.shortcut);
  const onInput = (e) => {
    const v = e.currentTarget.value;
    setText(v);
    const hit = [...list]
      .sort((a, b) => b.shortcut.length - a.shortcut.length)
      .find((s) => v.toLowerCase().endsWith(s.shortcut.toLowerCase()));
    if (!hit) return;
    const before = v.slice(0, v.length - hit.shortcut.length);
    const env = buildEnv(lib, getPlatform(), { clipboard: '' });
    let result = null;
    try {
      result = renderSnippet(hit, { state: newState(), env: { ...env, onAsync: () => {} }, library: lib, trigger: hit.shortcut });
    } catch {
      /* the form shows the error */
    }
    if (result && !result.hasForm && canInsert(result) && !unapprovedHosts(result, lib.settings).length)
      setText(before + insertedText(buildInsertion(result)));
    else setForm({ snippet: hit, before });
  };
  return (
    <div>
      <textarea
        class="input tryit"
        rows={3}
        aria-label="Try a snippet here"
        placeholder={`Type ${examples.join(', ')} here`}
        value={text}
        onInput={onInput}
      />
      {form && (
        <div class="backdrop">
          <div class="modal modal-tall">
            <FormView
              snippet={form.snippet}
              library={lib}
              env={buildEnv(lib, getPlatform(), { clipboard: '' })}
              trigger={form.snippet.shortcut}
              onCancel={() => setForm(null)}
              onInsert={(steps) => {
                setText(form.before + insertedText(steps));
                setForm(null);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

const insertedText = (steps) =>
  steps
    .filter((s) => s.type === 'insert')
    .map((s) => s.text)
    .join('');
