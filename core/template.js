// Snippet template parser. Produces a tree of nodes:
//   { k:'text', v, html }                       literal text (HTML when the snippet is rich)
//   { k:'cmd', id, name, pos:[seg], named:{key:seg} }
//   { k:'formula', id, src, assign, named }      {=expr} and {name=expr}
//   { k:'if', id, branches:[{cond, body, tag}], elseBody, elseTag, endTag }
//   { k:'repeat', id, src, named, body, endTag }
//   { k:'block', id, name, cmd, body, closed, endTag }   note, formtoggle, link
//   { k:'error', msg }
// A seg is { raw } with the original (escaped) setting text.

export const FORMULA_SETTINGS = new Set(['formatter', 'itemformatter', 'done', 'start', 'values', 'condition']);
const FORMULA_COMMANDS = new Set(['=', 'if', 'elseif', 'repeat', 'run', 'button']);
const BLOCK_OPEN = { if: 'endif', repeat: 'endrepeat', note: 'endnote', formtoggle: 'endformtoggle', link: 'endlink' };
const OPTIONAL_CLOSE = new Set(['formtoggle', 'link']);
export const KNOWN_COMMANDS = new Set([
  '=',
  'if',
  'elseif',
  'else',
  'endif',
  'repeat',
  'endrepeat',
  'note',
  'endnote',
  'formtoggle',
  'endformtoggle',
  'link',
  'endlink',
  'formtext',
  'formparagraph',
  'formmenu',
  'formdate',
  'import',
  'snippet',
  'time',
  'site',
  'user',
  'click',
  'key',
  'wait',
  'cursor',
  'clipboard',
  'error',
  'button',
  'run',
  'urlload',
  'urlsend',
  'image',
  'enter',
  'tab',
]);

let extraCommands = new Set();
export function registerCommandNames(names) {
  extraCommands = new Set([...extraCommands, ...names]);
}

const KEYWORD_BEFORE_STRING = /(?:^|\W)(else|if|and|or|not|return|in|then)\s*$/i;

function quoteStartsString(src, i, cmdStart) {
  let j = i - 1;
  while (j > cmdStart && /[ \t]/.test(src[j])) j--;
  const prev = src[j];
  if (prev === undefined) return false;
  if ('(,=[:&+-*/<>!{;>'.includes(prev)) return true;
  if (prev === '>' || prev === '\n') return true;
  return KEYWORD_BEFORE_STRING.test(src.slice(Math.max(cmdStart, j - 12), j + 1));
}

function findClosingQuote(src, i, limit) {
  for (let j = i + 1; j < limit; j++) {
    if (src[j] === '\\') {
      j++;
      continue;
    }
    if (src[j] === '"') return j;
    if (src[j] === '\n') return -1;
  }
  return -1;
}

// Returns index just past the matching "}", or -1.
export function findCommandEnd(src, start) {
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') {
      i++;
      continue;
    }
    if (c === '"' && depth > 0 && quoteStartsString(src, i, start)) {
      const close = findClosingQuote(src, i, src.length);
      if (close > 0) {
        i = close;
        continue;
      }
    }
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

// Split settings on unescaped ";" at depth 0 outside strings.
export function splitSettings(s) {
  const out = [];
  let depth = 0,
    bracket = 0,
    cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) {
      cur += c + s[i + 1];
      i++;
      continue;
    }
    if (c === '"' && quoteStartsString(s, i, -1)) {
      const close = findClosingQuote(s, i, s.length);
      if (close > 0) {
        cur += s.slice(i, close + 1);
        i = close;
        continue;
      }
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '[') bracket++;
    else if (c === ']') bracket = Math.max(0, bracket - 1);
    if (c === ';' && depth === 0 && bracket === 0) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out;
}

// Trim unescaped whitespace at the ends of a raw setting value.
export function trimRaw(s) {
  let a = 0,
    b = s.length;
  while (a < b && /\s/.test(s[a])) a++;
  while (b > a && /\s/.test(s[b - 1])) {
    let bs = 0,
      k = b - 2;
    while (k >= a && s[k] === '\\') {
      bs++;
      k--;
    }
    if (bs % 2 === 1) break;
    b--;
  }
  return s.slice(a, b);
}

