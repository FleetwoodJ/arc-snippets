// d3-format compatible number formatting: [[fill]align][sign][symbol][0][width][,][.precision][~][type]

const RE = /^(?:(.)?([<>=^]))?([+\-( ])?([$#])?(0)?(\d+)?(,)?(\.\d+)?(~)?([a-z%])?$/i;

function currencySymbol(locale) {
  const l = (locale || '').toLowerCase();
  if (l === 'en-gb' || l === 'en-uk' || l === 'cy') return '£';
  if (/^(de|fr|es|it|nl|pt|fi|el|ga|sk|sl|et|lv|lt|mt)/.test(l) && l !== 'pt-br') return '€';
  if (l === 'ja' || l === 'ja-jp') return '¥';
  if (l === 'en-in' || l === 'hi') return '₹';
  return '$';
}

function groupSep(locale) {
  try {
    const parts = new Intl.NumberFormat(locale).formatToParts(1234567.5);
    return { group: parts.find((p) => p.type === 'group')?.value ?? ',', decimal: parts.find((p) => p.type === 'decimal')?.value ?? '.' };
  } catch {
    return { group: ',', decimal: '.' };
  }
}

const SI = ['y', 'z', 'a', 'f', 'p', 'n', 'µ', 'm', '', 'k', 'M', 'G', 'T', 'P', 'E', 'Z', 'Y'];

function trimZeros(s) {
  if (!s.includes('.')) return s;
  return s.replace(/(\.\d*?)0+(e|$)/, '$1$2').replace(/\.(e|$)/, '$1');
}

export function formatNumber(value, spec, locale = 'en-GB') {
  const n = Number(value);
  if (Number.isNaN(n)) return String(value);
  const m = RE.exec(String(spec || '').trim());
  if (!m) return String(n);
  // the pattern's text parts become numbers and flags below
  let [, fill = ' ', align = '>', sign = '-', symbol, zero, width, comma, precision, trim, type] = /** @type {any[]} */ (m);
  if (zero) {
    fill = '0';
    align = '=';
  }
  width = width ? +width : 0;
  precision = precision !== undefined ? +precision.slice(1) : undefined;
  trim = !!trim;
  type = type || '';
  const { group, decimal } = groupSep(locale);

  let negative = n < 0 || Object.is(n, -0);
  let x = Math.abs(n);
  let body;
  let suffix = '';
  switch (type) {
    case 'f':
      body = x.toFixed(precision ?? 6);
      break;
    case '%':
      body = (x * 100).toFixed(precision ?? 6);
      suffix = '%';
      break;
    case 'p':
      body = String(Number((x * 100).toPrecision(precision ?? 6)));
      suffix = '%';
      break;
    case 'e':
      body = x.toExponential(precision ?? 6);
      break;
    case 'd':
      body = Math.round(x).toString();
      break;
    case 'g':
      body = x.toPrecision(precision ?? 6);
      break;
    case 'r':
      body = String(Number(x.toPrecision(precision ?? 6)));
      if (precision !== undefined) {
        const digits = body.replace(/^0\.?0*|\./g, '').length;
        if (digits < precision && !body.includes('e')) {
          body = Number(body).toFixed(Math.max(0, precision - Math.floor(Math.log10(x || 1)) - 1));
        }
      }
      break;
    case 's': {
      if (x === 0) {
        body = '0';
        break;
      }
      const exp = Math.max(-8, Math.min(8, Math.floor(Math.log10(x) / 3)));
      const scaled = x / Math.pow(10, exp * 3);
      body = trimZeros(scaled.toPrecision(precision ?? 6));
      suffix = SI[exp + 8];
      break;
    }
    case 'x':
      body = Math.round(x).toString(16);
      break;
    case 'X':
      body = Math.round(x).toString(16).toUpperCase();
      break;
    case 'o':
      body = Math.round(x).toString(8);
      break;
    case 'b':
      body = Math.round(x).toString(2);
      break;
    case 'c':
      body = String.fromCharCode(x);
      break;
    default:
      body = precision !== undefined ? trimZeros(x.toPrecision(precision)) : String(Number(x.toPrecision(12)));
  }
  if (trim) body = trimZeros(body);
  if (Number(body) === 0 && !/[1-9]/.test(body)) negative = false; // no minus sign on zero

  let [intPart, frac] = body.split('.');
  if (comma) intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  body = frac !== undefined ? intPart + decimal + frac : intPart;

  const signStr = negative ? (sign === '(' ? '(' : '-') : sign === '+' ? '+' : sign === ' ' ? ' ' : '';
  const signEnd = negative && sign === '(' ? ')' : '';
  const prefix = symbol === '$' ? currencySymbol(locale) : symbol === '#' ? { b: '0b', o: '0o', x: '0x', X: '0x' }[type] || '' : '';

  let out = prefix + body + suffix;
  const len = signStr.length + out.length + signEnd.length;
  if (width > len) {
    const padding = fill.repeat(width - len);
    switch (align) {
      case '<':
        return signStr + out + signEnd + padding;
      case '=':
        return signStr + padding + out + signEnd;
      case '^': {
        const h = Math.floor(padding.length / 2);
        return padding.slice(0, h) + signStr + out + signEnd + padding.slice(h);
      }
      default:
        return padding + signStr + out + signEnd;
    }
  }
  return signStr + out + signEnd;
}
