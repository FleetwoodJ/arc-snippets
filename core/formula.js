// Formula language: tokenizer, parser and evaluator.
// Also parses code blocks used by {run} and {button} (statements, if/for/try, var, return).

import { FormulaError, toStr, toNum, toBool, equals, compare, isList, isDict, isFn, makeFn, cleanNumber, repr } from './values.js';

const KEYWORDS = new Set([
  'and',
  'or',
  'not',
  'if',
  'else',
  'elseif',
  'endif',
  'for',
  'in',
  'endfor',
  'yes',
  'no',
  'true',
  'false',
  'try',
  'catcherror',
  'endtry',
  'return',
  'var',
  'block',
  'endblock',
]);

export function tokenize(src) {
  const toks = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') {
      toks.push({ t: 'nl', pos: i });
      i++;
      continue;
    }
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '#') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    const start = i;
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      while (i < n && /[0-9_]/.test(src[i])) i++;
      if (src[i] === '.' && /[0-9]/.test(src[i + 1] || '')) {
        i++;
        while (i < n && /[0-9]/.test(src[i])) i++;
      }
      if (/[eE]/.test(src[i] || '') && /[-+0-9]/.test(src[i + 1] || '')) {
        i++;
        if (/[-+]/.test(src[i])) i++;
        while (i < n && /[0-9]/.test(src[i])) i++;
      }
      toks.push({ t: 'num', v: parseFloat(src.slice(start, i).replace(/_/g, '')), pos: start });
      continue;
    }
    if (c === '"' || c === "'") {
      const q = c;
      i++;
      let s = '';
      while (i < n && src[i] !== q) {
        if (src[i] === '\\' && i + 1 < n) {
          const e = src[i + 1];
          if (e === 'n') s += '\n';
          else if (e === 't') s += '\t';
          else if (e === 'r') s += '\r';
          else if (e === '\\') s += '\\';
          else if (e === q) s += q;
          else s += '\\' + e;
          i += 2;
        } else s += src[i++];
      }
      if (i >= n) throw new FormulaError('A text value is missing its closing quote');
      i++;
      toks.push({ t: 'str', v: s, pos: start });
      continue;
    }
    if (c === '`') {
      i++;
      let s = '';
      while (i < n && src[i] !== '`') s += src[i++];
      i++;
      toks.push({ t: 'id', v: s, pos: start });
      continue;
    }
    if (c === '{') {
      let depth = 0;
      let inStr = null;
      for (; i < n; i++) {
        const ch = src[i];
        if (ch === '\\') {
          i++;
          continue;
        }
        if (inStr) {
          if (ch === inStr) inStr = null;
          continue;
        }
        if (ch === '"') {
          inStr = ch;
          continue;
        }
        if (ch === '{') depth++;
        else if (ch === '}') {
          depth--;
          if (depth === 0) {
            i++;
            break;
          }
        }
      }
      toks.push({ t: 'cmd', v: src.slice(start, i), pos: start });
      continue;
    }
    if (/[A-Za-z_\u00C0-\uFFFF]/.test(c)) {
      while (i < n && /[A-Za-z0-9_\u00C0-\uFFFF]/.test(src[i])) i++;
      // allow command-pack style names with hyphen are not used in formulas
      const w = src.slice(start, i);
      const lw = w.toLowerCase();
      if (KEYWORDS.has(lw)) toks.push({ t: 'kw', v: lw, pos: start });
      else toks.push({ t: 'id', v: w, pos: start });
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['->', '<>', '!=', '>=', '<=', '=='].includes(two)) {
      toks.push({ t: 'op', v: two === '!=' ? '<>' : two === '==' ? '=' : two, pos: start });
      i += 2;
      continue;
    }
    if ('+-*/^&=<>()[],:.;%'.includes(c)) {
      toks.push({ t: 'op', v: c, pos: start });
      i++;
      continue;
    }
    throw new FormulaError(`Unexpected character "${c}"`);
  }
  toks.push({ t: 'eof', pos: n });
  return toks;
}

