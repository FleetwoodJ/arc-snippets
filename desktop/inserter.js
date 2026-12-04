// Types a snippet into the app in front: deletes the shortcut, pastes the text through the clipboard
// (keeps formatting, fast, works with every keyboard layout), places the cursor, and runs {key} and {wait}.
import { clipboard } from 'electron';
import { uIOhook } from 'uiohook-napi';
import { K, parseCombo } from './keymap.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isMac = process.platform === 'darwin';
const PASTE_MOD = isMac ? K.Meta : K.Ctrl;

function tap(key, modifiers = [], times = 1) {
  for (let i = 0; i < times; i++) uIOhook.keyTap(key, modifiers);
}

function saveClipboard() {
  const formats = clipboard.availableFormats();
  return {
    text: clipboard.readText(),
    html: formats.some((f) => f.includes('html')) ? clipboard.readHTML() : '',
    image: formats.some((f) => f.startsWith('image/')) ? clipboard.readImage() : null,
  };
}
function restoreClipboard(saved) {
  if (!saved) return;
  const data = {};
  if (saved.text) data.text = saved.text;
  if (saved.html) data.html = saved.html;
  if (saved.image && !saved.image.isEmpty()) data.image = saved.image;
  if (Object.keys(data).length) clipboard.write(data);
  else clipboard.clear();
}

export async function deleteChars(n) {
  if (n > 0) {
    tap(K.Backspace, [], n);
    await sleep(30 + n * 4);
  }
}

/**
 * steps: from core buildInsertion. opts: { restoreClipboard, notify(msg) }.
 * Returns the number of characters inserted.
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
  const saved = restore ? saveClipboard() : null;
  let chars = 0;
  let pasted = false;
  for (const step of steps) {
    if (step.type === 'insert') {
      if (!step.text && !step.html) continue;
      const data = { text: step.text };
      if (step.html) data.html = step.html;
      clipboard.write(data);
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
