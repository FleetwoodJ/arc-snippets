// Arc Snippets in web pages: watches text boxes for shortcuts, shows forms and the search assistant
// in a shadow root (so page styles cannot break them), inserts text and runs autopilot steps.
import { render } from 'preact';
import { FormView, Assistant } from '../ui/components/FormView.jsx';
import { normaliseLibrary, unapprovedHosts } from '../core/library.js';
import { buildIndex, matchShortcut, searchSnippets, folderAllowedHere } from '../core/matcher.js';
import { renderSnippet, buildInsertion, canInsert, newState, undoLength } from '../core/render.js';
import { sanitizeSteps, keptFormatting } from '../ui/sanitize.js';
import tokensCss from '../ui/tokens.css';
import formCss from '../ui/form.css';
import overlayCss from './overlay.css';

if (!window.__arcSnippets) {
  window.__arcSnippets = true;
  main();
}

function main() {
  const isTop = window === window.top;
  let lib = null;
  let index = [];
  let inserting = false;
  // The snippet that just went in, so Backspace straight after it can put the shortcut back.
  /** @type {{ el: Element, remove: number, text: string, put: string, snippetId: string, chars: number } | null} */
  let lastInsert = null;

  const ask = (msg) =>
    new Promise((resolve, reject) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
          if (res && res.error) return reject(new Error(res.error));
          resolve(res && 'value' in res ? res.value : res);
        });
      } catch (e) {
        reject(e);
      } // extension was reloaded: this page needs a refresh
    });

  const setLib = (l) => {
    lib = normaliseLibrary(l);
    index = buildIndex(lib);
  };
  chrome.storage.local.get('library').then(({ library }) => {
    if (library) setLib(library);
    else
      ask({ type: 'get-library' })
        .then(setLib)
        .catch(() => {});
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.library?.newValue) setLib(changes.library.newValue);
  });

  const blocked = () => {
    if (!lib || !lib.settings.expansionEnabled) return true;
    const host = location.hostname.toLowerCase();
    // Google Docs and Slides draw on a canvas; the desktop app types into them instead
    if (host === 'docs.google.com' && /^\/(document|presentation|drawings)\//.test(location.pathname)) return true;
    return (lib.settings.siteBlocklist || []).some((d) => {
      d = d
        .toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/\/.*$/, '');
      return d && (host === d || host.endsWith('.' + d));
    });
  };

  /* ---------- editable fields ---------- */
  const TEXT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', '']);
  function editableOf(el) {
    if (!el) return null;
    if (el.tagName === 'TEXTAREA') return el.readOnly || el.disabled ? null : el;
    if (el.tagName === 'INPUT')
      return TEXT_TYPES.has((el.getAttribute('type') || '').toLowerCase()) && !el.readOnly && !el.disabled ? el : null;
    const host = el.closest && el.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]');
    return host && host.isContentEditable ? host : null;
  }
  const isField = (el) => el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';

  /** @returns {any} the focused element, looking inside shadow roots */
  function deepActive() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  function textBeforeCaret(el) {
    if (isField(el)) {
      const end = el.selectionStart;
      if (end == null || end !== el.selectionEnd) return null;
      return el.value.slice(Math.max(0, end - 80), end);
    }
    const sel = (el.getRootNode().getSelection ? el.getRootNode() : document).getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed || !el.contains(sel.focusNode)) return null;
    const r = document.createRange();
    r.selectNodeContents(el);
    r.setEnd(sel.focusNode, sel.focusOffset);
    return r.toString().slice(-80);
  }

  /** Remember where the caret is, so we can come back after a popup. */
  function saveCaret(el) {
    if (isField(el)) return { el, start: el.selectionStart, end: el.selectionEnd };
    const sel = document.getSelection();
    return { el, range: sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null };
  }
  function restoreCaret(c) {
    if (!c || !c.el) return;
    c.el.focus({ preventScroll: true });
    if (isField(c.el)) {
      try {
        c.el.setSelectionRange(c.start, c.end);
      } catch {
        /* ignore */
      }
      return;
    }
    if (c.range) {
      const sel = document.getSelection();
      sel.removeAllRanges();
      sel.addRange(c.range);
    }
  }

  function deleteBefore(el, n) {
    if (n <= 0) return;
    if (isField(el)) {
      const end = el.selectionStart;
      el.setSelectionRange(Math.max(0, end - n), end);
      if (!document.execCommand('delete')) {
        el.setRangeText('', Math.max(0, end - n), end, 'end');
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
      }
      return;
    }
    const sel = document.getSelection();
    for (let i = 0; i < n; i++) sel.modify('extend', 'backward', 'character');
    document.execCommand('delete');
  }

  function insertText(el, text, html) {
    if (isField(el)) {
      if (!document.execCommand('insertText', false, text)) {
        const s = el.selectionStart;
        el.setRangeText(text, s, el.selectionEnd, 'end');
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      }
      return;
    }
    const plainOnly = el.getAttribute('contenteditable') === 'plaintext-only';
    if (html && !plainOnly && document.execCommand('insertHTML', false, html)) return;
    if (document.execCommand('insertText', false, text)) return;
    // editors that ignore execCommand: hand them a paste
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    if (html) dt.setData('text/html', html);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }

  function moveCaretBack(el, n) {
    if (n <= 0) return;
    if (isField(el)) {
      const p = Math.max(0, el.selectionStart - n);
      el.setSelectionRange(p, p);
      return;
    }
    const sel = document.getSelection();
    for (let i = 0; i < n; i++) sel.modify('move', 'backward', 'character');
  }

  /* ---------- autopilot ---------- */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const KEYMAP = {
    enter: ['Enter', 13],
    return: ['Enter', 13],
    tab: ['Tab', 9],
    esc: ['Escape', 27],
    escape: ['Escape', 27],
    space: [' ', 32],
    backspace: ['Backspace', 8],
    delete: ['Delete', 46],
    up: ['ArrowUp', 38],
    down: ['ArrowDown', 40],
    left: ['ArrowLeft', 37],
    right: ['ArrowRight', 39],
    home: ['Home', 36],
    end: ['End', 35],
    pageup: ['PageUp', 33],
    pagedown: ['PageDown', 34],
  };

  /** @returns {HTMLElement[]} */
  function focusables() {
    return /** @type {HTMLElement[]} */ (
      [
        ...document.querySelectorAll('input, textarea, select, button, a[href], [contenteditable="true"], [tabindex]:not([tabindex="-1"])'),
      ].filter((el) => {
        const e = /** @type {HTMLInputElement} */ (el);
        return !e.disabled && e.tabIndex >= 0 && e.offsetParent !== null;
      })
    );
  }

  async function pressKey(combo) {
    const parts = combo.split(/\s*[+-]\s*(?=.)/);
    const name = parts.pop();
    const mods = new Set(parts.map((p) => ({ control: 'ctrl', command: 'cmd', meta: 'cmd', option: 'alt' })[p] || p));
    const [key, keyCode] = KEYMAP[name] || [name.length === 1 ? name : name, name.length === 1 ? name.toUpperCase().charCodeAt(0) : 0];
    const target = deepActive() || document.body;
    const init = {
      key,
      code: key.length === 1 ? 'Key' + key.toUpperCase() : key,
      keyCode,
      which: keyCode,
      bubbles: true,
      cancelable: true,
      composed: true,
      ctrlKey: mods.has('ctrl'),
      shiftKey: mods.has('shift'),
      altKey: mods.has('alt'),
      metaKey: mods.has('cmd'),
    };
    const down = target.dispatchEvent(new KeyboardEvent('keydown', init));
    if (key.length === 1 || key === 'Enter') target.dispatchEvent(new KeyboardEvent('keypress', init));
    target.dispatchEvent(new KeyboardEvent('keyup', init));
    if (!down) return; // the page handled it
    if (key === 'Tab') {
      const list = focusables();
      const i = list.indexOf(target);
      const next = list[(i + (init.shiftKey ? -1 : 1) + list.length) % list.length];
      next && next.focus();
    } else if (key === 'Enter' && target.tagName === 'INPUT' && target.form && !mods.size) {
      target.form.requestSubmit ? target.form.requestSubmit() : target.form.submit();
    } else if (key === 'Enter' && editableOf(target) && !mods.size) {
      insertText(editableOf(target), '\n', null);
    }
  }

  function findTarget(step) {
    if (step.xpath) return document.evaluate(step.xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
    return step.selector ? document.querySelector(step.selector) : null;
  }
  async function clickStep(step) {
    const until = Date.now() + (step.maxdelay || 1000);
    let el = findTarget(step);
    while (!el && Date.now() < until) {
      await sleep(100);
      el = findTarget(step);
    }
    if (!el) {
      ask({ type: 'notify', message: `{click}: nothing on the page matches ${step.selector || step.xpath}` }).catch(() => {});
      return;
    }
    el.scrollIntoView({ block: 'nearest' });
    el.focus && el.focus();
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup'])
      el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
    el.click();
    if (editableOf(el) && isField(el) && (step.select === 'yes' || step.select === 'ifneeded')) {
      try {
        el.setSelectionRange(el.value.length, el.value.length);
      } catch {
        /* ignore */
      }
    }
  }

  async function runSteps(el, steps) {
    let chars = 0;
    let target = el;
    for (const step of steps) {
      if (step.type === 'insert') {
        target = editableOf(deepActive()) || target;
        if (!target) continue;
        insertText(target, step.text, step.html);
        chars += step.text.length;
        if (step.hasCursor) moveCaretBack(target, step.cursorBack);
      } else if (step.type === 'key') {
        await pressKey(step.combo);
        await sleep(30);
      } else if (step.type === 'wait') await sleep(Math.min(step.ms || 0, 60000));
      else if (step.type === 'click') {
        await clickStep(step);
        await sleep(50);
      } else if (step.type === 'urlsend')
        ask({ type: 'fetch', req: { url: step.url, method: step.method, headers: step.headers, body: step.body } }).catch(() => {});
    }
    return chars;
  }

  /* ---------- page data for {site} and the Gmail / LinkedIn packs ---------- */
  function siteData(type, opts) {
    const pick = (el) => (type === 'html' ? el.innerHTML : (el.innerText ?? el.textContent ?? '').trim());
    switch (type) {
      case 'url':
        return location.href;
      case 'domain':
        return location.hostname;
      case 'title':
        return document.title;
      case 'selection':
        return String(document.getSelection() || '');
      case 'text':
      case 'html': {
        let els;
        if (opts.xpath) {
          const r = document.evaluate(opts.xpath, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
          els = Array.from({ length: r.snapshotLength }, (_, i) => r.snapshotItem(i));
        } else els = opts.selector ? [...document.querySelectorAll(opts.selector)] : [document.body];
        if (/^(yes|true)$/i.test(opts.multiple || '')) return els.map(pick);
        if (!els.length) return { error: `Nothing on the page matches ${opts.selector || opts.xpath}` };
        return pick(els[0]);
      }
      default:
        return { error: `{site: ${type}} is not something Arc Snippets can read` };
    }
  }
  function packHook(name) {
    if (name === 'gmail-name' || name === 'gmail-email') {
      const chip = document.querySelector(
        'div[role="dialog"] span[email], .aoD span[email], div[name="to"] span[email], [data-hovercard-id][email]',
      );
      if (!chip) return '';
      return name === 'gmail-email' ? chip.getAttribute('email') : (chip.getAttribute('name') || chip.textContent || '').trim();
    }
    if (name === 'linkedin-name') {
      const el = document.querySelector(
        '.msg-entity-lockup__entity-title, .msg-overlay-bubble-header__title, main h1, h1.text-heading-xlarge',
      );
      return el ? el.textContent.trim() : '';
    }
    return '';
  }

  function env() {
    return {
      locale: lib.settings.locale,
      user: { name: lib.profile.name, email: lib.profile.email, props: lib.profile.props || {} },
      clipboard: () => ask({ type: 'clipboard-read' }),
      fetch: (req) => ask({ type: 'fetch', req }),
      allowHost: (host) => ask({ type: 'allow-host', host }),
      packs: lib.settings.packs,
      counters: lib.counters,
      platform: /Mac/.test(navigator.platform) ? 'mac' : 'win',
      site: siteData,
      packHook,
      notify: (m) => ask({ type: 'notify', message: String(m) }).catch(() => {}),
    };
  }

  /* ---------- overlay ---------- */
  let overlay = null;
  function ensureOverlay() {
    if (overlay) return overlay;
    if (!document.getElementById('arc-snippets-fonts')) {
      const st = document.createElement('style');
      st.id = 'arc-snippets-fonts';
      st.textContent = [400, 600, 700, 900]
        .map(
          (w) =>
            `@font-face{font-family:"ArcSnippetsInter";font-weight:${w};font-display:swap;src:url("${chrome.runtime.getURL(`fonts/inter-${w}.woff2`)}") format("woff2")}`,
        )
        .join('');
      (document.head || document.documentElement).appendChild(st);
    }
    const host = document.createElement('arc-snippets-overlay');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;display:none';
    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.innerHTML = `<style>${tokensCss}\n${formCss}\n${overlayCss}</style><div class="mount"></div>`;
    document.documentElement.appendChild(host);
    overlay = { host, mount: shadow.querySelector('.mount') };
    return overlay;
  }
  function closeOverlay(caret) {
    if (!overlay) return;
    render(null, overlay.mount);
    overlay.host.style.display = 'none';
    if (caret) restoreCaret(caret);
  }
  function openOverlay(node) {
    const o = ensureOverlay();
    const t = lib.settings.theme;
    if (t === 'system') o.host.removeAttribute('data-theme');
    else o.host.setAttribute('data-theme', t);
    o.host.style.display = 'block';
    render(node, o.mount);
  }

  async function finishInsert(caret, match, steps, snippet) {
    inserting = true;
    try {
      restoreCaret(caret);
      if (match) deleteBefore(caret.el, match.deleteCount);
      if (match?.delimiter) steps = [...steps, { type: 'insert', text: match.delimiter, html: null, cursorBack: 0, hasCursor: false }];
      const clean = sanitizeSteps(steps);
      const chars = await runSteps(caret.el, clean);
      ask({ type: 'record-usage', snippetId: snippet.id, chars }).catch(() => {});
      const remove = match && caret.el ? undoLength(clean) : 0;
      lastInsert = remove
        ? { el: caret.el, remove, text: clean.map((x) => x.text || '').join(''), put: match.trigger, snippetId: snippet.id, chars }
        : null;
    } finally {
      setTimeout(() => {
        inserting = false;
      }, 50);
    }
  }

  function showForm(snippet, trigger, caret, match) {
    const state = newState();
    const close = () => closeOverlay(caret);
    openOverlay(
      <div
        class="ab-overlay"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div class="ab-panel" role="dialog" aria-modal="true" aria-label={snippet.name}>
          <FormView
            snippet={snippet}
            library={lib}
            env={env()}
            trigger={trigger}
            state={state}
            onCancel={close}
            onInsert={(steps) => {
              closeOverlay(null);
              finishInsert(caret, match, steps, snippet);
            }}
          />
        </div>
      </div>,
    );
  }

  function useSnippet(snippet, trigger, caret, match) {
    let result = null;
    try {
      result = renderSnippet(snippet, { state: newState(), env: { ...env(), onAsync: () => {} }, library: lib, trigger });
    } catch {
      /* show the form with the error */
    }
    if (result && !result.hasForm && canInsert(result) && !unapprovedHosts(result, lib.settings).length)
      finishInsert(caret, match, buildInsertion(result), snippet);
    else showForm(snippet, trigger, caret, match);
  }

  /** The text selected in this frame, with its formatting when it has any worth keeping. */
  function selectedText() {
    const el = deepActive();
    if (isField(el) && el.selectionEnd > el.selectionStart) return { text: el.value.slice(el.selectionStart, el.selectionEnd), html: null };
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const box = document.createElement('div');
    box.append(sel.getRangeAt(0).cloneContents());
    return { text: sel.toString(), html: keptFormatting(box.innerHTML) };
  }

  function openAssistant() {
    if (!lib) return;
    const el = editableOf(deepActive());
    const caret = el ? saveCaret(el) : null;
    const picked = selectedText();
    const close = () => closeOverlay(caret);
    openOverlay(
      <div
        class="ab-overlay"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <div class="ab-panel assistant" role="dialog" aria-modal="true" aria-label="Search snippets">
          <Assistant
            library={lib}
            search={searchSnippets}
            onClose={close}
            onOpenDashboard={() => {
              close();
              ask({ type: 'open-dashboard', route: 'snippets' });
            }}
            onSaveSelection={
              picked?.text.trim()
                ? () => {
                    close();
                    ask({ type: 'save-selection', ...picked }).catch(() => {});
                  }
                : undefined
            }
            hotkeyLabel={/Mac/.test(navigator.platform) ? 'Cmd + Shift + Space' : 'Ctrl + Shift + Space'}
            onChoose={(s) => {
              closeOverlay(null);
              const folder = lib.folders.find((f) => f.id === s.folderId);
              if (!caret && !folder?.outsideTextBoxes) {
                ask({ type: 'notify', message: 'Click into a text box first, then search again.' }).catch(() => {});
                return;
              }
              useSnippet(s, s.shortcut, caret || { el: null }, null);
            }}
          />
        </div>
      </div>,
    );
  }

  /* ---------- Backspace straight after a snippet puts the shortcut back ---------- */
  const flat = (t) => t.replace(/\n/g, '');
  document.addEventListener(
    'keydown',
    (e) => {
      const u = lastInsert;
      if (!u || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
      lastInsert = null; // any other key, or a click, keeps the snippet
      if (!e.isTrusted || e.key !== 'Backspace' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return;
      if (!lib || lib.settings.backspaceUndo === false) return;
      const el = editableOf(e.composedPath()[0]);
      if (el !== u.el) return;
      // only when the text just before the caret is still the snippet, so nothing else is ever removed
      const before = textBeforeCaret(el);
      if (before == null || !flat(before).endsWith(flat(u.text).slice(-60))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      inserting = true;
      try {
        deleteBefore(el, u.remove);
        insertText(el, u.put, null);
        ask({ type: 'unrecord-usage', snippetId: u.snippetId, chars: u.chars }).catch(() => {});
      } finally {
        setTimeout(() => {
          inserting = false;
        }, 50);
      }
    },
    true,
  );
  document.addEventListener(
    'mousedown',
    () => {
      lastInsert = null;
    },
    true,
  );

  /* ---------- typing ---------- */
  document.addEventListener(
    'input',
    (e) => {
      // only real typing: a page cannot trigger snippets with made-up input events
      if (!e.isTrusted || inserting || !lib || !index.length) return;
      if (e.inputType && !e.inputType.startsWith('insert')) return;
      const el = editableOf(e.composedPath()[0]);
      if (!el || blocked()) return;
      const before = textBeforeCaret(el);
      if (!before) return;
      const where = { host: location.hostname, browser: true };
      const m = matchShortcut(index, before, (x) => folderAllowedHere(x.folder, where));
      if (!m) return;
      useSnippet(m.snippet, m.trigger, saveCaret(el), m);
    },
    true,
  );

  // the right-click menu's "New snippet from selected text" asks this frame for the selection, with line breaks
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type !== 'get-selection') return;
    reply(selectedText());
  });
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'get-selection') return; // answered by the listener below
    if (msg?.type === 'open-assistant') {
      // only the frame that has focus answers, or the top frame when nothing is focused
      if (document.hasFocus() || (isTop && !document.querySelector('iframe:focus'))) openAssistant();
    } else if (msg?.type === 'insert-snippet' && lib) {
      // sent from the toolbar popup: wait for it to close and focus to come back to the page
      setTimeout(() => {
        if (!document.hasFocus()) return;
        const el = editableOf(deepActive());
        const s = lib.snippets.find((x) => x.id === msg.snippetId);
        if (el && s) useSnippet(s, s.shortcut, saveCaret(el), null);
      }, 250);
    }
  });
}
