// Backspace straight after a snippet went in takes the snippet out and types the shortcut back.
// Only offered when the snippet's length can be counted safely (see undoLength), and only for the very
// next key: any other key, or a click, keeps the snippet.
import { undoLength } from '../core/render.js';
import { K } from './keymap.js';
import { deleteChars, runSteps } from './inserter.js';

const WITHIN_MS = 60_000;
/** @type {{ remove: number, put: string, snippetId: string, chars: number, at: number } | null} */
let last = null;

/** Remembers what just went in, so the next Backspace can undo it. */
export function rememberInsert(steps, trigger, snippetId, chars) {
  const remove = undoLength(steps);
  last = remove && trigger ? { remove, put: trigger, snippetId, chars, at: Date.now() } : null;
}

export function forgetInsert() {
  last = null;
}

/**
 * Called for every key. Gives the insertion to undo when this key is a plain Backspace straight after
 * one, and forgets it either way.
 */
export function takeUndo(e, enabled) {
  const u = last;
  last = null;
  if (!u || !enabled || e.keycode !== K.Backspace || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return null;
  return Date.now() - u.at < WITHIN_MS ? u : null;
}

// The person's Backspace has already taken out one character; take out the rest and type the shortcut back.
export async function undoInsert(u, { restoreClipboard }) {
  await deleteChars(u.remove - 1);
  await runSteps([{ type: 'insert', text: u.put, html: null, cursorBack: 0, hasCursor: false }], { restoreClipboard });
}