const NAME_RE = /^\s*(=|`[^`]+`|[A-Za-z][\w-]*)/;

let nextId = 1;

function parseCommand(body, cmdStartOffset) {
  // body excludes the outer braces
  const m = NAME_RE.exec(body);
  if (!m) return null;
  let name = m[1];
  let rest = body.slice(m[0].length);
  const after = rest[0];
  if (name === '=') {
    const segs = splitSettings(rest);
    const named = parseNamed(segs.slice(1));
    return { k: 'formula', src: segs[0].trim(), assign: null, named };
  }
  const lname = name.startsWith('`') ? name : name.toLowerCase();
  if (after === '=' && rest[1] !== '=') {
    // assignment: {x=expr}
    const segs = splitSettings(rest.slice(1));
    const varName = name.startsWith('`') ? name.slice(1, -1) : name;
    return { k: 'formula', src: segs[0].trim(), assign: varName.toLowerCase(), named: parseNamed(segs.slice(1)) };
  }
  if (name.startsWith('`')) return null;
  if (after !== undefined && after !== ':' && after !== ';' && !/\s/.test(after)) return null;
  const trimmedRest = rest.trimStart();
  if (trimmedRest && trimmedRest[0] !== ':' && trimmedRest[0] !== ';') return null;
  if (!KNOWN_COMMANDS.has(lname) && !extraCommands.has(lname)) return null;
  let settingsStr = trimmedRest.startsWith(':') ? trimmedRest.slice(1) : trimmedRest.startsWith(';') ? trimmedRest : '';
  const segs = settingsStr === '' ? [] : splitSettings(settingsStr.startsWith(';') ? settingsStr.slice(1) : settingsStr);
  const pos = [];
  const named = {};
  segs.forEach((seg, idx) => {
    const firstIsFormula = FORMULA_COMMANDS.has(lname) && idx === 0 && !settingsStr.startsWith(';');
    const nm = /^\s*([A-Za-z][\w-]*)\s*=(?!=)/.exec(seg);
    if (nm && !firstIsFormula) named[nm[1].toLowerCase()] = { raw: trimRaw(seg.slice(nm[0].length)) };
    else if (trimRaw(seg) !== '' || pos.length || lname === 'formmenu') pos.push({ raw: trimRaw(seg) });
  });
  return { k: 'cmd', name: lname, pos, named };
}

function parseNamed(segs) {
  const named = {};
  for (const seg of segs) {
    const nm = /^\s*([A-Za-z][\w-]*)\s*=(?!=)/.exec(seg);
    if (nm) named[nm[1].toLowerCase()] = { raw: trimRaw(seg.slice(nm[0].length)) };
  }
  return named;
}

// Tokenize into text and commands.
function lex(src, { html = false, setting = false } = {}) {
  const toks = [];
  let text = '';
  const flush = () => {
    if (text) {
      toks.push({ k: 'text', v: text, html });
      text = '';
    }
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\' && i + 1 < src.length) {
      const e = src[i + 1];
      if (setting) {
        text += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e;
        i++;
        continue;
      }
      if (e === '{' || e === '}' || e === '\\') {
        text += e;
        i++;
        continue;
      }
      text += c;
      continue;
    }
    if (c === '{') {
      const end = findCommandEnd(src, i);
      if (end > 0) {
        let body = src.slice(i + 1, end - 1);
        if (html) body = decodeEntities(body.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''));
        const node = parseCommand(body, i);
        if (node) {
          flush();
          node.id = nextId++;
          node.source = src.slice(i, end);
          toks.push(node);
          i = end - 1;
          continue;
        }
      }
    }
    text += c;
  }
  flush();
  return toks;
}

export function decodeEntities(s) {
  return s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp|#39);/gi, (m, e) => {
    const l = e.toLowerCase();
    if (l === 'amp') return '&';
    if (l === 'lt') return '<';
    if (l === 'gt') return '>';
    if (l === 'quot') return '"';
    if (l === 'apos' || l === '#39') return "'";
    if (l === 'nbsp') return ' ';
    if (l.startsWith('#x')) return String.fromCodePoint(parseInt(l.slice(2), 16));
    if (l.startsWith('#')) return String.fromCodePoint(parseInt(l.slice(1), 10));
    return m;
  });
}

