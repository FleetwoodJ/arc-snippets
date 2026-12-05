// Tests for the dashboard's own logic: importing a file, Undo after resetting time saved, old
// Settings addresses, page addresses, and what "Copy diagnostics" leaves out.
// The dashboard modules are bundled with esbuild (they use JSX and browser globals), with stand-ins
// for the host (window.arcPlatform), the app's dialogs and the on-device safety copies.
// Only made-up demo data is used.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { emptyLibrary, normaliseLibrary, exportFolders, saveSnippet } from '../../core/library.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const calls = { tell: [], keepCopy: [] };
let dash;
let dir;

// What the dialogs and the safety copies would have done, recorded instead of shown or stored.
const stubs = {
  'dialogs.jsx': `
    export const tell = (o) => { globalThis.__arcTest.tell.push(o); return Promise.resolve(); };
    export const ask = () => Promise.resolve(true);
    export const askText = () => Promise.resolve(null);
    export function DialogHost() { return null; }`,
  'safety.js': `
    export const keepCopy = async (lib, reason) => { globalThis.__arcTest.keepCopy.push({ reason, snippets: lib.snippets.length }); };
    export const keepDailyCopy = async () => {};
    export const listCopies = async () => [];
    export const getCopy = async () => null;`,
};

function platform(overrides = {}) {
  return { kind: 'desktop', os: 'mac', version: '0.0.0-test', onChange: () => () => {}, save: async () => {}, ...overrides };
}

before(async () => {
  globalThis.__arcTest = calls;
  // Node has no window or location; the modules only need these few parts of them.
  globalThis.window = /** @type {any} */ (globalThis);
  globalThis.location = /** @type {any} */ ({ hash: '' });
  globalThis.addEventListener ??= () => {};
  globalThis.removeEventListener ??= () => {};
  window.arcPlatform = platform();

  dir = mkdtempSync(join(tmpdir(), 'arc-dashboard-test-'));
  const entry = join(dir, 'entry.js');
  const from = (p) => JSON.stringify(join(root, p));
  writeFileSync(
    entry,
    [
      `export { importFromFile } from ${from('ui/dashboard/importer.js')};`,
      `export { scrub, buildDiagnostics } from ${from('ui/dashboard/diagnostics.js')};`,
      `export { settingsTab } from ${from('ui/dashboard/pages/Settings.jsx')};`,
      `export { resetTimeSaved } from ${from('ui/dashboard/pages/TimeSaved.jsx')};`,
      `export { go, freshen } from ${from('ui/dashboard/store.js')};`,
    ].join('\n'),
  );
  const out = join(dir, 'dashboard.mjs');
  await build({
    entryPoints: [entry],
    outfile: out,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    loader: { '.css': 'text', '.svg': 'text' },
    define: { __VERSION__: '"0.0.0-test"' },
    nodePaths: [join(root, 'node_modules')],
    logLevel: 'silent',
    plugins: [
      {
        name: 'stand-ins',
        setup(b) {
          b.onResolve({ filter: /\/(dialogs\.jsx|safety\.js)$/ }, (a) => ({ path: a.path.split('/').pop(), namespace: 'stand-in' }));
          b.onLoad({ filter: /.*/, namespace: 'stand-in' }, (a) => ({ contents: stubs[a.path], loader: 'js' }));
        },
      },
    ],
  });
  dash = await import(pathToFileURL(out).href);
});

