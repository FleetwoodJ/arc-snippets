// Moment-compatible date formatting, parsing and shifting, built on Intl so it has no dependencies.

const DAY_LABELS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function pad(n, w = 2) {
  const s = String(Math.abs(Math.trunc(n)));
  return (n < 0 ? '-' : '') + s.padStart(w, '0');
}

export function ordinal(n, locale = 'en') {
  if (!locale.toLowerCase().startsWith('en')) return n + '.';
  const v = n % 100;
  if (v >= 11 && v <= 13) return n + 'th';
  return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
}

function names(locale, opts, date) {
  try {
    return new Intl.DateTimeFormat(locale, opts).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-GB', opts).format(date);
  }
}

function dayOfYear(d) {
  const start = new Date(d.getFullYear(), 0, 1);
  return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - start.getTime()) / 864e5) + 1;
}

function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y0.getTime()) / 864e5 + 1) / 7);
}

function localeWeekStartsMonday(locale) {
  return !/^en-(us|ca)$/i.test(locale) && !/^(ja|zh|ko|he|ar)/i.test(locale) && locale.toLowerCase() !== 'en';
}

function localeWeek(d, locale) {
  if (localeWeekStartsMonday(locale)) return isoWeek(d);
  const jan1 = new Date(d.getFullYear(), 0, 1);
  return Math.ceil((dayOfYear(d) + jan1.getDay()) / 7);
}

function longFormat(token, d, locale) {
  const time = { hour: 'numeric', minute: '2-digit' };
  const map = {
    LT: time,
    LTS: { ...time, second: '2-digit' },
    L: { day: '2-digit', month: '2-digit', year: 'numeric' },
    l: { day: 'numeric', month: 'numeric', year: 'numeric' },
    LL: { day: 'numeric', month: 'long', year: 'numeric' },
    ll: { day: 'numeric', month: 'short', year: 'numeric' },
    LLL: { day: 'numeric', month: 'long', year: 'numeric', ...time },
    lll: { day: 'numeric', month: 'short', year: 'numeric', ...time },
    LLLL: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', ...time },
    llll: { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', ...time },
  };
  return names(locale, map[token], d);
}

const TOKEN_RE =
  /\[([^\]]*)]|LTS|LT|LLLL|llll|LLL|lll|LL|ll|L|l|MMMM|MMM|Mo|MM|M|Qo|Q|DDDD|DDDo|DDD|Do|DD|D|dddd|ddd|dd|do|d|e|E|wo|ww|w|Wo|WW|W|YYYY|YY|gggg|GGGG|A|a|HH|H|hh|h|kk|k|mm|m|ss|s|SSS|SS|S|ZZ|Z|X|x/g;

