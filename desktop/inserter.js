// Types a snippet into the app in front: deletes the shortcut, pastes the text through the clipboard
// (keeps formatting, fast, works with every keyboard layout), places the cursor, and runs {key} and {wait}.
import { clipboard, ClipboardItem } from 'electron';
import { uIOhook } from 'uiohook-napi';
import { K, parseCombo } from './keymap.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isMac = process.platform === 'darwin';
const PASTE_MOD = isMac ? K.Meta : K.Ctrl;

function tap(key, modifiers = [], times = 1) {
  for (let i = 0; i < times; i++) uIOhook.keyTap(key, modifiers);
}

// Electron 45 has an asynchronous clipboard, modelled on the web's: read() gives items whose content is
// fetched on demand, so each one is read in full now, before the snippet replaces it.
export async function saveClipboard() {
  try {
    const kept = [];
    for (const item of await clipboard.read()) {
      const parts = {};
      for (const type of item.types) {
        try {
          const data = await item.getType(type);
          // the platform adds a charset line to HTML on every read; drop it so it does not build up
          parts[type] = type === 'text/html' && data instanceof Blob ? (await data.text()).replace(/^(<meta charset=[^>]*>)+/i, '') : data;
        } catch {
          // a format the platform lists but cannot hand over is left out
        }
      }
      if (Object.keys(parts).length) kept.push(new ClipboardItem(parts));
    }
    return kept;
  } catch {
    return null;
  }
}
/** The clipboard's plain text and HTML, for "Save selected text". */
export async function readClipboard() {
  let text = '';
  let html = '';
  try {
    for (const item of await clipboard.read()) {
      for (const type of item.types) {
        const data = await item.getType(type).catch(() => null);
        const value = data instanceof Blob ? await data.text() : typeof data === 'string' ? data : '';
        if (type === 'text/plain' && !text) text = value;
        if (type === 'text/html' && !html) html = value.replace(/^(<meta charset=[^>]*>)+/i, '');
      }
    }
  } catch {
    /* nothing readable */
  }
  return { text, html };
}

export async function restoreClipboard(saved) {
  if (!saved) return;
  try {
    if (saved.length) await clipboard.write(saved);
    else clipboard.clear();
  } catch {
    // nothing else to do: the snippet's text stays on the clipboard
  }
}
/**
 * Copies whatever is selected in the app in front, and puts back what the person had copied before,
 * whatever happens. Gives empty text when nothing was selected or the copy failed.
 * @returns {Promise<{ text: string, html: string }>}
 */
export async function copySelection() {
  let saved = null;
  let got = { text: '', html: '' };
  try {
    saved = await saveClipboard();
    clipboard.clear();
    tap(K.C, [PASTE_MOD]);
    for (let i = 0; i < 12 && !got.text; i++) {
      await sleep(60);
      got = await readClipboard();
    }
  } catch {
    got = { text: '', html: '' };
  } finally {
    await restoreClipboard(saved);
  }
  return got;
}

export const writeSnippet = (text, html) =>
  clipboard.write([new ClipboardItem(html ? { 'text/plain': text, 'text/html': html } : { 'text/plain': text })]);

export async function deleteChars(n) {
  if (n > 0) {
    tap(K.Backspace, [], n);
    await sleep(30 + n * 4);
  }
}

/**
 * steps: from core buildInsertion. opts: { restoreClipboard, notify(msg) }.
 * Returns the number of characters inserted.
 * @param {any[]} steps
 * @param {{ restoreClipboard?: boolean, notify?: (message: string) => void, checkUrl?: (url: string) => void }} [options]
 */
export async function runSteps(
  steps,
  {
    restoreClipboard: restore = true,
    notify = () => {},
    checkUrl = () => {
      throw new Error('Not allowed');
    },
  } = {},
) {
  const saved = restore ? await saveClipboard() : null;
  let chars = 0;
  let pasted = false;
  for (const step of steps) {
    if (step.type === 'insert') {
      if (!step.text && !step.html) continue;
      await writeSnippet(step.text, step.html);
      await sleep(25);
      tap(K.V, [PASTE_MOD]);
      pasted = true;
      chars += step.text.length;
      await sleep(Math.min(400, 90 + step.text.length / 40));
      if (step.hasCursor && step.cursorBack > 0) {
        // Rich editors count a line break as one caret step, like plain text.
        tap(K.ArrowLeft, [], Math.min(step.cursorBack, 5000));
        await sleep(20 + step.cursorBack);
      }
    } else if (step.type === 'key') {
      const c = parseCombo(step.combo, isMac ? 'mac' : 'win');
      if (c) {
        tap(c.key, c.modifiers);
        await sleep(40);
      } else notify(`Could not press "${step.combo}"`);
    } else if (step.type === 'wait') {
      await sleep(Math.min(Number(step.ms) || 0, 60000));
    } else if (step.type === 'urlsend') {
      try {
        checkUrl(step.url);
        fetch(step.url, {
          method: step.method || 'POST',
          headers: step.headers || {},
          body: step.method === 'GET' ? undefined : step.body,
        }).catch((e) => notify(`Could not send to ${step.url}: ${e.message}`));
      } catch {
        notify(`Did not send to ${step.url}: that web address is not allowed. Allow it in the snippet's form first.`);
      }
    } else if (step.type === 'click') {
      notify('{click} works in Chrome and Edge with the extension. It was skipped here.');
    }
  }
  if (pasted && saved) setTimeout(() => restoreClipboard(saved), 700);
  return chars;
}
