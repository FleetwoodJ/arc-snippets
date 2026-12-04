// Renders a parsed snippet into segments for the form preview and for insertion.
//
// Segment types:
//   text     { v, html }                  html=true means v is an HTML fragment
//   field    { id, key, kind, name, value, display, options, ... }
//   cursor   {}
//   action   { action:'key'|'wait'|'click'|'urlsend', ... }   run in order on insertion
//   error    { msg, block, type, show }
//   button   { id, label, disabled, code }
//   notestart{ insert, preview, color } / noteend
//   linkstart{ url, newWindow } / linkend
//   image    { src, width, height, alt }
//   trim     { left, right }
//   loading  { label }

import { parseCached, FORMULA_SETTINGS } from './template.js';
import { parseFormula, evaluate, Scope, runBlock, iterate } from './formula.js';
import { builtins } from './functions.js';
import { FormulaError, toStr, toBool, toList, isList, isDict, isFn, callFn, repr } from './values.js';
import { formatDate, parseDate, shiftDate, parseDuration } from './timefmt.js';
import { formatNumber } from './numfmt.js';
import { packCommands } from './packs.js';

export function newState() {
  return { values: new Map(), ran: new Set(), cache: new Map(), touched: new Set() };
}

const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function stripHtml(html) {
  return String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<\/t[dh]>/gi, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}
export { stripHtml, escapeHtml };

class RenderCtx {
  constructor(snippet, opts) {
    this.snippet = snippet;
    this.opts = opts;
    this.state = opts.state || newState();
    this.env = opts.env || {};
    this.library = opts.library || { snippets: [] };
    this.segments = [];
    this.discovered = new Map();
    this.fieldsSeen = new Set();
    this.importDepth = 0;
    this.cursorCount = 0;
    this.pending = false;
    /** @type {Map<string, any> | undefined} values found on an earlier pass */
    this.seed = undefined;
    /** @type {Set<string> | undefined} */
    this.outerNames = undefined;
    this.functions = builtins({ locale: this.locale(), notify: this.env.notify, now: this.env.now });
    this.formulaCtx = {
      functions: this.functions,
      evalCommand: (raw, scope) => this.evalInlineCommand(raw, scope),
      lookupVar: (name) => this.lookupLateVar(name),
    };
  }
  locale() {
    return this.env.locale || this.opts.locale || 'en-GB';
  }
  emit(seg) {
    this.segments.push(seg);
  }

  lookupLateVar(name) {
    if (this.seed && this.seed.has(name)) return this.seed.get(name);
    return undefined;
  }

  evalFormula(src, scope) {
    return evaluate(parseFormula(src), scope, this.formulaCtx);
  }

  // Evaluate a nested command inside a formula, e.g. {snippet: trigger} or {time: YYYY}.
  evalInlineCommand(raw, scope) {
    const nodes = parseCached(raw, {});
    const saved = this.segments;
    this.segments = [];
    try {
      if (nodes.length === 1 && nodes[0].k === 'formula' && !nodes[0].assign) {
        return this.formulaValue(nodes[0], scope);
      }
      if (nodes.length === 1 && nodes[0].k === 'cmd' && nodes[0].name === 'site' && !this.isFieldCommand(nodes[0])) {
        return this.cmdValue(nodes[0], scope);
      }
      this.renderNodes(nodes, scope, '');
      const err = this.segments.find((s) => s.t === 'error');
      if (err) throw new FormulaError(err.msg);
      return segmentsToText(this.segments);
    } finally {
      this.segments = saved;
    }
  }
  isFieldCommand(n) {
    return n.name.startsWith('form');
  }

  // Setting values may contain nested commands. A setting that is a single {=formula} keeps its raw value.
  setting(node, key, scope, def) {
    const seg = node.named[key];
    if (!seg) return def;
    return this.settingValue(seg, scope, FORMULA_SETTINGS.has(key));
  }
  settingValue(seg, scope, isFormula = false) {
    const raw = seg.raw;
    if (isFormula) {
      if (raw.trim() === '') return '';
      return this.evalFormula(raw, scope);
    }
    if (!raw.includes('{'))
      return parseCached(raw, { setting: true })
        .map((n) => n.v ?? '')
        .join('');
    const nodes = parseCached(raw, { setting: true });
    if (nodes.length === 1 && nodes[0].k === 'formula' && !nodes[0].assign) return this.formulaValue(nodes[0], scope);
    const saved = this.segments;
    this.segments = [];
    try {
      this.renderNodes(nodes, scope, '');
      const err = this.segments.find((s) => s.t === 'error');
      if (err) throw new FormulaError(err.msg);
      if (this.segments.some((s) => s.t === 'loading')) this.pending = true;
      return segmentsToText(this.segments);
    } finally {
      this.segments = saved;
    }
  }
  pos(node, i, scope, def = '') {
    const seg = node.pos[i];
    if (!seg) return def;
    return toStr(this.settingValue(seg, scope));
  }
  flag(node, key, scope, def = false) {
    const v = this.setting(node, key, scope, undefined);
    if (v === undefined || v === '') return def;
    return toBool(v);
  }