class Parser {
  constructor(src) {
    this.src = src;
    this.toks = tokenize(src);
    this.i = 0;
    this.skipNl = true;
  }
  peek(o = 0) {
    let j = this.i;
    let k = 0;
    while (true) {
      while (this.skipNl && this.toks[j].t === 'nl') j++;
      if (k === o) return this.toks[j];
      j++;
      k++;
    }
  }
  next() {
    while (this.skipNl && this.toks[this.i].t === 'nl') this.i++;
    return this.toks[this.i++];
  }
  is(t, v) {
    const k = this.peek();
    return k.t === t && (v === undefined || k.v === v);
  }
  isOp(v) {
    return this.is('op', v);
  }
  isKw(v) {
    return this.is('kw', v);
  }
  expect(t, v) {
    const k = this.next();
    if (k.t !== t || (v !== undefined && k.v !== v)) {
      throw new FormulaError(`Expected ${v ?? t} but found ${k.t === 'eof' ? 'the end of the formula' : `"${k.v ?? k.t}"`}`);
    }
    return k;
  }

  parseFormula() {
    const e = this.parseExpr();
    if (!this.is('eof')) throw new FormulaError(`Unexpected "${this.peek().v}" in formula`);
    return e;
  }

  parseExpr(noTernary = false) {
    const lam = this.tryLambda();
    if (lam) return lam;
    let e = this.parseOr();
    if (!noTernary && this.toks[this.i].t !== 'nl' && this.isKw('if')) {
      this.next();
      const cond = this.parseOr();
      this.expect('kw', 'else');
      const other = this.parseExpr();
      e = { k: 'tern', cond, a: e, b: other };
    }
    return e;
  }

  tryLambda() {
    const save = this.i;
    const params = [];
    if (this.is('id') && this.peek(1).t === 'op' && this.peek(1).v === '->') {
      params.push(this.next().v.toLowerCase());
    } else if (this.isOp('(')) {
      this.next();
      let ok = true;
      if (!this.isOp(')')) {
        while (true) {
          if (!this.is('id')) {
            ok = false;
            break;
          }
          params.push(this.next().v.toLowerCase());
          if (this.isOp(',')) {
            this.next();
            continue;
          }
          break;
        }
      }
      if (!ok || !this.isOp(')')) {
        this.i = save;
        return null;
      }
      this.next();
      if (!this.isOp('->')) {
        this.i = save;
        return null;
      }
    } else return null;
    this.expect('op', '->');
    if (this.isKw('block')) {
      this.next();
      const body = this.parseStatements(['endblock']);
      this.expect('kw', 'endblock');
      return { k: 'lambda', params, block: body };
    }
    return { k: 'lambda', params, body: this.parseExpr() };
  }

