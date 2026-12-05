import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyLibrary,
  recordUsage,
  unrecordUsage,
  lastUsedAt,
  snippetFromSelection,
  saveSnippet,
  deleteSnippet,
  deleteFolder,
  restoreDeleted,
  mergeLibraries,
  resetUsage,
  uid,
} from '../library.js';

function demo() {
  const lib = emptyLibrary();
  const folder = lib.folders[0];
  saveSnippet(lib, { id: 's_a', folderId: folder.id, name: 'A', shortcut: '/a', content: 'Alpha', rich: false });
  saveSnippet(lib, { id: 's_b', folderId: folder.id, name: 'B', shortcut: '/b', content: 'Beta', rich: false });
  lib.usage.perSnippet.s_a = { count: 4, chars: 20 };
  return { lib, folder };
}

test('undo puts a deleted snippet back, with its usage, under a new id', () => {
  const { lib } = demo();
  const gone = lib.snippets.find((s) => s.id === 's_a');
  deleteSnippet(lib, 's_a');
  const ids = restoreDeleted(lib, { snippets: [gone] });
  const back = lib.snippets.find((s) => s.id === ids.s_a);
  assert.equal(back.content, 'Alpha');
  assert.notEqual(ids.s_a, 's_a');
  assert.deepEqual(lib.usage.perSnippet[ids.s_a], { count: 4, chars: 20 });
});

test('undo of a folder survives a sync with a copy that already has the deletion', () => {
  const { lib, folder } = demo();
  const other = emptyLibrary();
  other.folders.push({ id: uid('f_'), name: 'Elsewhere', order: 1 });
  const gone = { folder: { ...folder }, snippets: lib.snippets.filter((s) => s.folderId === folder.id) };
  deleteFolder(lib, folder.id);
  other.deleted = [...lib.deleted]; // the deletion has already synced
  restoreDeleted(lib, gone);
  const merged = mergeLibraries(lib, other);
  assert.deepEqual(merged.snippets.map((s) => s.content).sort(), ['Alpha', 'Beta']);
  assert.ok(merged.folders.some((f) => f.name === folder.name));
});

import { notifyAllowed, normaliseLibrary } from '../library.js';

test('notifications: all shows everything, problems only shows problems, off shows nothing', () => {
  assert.equal(notifyAllowed({ notifications: 'all' }, 'info'), true);
  assert.equal(notifyAllowed({ notifications: 'problems' }, 'info'), false);
  assert.equal(notifyAllowed({ notifications: 'problems' }, 'problem'), true);
  assert.equal(notifyAllowed({ notifications: 'off' }, 'problem'), false);
  assert.equal(notifyAllowed(undefined, 'info'), true);
});

test('the old shared-changes switch becomes the new notifications setting', () => {
  const old = emptyLibrary();
  old.settings.notifyOnSharedChanges = false;
  delete old.settings.notifications;
  const lib = normaliseLibrary(old);
  assert.equal(lib.settings.notifications, 'problems');
  assert.equal('notifyOnSharedChanges' in lib.settings, false);
  assert.equal(normaliseLibrary(emptyLibrary()).settings.notifications, 'all');
});

test('libraries saved before 1.2.7 go back to matching the system theme, once', () => {
  const old = normaliseLibrary({ settings: { theme: 'light' } });
  assert.equal(old.settings.theme, 'system');
  old.settings.theme = 'dark';
  assert.equal(normaliseLibrary(old).settings.theme, 'dark');
  assert.equal(normaliseLibrary({}).settings.theme, 'system');
  assert.equal(normaliseLibrary({ settings: { theme: 'neon', settingsVersion: 2 } }).settings.theme, 'system');
});

