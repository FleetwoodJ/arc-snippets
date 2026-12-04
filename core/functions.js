// Built-in formula functions.
import {
  FormulaError,
  toStr,
  toNum,
  toBool,
  toList,
  equals,
  compare,
  isList,
  isDict,
  isFn,
  makeFn,
  cleanNumber,
  repr,
  callFn,
} from './values.js';
import { parseDate, formatDate, addUnit, dateDiff, parseWithPattern } from './timefmt.js';
import { evaluate } from './formula.js';

const num = (v) => toNum(v);
const DEG = Math.PI / 180;

function needList(v, name) {
  if (isList(v) || isDict(v)) return v;
  throw new FormulaError(`${name}() needs a list`);
}

function regex(pattern, flags = '', extra = '') {
  const f = [...new Set((toStr(flags) + extra).split(''))].filter((c) => 'gimsu'.includes(c)).join('');
  try {
    return new RegExp(toStr(pattern), f);
  } catch (e) {
    throw new FormulaError(`Invalid regular expression: ${e.message}`);
  }
}

function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}
const normCdf = (x, m, s) => 0.5 * (1 + erf((x - m) / (s * Math.SQRT2)));
const normPdf = (x, m, s) => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));
function normInv(p, m, s) {
  if (p <= 0 || p >= 1) throw new FormulaError('norminv() needs a probability between 0 and 1');
  // Acklam's approximation
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  let q, r, x;
  if (p < pl) {
    q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - pl) {
    q = p - 0.5;
    r = q * q;
    x =
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  return m + s * x;
}
function lgamma(z) {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  z -= 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) x += p[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
function betacf(a, b, x) {
  let qab = a + b,
    qap = a + 1,
    qam = a - 1,
    c = 1,
    d = 1 - (qab * x) / qap;
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-12) break;
  }
  return h;
}
function ibeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}
const tCdf = (t, df) => {
  const x = df / (df + t * t);
  const p = 0.5 * ibeta(x, df / 2, 0.5);
  return t > 0 ? 1 - p : p;
};
const tPdf = (t, df) =>
  (Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2)) / Math.sqrt(df * Math.PI)) * Math.pow(1 + (t * t) / df, -(df + 1) / 2);