export function formatDate(date, fmt, locale = 'en-GB') {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return 'Invalid date';
  if (!fmt) fmt = 'YYYY-MM-DDTHH:mm:ssZ';
  return fmt.replace(TOKEN_RE, (tok, literal) => {
    if (literal !== undefined) return literal;
    const H = d.getHours(),
      M = d.getMonth(),
      D = d.getDate(),
      wd = d.getDay();
    switch (tok) {
      case 'LT':
      case 'LTS':
      case 'L':
      case 'l':
      case 'LL':
      case 'll':
      case 'LLL':
      case 'lll':
      case 'LLLL':
      case 'llll':
        return longFormat(tok, d, locale);
      case 'M':
        return String(M + 1);
      case 'Mo':
        return ordinal(M + 1, locale);
      case 'MM':
        return pad(M + 1);
      case 'MMM':
        return names(locale, { month: 'short' }, d).replace('.', '');
      case 'MMMM':
        return names(locale, { month: 'long' }, d);
      case 'Q':
        return String(Math.floor(M / 3) + 1);
      case 'Qo':
        return ordinal(Math.floor(M / 3) + 1, locale);
      case 'D':
        return String(D);
      case 'Do':
        return ordinal(D, locale);
      case 'DD':
        return pad(D);
      case 'DDD':
        return String(dayOfYear(d));
      case 'DDDo':
        return ordinal(dayOfYear(d), locale);
      case 'DDDD':
        return pad(dayOfYear(d), 3);
      case 'd':
        return String(wd);
      case 'do':
        return ordinal(wd, locale);
      case 'dd':
        return names(locale, { weekday: 'short' }, d).slice(0, 2);
      case 'ddd':
        return names(locale, { weekday: 'short' }, d).replace('.', '');
      case 'dddd':
        return names(locale, { weekday: 'long' }, d);
      case 'e':
        return String(localeWeekStartsMonday(locale) ? (wd + 6) % 7 : wd);
      case 'E':
        return String(wd || 7);
      case 'w':
        return String(localeWeek(d, locale));
      case 'wo':
        return ordinal(localeWeek(d, locale), locale);
      case 'ww':
        return pad(localeWeek(d, locale));
      case 'W':
        return String(isoWeek(d));
      case 'Wo':
        return ordinal(isoWeek(d), locale);
      case 'WW':
        return pad(isoWeek(d));
      case 'YYYY':
      case 'gggg':
      case 'GGGG':
        return String(d.getFullYear());
      case 'YY':
        return pad(d.getFullYear() % 100);
      case 'A':
        return H < 12 ? 'AM' : 'PM';
      case 'a':
        return H < 12 ? 'am' : 'pm';
      case 'H':
        return String(H);
      case 'HH':
        return pad(H);
      case 'h':
        return String(H % 12 || 12);
      case 'hh':
        return pad(H % 12 || 12);
      case 'k':
        return String(H || 24);
      case 'kk':
        return pad(H || 24);
      case 'm':
        return String(d.getMinutes());
      case 'mm':
        return pad(d.getMinutes());
      case 's':
        return String(d.getSeconds());
      case 'ss':
        return pad(d.getSeconds());
      case 'S':
        return String(Math.floor(d.getMilliseconds() / 100));
      case 'SS':
        return pad(Math.floor(d.getMilliseconds() / 10));
      case 'SSS':
        return pad(d.getMilliseconds(), 3);
      case 'Z':
      case 'ZZ': {
        const off = -d.getTimezoneOffset();
        const sign = off >= 0 ? '+' : '-';
        const a = Math.abs(off);
        return sign + pad(Math.floor(a / 60)) + (tok === 'Z' ? ':' : '') + pad(a % 60);
      }
      case 'X':
        return String(Math.floor(d.getTime() / 1000));
      case 'x':
        return String(d.getTime());
      default:
        return tok;
    }
  });
}

// Parse a date string with an explicit moment-style pattern.
export function parseWithPattern(str, pattern, locale = 'en-GB') {
  const parts = [];
  let re = '^\\s*';
  const monthNames = (style) =>
    Array.from({ length: 12 }, (_, i) =>
      names(locale, { month: style }, new Date(2000, i, 1))
        .replace('.', '')
        .toLowerCase(),
    );
  pattern.replace(TOKEN_RE, () => '');
  let last = 0;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  pattern.replace(TOKEN_RE, (tok, literal, offset) => {
    re += esc(pattern.slice(last, offset)).replace(/\s+/g, '\\s*');
    last = offset + tok.length;
    if (literal !== undefined) {
      re += esc(literal);
      return tok;
    }
    const add = (r, k) => {
      re += `(${r})`;
      parts.push(k);
    };
    switch (tok) {
      case 'YYYY':
        add('\\d{4}', 'Y');
        break;
      case 'YY':
        add('\\d{2}', 'y');
        break;
      case 'M':
      case 'MM':
        add('\\d{1,2}', 'M');
        break;
      case 'MMM':
      case 'MMMM':
        add('[A-Za-z\\u00C0-\\u024F.]+', 'Mn');
        break;
      case 'D':
      case 'DD':
        add('\\d{1,2}', 'D');
        break;
      case 'Do':
        add('\\d{1,2}(?:st|nd|rd|th|\\.)?', 'D');
        break;
      case 'H':
      case 'HH':
      case 'h':
      case 'hh':
      case 'k':
      case 'kk':
        add('\\d{1,2}', 'H');
        break;
      case 'm':
      case 'mm':
        add('\\d{1,2}', 'm');
        break;
      case 's':
      case 'ss':
        add('\\d{1,2}', 's');
        break;
      case 'A':
      case 'a':
        add('[AaPp][Mm]', 'A');
        break;
      case 'X':
        add('\\d+', 'X');
        break;
      case 'x':
        add('\\d+', 'x');
        break;
      case 'dddd':
      case 'ddd':
      case 'dd':
        add('[A-Za-z\\u00C0-\\u024F.]+', '_');
        break;
      default:
        add('.*?', '_');
    }
    return tok;
  });
  re += esc(pattern.slice(last)) + '\\s*$';
  const m = new RegExp(re, 'i').exec(String(str));
  if (!m) return null;
  const now = new Date();
  let Y = now.getFullYear(),
    Mo = 0,
    D = 1,
    H = 0,
    mi = 0,
    s = 0,
    pm = null;
  const longs = monthNames('long'),
    shorts = monthNames('short');
  for (let i = 0; i < parts.length; i++) {
    const v = m[i + 1];
    switch (parts[i]) {
      case 'Y':
        Y = +v;
        break;
      case 'y':
        Y = 2000 + +v;
        break;
      case 'M':
        Mo = +v - 1;
        break;
      case 'Mn': {
        const k = v.toLowerCase().replace('.', '');
        let idx = longs.indexOf(k);
        if (idx < 0) idx = shorts.indexOf(k);
        if (idx < 0) idx = shorts.findIndex((x) => x.startsWith(k.slice(0, 3)));
        if (idx < 0) return null;
        Mo = idx;
        break;
      }
      case 'D':
        D = parseInt(v, 10);
        break;
      case 'H':
        H = +v;
        break;
      case 'm':
        mi = +v;
        break;
      case 's':
        s = +v;
        break;
      case 'A':
        pm = v.toLowerCase() === 'pm';
        break;
      case 'X':
        return new Date(+v * 1000);
      case 'x':
        return new Date(+v);
    }
  }
  if (pm === true && H < 12) H += 12;
  if (pm === false && H === 12) H = 0;
  return new Date(Y, Mo, D, H, mi, s);
}