after(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

// A small stand-in for the dashboard's useLibrary: update(mutate) changes the one library in place.
function holder(lib) {
  const h = { lib, updates: 0 };
  h.update = (mutate) => {
    mutate(h.lib);
    h.updates++;
  };
  return h;
}

// A made-up library with one snippet that carries a name, an email address and private text.
function demoLibrary(name = 'Greeting', content = 'Hello, this is Sam Patel (sam.patel@example.com).') {
  const lib = normaliseLibrary(emptyLibrary());
  saveSnippet(lib, { id: 's_demo', folderId: lib.folders[0].id, name, shortcut: '/hi', content, rich: false });
  return lib;
}

function demoExport() {
  const lib = demoLibrary();
  return exportFolders(
    lib,
    lib.folders.map((f) => f.id),
  );
}

test('importing a file adds its folders, keeps a copy first and says how many came in', async () => {
  calls.tell.length = 0;
  calls.keepCopy.length = 0;
  const file = demoExport();
  window.arcPlatform = platform({ openFile: async () => ({ name: 'demo.json', text: JSON.stringify(file) }) });
  const h = holder(normaliseLibrary(emptyLibrary()));
  const before = h.lib.snippets.length;
  const toasts = [];
  const ids = await dash.importFromFile(h.update, (t) => toasts.push(t));
  assert.ok(Array.isArray(ids) && ids.length >= 1, 'returns the new folder ids');
  for (const id of ids)
    assert.ok(
      h.lib.folders.some((f) => f.id === id),
      'each new folder is in the library',
    );
  const added = h.lib.snippets.length - before;
  assert.ok(added >= 1, 'snippets were added');
  assert.match(toasts[0], new RegExp(`^Imported ${added} snippet`));
  assert.equal(calls.keepCopy.length, 1, 'a safety copy is kept before importing');
  assert.equal(calls.keepCopy[0].reason, 'Before importing demo.json');
  assert.equal(calls.keepCopy[0].snippets, before, 'the copy is of the library as it was');
  assert.equal(calls.tell.length, 0);
});

test('a file that is not JSON changes nothing and says why', async () => {
  calls.tell.length = 0;
  window.arcPlatform = platform({ openFile: async () => ({ name: 'notes.txt', text: 'not json {' }) });
  const h = holder(normaliseLibrary(emptyLibrary()));
  const snapshot = JSON.stringify(h.lib);
  const ids = await dash.importFromFile(h.update, () => assert.fail('no toast'));
  assert.equal(ids, null);
  assert.equal(h.updates, 0);
  assert.equal(JSON.stringify(h.lib), snapshot);
  assert.equal(calls.tell.length, 1);
  assert.equal(calls.tell[0].title, 'Could not import that file');
});

test('cancelling the file picker changes nothing', async () => {
  window.arcPlatform = platform({ openFile: async () => null });
  const h = holder(normaliseLibrary(emptyLibrary()));
  assert.equal(await dash.importFromFile(h.update, () => assert.fail('no toast')), null);
  assert.equal(h.updates, 0);
});

test('Reset time saved clears the figures, and Undo brings them back as the newest', () => {
  const lib = normaliseLibrary(emptyLibrary());
  lib.usage = { daily: { '2026-12-01': { count: 4, chars: 120 } }, perSnippet: { s1: { count: 4 } } };
  const h = holder(lib);
  let toast;
  dash.resetTimeSaved(h.lib, h.update, (t) => (toast = t));
  assert.deepEqual(h.lib.usage.daily, {});
  assert.deepEqual(h.lib.usage.perSnippet, {});
  const resetAt = h.lib.usage.resetAt;
  assert.ok(resetAt > 0);
  assert.equal(toast.text, 'Time saved reset');
  assert.equal(toast.action.label, 'Undo');

  toast.action.run();
  assert.deepEqual(h.lib.usage.daily, { '2026-12-01': { count: 4, chars: 120 } });
  assert.deepEqual(h.lib.usage.perSnippet, { s1: { count: 4 } });
  assert.ok(h.lib.usage.resetAt >= resetAt, 'the restored figures win over the reset when copies sync');
});

test('old Settings addresses open the tab their settings moved to', () => {
  assert.equal(dash.settingsTab('desktop', 'app'), 'typing');
  assert.equal(dash.settingsTab('desktop', 'packs'), 'commands');
  assert.equal(dash.settingsTab('desktop', 'ai'), 'commands');
  assert.equal(dash.settingsTab('extension', 'app'), 'typing');
  assert.equal(dash.settingsTab('desktop', 'data'), 'data');
  assert.equal(dash.settingsTab('desktop', undefined), 'general');
  assert.equal(dash.settingsTab('desktop', 'nothing-here'), 'general');
  // The web preview has no Typing tab, so its old address falls back to General.
  assert.equal(dash.settingsTab('web', 'app'), 'general');
  assert.equal(dash.settingsTab('web', 'typing'), 'general');
});

test('page addresses skip empty parts and encode the rest', () => {
  dash.go('snippets', 'f_1', '', undefined, 'a b/c');
  assert.equal(location.hash, '#/snippets/f_1/a%20b%2Fc');
  dash.go('settings', 'data');
  assert.equal(location.hash, '#/settings/data');
});

test('Copy diagnostics leaves out email addresses, names in file paths and snippet text', async () => {
  assert.equal(dash.scrub('mail sam.patel@example.com now'), 'mail [email] now');
  assert.equal(dash.scrub('/Users/sampatel/Library/x'), '/Users/[name]/Library/x');
  assert.equal(dash.scrub('/home/sam/.config'), '/home/[name]/.config');
  assert.equal(dash.scrub('C:\\Users\\SamPatel\\AppData'), 'C:\\Users\\[name]\\AppData');

  const lib = demoLibrary('Private greeting', 'Secret body for Sam Patel');
  window.arcPlatform = platform({
    diagnostics: async () => ({
      os: 'mac',
      osVersion: '15.0',
      arch: 'arm64',
      electron: '0',
      hookRunning: true,
      accessibility: true,
      extensionConnected: false,
      saveError: 'EACCES: /Users/sampatel/Library/Application Support/library.json',
      update: { status: 'up to date' },
      problems: [{ at: 0, message: 'Could not reach sam.patel@example.com' }],
    }),
  });
  const text = await dash.buildDiagnostics(lib);
  assert.match(text, /^Arc Snippets 0\.0\.0-test/);
  assert.match(text, /Library: \d+ snippets in \d+ folders/);
  for (const secret of ['Private greeting', 'Secret body', 'Sam Patel', 'sampatel', 'sam.patel@example.com']) {
    assert.ok(!text.includes(secret), `diagnostics must not include "${secret}"`);
  }
});

test("after a change, the library's lists are fresh copies, so every page redraws them", () => {
  const lib = demoLibrary();
  const { folders, snippets, settings } = lib;
  const imported = { ...lib.folders[0], id: 'f_new', name: 'Imported' };
  lib.folders.push(imported); // as an import does
  dash.freshen(lib);
  assert.notEqual(lib.folders, folders);
  assert.notEqual(lib.snippets, snippets);
  assert.notEqual(lib.settings, settings);
  assert.ok(lib.folders.includes(imported), 'nothing is lost');
  assert.deepEqual(lib.settings, settings);
});