  parseOr() {
    let e = this.parseAnd();
    while (this.isKw('or')) {
      this.next();
      e = { k: 'or', a: e, b: this.parseAnd() };
    }
    return e;
  }
  parseAnd() {
    let e = this.parseNot();
    while (this.isKw('and')) {
      this.next();
      e = { k: 'and', a: e, b: this.parseNot() };
    }
    return e;
  }
  parseNot() {
    if (this.isKw('not')) {
      this.next();
      return { k: 'not', a: this.parseNot() };
    }
    return this.parseCmp();
  }
  parseCmp() {
    let e = this.parseConcat();
    while (this.peek().t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(this.peek().v)) {
      const op = this.next().v;
      e = { k: 'bin', op, a: e, b: this.parseConcat() };
    }
    return e;
  }
  parseConcat() {
    let e = this.parseAdd();
    while (this.isOp('&')) {
      this.next();
      e = { k: 'bin', op: '&', a: e, b: this.parseAdd() };
    }
    return e;
  }
  parseAdd() {
    let e = this.parseMul();
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.next().v;
      e = { k: 'bin', op, a: e, b: this.parseMul() };
    }
    return e;
  }
  parseMul() {
    let e = this.parseUnary();
    while (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
      const op = this.next().v;
      e = { k: 'bin', op, a: e, b: this.parseUnary() };
    }
    return e;
  }
  parseUnary() {
    if (this.isOp('-')) {
      this.next();
      return { k: 'neg', a: this.parseUnary() };
    }
    if (this.isOp('+')) {
      this.next();
      return this.parseUnary();
    }
    return this.parsePow();
  }
  parsePow() {
    const base = this.parsePostfix();
    if (this.isOp('^')) {
      this.next();
      return { k: 'bin', op: '^', a: base, b: this.parseUnary() };
    }
    return base;
  }
  parsePostfix() {
    let e = this.parsePrimary();
    while (true) {
      if (this.isOp('(')) {
        this.next();
        const args = [];
        if (!this.isOp(')')) {
          while (true) {
            args.push(this.parseExpr());
            if (this.isOp(',')) {
              this.next();
              continue;
            }
            break;
          }
        }
        this.expect('op', ')');
        e = { k: 'call', fn: e, args };
      } else if (this.isOp('[')) {
        this.next();
        const idx = this.parseExpr();
        this.expect('op', ']');
        e = { k: 'index', obj: e, idx };
      } else if (this.isOp('.') && (this.peek(1).t === 'id' || this.peek(1).t === 'kw' || this.peek(1).t === 'num')) {
        this.next();
        const key = this.next();
        e = { k: 'index', obj: e, idx: { k: 'lit', v: String(key.v) }, dot: true };
      } else break;
    }
    return e;
  }
  parsePrimary() {
    const t = this.next();
    switch (t.t) {
      case 'num':
        return { k: 'lit', v: t.v };
      case 'str':
        return { k: 'lit', v: t.v };
      case 'cmd':
        return { k: 'cmd', raw: t.v };
      case 'id':
        return { k: 'var', name: t.v.toLowerCase(), raw: t.v };
      case 'kw':
        if (t.v === 'yes' || t.v === 'true') return { k: 'lit', v: true };
        if (t.v === 'no' || t.v === 'false') return { k: 'lit', v: false };
        throw new FormulaError(`Unexpected "${t.v}"`);
      case 'op':
        if (t.v === '(') {
          const e = this.parseExpr();
          this.expect('op', ')');
          return e;
        }
        if (t.v === '[') return this.parseList();
        throw new FormulaError(`Unexpected "${t.v}"`);
      case 'eof':
        throw new FormulaError('The formula ended unexpectedly');
      default:
        throw new FormulaError(`Unexpected "${t.v ?? t.t}"`);
    }
  }
  parseList() {
    if (this.isOp(']')) {
      this.next();
      return { k: 'list', items: [] };
    }
    const first = this.parseListItem();
    if (this.isKw('for')) {
      this.next();
      const vars = [];
      if (this.isOp('(')) {
        this.next();
        while (true) {
          vars.push(this.expect('id').v.toLowerCase());
          if (this.isOp(',')) {
            this.next();
            continue;
          }
          break;
        }
        this.expect('op', ')');
      } else vars.push(this.expect('id').v.toLowerCase());
      this.expect('kw', 'in');
      const src = this.parseExpr(true);
      let cond = null;
      if (this.isKw('if')) {
        this.next();
        cond = this.parseExpr(true);
      }
      this.expect('op', ']');
      return { k: 'comp', item: first, vars, src, cond };
    }
    const items = [first];
    while (this.isOp(',')) {
      this.next();
      if (this.isOp(']')) break;
      items.push(this.parseListItem());
    }
    this.expect('op', ']');
    const keyed = items.some((x) => x.key);
    if (keyed && !items.every((x) => x.key)) throw new FormulaError('A list cannot mix keyed and unkeyed items');
    return keyed ? { k: 'dict', items } : { k: 'list', items: items.map((x) => x.value) };
  }
  parseListItem() {
    const v = this.parseExpr();
    if (this.isOp(':')) {
      this.next();
      const val = this.parseExpr();
      return { key: v, value: val };
    }
    return { value: v };
  }

  // ---- code blocks ----
  parseStatements(terminators) {
    const stmts = [];
    while (true) {
      while (this.isOp(';')) this.next();
      const t = this.peek();
      if (t.t === 'eof') break;
      if (t.t === 'kw' && terminators.includes(t.v)) break;
      stmts.push(this.parseStatement());
    }
    return stmts;
  }
  parseStatement() {
    if (this.isKw('if')) {
      this.next();
      const branches = [{ cond: this.parseExpr(), body: this.parseStatements(['elseif', 'else', 'endif']) }];
      let elseBody = null;
      while (this.isKw('elseif')) {
        this.next();
        branches.push({ cond: this.parseExpr(), body: this.parseStatements(['elseif', 'else', 'endif']) });
      }
      if (this.isKw('else')) {
        this.next();
        elseBody = this.parseStatements(['endif']);
      }
      this.expect('kw', 'endif');
      return { s: 'if', branches, elseBody };
    }
    if (this.isKw('for')) {
      this.next();
      const vars = [];
      if (this.isOp('(')) {
        this.next();
        while (true) {
          vars.push(this.expect('id').v.toLowerCase());
          if (this.isOp(',')) {
            this.next();
            continue;
          }
          break;
        }
        this.expect('op', ')');
      } else vars.push(this.expect('id').v.toLowerCase());
      this.expect('kw', 'in');
      const src = this.parseExpr();
      const body = this.parseStatements(['endfor']);
      this.expect('kw', 'endfor');
      return { s: 'for', vars, src, body };
    }
    if (this.isKw('try')) {
      this.next();
      const body = this.parseStatements(['catcherror', 'endtry']);
      let handler = [];
      if (this.isKw('catcherror')) {
        this.next();
        handler = this.parseStatements(['endtry']);
      }
      this.expect('kw', 'endtry');
      return { s: 'try', body, handler };
    }
    if (this.isKw('return')) {
      this.next();
      const t = this.peek();
      if (t.t === 'eof' || (t.t === 'kw' && ['endif', 'endfor', 'endtry', 'endblock', 'else', 'elseif', 'catcherror'].includes(t.v)))
        return { s: 'return', e: null };
      // a return on its own line has no value
      const raw = this.toks[this.i];
      if (raw && raw.t === 'nl') return { s: 'return', e: null };
      return { s: 'return', e: this.parseExpr() };
    }
    let local = false;
    if (this.isKw('var')) {
      this.next();
      local = true;
    }
    const save = this.i;
    if (this.is('id')) {
      const target = this.parseLValue();
      if (target && this.isOp('=')) {
        this.next();
        return { s: 'assign', target, e: this.parseExpr(), local };
      }
      this.i = save;
    }
    if (local) throw new FormulaError('"var" must be followed by an assignment');
    return { s: 'expr', e: this.parseExpr() };
  }
  parseLValue() {
    const name = this.next().v.toLowerCase();
    const path = [];
    while (true) {
      if (this.isOp('[')) {
        this.next();
        path.push(this.parseExpr());
        if (!this.isOp(']')) return null;
        this.next();
      } else if (this.isOp('.') && this.peek(1).t === 'id') {
        this.next();
        path.push({ k: 'lit', v: this.next().v });
      } else break;
    }
    return { name, path };
  }
}