test('moving snippets between folders, with Undo, and never into or out of a read-only folder', async () => {
  const { moveSnippets, unmoveSnippets } = await import('../library.js');
  const { lib } = demo();
  const a = lib.folders[0].id;
  lib.folders.push({ id: 'f_b', name: 'B', order: 1 }, { id: 'f_ro', name: 'Shared', order: 2, readOnly: true });
  saveSnippet(lib, { id: 's_ro', folderId: 'f_ro', name: 'R', shortcut: '/r', content: 'R', rich: false });
  const ids = lib.snippets.map((s) => s.id);
  const was = moveSnippets(lib, ids, 'f_b');
  assert.ok(lib.snippets.filter((s) => s.id !== 's_ro').every((s) => s.folderId === 'f_b'));
  assert.equal(lib.snippets.find((s) => s.id === 's_ro').folderId, 'f_ro');
  assert.deepEqual(moveSnippets(lib, ids, 'f_ro'), {});
  unmoveSnippets(lib, was);
  assert.ok(lib.snippets.filter((s) => s.id !== 's_ro').every((s) => s.folderId === a));
});

test('folders can be put in a new order', async () => {
  const { moveFolder } = await import('../library.js');
  const { lib } = demo();
  lib.folders[0].order = 0;
  lib.folders[0].name = 'A';
  lib.folders.push({ id: 'f_b', name: 'B', order: 1 }, { id: 'f_c', name: 'C', order: 2 });
  moveFolder(lib, 'f_c', 0);
  const names = () => [...lib.folders].sort((x, y) => x.order - y.order).map((f) => f.name);
  assert.deepEqual(names(), ['C', 'A', 'B']);
  moveFolder(lib, 'f_c', 2);
  assert.deepEqual(names(), ['A', 'B', 'C']);
});

test('resetting time saved holds when the desktop app and the extension sync', () => {
  const desk = demo().lib;
  desk.usage.daily['2026-12-01'] = { count: 5, chars: 100 };
  const ext = JSON.parse(JSON.stringify(desk));
  resetUsage(desk, 1000);
  // Both directions: the copy that has not seen the reset does not bring the figures back.
  for (const merged of [mergeLibraries(desk, ext), mergeLibraries(ext, desk)]) {
    assert.deepEqual(merged.usage, { daily: {}, perSnippet: {}, resetAt: 1000 });
  }
  // Figures recorded after the reset are kept and combined as usual.
  const after = mergeLibraries(desk, ext);
  after.usage.daily['2026-12-02'] = { count: 1, chars: 10 };
  const other = JSON.parse(JSON.stringify(after));
  other.usage.daily['2026-12-02'] = { count: 3, chars: 30 };
  assert.deepEqual(mergeLibraries(after, other).usage.daily, { '2026-12-02': { count: 3, chars: 30 } });
});

test('undoing a reset brings the figures back on both sides', () => {
  const desk = demo().lib;
  desk.usage.daily['2026-12-01'] = { count: 5, chars: 100 };
  const kept = JSON.parse(JSON.stringify(desk.usage));
  resetUsage(desk, 1000);
  const ext = mergeLibraries(JSON.parse(JSON.stringify(desk)), desk); // the extension has seen the reset
  desk.usage = { ...kept, resetAt: 2000 }; // Undo: the old figures, marked newer than the reset
  assert.deepEqual(mergeLibraries(ext, desk).usage.daily, { '2026-12-01': { count: 5, chars: 100 } });
});

test('a fresh install has every command pack off and the theme matching the system', () => {
  for (const lib of [emptyLibrary(), normaliseLibrary({ snippets: [], folders: [] })]) {
    assert.deepEqual(
      Object.values(lib.settings.packs),
      Object.values(lib.settings.packs).map(() => false),
    );
    assert.ok(Object.keys(lib.settings.packs).length >= 4);
    assert.equal(lib.settings.theme, 'system');
  }
});