  formulaValue(node, scope) {
    return this.evalFormula(node.src, scope);
  }

  trimMarker(node, scope, side) {
    const t = node.named?.trim;
    if (!t) return;
    const v = toStr(this.settingValue(t, scope)).toLowerCase();
    const left = v === 'yes' || v === 'left' || v === 'true';
    const right = v === 'yes' || v === 'right' || v === 'true';
    if (side === 'before' && left) this.emit({ t: 'trim', left: true });
    if (side === 'after' && right) this.emit({ t: 'trim', right: true });
  }

  error(msg, extra = {}) {
    this.emit({ t: 'error', msg, ...extra });
  }

  renderNodes(nodes, scope, prefix) {
    for (const node of nodes) this.renderNode(node, scope, prefix);
  }

  renderNode(node, scope, prefix) {
    try {
      switch (node.k) {
        case 'text':
          this.emit({ t: 'text', v: node.v, html: !!node.html });
          return;
        case 'error':
          this.error(node.msg);
          return;
        case 'formula':
          return this.renderFormula(node, scope);
        case 'if':
          return this.renderIf(node, scope, prefix);
        case 'repeat':
          return this.renderRepeat(node, scope, prefix);
        case 'block':
          return this.renderBlock(node, scope, prefix);
        case 'cmd':
          return this.renderCmd(node, scope, prefix);
      }
    } catch (e) {
      if (e && e.pending) {
        this.pending = true;
        this.emit({ t: 'loading', label: e.label || 'Loading' });
        return;
      }
      this.error((e && e.message) || String(e));
    }
  }

  renderFormula(node, scope) {
    this.trimMarker(node, scope, 'before');
    const v = this.formulaValue(node, scope);
    if (node.assign) {
      scope.root().vars.set(node.assign, v);
      this.discovered.set(node.assign, v);
    } else {
      const fmt = node.named.format ? toStr(this.settingValue(node.named.format, scope)) : '';
      let out;
      if (fmt && v !== '' && !isList(v) && !isDict(v)) out = formatNumber(v, fmt, this.locale());
      else out = toStr(v);
      this.emit({ t: 'text', v: out });
    }
    this.trimMarker(node, scope, 'after');
  }

  renderIf(node, scope, prefix) {
    for (const br of node.branches) {
      this.trimMarker(br.tag, scope, 'before');
      let ok;
      try {
        ok = toBool(this.evalFormula(br.cond || 'no', scope));
      } catch (e) {
        this.trimMarker(br.tag, scope, 'after');
        throw e;
      }
      this.trimMarker(br.tag, scope, 'after');
      if (ok) {
        this.renderNodes(br.body, scope, prefix);
        if (node.endTag) {
          this.trimMarker(node.endTag, scope, 'before');
          this.trimMarker(node.endTag, scope, 'after');
        }
        return;
      }
    }
    if (node.elseBody) {
      this.trimMarker(node.elseTag, scope, 'before');
      this.trimMarker(node.elseTag, scope, 'after');
      this.renderNodes(node.elseBody, scope, prefix);
    }
    if (node.endTag) {
      this.trimMarker(node.endTag, scope, 'before');
      this.trimMarker(node.endTag, scope, 'after');
    }
  }