const cache = new Map();
export function parseFormula(src) {
  const key = 'f:' + src;
  if (cache.has(key)) return cache.get(key);
  const ast = new Parser(src).parseFormula();
  if (cache.size > 2000) cache.clear();
  cache.set(key, ast);
  return ast;
}

export function parseBlock(src) {
  const key = 'b:' + src;
  if (cache.has(key)) return cache.get(key);
  const p = new Parser(src);
  const stmts = p.parseStatements([]);
  if (!p.is('eof')) throw new FormulaError(`Unexpected "${p.peek().v}"`);
  cache.set(key, stmts);
  return stmts;
}

// ---- Scope ----
export class Scope {
  constructor(parent = null, vars = new Map()) {
    this.parent = parent;
    this.vars = vars;
  }
  has(name) {
    return this.vars.has(name) || (this.parent ? this.parent.has(name) : false);
  }
  get(name) {
    if (this.vars.has(name)) return this.vars.get(name);
    if (this.parent) return this.parent.get(name);
    return undefined;
  }
  setLocal(name, v) {
    this.vars.set(name, v);
  }
  // assignment without var: write to the scope that already holds it, else to the root
  assign(name, v) {
    let s = this;
    while (s) {
      if (s.vars.has(name)) {
        s.vars.set(name, v);
        return;
      }
      if (!s.parent) break;
      s = s.parent;
    }
    s.vars.set(name, v);
  }
  root() {
    let s = this;
    while (s.parent) s = s.parent;
    return s;
  }
  child(vars) {
    return new Scope(this, vars || new Map());
  }
}

class ReturnSignal {
  constructor(v) {
    this.v = v;
  }
}