test('a use taken back by Backspace comes off the figures, and last used survives a reset and a sync', () => {
  const { lib } = demo();
  const s = lib.snippets.find((x) => x.id === 's_b');
  recordUsage(lib, s, 30);
  const day = new Date().toISOString().slice(0, 10);
  const before = { ...lib.usage.daily[day] };
  recordUsage(lib, s, 12);
  unrecordUsage(lib, s, 12);
  assert.deepEqual(lib.usage.daily[day], before);
  assert.equal(lib.usage.perSnippet.s_b.count, 1);
  const when = lastUsedAt(lib, 's_b');
  assert.ok(when > 0);
  resetUsage(lib);
  assert.equal(lastUsedAt(lib, 's_b'), when, 'resetting time saved keeps when each snippet was last used');
  const other = structuredClone(lib);
  other.lastUsed.s_b = when + 5000;
  other.lastUsed.s_a = 1234;
  const merged = mergeLibraries(lib, other);
  assert.equal(merged.lastUsed.s_b, when + 5000);
  assert.equal(merged.lastUsed.s_a, 1234);
});

test('selected text becomes a snippet in a folder of your own, named after its first line', () => {
  const { lib, folder } = demo();
  lib.folders.unshift({ id: 'f_shared', name: 'Team', order: -1, readOnly: true, subscriptionId: 'sub1' });
  const s = snippetFromSelection(lib, { text: 'Kind regards,\r\nSam Patel\r\nService desk', html: null });
  assert.equal(s.folderId, folder.id, 'never a shared, read-only folder');
  assert.equal(s.name, 'Kind regards,');
  assert.equal(s.content, 'Kind regards,\nSam Patel\nService desk');
  assert.equal(s.shortcut, '');
  assert.equal(s.rich, false);
  const long = snippetFromSelection(lib, { text: 'Thank you for contacting the service desk about your laptop today', html: null });
  assert.equal(long.name, 'Thank you for contacting the service…');
  const rich = snippetFromSelection(lib, { text: 'Bold', html: '<b>Bold</b>' });
  assert.equal(rich.rich, true);
  assert.equal(rich.content, '<b>Bold</b>');
  assert.equal(snippetFromSelection(lib, { text: '   ', html: null }), null);
  const none = emptyLibrary();
  none.folders = [{ id: 'f_ro', name: 'Team', readOnly: true }];
  const made = snippetFromSelection(none, { text: 'Hello', html: null });
  assert.ok(
    none.folders.some((f) => f.id === made.folderId && !f.readOnly),
    'a folder of your own is made when there is none',
  );
});

test('time saved is worked out from an average typing speed, with no money value', async () => {
  const { usageSummary, TYPING_SPEED } = await import('../library.js');
  const lib = normaliseLibrary({ settings: { typingSpeed: 900, hourlyRate: 50, currency: 'EUR' } });
  assert.equal(TYPING_SPEED, 200);
  for (const old of ['typingSpeed', 'hourlyRate', 'currency']) assert.ok(!(old in lib.settings), `${old} is no longer kept`);
  lib.usage.daily['2026-12-01'] = { count: 6, chars: 12000 };
  const s = usageSummary(lib);
  assert.equal(s.hours, 1, '12,000 characters at 200 a minute is one hour');
  assert.ok(!('money' in s));
});

test('AI drafting recommends Haiku, and moves the old Opus default to it once', () => {
  assert.equal(normaliseLibrary(null).settings.ai.model, 'claude-haiku-5-5');
  const old = normaliseLibrary({ settings: { settingsVersion: 2, ai: { model: 'claude-opus-5-5' } } });
  assert.equal(old.settings.ai.model, 'claude-haiku-5-5', 'the old default moves once');
  const sonnet = normaliseLibrary({ settings: { settingsVersion: 2, ai: { model: 'claude-sonnet-5-5' } } });
  assert.equal(sonnet.settings.ai.model, 'claude-sonnet-5-5', 'any other choice is kept');
  const chosen = normaliseLibrary({ settings: { settingsVersion: 3, ai: { model: 'claude-opus-5-5' } } });
  assert.equal(chosen.settings.ai.model, 'claude-opus-5-5', 'Opus chosen after the change stays');
});
