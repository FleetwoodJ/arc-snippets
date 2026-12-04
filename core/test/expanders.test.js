import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expanderFor, groupExpanders, describeWhere } from '../expanders.js';

test('other text expanders are recognised by program, app and extension names', () => {
  assert.equal(expanderFor('Text Blaze.exe'), 'Text Blaze');
  assert.equal(expanderFor('Text Blaze'), 'Text Blaze');
  assert.equal(expanderFor('TextExpander.app'), 'TextExpander');
  assert.equal(expanderFor('espansod.exe'), 'espanso');
  assert.equal(expanderFor('AutoHotkey64.exe'), 'AutoHotkey');
  assert.equal(expanderFor('aText.app'), 'aText');
  assert.equal(expanderFor('Magical: AI Agent for Autocomplete'), 'Magical');
});

test('Arc Snippets and unrelated apps are not mistaken for other expanders', () => {
  for (const n of ['Arc Snippets', 'Arc Snippets.exe', 'Arc.app', 'Notepad.exe', 'Atextual.exe', 'Text Editor', 'Magically', '', null])
    assert.equal(expanderFor(n), null, String(n));
});

test('each expander is listed once, with every place it was seen', () => {
  const found = groupExpanders([
    { name: 'Text Blaze.exe', where: 'running' },
    { name: 'Text Blaze', where: 'Chrome' },
    { name: 'Text Blaze', where: 'Chrome' },
    { name: 'Text Blaze', where: 'Edge' },
    { name: 'Notepad.exe', where: 'running' },
  ]);
  assert.deepEqual(found, [{ name: 'Text Blaze', where: ['running', 'Chrome', 'Edge'] }]);
  assert.equal(describeWhere(found[0].where), 'running now, in Chrome and Edge');
  assert.equal(describeWhere(['installed']), 'installed');
});