// ---- Evaluation ----
export function evaluate(node, scope, ctx) {
  switch (node.k) {
    case 'lit':
      return node.v;
    case 'var': {
      if (scope.has(node.name)) return scope.get(node.name);
      // own names only: "constructor" or "__proto__" must not reach the object's built-in parts
      if (Object.hasOwn(ctx.functions, node.name)) return ctx.functions[node.name];
      if (ctx.lookupVar) {
        const v = ctx.lookupVar(node.name);
        if (v !== undefined) return v;
      }
      throw new FormulaError(`Unknown name "${node.raw}"`);
    }
    case 'cmd': {
      if (!ctx.evalCommand) throw new FormulaError('Commands are not available here');
      return ctx.evalCommand(node.raw, scope);
    }
    case 'neg':
      return cleanNumber(-toNum(evaluate(node.a, scope, ctx)));
    case 'not':
      return !toBool(evaluate(node.a, scope, ctx));
    case 'and':
      return toBool(evaluate(node.a, scope, ctx)) ? toBool(evaluate(node.b, scope, ctx)) : false;
    case 'or':
      return toBool(evaluate(node.a, scope, ctx)) ? true : toBool(evaluate(node.b, scope, ctx));
    case 'tern':
      return toBool(evaluate(node.cond, scope, ctx)) ? evaluate(node.a, scope, ctx) : evaluate(node.b, scope, ctx);
    case 'bin':
      return binop(node.op, evaluate(node.a, scope, ctx), evaluate(node.b, scope, ctx));
    case 'list':
      return node.items.map((x) => evaluate(x, scope, ctx));
    case 'dict': {
      const m = new Map();
      for (const it of node.items) {
        const key = it.key.k === 'var' && !scope.has(it.key.name) ? it.key.raw : toStr(evaluate(it.key, scope, ctx));
        m.set(key, evaluate(it.value, scope, ctx));
      }
      return m;
    }
    case 'comp': {
      const src = evaluate(node.src, scope, ctx);
      const keyedOut = !!node.item.key;
      /** @type {any} a Map for {k: v for ...}, otherwise a list */
      const out = keyedOut ? new Map() : [];
      for (const [vals] of iterate(src, node.vars.length)) {
        const s = scope.child();
        node.vars.forEach((v, i) => s.setLocal(v, vals[i]));
        if (node.cond && !toBool(evaluate(node.cond, s, ctx))) continue;
        if (keyedOut) out.set(toStr(evaluate(node.item.key, s, ctx)), evaluate(node.item.value, s, ctx));
        else out.push(evaluate(node.item.value, s, ctx));
      }
      return out;
    }
    case 'index': {
      const obj = evaluate(node.obj, scope, ctx);
      const idx = evaluate(node.idx, scope, ctx);
      return indexInto(obj, idx);
    }
    case 'call': {
      const fn = evaluate(node.fn, scope, ctx);
      if (!isFn(fn)) throw new FormulaError(`${node.fn.raw || repr(fn)} is not a function`);
      if (fn.lazy) return fn(node.args, scope, ctx);
      const args = node.args.map((a) => evaluate(a, scope, ctx));
      return fn(...args);
    }
    case 'lambda': {
      const f = makeFn((...args) => {
        const s = scope.child();
        node.params.forEach((p, i) => s.setLocal(p, args[i]));
        if (node.block) {
          try {
            runStatements(node.block, s, ctx, true);
          } catch (e) {
            if (e instanceof ReturnSignal) return e.v;
            throw e;
          }
          return '';
        }
        return evaluate(node.body, s, ctx);
      }, node.params.length);
      return f;
    }
    default:
      throw new FormulaError('Unknown expression');
  }
}

export function* iterate(src, nvars) {
  if (isList(src)) {
    for (let i = 0; i < src.length; i++) yield [nvars >= 2 ? [src[i], i + 1] : [src[i]]];
  } else if (isDict(src)) {
    for (const [k, v] of src) yield [nvars >= 2 ? [k, v] : [k]];
  } else if (typeof src === 'number') {
    for (let i = 1; i <= src; i++) yield [[i, i]];
  } else {
    throw new FormulaError(`Cannot loop over ${repr(src)}`);
  }
}

export function indexInto(obj, idx) {
  if (isList(obj)) {
    const i = Math.trunc(toNum(idx));
    const j = i < 0 ? obj.length + i : i - 1;
    if (j < 0 || j >= obj.length) throw new FormulaError(`There is no item ${i} in the list`);
    return obj[j];
  }
  if (isDict(obj)) {
    const k = toStr(idx);
    if (obj.has(k)) return obj.get(k);
    for (const key of obj.keys()) if (key.toLowerCase() === k.toLowerCase()) return obj.get(key);
    throw new FormulaError(`There is no key "${k}" in the list`);
  }
  if (typeof obj === 'string') {
    const i = Math.trunc(toNum(idx));
    const j = i < 0 ? obj.length + i : i - 1;
    if (j < 0 || j >= obj.length) throw new FormulaError(`There is no character ${i}`);
    return obj[j];
  }
  throw new FormulaError(`Cannot index into ${repr(obj)}`);
}

