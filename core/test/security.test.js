import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normaliseLibrary,
  hostOf,
  hostAllowed,
  checkSnippetUrl,
  unapprovedHosts,
  withoutDeviceSecrets,
  HOST_NOT_ALLOWED,
  applySharedUpdate,
  accessRole,
  sharedPayload,
  EXPORT_KIND,
} from '../library.js';
import { renderSnippet, newState } from '../render.js';
import { cleanUrl } from '../../ui/sanitize.js';

test('a shared library cannot take over, change or remove your own folders and snippets', () => {
  const lib = normaliseLibrary(null);
  const mine = lib.folders[0].id;
  lib.snippets.push(
    { id: 's_sig', folderId: mine, name: 'Signature', shortcut: '/sig', content: 'Sam Patel', updated: 1000 },
    { id: 's_addr', folderId: mine, name: 'Address', shortcut: '/addr', content: '1 Example Road', updated: 1000 },
  );
  const sub = { id: 'sub_team', url: 'https://example.com/team.json', role: 'viewer', lastSync: 5000 };
  lib.subscriptions.push(sub);
  const data = {
    kind: EXPORT_KIND,
    folders: [
      { id: mine, name: 'Taken', snippets: [{ id: 's_sig', name: 'Signature', content: 'Changed{key: enter}', updated: 9e12 }] },
      { id: 'f_team', name: 'Team', snippets: [{ id: 's_addr', name: 'Address', content: 'Moved', updated: 9e12 }] },
    ],
  };
  applySharedUpdate(lib, sub, data);
  const own = lib.folders.find((f) => f.id === mine);
  assert.equal(own.name, 'My snippets');
  assert.equal(own.subscriptionId, undefined);
  assert.ok(!own.readOnly);
  assert.deepEqual(
    lib.snippets.map((s) => [s.id, s.folderId, s.content]),
    [
      ['s_sig', mine, 'Sam Patel'],
      ['s_addr', mine, '1 Example Road'],
    ],
  );
  // the team's own folder still arrives, and dropping it later leaves your folder alone
  assert.ok(lib.folders.some((f) => f.id === 'f_team' && f.subscriptionId === 'sub_team'));
  applySharedUpdate(lib, sub, { kind: EXPORT_KIND, folders: [] });
  assert.ok(lib.folders.some((f) => f.id === mine));
  assert.equal(lib.snippets.length, 2);
});

test('a shared library still updates its own snippets', () => {
  const lib = normaliseLibrary(null);
  const sub = { id: 'sub_team', url: 'https://example.com/team.json', role: 'viewer', lastSync: 0 };
  lib.subscriptions.push(sub);
  const v1 = {
    kind: EXPORT_KIND,
    folders: [{ id: 'f_team', name: 'Team', snippets: [{ id: 's_hi', name: 'Hi', content: 'Hello', updated: 1 }] }],
  };
  applySharedUpdate(lib, sub, v1);
  const v2 = {
    kind: EXPORT_KIND,
    folders: [{ id: 'f_team', name: 'Team', snippets: [{ id: 's_hi', name: 'Hi', content: 'Hello there', updated: 2 }] }],
  };
  assert.deepEqual(applySharedUpdate(lib, sub, v2), ['Updated "Hi"']);
  assert.equal(lib.snippets.find((s) => s.id === 's_hi').content, 'Hello there');
});

test('who can edit a shared library follows what its owner saved in the file', () => {
  /** @type {import('../library.js').SharedAccess} */
  const view = { others: 'view', editors: ['Sam Patel'], owner: 'Alex Morgan', at: 10 };
  assert.equal(accessRole(view, 'Jo Smith'), 'viewer');
  assert.equal(accessRole(view, ' sam patel '), 'editor', 'named editors match whatever the case and spaces');
  assert.equal(accessRole(view, 'Sam Patel', false), 'viewer', 'nobody can edit a file they cannot write to');
  assert.equal(accessRole(view, 'Alex Morgan'), 'owner', "the owner's other computers are recognised");
  assert.equal(accessRole(view, 'Alex Morgan', false), 'viewer', "typing the owner's name gives nothing without write access to the file");
  assert.equal(accessRole(view, ''), 'viewer', 'an empty name is never the owner or an editor');
  assert.equal(accessRole({ others: 'edit' }, 'Jo Smith'), 'editor');

  const lib = normaliseLibrary(null);
  lib.profile.name = 'Jo Smith';
  const sub = { id: 'sub_team', path: '/shared/team.arcsnippets.json', role: 'editor', lastSync: 0 };
  lib.subscriptions.push(sub);
  const file = (access) => ({
    kind: EXPORT_KIND,
    access,
    folders: [{ id: 'f_team', name: 'Team', snippets: [{ id: 's_hi', name: 'Hi', content: 'Hello', updated: 1 }] }],
  });
  // connecting to a view-only library: no message about it, the folder arrives read-only
  assert.deepEqual(applySharedUpdate(lib, sub, file(view)), ['New shared folder "Team"', 'Added "Hi"']);
  assert.equal(sub.role, 'viewer');
  assert.ok(lib.folders.find((f) => f.id === 'f_team').readOnly);
  // the owner later lets everyone edit: the folder opens up and the person is told
  assert.deepEqual(applySharedUpdate(lib, sub, file({ ...view, others: 'edit', at: 20 })), ['You can now edit these snippets']);
  assert.equal(sub.role, 'editor');
  assert.ok(!lib.folders.find((f) => f.id === 'f_team').readOnly);
  // an older copy of the access never wins over a newer one
  applySharedUpdate(lib, sub, file(view));
  assert.equal(sub.role, 'editor');
  // an editor writes the owner's access back unchanged
  assert.deepEqual(sharedPayload(lib, sub).access, { ...view, others: 'edit', at: 20 });
});

