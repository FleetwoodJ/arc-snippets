// Maps uiohook key codes to the characters they type, for UK and US layouts,
// and parses {key} combos such as "ctrl+a", "shift-tab" or "enter" into key taps.
import { UiohookKey as K } from 'uiohook-napi';

const INTL_BACKSLASH = 86; // the key between left Shift and Z on UK keyboards

const BASE = {
  [K.Space]: [' ', ' '],
  [K.Minus]: ['-', '_'],
  [K.Equal]: ['=', '+'],
  [K.BracketLeft]: ['[', '{'],
  [K.BracketRight]: [']', '}'],
  [K.Semicolon]: [';', ':'],
  [K.Comma]: [',', '<'],
  [K.Period]: ['.', '>'],
  [K.Slash]: ['/', '?'],
  [K.NumpadMultiply]: ['*', '*'],
  [K.NumpadAdd]: ['+', '+'],
  [K.NumpadSubtract]: ['-', '-'],
  [K.NumpadDecimal]: ['.', '.'],
  [K.NumpadDivide]: ['/', '/'],
};
const DIGIT_SHIFT = {
  uk: { 1: '!', 2: '"', 3: '£', 4: '$', 5: '%', 6: '^', 7: '&', 8: '*', 9: '(', 0: ')' },
  us: { 1: '!', 2: '@', 3: '#', 4: '$', 5: '%', 6: '^', 7: '&', 8: '*', 9: '(', 0: ')' },
};
const LAYOUT = {
  uk: { [K.Quote]: ["'", '@'], [K.Backquote]: ['`', '¬'], [K.Backslash]: ['#', '~'], [INTL_BACKSLASH]: ['\\', '|'] },
  us: { [K.Quote]: ["'", '"'], [K.Backquote]: ['`', '~'], [K.Backslash]: ['\\', '|'], [INTL_BACKSLASH]: ['\\', '|'] },
};

export function makeCharMap(layout = 'uk') {
  const map = new Map();
  const shiftDigits = DIGIT_SHIFT[layout] || DIGIT_SHIFT.uk;
  for (let d = 0; d <= 9; d++) {
    map.set(K[String(d)], [String(d), shiftDigits[d]]);
    map.set(K['Numpad' + d], [String(d), String(d)]);
  }
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') map.set(K[c], [c.toLowerCase(), c]);
  for (const [k, v] of Object.entries(BASE)) map.set(Number(k), v);
  for (const [k, v] of Object.entries(LAYOUT[layout] || LAYOUT.uk)) map.set(Number(k), v);
  return map;
}

export const LETTER_CODES = new Set('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => K[c]));
export const MODIFIER_CODES = new Set([K.Shift, K.ShiftRight, K.Ctrl, K.CtrlRight, K.Alt, K.AltRight, K.Meta, K.MetaRight, K.CapsLock]);
// Keys that move the caret or leave the field: whatever was typed before no longer leads up to the caret.
export const RESET_CODES = new Set([
  K.ArrowLeft,
  K.ArrowRight,
  K.ArrowUp,
  K.ArrowDown,
  K.Home,
  K.End,
  K.PageUp,
  K.PageDown,
  K.Tab,
  K.Escape,
  K.Delete,
  K.Insert,
  K.NumpadArrowLeft,
  K.NumpadArrowRight,
  K.NumpadArrowUp,
  K.NumpadArrowDown,
  K.NumpadHome,
  K.NumpadEnd,
  K.NumpadPageUp,
  K.NumpadPageDown,
]);

const NAMED = {
  enter: K.Enter,
  return: K.Enter,
  tab: K.Tab,
  esc: K.Escape,
  escape: K.Escape,
  space: K.Space,
  backspace: K.Backspace,
  delete: K.Delete,
  del: K.Delete,
  insert: K.Insert,
  up: K.ArrowUp,
  down: K.ArrowDown,
  left: K.ArrowLeft,
  right: K.ArrowRight,
  arrowup: K.ArrowUp,
  arrowdown: K.ArrowDown,
  arrowleft: K.ArrowLeft,
  arrowright: K.ArrowRight,
  home: K.Home,
  end: K.End,
  pageup: K.PageUp,
  pagedown: K.PageDown,
  minus: K.Minus,
  equal: K.Equal,
  comma: K.Comma,
  period: K.Period,
  slash: K.Slash,
  semicolon: K.Semicolon,
};
const MODS = {
  ctrl: K.Ctrl,
  control: K.Ctrl,
  shift: K.Shift,
  alt: K.Alt,
  option: K.Alt,
  opt: K.Alt,
  cmd: K.Meta,
  command: K.Meta,
  meta: K.Meta,
  win: K.Meta,
  super: K.Meta,
};

/** "ctrl+shift+a" -> { key, modifiers }. Returns null for anything we cannot type. */
export function parseCombo(combo, os) {
  const parts = String(combo)
    .trim()
    .toLowerCase()
    .split(/\s*[+-]\s*(?=.)/)
    .filter(Boolean);
  if (!parts.length) return null;
  const keyName = parts.pop();
  const modifiers = [];
  for (const m of parts) {
    if (m === 'mod' || m === 'cmdorctrl') {
      modifiers.push(os === 'mac' ? K.Meta : K.Ctrl);
      continue;
    }
    if (!(m in MODS)) return null;
    modifiers.push(MODS[m]);
  }
  let key = NAMED[keyName];
  if (key === undefined && /^f([1-9]|1[0-9]|2[0-4])$/.test(keyName)) key = K[keyName.toUpperCase()];
  if (key === undefined && /^[a-z]$/.test(keyName)) key = K[keyName.toUpperCase()];
  if (key === undefined && /^[0-9]$/.test(keyName)) key = K[keyName];
  if (key === undefined) return null;
  return { key, modifiers };
}

export { K };