// Interpret common date formats.
export function parseDate(v, pattern, locale = 'en-GB') {
  if (v instanceof Date) return v;
  if (typeof v === 'number') return new Date(v);
  const s = String(v ?? '').trim();
  if (!s) return new Date();
  if (pattern) {
    const d = parseWithPattern(s, pattern, locale);
    if (d) return d;
  }
  let m;
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s))) {
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  }
  if ((m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/.exec(s))) {
    const d = new Date();
    let h = +m[1];
    if (m[4]) {
      const pm = m[4].toLowerCase() === 'pm';
      if (pm && h < 12) h += 12;
      if (!pm && h === 12) h = 0;
    }
    d.setHours(h, +m[2], +(m[3] || 0), 0);
    return d;
  }
  if ((m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(s))) {
    const usOrder = /^en-us$/i.test(locale) || locale.toLowerCase() === 'en';
    return usOrder ? new Date(+m[3], +m[1] - 1, +m[2]) : new Date(+m[3], +m[2] - 1, +m[1]);
  }
  if ((m = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(s))) return new Date(+m[1], +m[2] - 1, +m[3]);
  const t = Date.parse(s);
  if (!Number.isNaN(t)) return new Date(t);
  for (const p of ['D MMMM YYYY', 'D MMM YYYY', 'MMMM D, YYYY', 'MMM D, YYYY', 'Do MMMM YYYY']) {
    const d = parseWithPattern(s, p, locale);
    if (d) return d;
  }
  return new Date(NaN);
}

function addUnit(d, n, unit) {
  const r = new Date(d);
  switch (unit) {
    case 's':
      r.setSeconds(r.getSeconds() + n);
      break;
    case 'm':
      r.setMinutes(r.getMinutes() + n);
      break;
    case 'h':
      r.setHours(r.getHours() + n);
      break;
    case 'D':
      r.setDate(r.getDate() + n);
      break;
    case 'W':
      r.setDate(r.getDate() + 7 * n);
      break;
    case 'M':
    case 'Q':
    case 'Y': {
      const months = unit === 'M' ? n : unit === 'Q' ? 3 * n : 12 * n;
      const day = r.getDate();
      r.setDate(1);
      r.setMonth(r.getMonth() + months);
      const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
      r.setDate(Math.min(day, last));
      break;
    }
  }
  return r;
}

function startOf(d, unit) {
  const r = new Date(d);
  switch (unit) {
    case 'Y':
      r.setMonth(0, 1);
      r.setHours(0, 0, 0, 0);
      break;
    case 'Q':
      r.setMonth(Math.floor(r.getMonth() / 3) * 3, 1);
      r.setHours(0, 0, 0, 0);
      break;
    case 'M':
      r.setDate(1);
      r.setHours(0, 0, 0, 0);
      break;
    case 'W':
      r.setDate(r.getDate() - r.getDay());
      r.setHours(0, 0, 0, 0);
      break;
    case 'D':
      r.setHours(0, 0, 0, 0);
      break;
    case 'h':
      r.setMinutes(0, 0, 0);
      break;
    case 'm':
      r.setSeconds(0, 0);
      break;
    case 's':
      r.setMilliseconds(0);
      break;
  }
  return r;
}