function tInv(p, df) {
  let lo = -1e3,
    hi = 1e3;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (tCdf(mid, df) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const numbers = (l) => toList(l).map(num);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const variance = (xs, sample) => {
  const m = mean(xs);
  return xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - (sample ? 1 : 0));
};

function fnArity(fn) {
  return fn.arity ?? fn.length;
}
function callWith(fn, value, key) {
  return fnArity(fn) >= 2 ? callFn(fn, [value, key]) : callFn(fn, [value]);
}

function dateString(d, withTime) {
  return formatDate(d, withTime ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD', 'en-GB');
}
function hasTime(v) {
  return /\d{1,2}:\d{2}/.test(toStr(v));
}

function unitOf(u) {
  const s = toStr(u || 'D').trim();
  const map = {
    years: 'Y',
    year: 'Y',
    y: 'Y',
    Y: 'Y',
    quarters: 'Q',
    quarter: 'Q',
    Q: 'Q',
    months: 'M',
    month: 'M',
    M: 'M',
    weeks: 'W',
    week: 'W',
    W: 'W',
    w: 'W',
    days: 'D',
    day: 'D',
    D: 'D',
    d: 'D',
    hours: 'h',
    hour: 'h',
    h: 'h',
    H: 'h',
    minutes: 'm',
    minute: 'm',
    m: 'm',
    seconds: 's',
    second: 's',
    s: 's',
  };
  return map[s] || map[s.toLowerCase()] || 'D';
}

function jsonToValue(j) {
  if (Array.isArray(j)) return j.map(jsonToValue);
  if (j && typeof j === 'object') return new Map(Object.entries(j).map(([k, v]) => [k, jsonToValue(v)]));
  if (j === null) return '';
  return j;
}
export function valueToJson(v) {
  if (isList(v)) return v.map(valueToJson);
  if (isDict(v)) return Object.fromEntries([...v.entries()].map(([k, x]) => [k, valueToJson(x)]));
  return v;
}

function parseCsv(text) {
  const rows = [];
  let row = [],
    cell = '',
    q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function joinNatural(list, word) {
  const l = list.map(toStr);
  if (l.length <= 1) return l.join('');
  if (l.length === 2) return `${l[0]} ${word} ${l[1]}`;
  return l.slice(0, -1).join(', ') + `, ${word} ` + l[l.length - 1];
}

export function builtins(env = {}) {
  const locale = () => env.locale || 'en-GB';
  const f = {
    // math
    round: (x, d = 0) => {
      const p = Math.pow(10, num(d));
      return cleanNumber(Math.round(num(x) * p) / p);
    },
    floor: (x) => Math.floor(num(x)),
    ceil: (x) => Math.ceil(num(x)),
    sqrt: (x) => {
      const n = num(x);
      if (n < 0) throw new FormulaError('sqrt() of a negative number');
      return cleanNumber(Math.sqrt(n));
    },
    abs: (x) => Math.abs(num(x)),
    log: (x) => cleanNumber(Math.log10(num(x))),
    ln: (x) => cleanNumber(Math.log(num(x))),
    exp: (x) => cleanNumber(Math.exp(num(x))),
    remainder: (x, y) => cleanNumber(num(x) % num(y)),
    max: (...a) => {
      const xs = a.flatMap((x) => (isList(x) ? x : [x])).map(num);
      if (!xs.length) throw new FormulaError('max() needs values');
      return Math.max(...xs);
    },
    min: (...a) => {
      const xs = a.flatMap((x) => (isList(x) ? x : [x])).map(num);
      if (!xs.length) throw new FormulaError('min() needs values');
      return Math.min(...xs);
    },
    isodd: (x) => Math.abs(Math.trunc(num(x))) % 2 === 1,
    iseven: (x) => Math.abs(Math.trunc(num(x))) % 2 === 0,
    random: () => Math.random(),
    base: (x, b, padding = 0) => Math.trunc(num(x)).toString(num(b)).padStart(num(padding), '0'),
    sin: (x) => cleanNumber(Math.sin(num(x) * DEG)),
    cos: (x) => cleanNumber(Math.cos(num(x) * DEG)),
    tan: (x) => cleanNumber(Math.tan(num(x) * DEG)),
    asin: (x) => cleanNumber(Math.asin(num(x)) / DEG),
    acos: (x) => cleanNumber(Math.acos(num(x)) / DEG),
    atan: (x) => cleanNumber(Math.atan(num(x)) / DEG),
    // statistics
    average: (l) => cleanNumber(mean(numbers(l))),
    median: (l) => {
      const xs = numbers(l).sort((a, b) => a - b);
      const m = xs.length >> 1;
      return xs.length % 2 ? xs[m] : cleanNumber((xs[m - 1] + xs[m]) / 2);
    },
    stddevpop: (l) => cleanNumber(Math.sqrt(variance(numbers(l), false))),
    stddevsamp: (l) => cleanNumber(Math.sqrt(variance(numbers(l), true))),
    variancepop: (l) => cleanNumber(variance(numbers(l), false)),
    variancesamp: (l) => cleanNumber(variance(numbers(l), true)),
    normdist: (x, m, s, cum) => cleanNumber(toBool(cum) ? normCdf(num(x), num(m), num(s)) : normPdf(num(x), num(m), num(s))),
    norminv: (p, m, s) => cleanNumber(normInv(num(p), num(m), num(s))),
    ztest: (l, x, s) => {
      const xs = numbers(l);
      const sd = s === undefined ? Math.sqrt(variance(xs, true)) : num(s);
      return cleanNumber(1 - normCdf((mean(xs) - num(x)) / (sd / Math.sqrt(xs.length)), 0, 1));
    },
    tdist: (x, df, cum) => cleanNumber(toBool(cum) ? tCdf(num(x), num(df)) : tPdf(num(x), num(df))),
    tinv: (p, df) => cleanNumber(tInv(num(p), num(df))),
    ttest: (a, b, tails, type) => {
      const x = numbers(a),
        y = numbers(b);
      const kind = toStr(type || 'HETEROSCEDASTIC').toUpperCase();
      let t, df;
      if (kind === 'PAIRED' || kind === '1') {
        const d = x.map((v, i) => v - y[i]);
        t = mean(d) / Math.sqrt(variance(d, true) / d.length);
        df = d.length - 1;
      } else if (kind === 'HOMOSCEDASTIC' || kind === '2') {
        const sp = ((x.length - 1) * variance(x, true) + (y.length - 1) * variance(y, true)) / (x.length + y.length - 2);
        t = (mean(x) - mean(y)) / Math.sqrt(sp * (1 / x.length + 1 / y.length));
        df = x.length + y.length - 2;
      } else {
        const vx = variance(x, true) / x.length,
          vy = variance(y, true) / y.length;
        t = (mean(x) - mean(y)) / Math.sqrt(vx + vy);
        df = (vx + vy) ** 2 / (vx ** 2 / (x.length - 1) + vy ** 2 / (y.length - 1));
      }
      const one = 1 - tCdf(Math.abs(t), df);
      return cleanNumber(num(tails) === 1 ? one : 2 * one);
    },
    // errors
    error: (msg) => {
      throw new FormulaError(toStr(msg));
    },
    iserror: Object.assign(
      (args, scope, ctx) => {
        try {
          evaluate(args[0], scope, ctx);
          return false;
        } catch {
          return true;
        }
      },
      { lazy: true, arcFn: true },
    ),
    catch: Object.assign(
      (args, scope, ctx) => {
        try {
          return evaluate(args[0], scope, ctx);
        } catch (e) {
          if (!args[1]) return '';
          const handler = evaluate(args[1], scope, ctx);
          return isFn(handler) ? callFn(handler, [e.message]) : handler;
        }
      },
      { lazy: true, arcFn: true },
    ),
    // text
    concat: (...a) => a.map(toStr).join(''),
    lower: (x) => toStr(x).toLowerCase(),
    upper: (x) => toStr(x).toUpperCase(),
    proper: (x) =>
      toStr(x)
        .toLowerCase()
        .replace(/(^|[^\p{L}'’])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()),
    trim: (x) => toStr(x).trim(),
    reverse: (x) => (isList(x) ? x.slice().reverse() : [...toStr(x)].reverse().join('')),
    left: (x, n) => toStr(x).slice(0, Math.max(0, num(n))),
    right: (x, n) => {
      const s = toStr(x);
      const k = num(n);
      return k <= 0 ? '' : s.slice(-k);
    },
    replace: (x, find, rep) => toStr(x).split(toStr(find)).join(toStr(rep)),
    len: (x) => (isList(x) ? x.length : isDict(x) ? x.size : [...toStr(x)].length),
    substring: (x, start, length) => {
      const s = toStr(x);
      let st = num(start);
      st = st < 0 ? Math.max(0, s.length + st) : Math.max(0, st - 1);
      return length === undefined ? s.slice(st) : s.substr(st, num(length));
    },
    comparestrings: (a, b) => toStr(a).localeCompare(toStr(b)),
    contains: (s, v) => (isList(s) ? s.some((x) => equals(x, v)) : isDict(s) ? s.has(toStr(v)) : toStr(s).includes(toStr(v))),
    startswith: (s, v) => toStr(s).startsWith(toStr(v)),
    endswith: (s, v) => toStr(s).endsWith(toStr(v)),
    search: (s, v, start = 1) => {
      const i = toStr(s).indexOf(toStr(v), num(start) - 1);
      if (i < 0) throw new FormulaError(`"${toStr(v)}" was not found`);
      return i + 1;
    },
    levenshtein: (a, b) => {
      const s = toStr(a),
        t = toStr(b);
      const d = Array.from({ length: s.length + 1 }, (_, i) => [i]);
      for (let j = 1; j <= t.length; j++) d[0][j] = j;
      for (let i = 1; i <= s.length; i++)
        for (let j = 1; j <= t.length; j++)
          d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
      return d[s.length][t.length];
    },
    fromcsv: (text, header = true) => {
      const rows = parseCsv(toStr(text)).filter((r) => r.some((c) => c !== ''));
      if (!toBool(header)) return rows;
      const [h, ...rest] = rows;
      return rest.map((r) => new Map(h.map((k, i) => [k, r[i] ?? ''])));
    },
    tocsv: (list) =>
      toList(list)
        .map((r) =>
          (isDict(r) ? [...r.values()] : toList(r))
            .map((c) => {
              const s = toStr(c);
              return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
            })
            .join(','),
        )
        .join('\n'),
    // regex
    testregex: (x, re, flags) => regex(re, flags).test(toStr(x)),
    extractregex: (x, re, flags) => {
      const m = regex(re, flags).exec(toStr(x));
      if (!m) throw new FormulaError('The regular expression did not match');
      return m.length > 1 ? (m.length > 2 ? m.slice(1).map((v) => v ?? '') : (m[1] ?? '')) : m[0];
    },
    extractregexall: (x, re, flags) =>
      [...toStr(x).matchAll(regex(re, flags, 'g'))].map((m) =>
        m.length > 1 ? (m.length > 2 ? m.slice(1).map((v) => v ?? '') : (m[1] ?? '')) : m[0],
      ),
    splitregex: (x, re, flags) => toStr(x).split(regex(re, flags)),
    replaceregex: (x, re, rep, flags) => toStr(x).replace(regex(re, flags), toStr(rep)),
    // dates
    datetimeparse: (d, fmt) => {
      const r = fmt ? parseWithPattern(toStr(d), toStr(fmt), locale()) : parseDate(toStr(d), null, locale());
      if (!r || Number.isNaN(r.getTime())) throw new FormulaError(`Could not read the date "${toStr(d)}"`);
      return dateString(r, hasTime(d) || /[Hhms]/.test(toStr(fmt)));
    },
    datetimeformat: (d, fmt, loc) => {
      const r = parseDate(toStr(d), null, locale());
      if (Number.isNaN(r.getTime())) throw new FormulaError(`Could not read the date "${toStr(d)}"`);
      return formatDate(r, toStr(fmt), loc ? toStr(loc) : locale());
    },
    datetimeadd: (d, amount, units) => {
      const r = parseDate(toStr(d), null, locale());
      const u = unitOf(units);
      const out = ['h', 'm', 's'].includes(u)
        ? new Date(r.getTime() + num(amount) * { h: 36e5, m: 6e4, s: 1e3 }[u])
        : addUnit(r, num(amount), u);
      return dateString(out, hasTime(d) || ['h', 'm', 's'].includes(u));
    },
    datetimediff: (a, b, units) => dateDiff(parseDate(toStr(a), null, locale()), parseDate(toStr(b), null, locale()), unitOf(units)),
    today: () => dateString(env.now ? env.now() : new Date(), false),
    now: () => dateString(env.now ? env.now() : new Date(), true),
    // lists
    count: (l) => (isList(l) ? l.length : isDict(l) ? l.size : toStr(l) === '' ? 0 : 1),
    includes: (l, v) => (isDict(l) ? [...l.values()].some((x) => equals(x, v)) : toList(l).some((x) => equals(x, v))),
    location: (l, v) => {
      if (isDict(l)) {
        for (const [k, x] of l) if (equals(x, v)) return k;
      } else {
        const i = toList(l).findIndex((x) => equals(x, v));
        if (i >= 0) return i + 1;
      }
      throw new FormulaError(`${repr(v)} is not in the list`);
    },
    merge: (...ls) => {
      if (ls.every(isDict)) {
        const m = new Map();
        ls.forEach((l) => l.forEach((v, k) => m.set(k, v)));
        return m;
      }
      return ls.flatMap((l) => (isList(l) ? l : isDict(l) ? [...l.values()] : [l]));
    },
    filter: (l, fn) =>
      isDict(l)
        ? new Map([...l].filter(([k, v]) => toBool(callWith(fn, v, k))))
        : toList(l).filter((v, i) => toBool(callWith(fn, v, i + 1))),
    map: (l, fn) =>
      isDict(l) ? new Map([...l].map(([k, v]) => [k, callWith(fn, v, k)])) : toList(l).map((v, i) => callWith(fn, v, i + 1)),
    reduce: (l, acc, fn) => {
      let a = acc;
      if (isDict(l)) for (const [k, v] of l) a = callFn(fn, [a, v, k]);
      else
        toList(l).forEach((v, i) => {
          a = callFn(fn, [a, v, i + 1]);
        });
      return a;
    },
    any: (l, fn) => (isFn(fn) ? toList(l).some((v, i) => toBool(callWith(fn, v, i + 1))) : toList(l).some(toBool)),
    every: (l, fn) => (isFn(fn) ? toList(l).every((v, i) => toBool(callWith(fn, v, i + 1))) : toList(l).every(toBool)),
    seq: (start, end, step = 1) => {
      const s = num(start),
        e = num(end),
        st = num(step);
      if (st === 0) throw new FormulaError('seq() step cannot be zero');
      const out = [];
      for (let x = s; st > 0 ? x <= e : x >= e; x = cleanNumber(x + st)) {
        out.push(x);
        if (out.length > 100000) break;
      }
      return out;
    },
    split: (s, d) => toStr(s).split(toStr(d)),
    join: (l, d = ', ') => {
      const list = needList(l, 'join');
      const vals = isDict(list) ? [...list.values()] : list;
      const del = toStr(d);
      if (del === 'ARC_AND') return joinNatural(vals, 'and');
      if (del === 'ARC_OR') return joinNatural(vals, 'or');
      return vals.map(toStr).join(del);
    },
    sort: (l, fn) => {
      const list = toList(l).slice();
      if (fn === undefined) return list.sort(compare);
      if (isFn(fn) && fnArity(fn) === 1) return list.sort((a, b) => compare(callFn(fn, [a]), callFn(fn, [b])));
      return list.sort((a, b) => num(callFn(fn, [a, b])));
    },
    slice: (l, start, last) => {
      const list = toList(l);
      const s = num(start);
      const st = s < 0 ? list.length + s : s - 1;
      if (last === undefined) return list.slice(st);
      const e = num(last);
      return list.slice(st, e < 0 ? list.length + e + 1 : e);
    },
    sum: (l) => cleanNumber(numbers(l).reduce((a, b) => a + b, 0)),
    find: (l, fn) => {
      const list = toList(l);
      for (let i = 0; i < list.length; i++) if (toBool(callWith(fn, list[i], i + 1))) return list[i];
      return '';
    },
    randomitem: (l, weights) => {
      const list = toList(l);
      if (!list.length) throw new FormulaError('randomitem() needs a list with items');
      if (!weights) return list[Math.floor(Math.random() * list.length)];
      const w = numbers(weights);
      const total = w.reduce((a, b) => a + b, 0);
      let r = Math.random() * total;
      for (let i = 0; i < list.length; i++) {
        r -= w[i] || 0;
        if (r <= 0) return list[i];
      }
      return list[list.length - 1];
    },
    unique: (l) => {
      const out = [];
      for (const x of toList(l)) if (!out.some((y) => equals(x, y))) out.push(x);
      return out;
    },
    keys: (l) => (isDict(l) ? [...l.keys()] : toList(l).map((_, i) => i + 1)),
    values: (l) => (isDict(l) ? [...l.values()] : toList(l)),
    list: (...a) => a,
    // information
    isnumber: (x) => typeof x === 'number' || (typeof x === 'string' && x.trim() !== '' && !Number.isNaN(Number(x))),
    isboolean: (x) => typeof x === 'boolean',
    islist: (x) => isList(x) || isDict(x),
    istext: (x) => typeof x === 'string',
    // encoding
    urlencode: (x) => encodeURIComponent(toStr(x)),
    urldecode: (x) => {
      try {
        return decodeURIComponent(toStr(x));
      } catch {
        throw new FormulaError('Invalid encoded URL text');
      }
    },
    base64encode: (x) => btoa(String.fromCharCode(...new TextEncoder().encode(toStr(x)))),
    base64decode: (x) => {
      try {
        return new TextDecoder().decode(Uint8Array.from(atob(toStr(x)), (c) => c.charCodeAt(0)));
      } catch {
        throw new FormulaError('Invalid base64 text');
      }
    },
    fromjson: (s) => {
      try {
        return jsonToValue(JSON.parse(toStr(s)));
      } catch (e) {
        throw new FormulaError('Invalid JSON: ' + e.message);
      }
    },
    tojson: (v) => JSON.stringify(valueToJson(v)),
    // used by {run} and {button}
    notify: (msg) => {
      if (env.notify) env.notify(toStr(msg));
      return '';
    },
  };
  for (const k of Object.keys(f)) if (!f[k].arcFn) makeFn(f[k]);
  return f;
}