  renderRepeat(node, scope, prefix) {
    this.trimMarker(node.tag, scope, 'before');
    this.trimMarker(node.tag, scope, 'after');
    const src = node.src.trim();
    const m = /^for\s+(\(([^)]*)\)|[A-Za-z_][\w]*)\s+in\s+([\s\S]+?)(?:\s+if\s+([\s\S]+))?$/i.exec(src);
    const localsName = node.named.locals ? toStr(this.settingValue(node.named.locals, scope)).toLowerCase() : null;
    const collected = [];
    let iterations = [];
    if (m) {
      const vars = (m[2] !== undefined ? m[2].split(',') : [m[1]]).map((v) => v.trim().toLowerCase()).filter(Boolean);
      const list = this.evalFormula(m[3], scope);
      for (const [vals] of iterate(list, vars.length)) {
        const s = scope.child();
        vars.forEach((v, i) => s.setLocal(v, vals[i]));
        if (m[4] && !toBool(this.evalFormula(m[4], s))) continue;
        iterations.push(s);
      }
    } else {
      const n = Math.max(0, Math.min(1000, Math.trunc(Number(toStr(this.evalFormula(src || '0', scope))))));
      for (let i = 0; i < n; i++) iterations.push(scope.child());
    }
    iterations.forEach((s, i) => {
      s.isRepeat = true;
      this.renderNodes(node.body, s, `${prefix}r${node.id}.${i}/`);
      if (localsName) collected.push(new Map(s.vars));
    });
    if (node.endTag) {
      this.trimMarker(node.endTag, scope, 'before');
      this.trimMarker(node.endTag, scope, 'after');
    }
    if (localsName) {
      scope.root().vars.set(localsName, collected);
      this.discovered.set(localsName, collected);
    }
  }

  renderBlock(node, scope, prefix) {
    const c = node.cmd;
    this.trimMarker(c, scope, 'before');
    if (node.name === 'note') {
      const insert = this.flag(c, 'insert', scope, false);
      const preview = this.flag(c, 'preview', scope, true);
      const color = toStr(this.setting(c, 'color', scope, ''));
      this.trimMarker(c, scope, 'after');
      this.emit({ t: 'notestart', insert, preview, color });
      this.renderNodes(node.body, scope, prefix);
      this.emit({ t: 'noteend' });
    } else if (node.name === 'formtoggle') {
      const field = this.renderToggle(c, scope, prefix, node.closed);
      this.trimMarker(c, scope, 'after');
      if (node.closed) {
        this.emit({ t: 'groupstart', id: field.id, on: field.value });
        if (field.value) this.renderNodes(node.body, scope, prefix);
        this.emit({ t: 'groupend', id: field.id });
      } else {
        this.renderNodes(node.body, scope, prefix);
      }
    } else if (node.name === 'link') {
      const url = this.pos(c, 0, scope, '');
      const newWindow = toStr(this.setting(c, 'window', scope, 'new')) !== 'current';
      this.trimMarker(c, scope, 'after');
      this.emit({ t: 'linkstart', url, newWindow });
      if (node.closed && node.body.length) this.renderNodes(node.body, scope, prefix);
      else this.emit({ t: 'text', v: url });
      this.emit({ t: 'linkend' });
    }
    if (node.endTag) {
      this.trimMarker(node.endTag, scope, 'before');
      this.trimMarker(node.endTag, scope, 'after');
    }
  }

  fieldKey(node, name, prefix, scope) {
    if (name) {
      const lname = name.toLowerCase();
      // inside repeat, a name not defined outside the repeat gets its own value per iteration
      if (prefix && scope.isRepeatChain && !this.outerNames?.has(lname)) return `${prefix}${lname}`;
      return lname;
    }
    return `${prefix}#${node.id}`;
  }

  bindField(node, scope, prefix, name, value) {
    if (!name) return;
    const lname = name.toLowerCase();
    if (prefix && this.inRepeat(scope) && !this.outerNames.has(lname)) scope.setLocal(lname, value);
    else {
      scope.root().vars.set(lname, value);
      this.discovered.set(lname, value);
    }
  }
  inRepeat(scope) {
    let s = scope;
    while (s) {
      if (s.isRepeat) return true;
      s = s.parent;
    }
    return false;
  }

  stateKey(node, scope, prefix, name) {
    if (name) {
      const lname = name.toLowerCase();
      if (prefix && this.inRepeat(scope) && !this.outerNames.has(lname)) return `${prefix}${lname}`;
      return lname;
    }
    return `${prefix}#${node.id}`;
  }

  readValue(key, fallback) {
    return this.state.values.has(key) ? this.state.values.get(key) : fallback;
  }

  applyFormatter(node, scope, value, fallbackDisplay) {
    if (!node.named.formatter) return fallbackDisplay;
    const fn = this.setting(node, 'formatter', scope);
    if (!isFn(fn)) throw new FormulaError('formatter must be a function, for example (v) -> upper(v)');
    return toStr(callFn(fn, [value]));
  }

  renderToggle(node, scope, prefix, closed) {
    const name = node.named.name ? toStr(this.settingValue(node.named.name, scope)) : '';
    const key = this.stateKey(node, scope, prefix, name);
    const def = this.flag(node, 'default', scope, false);
    const value = toBool(this.readValue(key, def));
    this.bindField(node, scope, prefix, name, value);
    const display = this.applyFormatter(node, scope, value, closed ? '' : value ? 'yes' : 'no');
    const field = { t: 'field', kind: 'toggle', id: key, name, value, display, closed, label: name };
    this.emit(field);
    return field;
  }

  renderCmd(node, scope, prefix) {
    this.trimMarker(node, scope, 'before');
    this.renderCmdInner(node, scope, prefix);
    this.trimMarker(node, scope, 'after');
  }

  renderCmdInner(node, scope, prefix) {
    const n = node.name;
    switch (n) {
      case 'formtext':
      case 'formparagraph': {
        const name = node.named.name ? toStr(this.settingValue(node.named.name, scope)) : '';
        const key = this.stateKey(node, scope, prefix, name);
        const def = toStr(this.setting(node, 'default', scope, node.pos[0] && !node.named.default ? this.pos(node, 0, scope) : ''));
        const value = toStr(this.readValue(key, def));
        this.bindField(node, scope, prefix, name, value);
        const display = this.applyFormatter(node, scope, value, value);
        const validate = this.validateValue(node, scope, value);
        this.emit({
          t: 'field',
          kind: n === 'formtext' ? 'text' : 'paragraph',
          id: key,
          name,
          value,
          display,
          cols: Number(toStr(this.setting(node, 'cols', scope, ''))) || undefined,
          rows: Number(toStr(this.setting(node, 'rows', scope, ''))) || undefined,
          placeholder: name,
          error: validate,
        });
        return;
      }
      case 'formmenu': {
        const name = node.named.name ? toStr(this.settingValue(node.named.name, scope)) : '';
        const key = this.stateKey(node, scope, prefix, name);
        let options;
        if (node.named.values) {
          const v = this.setting(node, 'values', scope);
          options = toList(v).map(toStr);
        } else {
          options = node.pos.map((p) => toStr(this.settingValue(p, scope)));
        }
        const multiple = this.flag(node, 'multiple', scope, false);
        let def = node.named.default ? this.setting(node, 'default', scope) : undefined;
        let value;
        if (multiple) {
          const d = def === undefined ? [] : isList(def) ? def.map(toStr) : toStr(def) === '' ? [] : [toStr(def)];
          value = this.readValue(key, d);
          if (!isList(value)) value = [toStr(value)];
        } else {
          const d = def === undefined ? (options[0] ?? '') : toStr(def);
          value = toStr(this.readValue(key, d));
        }
        this.bindField(node, scope, prefix, name, value);
        let itemFmt = null;
        if (node.named.itemformatter) {
          itemFmt = this.setting(node, 'itemformatter', scope);
          if (!isFn(itemFmt)) throw new FormulaError('itemformatter must be a function');
        }
        const fmtItem = (item) => {
          if (!itemFmt) return item;
          const idx = options.indexOf(item) + 1;
          return toStr((itemFmt.arity ?? itemFmt.length) >= 2 ? callFn(itemFmt, [item, idx]) : callFn(itemFmt, [item]));
        };
        let display;
        if (node.named.formatter) {
          const formatted = multiple ? value.map(fmtItem) : fmtItem(value);
          display = this.applyFormatter(node, scope, formatted, '');
        } else display = multiple ? value.map(fmtItem).join(', ') : fmtItem(value);
        this.emit({
          t: 'field',
          kind: 'menu',
          id: key,
          name,
          value,
          display,
          options,
          multiple,
          optionLabels: itemFmt ? options.map(fmtItem) : null,
          cols: Number(toStr(this.setting(node, 'cols', scope, ''))) || undefined,
        });
        return;
      }
      case 'formdate': {
        const name = node.named.name ? toStr(this.settingValue(node.named.name, scope)) : '';
        const key = this.stateKey(node, scope, prefix, name);
        const format = this.pos(node, 0, scope, 'YYYY-MM-DD') || 'YYYY-MM-DD';
        const hasDate = /[DdLl]|MM?M?M?|YY/.test(format.replace(/\[[^\]]*]/g, '').replace(/LTS?/g, ''));
        const hasTime = /[Hhkms]|LT|LLL|lll/.test(format.replace(/\[[^\]]*]/g, ''));
        const mode = hasDate && hasTime ? 'datetime' : hasTime ? 'time' : 'date';
        const toIso = (d) =>
          mode === 'time' ? formatDate(d, 'HH:mm') : mode === 'date' ? formatDate(d, 'YYYY-MM-DD') : formatDate(d, 'YYYY-MM-DDTHH:mm');
        const parseBound = (v) => {
          if (v === undefined || v === '') return undefined;
          const s = toStr(v);
          let d = parseDate(s, format, this.locale());
          if (Number.isNaN(d.getTime())) d = parseDate(s, null, this.locale());
          return Number.isNaN(d.getTime()) ? undefined : toIso(d);
        };
        let defIso;
        if (node.named.default) {
          defIso = parseBound(this.setting(node, 'default', scope));
        }
        if (!defIso) defIso = toIso(this.env.now ? this.env.now() : new Date());
        const iso = toStr(this.readValue(key, defIso));
        const d = mode === 'time' ? parseDate(iso) : parseDate(iso.replace('T', ' '));
        const value = formatDate(d, format, this.locale());
        this.bindField(node, scope, prefix, name, value);
        const display = this.applyFormatter(node, scope, value, value);
        const start = parseBound(this.setting(node, 'start', scope, ''));
        const end = parseBound(this.setting(node, 'end', scope, ''));
        let error;
        if ((start && iso < start) || (end && iso > end)) error = 'This date is outside the allowed range';
        this.emit({ t: 'field', kind: 'date', id: key, name, value: iso, display, mode, format, start, end, error });
        return;
      }
      case 'formtoggle': {
        this.renderToggle(node, scope, prefix, false);
        return;
      }
      case 'cursor': {
        this.cursorCount++;
        if (this.cursorCount > 1) throw new FormulaError('A snippet can only have one {cursor}');
        this.emit({ t: 'cursor' });
        return;
      }
      case 'key':
      case 'enter':
      case 'tab': {
        let combo = n === 'key' ? this.pos(node, 0, scope, '') : n;
        const plat = this.env.platform;
        if (plat && node.named[plat]) combo = toStr(this.settingValue(node.named[plat], scope));
        const times = Number(toStr(this.setting(node, 'times', scope, '1'))) || 1;
        for (let i = 0; i < Math.min(times, 100); i++) this.emit({ t: 'action', action: 'key', combo: combo.toLowerCase() });
        return;
      }
      case 'wait': {
        const delay = this.setting(node, 'delay', scope, node.pos[0] ? this.pos(node, 0, scope) : '1s');
        this.emit({ t: 'action', action: 'wait', ms: parseDuration(toStr(delay)) });
        return;
      }
      case 'click': {
        this.emit({
          t: 'action',
          action: 'click',
          selector: toStr(this.setting(node, 'selector', scope, '')),
          xpath: toStr(this.setting(node, 'xpath', scope, '')),
          maxdelay: parseDuration(toStr(this.setting(node, 'maxdelay', scope, '1s'))),
          frame: toStr(this.setting(node, 'frame', scope, 'self')),
          page: toStr(this.setting(node, 'page', scope, '')),
          select: toStr(this.setting(node, 'select', scope, 'ifneeded')),
        });
        return;
      }
      case 'error': {
        const msg = this.pos(node, 0, scope, 'Error');
        const block = this.flag(node, 'block', scope, false);
        const type = toStr(this.setting(node, 'type', scope, 'error'));
        const show = toStr(this.setting(node, 'show', scope, 'default'));
        this.emit({ t: 'error', msg, block, type, show, user: true });
        return;
      }
      case 'button': {
        const label = toStr(this.setting(node, 'label', scope, 'Run'));
        const disabled = this.flag(node, 'disabled', scope, false);
        this.emit({ t: 'button', id: `${prefix}#${node.id}`, label, disabled, code: node.pos[0]?.raw ?? '' });
        return;
      }
      case 'run': {
        const key = `${prefix}run#${node.id}`;
        if (!this.state.ran.has(key)) {
          this.state.ran.add(key);
          this.runCode(node.pos[0]?.raw ?? '', scope);
        }
        return;
      }
      case 'image': {
        const src = this.pos(node, 0, scope, '') || toStr(this.setting(node, 'src', scope, ''));
        this.emit({
          t: 'image',
          src,
          width: toStr(this.setting(node, 'width', scope, '')),
          height: toStr(this.setting(node, 'height', scope, '')),
          alt: toStr(this.setting(node, 'alt', scope, '')),
        });
        return;
      }
      case 'urlload':
        return this.renderUrlLoad(node, scope);
      case 'urlsend': {
        this.emit({
          t: 'action',
          action: 'urlsend',
          url: this.pos(node, 0, scope, '') || toStr(this.setting(node, 'url', scope, '')),
          method: toStr(this.setting(node, 'method', scope, 'POST')),
          body: toStr(this.setting(node, 'body', scope, '')),
          headers: this.headers(node, scope),
        });
        return;
      }
      default: {
        const v = this.cmdValue(node, scope);
        if (v && typeof v === 'object' && v.segment) {
          this.emit(v.segment);
          return;
        }
        this.emit({ t: 'text', v: toStr(v) });
      }
    }
  }

  validateValue(node, scope, value) {
    if (!node.named.validate) return undefined;
    const raw = node.named.validate.raw.trim();
    let rule;
    if (raw.startsWith('[') || raw.includes('->')) rule = this.evalFormula(raw, scope);
    else rule = this.setting(node, 'validate', scope).split(',');
    if (isFn(rule)) {
      const r = callFn(rule, [value]);
      if (r === true || r === '' || r === undefined) return undefined;
      return r === false ? 'This value is not valid' : toStr(r);
    }
    const rules = toList(rule).map((r) => toStr(r).toLowerCase());
    for (const r of rules) {
      if (r === 'required' && !value.trim()) return 'This field is required';
      if (r === 'number' && value.trim() && Number.isNaN(Number(value))) return 'Enter a number';
      if (r === 'email' && value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'Enter a valid email address';
      if (r === 'url' && value.trim() && !/^https?:\/\/\S+$/i.test(value)) return 'Enter a full web address, starting https://';
      if (r === 'phone' && value.trim() && !/^[+()\d\s-]{6,}$/.test(value)) return 'Enter a valid phone number';
      if (r.startsWith('regex:')) {
        try {
          if (!new RegExp(r.slice(6)).test(value)) return 'This value is not in the expected format';
        } catch {
          /* ignore */
        }
      }
    }
    return undefined;
  }

  headers(node, scope) {
    const h = this.setting(node, 'headers', scope, '');
    if (isDict(h)) return Object.fromEntries([...h].map(([k, v]) => [k, toStr(v)]));
    const out = {};
    for (const part of toStr(h).split(',')) {
      const i = part.indexOf('=');
      if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    return out;
  }

  asyncValue(key, loader, label) {
    const c = this.state.cache;
    if (c.has(key)) {
      const e = c.get(key);
      if (e.status === 'done') return e.value;
      if (e.status === 'error') throw new FormulaError(e.error);
      throw Object.assign(new Error('pending'), { pending: true, label });
    }
    const entry = { status: 'pending' };
    c.set(key, entry);
    Promise.resolve()
      .then(loader)
      .then(
        (value) => {
          entry.status = 'done';
          entry.value = value;
          this.env.onAsync && this.env.onAsync();
        },
        (err) => {
          entry.status = 'error';
          entry.error = (err && err.message) || String(err);
          this.env.onAsync && this.env.onAsync();
        },
      );
    throw Object.assign(new Error('pending'), { pending: true, label });
  }

  renderUrlLoad(node, scope) {
    const url = this.pos(node, 0, scope, '') || toStr(this.setting(node, 'url', scope, ''));
    const method = toStr(this.setting(node, 'method', scope, 'GET')).toUpperCase();
    const body = toStr(this.setting(node, 'body', scope, ''));
    const headers = this.headers(node, scope);
    const key = `urlload:${method}:${url}:${body}:${JSON.stringify(headers)}`;
    const assignAll = (res) => {
      if (!isDict(res)) return;
      for (const [k, v] of res) {
        scope.root().vars.set(k.toLowerCase(), v);
        this.discovered.set(k.toLowerCase(), v);
      }
    };
    if (!this.env.fetch) throw new FormulaError('{urlload} is not available here');
    const entry = this.state.cache.get(key);
    if ((!entry || entry.status === 'pending') && node.named.start) {
      const start = this.setting(node, 'start', scope);
      if (isFn(start)) assignAll(callFn(start, []));
    }
    let result;
    try {
      result = this.asyncValue(key, () => this.env.fetch({ url, method, body, headers }), 'Loading data');
    } catch (e) {
      if (e.pending && node.named.start) return;
      throw e;
    }
    if (node.named.done) {
      const done = this.setting(node, 'done', scope);
      if (isFn(done)) assignAll(callFn(done, [result.body, result.status]));
    } else {
      this.emit({ t: 'text', v: result.body });
    }
  }

  runCode(code, scope) {
    const root = scope.root();
    const ctx = {
      ...this.formulaCtx,
      onGlobalAssign: (name, v) => {
        this.state.values.set(name, v);
        root.vars.set(name, v);
      },
    };
    return runBlock(code, root, ctx);
  }

  cmdValue(node, scope) {
    const n = node.name;
    switch (n) {
      case 'time': {
        const fmt = this.pos(node, 0, scope, 'LLL') || 'LLL';
        const at = this.setting(node, 'at', scope, '');
        const pattern = toStr(this.setting(node, 'pattern', scope, ''));
        const shift = toStr(this.setting(node, 'shift', scope, ''));
        const locale = toStr(this.setting(node, 'locale', scope, '')) || this.locale();
        let d = at !== '' ? parseDate(toStr(at), pattern || null, locale) : this.env.now ? this.env.now() : new Date();
        if (Number.isNaN(d.getTime())) throw new FormulaError(`Could not read the date "${toStr(at)}"`);
        if (shift) d = shiftDate(d, shift);
        return formatDate(d, fmt, locale);
      }
      case 'clipboard': {
        if (typeof this.env.clipboard === 'function') return this.asyncValue('clipboard', this.env.clipboard, 'Reading clipboard');
        return toStr(this.env.clipboard ?? '');
      }
      case 'snippet': {
        const prop = this.pos(node, 0, scope, 'shortcut').toLowerCase();
        const sn = this.opts.rootSnippet || this.snippet;
        if (prop === 'trigger') return this.opts.trigger ?? sn.shortcut ?? '';
        if (prop === 'id') return sn.id ?? '';
        if (prop === 'name') return sn.name ?? '';
        if (prop === 'folder') return (this.library.folders || []).find((f) => f.id === sn.folderId)?.name ?? '';
        return sn.shortcut ?? '';
      }
      case 'user': {
        const prop = this.pos(node, 0, scope, 'name').toLowerCase();
        const user = this.env.user || {};
        if (prop in user && typeof user[prop] !== 'object') return toStr(user[prop]);
        const props = user.props || {};
        const k = Object.keys(props).find((x) => x.toLowerCase() === prop);
        if (k !== undefined) return toStr(props[k]);
        throw new FormulaError(`There is no user property "${prop}". Add it under Profile.`);
      }
      case 'site': {
        const type = this.pos(node, 0, scope, 'url');
        const opts = {};
        for (const k of ['selector', 'xpath', 'multiple', 'frame', 'page', 'select', 'group']) {
          if (node.named[k]) opts[k] = toStr(this.settingValue(node.named[k], scope));
        }
        if (!this.env.site) throw new FormulaError('{site} is only available in the browser extension');
        const r = this.env.site(type, opts);
        if (r && typeof r.then === 'function') {
          return this.asyncValue(`site:${type}:${JSON.stringify(opts)}`, () => r, 'Reading page');
        }
        if (r && r.error) throw new FormulaError(r.error);
        return r;
      }
      case 'import': {
        const sc = this.pos(node, 0, scope, '');
        const target =
          findByShortcut(this.library, sc) ||
          (this.library.snippets || []).find((s) => s.id === sc || (s.name && s.name.toLowerCase() === sc.toLowerCase()));
        if (!target) throw new FormulaError(`No snippet has the shortcut "${sc}"`);
        if (this.importDepth > 8) throw new FormulaError('Snippets import each other in a loop');
        this.importDepth++;
        try {
          const nodes = parseCached(target.content || '', { html: !!target.rich });
          this.renderNodes(nodes, scope, `${''}i${target.id}/`);
        } finally {
          this.importDepth--;
        }
        return { segment: { t: 'text', v: '' } };
      }
      default: {
        const pack = packCommands[n];
        if (pack) {
          const enabled = this.env.packs ? this.env.packs[pack.pack] === true : true;
          if (!enabled) throw new FormulaError(`Turn on the ${pack.packName} command pack to use {${n}}`);
          return pack.run({
            node,
            scope,
            ctx: this,
            pos: (i, d) => this.pos(node, i, scope, d),
            setting: (k, d) => this.setting(node, k, scope, d),
            stable: (fn) => {
              const key = `pack#${node.id}`;
              if (!this.state.cache.has(key)) this.state.cache.set(key, { status: 'done', value: fn() });
              return this.state.cache.get(key).value;
            },
            asyncValue: (key, loader, label) => this.asyncValue(key, loader, label),
          });
        }
        throw new FormulaError(`Unknown command {${n}}`);
      }
    }
  }
}

export function findByShortcut(library, sc) {
  if (!sc) return null;
  const l = sc.toLowerCase();
  return (library.snippets || []).find((s) => s.shortcut && s.shortcut.toLowerCase() === l) || null;
}

function collectOuterNames(nodes, out = new Set(), inRepeat = false) {
  for (const n of nodes) {
    if (n.k === 'cmd' && !inRepeat && n.named?.name && n.name.startsWith('form')) out.add(n.named.name.raw.toLowerCase());
    if (n.k === 'block' && !inRepeat && n.cmd.named?.name) out.add(n.cmd.named.name.raw.toLowerCase());
    if (n.k === 'formula' && n.assign && !inRepeat) out.add(n.assign);
    if (n.k === 'if') {
      n.branches.forEach((b) => collectOuterNames(b.body, out, inRepeat));
      if (n.elseBody) collectOuterNames(n.elseBody, out, inRepeat);
    }
    if (n.k === 'repeat') collectOuterNames(n.body, out, true);
    if (n.k === 'block') collectOuterNames(n.body, out, inRepeat);
  }
  return out;
}

// Main entry: render a snippet with the current form state.
export function renderSnippet(snippet, opts = {}) {
  const nodes = parseCached(snippet.content || '', { html: !!snippet.rich });
  let seed = new Map();
  let result;
  for (let pass = 0; pass < 3; pass++) {
    const ctx = new RenderCtx(snippet, opts);
    ctx.seed = seed;
    ctx.outerNames = collectOuterNames(nodes);
    const rootVars = new Map();
    for (const [k, v] of ctx.state.values) if (!k.includes('#') && !k.includes('/')) rootVars.set(k, v);
    const scope = new Scope(null, rootVars);
    ctx.renderNodes(nodes, scope, '');
    result = { segments: applyTrim(ctx.segments), pending: ctx.pending, vars: scope.vars, ctx };
    const changed =
      ctx.discovered.size !== seed.size || [...ctx.discovered].some(([k, v]) => !seed.has(k) || repr(seed.get(k)) !== repr(v));
    const hadUnknown = ctx.segments.some((s) => s.t === 'error' && /^Unknown name/.test(s.msg));
    seed = ctx.discovered;
    if (!changed || !hadUnknown) break;
  }
  const segs = result.segments;
  result.fields = segs.filter((s) => s.t === 'field');
  result.errors = segs.filter((s) => s.t === 'error');
  result.blocking = result.errors.filter((e) => !e.user || e.block);
  result.hasForm = result.fields.length > 0 || segs.some((s) => s.t === 'button') || result.errors.length > 0 || result.pending;
  result.hasActions = segs.some((s) => s.t === 'action');
  result.rich = !!snippet.rich;
  delete result.ctx;
  return result;
}

export function clickButton(snippet, opts, buttonId) {
  const r = renderSnippet(snippet, opts);
  const btn = r.segments.find((s) => s.t === 'button' && s.id === buttonId);
  if (!btn) return;
  const ctx = new RenderCtx(snippet, opts);
  ctx.outerNames = new Set();
  const scope = new Scope(null, new Map(r.vars));
  ctx.runCode(btn.code, scope);
}

function applyTrim(segs) {
  const out = [];
  let trimNext = false;
  for (const s of segs) {
    if (s.t === 'trim') {
      if (s.left) {
        for (let i = out.length - 1; i >= 0; i--) {
          const p = out[i];
          if (p.t !== 'text') {
            if (p.t === 'cursor' || p.t === 'notestart' || p.t === 'noteend') continue;
            break;
          }
          p.v = p.html ? p.v.replace(/(\s|&nbsp;|<br\s*\/?>)+$/i, '') : p.v.replace(/\s+$/, '');
          if (p.v !== '') break;
        }
      }
      if (s.right) trimNext = true;
      continue;
    }
    if (s.t === 'text' && trimNext) {
      const v = s.html ? s.v.replace(/^(\s|&nbsp;|<br\s*\/?>)+/i, '') : s.v.replace(/^\s+/, '');
      out.push({ ...s, v });
      if (v !== '') trimNext = false;
      continue;
    }
    if (s.t !== 'text' && s.t !== 'cursor') trimNext = false;
    out.push(s.t === 'text' ? { ...s } : s);
  }
  return out;
}

// Text used for nested commands inside formulas and settings.
export function segmentsToText(segs) {
  let out = '';
  let noteDepth = 0;
  for (const s of segs) {
    if (s.t === 'notestart') {
      if (!s.insert) noteDepth++;
      continue;
    }
    if (s.t === 'noteend') {
      if (noteDepth) noteDepth--;
      continue;
    }
    if (noteDepth) continue;
    if (s.t === 'text') out += s.html ? stripHtml(s.v) : s.v;
    else if (s.t === 'field') out += s.display ?? '';
  }
  return out;
}

// Build the insertion plan: a list of steps. Each insert step has text and html and an optional cursor.
export function buildInsertion(result) {
  const rich = result.rich;
  const steps = [];
  let text = '',
    html = '',
    cursorText = -1,
    cursorHtml = -1;
  let noteDepth = 0;
  let linkUrl = null;
  const flush = () => {
    if (text !== '' || html !== '') {
      steps.push({
        type: 'insert',
        text,
        html: rich ? html : null,
        cursorBack: cursorText >= 0 ? text.length - cursorText : 0,
        hasCursor: cursorText >= 0,
        cursorHtmlIndex: cursorHtml,
      });
    }
    text = '';
    html = '';
    cursorText = -1;
    cursorHtml = -1;
  };
  for (const s of result.segments) {
    if (s.t === 'notestart') {
      if (!s.insert) noteDepth++;
      continue;
    }
    if (s.t === 'noteend') {
      if (noteDepth) noteDepth--;
      continue;
    }
    if (noteDepth) continue;
    switch (s.t) {
      case 'text':
        if (s.html) {
          html += s.v;
          text += stripHtml(s.v);
        } else {
          html += escapeHtml(s.v).replace(/\n/g, '<br>');
          text += s.v;
        }
        break;
      case 'field':
        if (s.kind === 'toggle' && s.closed) break;
        html += escapeHtml(s.display ?? '').replace(/\n/g, '<br>');
        text += s.display ?? '';
        break;
      case 'error':
        if (s.user && !s.block) {
          const m = `[Error - ${s.msg}]`;
          text += m;
          html += escapeHtml(m);
        }
        break;
      case 'cursor':
        cursorText = text.length;
        cursorHtml = html.length;
        break;
      case 'linkstart':
        linkUrl = s.url;
        html += `<a href="${escapeHtml(s.url)}"${s.newWindow ? ' target="_blank"' : ''}>`;
        break;
      case 'linkend':
        if (linkUrl !== null) html += '</a>';
        linkUrl = null;
        break;
      case 'image':
        html += `<img src="${escapeHtml(s.src)}"${s.width ? ` width="${escapeHtml(s.width)}"` : ''}${s.height ? ` height="${escapeHtml(s.height)}"` : ''} alt="${escapeHtml(s.alt || '')}">`;
        if (!rich) text += s.src;
        break;
      case 'action':
        flush();
        steps.push({ type: s.action, ...s });
        break;
    }
  }
  flush();
  // If any step has html but snippet is plain, html is null; when a plain snippet contains links or images, upgrade to rich.
  return steps;
}

// For the preview: everything is fine to insert?
export function canInsert(result) {
  if (result.pending) return false;
  if (result.segments.some((s) => s.t === 'error' && (!s.user || s.block))) return false;
  if (result.fields.some((f) => f.error)) return false;
  return true;
}