// Build tree with block structure.
export function parseTemplate(src, opts = {}) {
  const toks = lex(String(src ?? ''), opts);
  const root = { k: 'root', body: [] };
  /** @type {{ node: any, target: any[] }[]} */
  const stack = [{ node: root, target: root.body }];
  const top = () => stack[stack.length - 1];

  const unwindOptional = () => {
    // close optional blocks that were never closed: their bodies move up a level
    while (stack.length > 1 && OPTIONAL_CLOSE.has(top().node.name) && top().node.k === 'block') {
      const fr = stack.pop();
      fr.node.closed = false;
      const body = fr.node.body;
      fr.node.body = [];
      top().target.push(...body);
    }
  };

  for (const t of toks) {
    if (t.k !== 'cmd') {
      top().target.push(t);
      continue;
    }
    const name = t.name;
    if (name === 'if') {
      const node = { k: 'if', id: t.id, branches: [{ cond: t.pos[0]?.raw ?? '', body: [], tag: t }], elseBody: null };
      top().target.push(node);
      stack.push({ node, target: node.branches[0].body });
    } else if (name === 'elseif' || name === 'else') {
      if (top().node.k !== 'if') unwindOptional();
      const fr = top();
      if (fr.node.k !== 'if') {
        top().target.push({ k: 'error', msg: `{${name}} has no matching {if}` });
        continue;
      }
      if (fr.node.elseBody) {
        top().target.push({ k: 'error', msg: '{if} can only have one {else}' });
        continue;
      }
      if (name === 'elseif') {
        const br = { cond: t.pos[0]?.raw ?? '', body: [], tag: t };
        fr.node.branches.push(br);
        fr.target = br.body;
      } else {
        fr.node.elseBody = [];
        fr.node.elseTag = t;
        fr.target = fr.node.elseBody;
      }
    } else if (name === 'repeat') {
      const node = { k: 'repeat', id: t.id, src: t.pos[0]?.raw ?? '', named: t.named, body: [], tag: t };
      top().target.push(node);
      stack.push({ node, target: node.body });
    } else if (name === 'note' || name === 'formtoggle' || name === 'link') {
      const node = { k: 'block', id: t.id, name, cmd: t, body: [], closed: true };
      top().target.push(node);
      stack.push({ node, target: node.body });
    } else if (name.startsWith('end') && Object.values(BLOCK_OPEN).includes(name)) {
      const opener = Object.keys(BLOCK_OPEN).find((k) => BLOCK_OPEN[k] === name);
      if (
        top().node.k !== (opener === 'if' ? 'if' : opener === 'repeat' ? 'repeat' : 'block') ||
        (top().node.k === 'block' && top().node.name !== opener)
      ) {
        unwindOptional();
      }
      const fr = top();
      const matches =
        (opener === 'if' && fr.node.k === 'if') ||
        (opener === 'repeat' && fr.node.k === 'repeat') ||
        (fr.node.k === 'block' && fr.node.name === opener);
      if (!matches) {
        top().target.push({ k: 'error', msg: `{${name}} has no matching {${opener}}` });
        continue;
      }
      fr.node.endTag = t;
      stack.pop();
    } else {
      top().target.push(t);
    }
  }
  unwindOptional();
  while (stack.length > 1) {
    const fr = stack.pop();
    const nm = fr.node.k === 'block' ? fr.node.name : fr.node.k;
    top().target.push({ k: 'error', msg: `{${nm}} is missing its {end${nm}}` });
  }
  return root.body;
}

const treeCache = new Map();
export function parseCached(src, opts = {}) {
  const key = (opts.html ? 'h:' : opts.setting ? 's:' : 't:') + src;
  let t = treeCache.get(key);
  if (!t) {
    t = parseTemplate(src, opts);
    if (treeCache.size > 500) treeCache.clear();
    treeCache.set(key, t);
  }
  return t;
}

// Escape a value so it can be used as a literal setting value.
export function escapeSetting(v) {
  return String(v).replace(/[\\{};=]/g, (c) => '\\' + c);
}
