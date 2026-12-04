// Command packs: optional sets of extra commands that can be switched on or off in the dashboard.
import { registerCommandNames } from './template.js';
import { FormulaError, toStr, toNum } from './values.js';

const LOREM =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.';

function randomInt(min, max) {
  const a = Math.ceil(min),
    b = Math.floor(max);
  return Math.floor(Math.random() * (b - a + 1)) + a;
}

function secureRandom(n) {
  const c = globalThis.crypto;
  if (c && c.getRandomValues) {
    const a = new Uint32Array(1);
    c.getRandomValues(a);
    return a[0] % n;
  }
  return Math.floor(Math.random() * n);
}

export const PACKS = [
  {
    id: 'randomize',
    name: 'Randomize',
    description: 'Random numbers, picks from a list, passwords and IDs. Each value stays fixed while the form is open.',
    permissions: 'No site access needed.',
    commands: [
      { name: 'random-number', syntax: '{random-number: min=1; max=100; decimals=0}', help: 'A random number between min and max.' },
      { name: 'random-item', syntax: '{random-item: Hello; Hi; Good morning}', help: 'Picks one of the items at random.' },
      { name: 'random-password', syntax: '{random-password: length=16; symbols=yes}', help: 'A strong random password.' },
      { name: 'uuid', syntax: '{uuid}', help: 'A random unique ID (UUID v4).' },
    ],
  },
  {
    id: 'gmail',
    name: 'Gmail',
    description: 'Reads the recipient of the email you are writing in Gmail.',
    permissions: 'Reads the open compose window on mail.google.com. Browser extension only.',
    commands: [
      { name: 'gmail-name', syntax: '{gmail-name: part=first}', help: "The first recipient's name. part can be full, first or last." },
      { name: 'gmail-email', syntax: '{gmail-email}', help: "The first recipient's email address." },
    ],
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    description: 'Reads the name of the person whose profile or conversation is open on LinkedIn.',
    permissions: 'Reads the open page on linkedin.com. Browser extension only.',
    commands: [
      { name: 'linkedin-name', syntax: '{linkedin-name: part=first}', help: "The person's name. part can be full, first or last." },
    ],
  },
  {
    id: 'text',
    name: 'Text tools',
    description: 'Placeholder text and quick text transforms.',
    permissions: 'No site access needed.',
    commands: [
      { name: 'lorem', syntax: '{lorem: words=30}', help: 'Placeholder text of the given length.' },
      {
        name: 'counter',
        syntax: '{counter: name=ticket; start=1000}',
        help: 'A number that goes up by one each time the snippet is inserted.',
      },
    ],
  },
];

function namePart(full, part) {
  const clean = toStr(full).trim().replace(/\s+/g, ' ');
  const p = toStr(part || 'full').toLowerCase();
  if (p === 'first') return clean.split(' ')[0] || '';
  if (p === 'last') {
    const w = clean.split(' ');
    return w.length > 1 ? w[w.length - 1] : '';
  }
  return clean;
}

export const packCommands = {
  'random-number': {
    pack: 'randomize',
    packName: 'Randomize',
    run: ({ setting, stable }) =>
      stable(() => {
        const min = toNum(setting('min', '1')),
          max = toNum(setting('max', '100'));
        const dec = toNum(setting('decimals', '0'));
        if (dec > 0) return (Math.random() * (max - min) + min).toFixed(dec);
        return String(randomInt(min, max));
      }),
  },
  'random-item': {
    pack: 'randomize',
    packName: 'Randomize',
    run: ({ node, pos, stable }) =>
      stable(() => {
        const items = node.pos.map((_, i) => pos(i, ''));
        if (!items.length) throw new FormulaError('{random-item} needs some items, for example {random-item: Hi; Hello}');
        return items[Math.floor(Math.random() * items.length)];
      }),
  },
  'random-password': {
    pack: 'randomize',
    packName: 'Randomize',
    run: ({ setting, stable }) =>
      stable(() => {
        const len = Math.max(4, Math.min(128, toNum(setting('length', '16'))));
        const symbols = toStr(setting('symbols', 'yes')) !== 'no';
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789' + (symbols ? '!@#$%^&*-_=+?' : '');
        let s = '';
        for (let i = 0; i < len; i++) s += chars[secureRandom(chars.length)];
        return s;
      }),
  },
  uuid: {
    pack: 'randomize',
    packName: 'Randomize',
    run: ({ stable }) =>
      stable(() =>
        globalThis.crypto?.randomUUID
          ? globalThis.crypto.randomUUID()
          : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
              const r = (Math.random() * 16) | 0;
              return (c === 'x' ? r : (r & 3) | 8).toString(16);
            }),
      ),
  },
  'gmail-name': {
    pack: 'gmail',
    packName: 'Gmail',
    run: ({ ctx, setting }) => {
      if (!ctx.env.packHook) throw new FormulaError('{gmail-name} works in the browser extension on Gmail');
      return namePart(ctx.env.packHook('gmail-name'), setting('part', 'full'));
    },
  },
  'gmail-email': {
    pack: 'gmail',
    packName: 'Gmail',
    run: ({ ctx }) => {
      if (!ctx.env.packHook) throw new FormulaError('{gmail-email} works in the browser extension on Gmail');
      return ctx.env.packHook('gmail-email');
    },
  },
  'linkedin-name': {
    pack: 'linkedin',
    packName: 'LinkedIn',
    run: ({ ctx, setting }) => {
      if (!ctx.env.packHook) throw new FormulaError('{linkedin-name} works in the browser extension on LinkedIn');
      return namePart(ctx.env.packHook('linkedin-name'), setting('part', 'full'));
    },
  },
  lorem: {
    pack: 'text',
    packName: 'Text tools',
    run: ({ setting }) => {
      const n = Math.max(1, toNum(setting('words', '30')));
      const words = LOREM.split(' ');
      const out = [];
      for (let i = 0; i < n; i++) out.push(words[i % words.length]);
      return out.join(' ').replace(/[,.]$/, '') + '.';
    },
  },
  counter: {
    pack: 'text',
    packName: 'Text tools',
    run: ({ ctx, setting }) => {
      const name = toStr(setting('name', 'default'));
      const start = toNum(setting('start', '1'));
      const counters = ctx.env.counters || {};
      return String(counters[name] !== undefined ? counters[name] + 1 : start);
    },
  },
};

registerCommandNames(Object.keys(packCommands));
