// Value helpers for the formula language.
// Ordered lists are JS arrays, keyed lists are JS Maps, functions are JS functions
// flagged with `arcFn`, booleans are JS booleans shown as yes/no.

export class FormulaError extends Error {
  constructor(message) {
    super(message);
    this.name = 'FormulaError';
    this.isFormulaError = true;
  }
}

export const isList = (v) => Array.isArray(v);
export const isDict = (v) => v instanceof Map;
export const isFn = (v) => typeof v === 'function';

export function cleanNumber(n) {
  if (!Number.isFinite(n)) return n;
  return Number(n.toPrecision(15));
}

export function toStr(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'number') {
    if (Number.isNaN(v)) return 'NaN';
    return String(cleanNumber(v));
  }
  if (isList(v)) return v.map(toStr).join(', ');
  if (isDict(v)) return '[' + [...v.entries()].map(([k, x]) => `"${k}": ${repr(x)}`).join(', ') + ']';
  if (isFn(v)) return '(function)';
  return String(v);
}

export function repr(v) {
  if (typeof v === 'string') return JSON.stringify(v);
  if (isList(v)) return '[' + v.map(repr).join(', ') + ']';
  return toStr(v);
}

export function toNum(v, strict = true) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') {
    if (strict) throw new FormulaError(`Cannot use ${toStr(v)} as a number`);
    return v ? 1 : 0;
  }
  if (typeof v === 'string') {
    const s = v.trim().replace(/,/g, '');
    if (s === '') return 0;
    const n = Number(s);
    if (Number.isNaN(n)) throw new FormulaError(`"${v}" is not a number`);
    return n;
  }
  if (v === null || v === undefined) return 0;
  throw new FormulaError(`Cannot use ${repr(v)} as a number`);
}

export function looksNumeric(v) {
  if (typeof v === 'number') return true;
  if (typeof v !== 'string') return false;
  const s = v.trim();
  return s !== '' && !Number.isNaN(Number(s));
}

export function toBool(v) {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s === 'yes' || s === 'true') return true;
    if (s === 'no' || s === 'false' || s === '' || s === '0') return false;
    return true;
  }
  if (isList(v)) return v.length > 0;
  if (isDict(v)) return v.size > 0;
  return !!v;
}

export function toList(v) {
  if (isList(v)) return v;
  if (isDict(v)) return [...v.values()];
  if (v === '' || v === null || v === undefined) return [];
  return [v];
}

export function equals(a, b) {
  if (isList(a) && isList(b)) return a.length === b.length && a.every((x, i) => equals(x, b[i]));
  if (isDict(a) && isDict(b)) return a.size === b.size && [...a.keys()].every((k) => b.has(k) && equals(a.get(k), b.get(k)));
  if (typeof a === 'boolean' || typeof b === 'boolean') return toBool(a) === toBool(b);
  if (looksNumeric(a) && looksNumeric(b)) return toNum(a) === toNum(b);
  return toStr(a) === toStr(b);
}

export function compare(a, b) {
  if (looksNumeric(a) && looksNumeric(b)) return toNum(a) - toNum(b);
  const sa = toStr(a),
    sb = toStr(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

export function makeFn(fn, arity) {
  fn.arcFn = true;
  if (arity !== undefined) fn.arity = arity;
  return fn;
}

export function callFn(fn, args) {
  if (!isFn(fn)) throw new FormulaError(`${repr(fn)} is not a function`);
  return fn(...args);
}
