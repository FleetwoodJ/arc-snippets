import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyLibrary, saveSnippet, deleteSnippet, deleteFolder, restoreDeleted, mergeLibraries, uid } from '../library.js';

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