export function binop(op, a, b) {
  switch (op) {
    case '+':
      if (isList(a) && isList(b)) return [...a, ...b];
      return cleanNumber(toNum(a) + toNum(b));
    case '-':
      return cleanNumber(toNum(a) - toNum(b));
    case '*':
      return cleanNumber(toNum(a) * toNum(b));
    case '/': {
      const d = toNum(b);
      if (d === 0) throw new FormulaError('Cannot divide by zero');
      return cleanNumber(toNum(a) / d);
    }
    case '%':
      return cleanNumber(toNum(a) % toNum(b));
    case '^':
      return cleanNumber(Math.pow(toNum(a), toNum(b)));
    case '&':
      return toStr(a) + toStr(b);
    case '=':
      return equals(a, b);
    case '<>':
      return !equals(a, b);
    case '<':
      return compare(a, b) < 0;
    case '>':
      return compare(a, b) > 0;
    case '<=':
      return compare(a, b) <= 0;
    case '>=':
      return compare(a, b) >= 0;
  }
  throw new FormulaError(`Unknown operator ${op}`);
}

// ---- statements ----
export function runStatements(stmts, scope, ctx, inFunction = false) {
  for (const st of stmts) {
    switch (st.s) {
      case 'expr':
        evaluate(st.e, scope, ctx);
        break;
      case 'assign': {
        const v = evaluate(st.e, scope, ctx);
        if (!st.target.path.length) {
          if (st.local) scope.setLocal(st.target.name, v);
          else if (inFunction && !scope.has(st.target.name)) scope.setLocal(st.target.name, v);
          else {
            scope.assign(st.target.name, v);
            if (ctx.onGlobalAssign && !scope.vars.has(st.target.name)) ctx.onGlobalAssign(st.target.name, v);
            else if (ctx.onGlobalAssign && !scope.parent) ctx.onGlobalAssign(st.target.name, v);
          }
        } else {
          const base = scope.get(st.target.name);
          const updated = setPath(
            base,
            st.target.path.map((p) => evaluate(p, scope, ctx)),
            v,
          );
          if (st.local) scope.setLocal(st.target.name, updated);
          else {
            scope.assign(st.target.name, updated);
            if (ctx.onGlobalAssign && !scope.parent) ctx.onGlobalAssign(st.target.name, updated);
          }
        }
        break;
      }
      case 'if': {
        let done = false;
        for (const b of st.branches) {
          if (toBool(evaluate(b.cond, scope, ctx))) {
            runStatements(b.body, scope, ctx, inFunction);
            done = true;
            break;
          }
        }
        if (!done && st.elseBody) runStatements(st.elseBody, scope, ctx, inFunction);
        break;
      }
      case 'for': {
        const src = evaluate(st.src, scope, ctx);
        for (const [vals] of iterate(src, st.vars.length)) {
          st.vars.forEach((v, i) => scope.setLocal(v, vals[i]));
          runStatements(st.body, scope, ctx, inFunction);
        }
        break;
      }
      case 'try': {
        try {
          runStatements(st.body, scope, ctx, inFunction);
        } catch (e) {
          if (e instanceof ReturnSignal) throw e;
          scope.setLocal('error', e.message);
          runStatements(st.handler, scope, ctx, inFunction);
        }
        break;
      }
      case 'return':
        throw new ReturnSignal(st.e ? evaluate(st.e, scope, ctx) : '');
    }
  }
}

export function runBlock(src, scope, ctx) {
  const stmts = parseBlock(src);
  try {
    runStatements(stmts, scope, ctx);
  } catch (e) {
    if (e instanceof ReturnSignal) return e.v;
    throw e;
  }
  return '';
}

function setPath(base, path, v) {
  if (!path.length) return v;
  const [k, ...rest] = path;
  if (isList(base)) {
    const copy = base.slice();
    let i = Math.trunc(toNum(k));
    i = i < 0 ? copy.length + i : i - 1;
    if (i < 0) throw new FormulaError('Invalid list position');
    copy[i] = setPath(copy[i], rest, v);
    return copy;
  }
  const m = isDict(base) ? new Map(base) : new Map();
  const key = toStr(k);
  m.set(key, setPath(m.get(key), rest, v));
  return m;
}
