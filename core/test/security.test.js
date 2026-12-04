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
} from '../library.js';
import { renderSnippet, newState } from '../render.js';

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
