import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findConflicts } from '../matcher.js';

const lib = (snippets, trigger = 'start') => ({
  folders: [{ id: 'f', trigger }],
  snippets: snippets.map((s) => ({ folderId: 'f', ...s })),
});

test('same shortcut clashes both ways, ignoring case', () => {
  const c = findConflicts(
    lib([
      { id: 'a', shortcut: '/Hi' },
      { id: 'b', shortcut: '/hi' },
      { id: 'c', shortcut: '/yo' },
    ]),
  );
  assert.deepEqual(
    c.get('a').map((s) => s.id),
    ['b'],
  );
  assert.deepEqual(
    c.get('b').map((s) => s.id),
    ['a'],
  );
  assert.equal(c.has('c'), false);
});

test('a shortcut that starts another clashes, unless the folder waits for a word break', () => {
  const s = [
    { id: 'a', shortcut: '/ad' },
    { id: 'b', shortcut: '/addr' },
  ];
  assert.deepEqual(
    findConflicts(lib(s))
      .get('a')
      .map((x) => x.id),
    ['b'],
  );
  assert.equal(findConflicts(lib(s)).has('b'), false);
  assert.equal(findConflicts(lib(s, 'both')).size, 0);
});

test('20,000 snippets are checked in well under a second', () => {
  const many = Array.from({ length: 20000 }, (_, i) => ({ id: 's' + i, shortcut: `/r${i % 200}x${Math.floor(i / 200)}` }));
  const t = performance.now();
  findConflicts(lib(many));
  assert.ok(performance.now() - t < 1000);
});