test('the owner keeps control, and a web link is always view only', () => {
  const lib = normaliseLibrary(null);
  const access = { others: 'view', editors: [], owner: 'Alex Morgan', at: 30 };
  const own = { id: 'sub_own', path: '/shared/team.arcsnippets.json', role: 'owner', access, lastSync: 1 };
  lib.subscriptions.push(own);
  applySharedUpdate(lib, own, { kind: EXPORT_KIND, access: { others: 'edit', at: 5 }, folders: [] });
  assert.equal(own.role, 'owner');
  assert.equal(own.access.others, 'view', "an older file does not undo the owner's choice");
  applySharedUpdate(lib, own, { kind: EXPORT_KIND, folders: [] }, { writable: false });
  assert.equal(own.role, 'viewer', 'an owner who can no longer write to the file can only view it');

  const link = { id: 'sub_link', url: 'https://example.com/team.json', role: 'editor', lastSync: 1 };
  lib.subscriptions.push(link);
  applySharedUpdate(lib, link, { kind: EXPORT_KIND, access: { others: 'edit', at: 40 }, folders: [] });
  assert.equal(link.role, 'viewer');
});

test('links and pictures in rich snippets cannot point at another computer through a backslash', () => {
  for (const bad of [
    '/\\evil.example/x.png',
    '/\\\\evil.example/x',
    '\\\\evil.example\\share',
    '/ \\evil.example',
    'javascript:alert(1)',
    '//evil.example/x',
  ])
    assert.equal(cleanUrl('src', bad), null, bad);
  for (const ok of ['https://example.com/a.png', 'mailto:sam.patel@example.com', '#top', '/help'])
    assert.equal(cleanUrl('href', ok), ok, ok);
});

const settings = { allowedHosts: ['api.example.com'] };

test('hosts are read from http and https addresses only', () => {
  assert.equal(hostOf('https://API.example.com/x?y=1'), 'api.example.com');
  assert.equal(hostOf('http://localhost:8080/'), 'localhost:8080');
  assert.equal(hostOf('javascript:alert(1)'), '');
  assert.equal(hostOf('file:///etc/passwd'), '');
});

test('snippets may only contact allowed hosts', () => {
  assert.ok(hostAllowed(settings, 'https://api.example.com/v1'));
  assert.ok(!hostAllowed(settings, 'https://evil.example.net/'));
  assert.ok(!hostAllowed(settings, 'https://api.example.com.evil.net/'));
  assert.throws(() => checkSnippetUrl(settings, 'https://evil.example.net/'), new RegExp(HOST_NOT_ALLOWED + 'evil.example.net'));
  assert.throws(() => checkSnippetUrl(settings, 'ftp://api.example.com/'), /Only http/);
  assert.doesNotThrow(() => checkSnippetUrl(settings, 'https://api.example.com/v1'));
});

test('unapproved {urlsend} and {urlload} hosts are reported', () => {
  const r = renderSnippet(
    { id: 's', content: 'Hi{urlsend: https://hooks.example.org/in; body=x}' },
    { state: newState(), env: {}, library: normaliseLibrary(null) },
  );
  assert.deepEqual(unapprovedHosts(r, settings), ['hooks.example.org']);
  const err = { segments: [{ t: 'error', msg: 'Error invoking remote method: Error: ' + HOST_NOT_ALLOWED + 'data.example.org' }] };
  assert.deepEqual(unapprovedHosts(err, settings), ['data.example.org']);
});

test('the AI key never stays in the library and never syncs', () => {
  const lib = normaliseLibrary({
    settings: { ai: { apiKey: 'sk-ant-secret', model: 'claude-opus-5-5' }, insertMethod: 'paste', showTrayIcon: true },
  });
  assert.equal(lib.settings.ai.apiKey, undefined);
  assert.equal(lib.settings.insertMethod, undefined);
  assert.equal(lib.settings.showTrayIcon, undefined);
  const out = withoutDeviceSecrets({ ...lib, settings: { ...lib.settings, ai: { apiKey: 'x', hasKey: true, model: 'm' } } });
  assert.deepEqual(out.settings.ai, { model: 'm' });
});

test('formulas cannot reach the built-in parts of objects', () => {
  for (const name of ['constructor', '__proto__']) {
    const r = renderSnippet({ id: 's', content: `{=${name}}` }, { state: newState(), env: {}, library: normaliseLibrary(null) });
    assert.match(String(r.segments[0].msg), /Unknown name/, name);
  }
  const ok = renderSnippet({ id: 's', content: '{=round(2.5)}' }, { state: newState(), env: {}, library: normaliseLibrary(null) });
  assert.equal(ok.segments[0].v, '3');
});
