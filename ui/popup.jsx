// Desktop popup: the snippet form that opens when a shortcut has fields, and the search assistant.
// The window is created once by the main process and reused; it tells us what to show via arcPopup.onShow.
import { render } from 'preact';
import { useState, useEffect, useMemo } from 'preact/hooks';
import { FormView, Assistant } from './components/FormView.jsx';
import { getPlatform, loadLibrary } from './platform.js';
import { normaliseLibrary } from '../core/library.js';
import { renderSnippet, buildInsertion, canInsert, newState } from '../core/render.js';
import { searchSnippets } from '../core/matcher.js';
import { buildEnv, modLabel } from './env.js';
import { sanitizeSteps, keptFormatting } from './sanitize.js';

// The main process has no page of its own, so it cleans rich snippets typed by their shortcut here,
// with the same cleaner as every other way of inserting.
/** @type {any} */ (window).arcSanitizeSteps = sanitizeSteps;
// Text copied from another app for "Save selected text": cleaned, or null when it has no formatting worth keeping.
/** @type {any} */ (window).arcCleanHtml = keptFormatting;

const popup = window.arcPopup;
const platform = getPlatform();

// Subscribe straight away so a show request sent while the page is still starting is not missed.
let lastShow = null;
const showSubs = new Set();
popup.onShow((v) => {
  lastShow = v;
  showSubs.forEach((f) => f(v));
});

// Tell the main process how tall the form wants to be, so the window fits it rather than leaving empty space.
// The body may be squeezed and scrolling, so its scrollHeight is used for its natural height.
let fitQueued = false;
let fitObserver = null;
function fitWindow() {
  fitQueued = false;
  const form = /** @type {HTMLElement | null} */ (document.querySelector('.popup.form .ab-form'));
  const body = form && form.querySelector('.ab-form-body');
  if (!form || !body || !popup.resize) return;
  const natural = form.offsetHeight - body.clientHeight + body.scrollHeight;
  popup.resize(natural + 3); // 3px green top border
  // Each form is new DOM, so watch the current one (and its contents) for changes in height.
  if (!fitObserver) fitObserver = new ResizeObserver(() => fitWindowSoon());
  if (fitObserver.form !== form) {
    fitObserver.disconnect();
    fitObserver.form = form;
    fitObserver.observe(form);
  }
  for (const child of body.children) fitObserver.observe(child);
}
function fitWindowSoon() {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => requestAnimationFrame(fitWindow));
}

function charsOf(steps) {
  return steps.filter((s) => s.type === 'insert').reduce((n, s) => n + s.text.length, 0);
}

function Popup() {
  const [lib, setLib] = useState(null);
  const [view, setView] = useState(null); // { mode, snippetId, trigger, clipboard, nonce }
  const [state, setState] = useState(() => newState());

  useEffect(() => {
    loadLibrary().then(setLib);
    const off = platform.onChange((l) => setLib(normaliseLibrary(l)));
    const onShow = async (v) => {
      setLib(await loadLibrary());
      setState(newState());
      setView({ ...v, nonce: Date.now() });
    };
    showSubs.add(onShow);
    if (lastShow) onShow(lastShow);
    return () => {
      off();
      showSubs.delete(onShow);
    };
  }, []);

  useEffect(() => {
    if (!lib) return;
    const t = lib.settings.theme;
    if (t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  }, [lib?.settings.theme]);

  const env = useMemo(
    () =>
      lib &&
      buildEnv(lib, platform, {
        clipboard: view?.clipboard ?? '',
        notify: (m) => popup.notify(String(m)),
      }),
    [lib, view?.nonce],
  );

  if (!lib || !view) return null;

  const insert = (snippet, steps) => popup.insert(steps, { snippetId: snippet.id, chars: charsOf(steps) });

  if (view.mode === 'assistant') {
    const choose = (snippet) => {
      // Snippets without fields insert straight away, like typing their shortcut.
      const st = newState();
      let r;
      try {
        r = renderSnippet(snippet, { state: st, env: { ...env, onAsync: () => {} }, library: lib, trigger: snippet.shortcut });
      } catch {
        r = null;
      }
      if (r && !r.hasForm && canInsert(r)) insert(snippet, buildInsertion(r));
      else {
        setState(st);
        setView({ ...view, mode: 'form', snippetId: snippet.id, trigger: snippet.shortcut, nonce: Date.now() });
      }
    };
    return (
      <div class="popup assistant">
        <Assistant
          key={view.nonce}
          library={lib}
          search={searchSnippets}
          onChoose={choose}
          onClose={() => popup.cancel()}
          onOpenDashboard={() => popup.openDashboard('snippets')}
          onSaveSelection={() => popup.saveSelection()}
          hotkeyLabel={lib.settings.assistantHotkey.replace('CommandOrControl', modLabel(platform))}
        />
      </div>
    );
  }

  const snippet = lib.snippets.find((s) => s.id === view.snippetId);
  if (snippet) fitWindowSoon();
  if (!snippet)
    return (
      <div class="popup">
        <p class="ab-root" style="padding:20px">
          That snippet no longer exists.
        </p>
      </div>
    );
  return (
    <div class="popup form">
      <FormView
        key={view.nonce}
        snippet={snippet}
        library={lib}
        env={env}
        trigger={view.trigger}
        state={state}
        onInsert={(steps) => insert(snippet, steps)}
        onCancel={() => popup.cancel()}
      />
    </div>
  );
}

render(<Popup />, document.getElementById('root'));