function endOf(d, unit) {
  const next = addUnit(startOf(d, unit), 1, unit === 'W' ? 'W' : unit);
  return new Date(next.getTime() - 1);
}

// Shift syntax: "+10D", "+3B" (working days), "-2M", "<M", ">Y", ">MON", "+10D(skip=SAT, SUN)", combined with spaces.
export function shiftDate(date, shift) {
  let d = new Date(date);
  const s = String(shift || '').trim();
  if (!s) return d;
  const re = /([+-]?)(\d+(?:\.\d+)?)\s*([smhDBWMQY])(?:\s*\(\s*skip\s*=\s*([^)]*)\))?|([<>])\s*(SUN|MON|TUE|WED|THU|FRI|SAT|[smhDWMQY])/gi;
  let m;
  let matched = false;
  while ((m = re.exec(s))) {
    matched = true;
    if (m[2] !== undefined) {
      const n = parseFloat(m[2]) * (m[1] === '-' ? -1 : 1);
      // B is working days: D that skips Saturday and Sunday
      const unit = m[3] === 'B' ? 'D' : m[3];
      const skip =
        m[3] === 'B'
          ? [0, 6]
          : m[4]
            ? m[4]
                .split(',')
                .map((x) => DAY_LABELS.indexOf(x.trim().toUpperCase()))
                .filter((x) => x >= 0)
            : [];
      if (skip.length && unit === 'D') {
        let left = Math.abs(n);
        const step = n < 0 ? -1 : 1;
        while (left > 0) {
          d = addUnit(d, step, 'D');
          if (!skip.includes(d.getDay())) left--;
        }
      } else if (unit === 's' || unit === 'm' || unit === 'h') {
        d = new Date(d.getTime() + n * { s: 1e3, m: 6e4, h: 36e5 }[unit]);
      } else {
        d = addUnit(d, Math.trunc(n), unit);
      }
    } else {
      const dir = m[5];
      const what = m[6];
      const dayIdx = DAY_LABELS.indexOf(what.toUpperCase());
      if (what.length === 3 && dayIdx >= 0) {
        if (dir === '>') {
          let diff = (dayIdx - d.getDay() + 7) % 7;
          d = addUnit(d, diff, 'D');
        } else {
          let diff = (d.getDay() - dayIdx + 7) % 7;
          d = addUnit(d, -diff, 'D');
        }
      } else {
        d = dir === '<' ? startOf(d, what) : endOf(d, what);
      }
    }
  }
  if (!matched) throw new Error(`Could not understand the shift "${shift}"`);
  return d;
}

// Durations for {wait: delay=2s}
export function parseDuration(v, defMs = 1000) {
  if (v === undefined || v === null || v === '') return defMs;
  if (typeof v === 'number') return v * 1000;
  const s = String(v).trim().replace(/^\+/, '');
  const m = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h)?$/i.exec(s);
  if (!m) return defMs;
  const n = parseFloat(m[1]);
  const unit = (m[2] || 's').toLowerCase();
  return n * { ms: 1, s: 1000, m: 60000, h: 3600000 }[unit];
}

export function dateDiff(a, b, unit) {
  const ms = b - a;
  switch (unit) {
    case 'Y':
      return Math.trunc(monthDiff(a, b) / 12);
    case 'Q':
      return Math.trunc(monthDiff(a, b) / 3);
    case 'M':
      return monthDiff(a, b);
    case 'W':
      return Math.trunc(ms / 6048e5);
    case 'D':
      return Math.round((+startOf(b, 'D') - +startOf(a, 'D')) / 864e5);
    case 'h':
      return Math.trunc(ms / 36e5);
    case 'm':
      return Math.trunc(ms / 6e4);
    case 's':
      return Math.trunc(ms / 1e3);
    default:
      return Math.round(ms / 864e5);
  }
}

function monthDiff(a, b) {
  let m = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (m > 0 && b.getDate() < a.getDate()) m--;
  if (m < 0 && b.getDate() > a.getDate()) m++;
  return m;
}

export { addUnit, startOf, endOf };
