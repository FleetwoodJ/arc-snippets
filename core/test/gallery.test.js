import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GALLERY } from '../gallery.js';
import { renderSnippet, buildInsertion } from '../render.js';
import { findConflicts } from '../matcher.js';

const env = { now: () => new Date(2026, 11, 3, 10, 0), locale: 'en-GB', clipboard: 'line one\nline two', user: { name: 'Sam Patel', props: {} } };

for (const pack of GALLERY) {
  test(`gallery: ${pack.name}`, () => {
    const library = { folders: [{ id: 'f' }], snippets: pack.snippets.map((s, i) => ({ ...s, id: 'g' + i, folderId: 'f' })) };
    assert.equal(findConflicts(library).size, 0, 'no shortcut conflicts');
    for (const s of library.snippets) {
      const r = renderSnippet(s, { env, library });
      const errs = r.errors.filter((e) => !e.user).map((e) => e.msg);
      assert.deepEqual(errs, [], `${s.name} renders without errors`);
      assert.ok(buildInsertion(r).length > 0, `${s.name} produces output`);
      assert.ok(!/—/.test(s.content + s.name + pack.description), 'no em dashes');
    }
  });
}

test('gallery shortcuts unique across packs', () => {
  const all = GALLERY.flatMap((p) => p.snippets.map((s) => s.shortcut.toLowerCase()));
  assert.equal(new Set(all).size, all.length);
});
