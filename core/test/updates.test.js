import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, readRelease, UPDATE_REPO, permissionStep } from '../updates.js';

const base = `https://github.com/${UPDATE_REPO}/releases`;
const asset = (name, extra = {}) => ({
  name,
  size: 10,
  digest: 'sha256:' + 'b'.repeat(64),
  browser_download_url: `${base}/download/v1.3.0/${name}`,
  ...extra,
});
const release = {
  tag_name: 'v1.3.0',
  html_url: `${base}/tag/v1.3.0`,
  assets: [
    asset('Arc-Snippets-1.3.0-mac-apple-silicon.dmg', { digest: 'sha256:' + 'a'.repeat(64) }),
    asset('Arc-Snippets-1.3.0-mac-intel.dmg'),
    asset('Arc-Snippets-Setup-1.3.0-windows-x64.exe'),
    asset('Arc-Snippets-Setup-1.3.0-windows-arm64.exe'),
    asset('Arc-Snippets-1.3.0-windows-portable.exe'),
    asset('Arc-Snippets-extension-1.3.0.zip'),
  ],
};

test('versions compare as numbers, not text', () => {
  assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
  assert.equal(compareVersions('v1.2.0', '1.2.0'), 0);
  assert.equal(compareVersions('1.2.0', '1.2.1'), -1);
  assert.equal(compareVersions('2.0', '1.9.9'), 1);
});

test('each computer gets its own installer', () => {
  const pick = (device) => readRelease(release, '1.2.0', device).download?.name;
  assert.equal(pick({ os: 'mac', arch: 'arm64' }), 'Arc-Snippets-1.3.0-mac-apple-silicon.dmg');
  assert.equal(pick({ os: 'mac', arch: 'x64' }), 'Arc-Snippets-1.3.0-mac-intel.dmg');
  assert.equal(pick({ os: 'win', arch: 'x64' }), 'Arc-Snippets-Setup-1.3.0-windows-x64.exe');
  assert.equal(pick({ os: 'win', arch: 'arm64' }), 'Arc-Snippets-Setup-1.3.0-windows-arm64.exe');
  assert.equal(pick({ os: 'win', arch: 'x64', portable: true }), 'Arc-Snippets-1.3.0-windows-portable.exe');
  assert.equal(readRelease(release, '1.2.0', { os: 'mac', arch: 'arm64' }).download.sha256, 'a'.repeat(64));
});

test('an update is only offered when the release is newer', () => {
  assert.equal(readRelease(release, '1.2.0', { os: 'mac', arch: 'arm64' }).available, true);
  assert.equal(readRelease(release, '1.3.0', { os: 'mac', arch: 'arm64' }).available, false);
  assert.equal(readRelease(release, '1.4.0', { os: 'mac', arch: 'arm64' }).available, false);
});

test('downloads must come from the Arc Snippets repository', () => {
  const evil = {
    ...release,
    html_url: 'https://evil.example/x',
    assets: [{ ...release.assets[0], browser_download_url: 'https://evil.example/a.dmg' }],
  };
  const r = readRelease(evil, '1.2.0', { os: 'mac', arch: 'arm64' });
  assert.equal(r.download, null);
  assert.equal(r.page, `${base}/latest`);
  assert.throws(() => readRelease({ tag_name: 'nightly' }, '1.2.0', { os: 'mac', arch: 'arm64' }));
});

test('a download without a published SHA-256 is not installed by the app', () => {
  const unhashed = { ...release, assets: [{ ...release.assets[0], digest: undefined }] };
  const r = readRelease(unhashed, '1.2.0', { os: 'mac', arch: 'arm64' });
  assert.equal(r.available, true);
  assert.equal(r.download, null);
});

test('after an update loses the macOS permission, the app asks again once for that version', () => {
  // allowed: remember the version, ask nothing
  assert.deepEqual(permissionStep({}, { version: '1.3.2', ok: true }), { save: { allowed: '1.3.2' }, ask: false });
  assert.deepEqual(permissionStep({ allowed: '1.3.2' }, { version: '1.3.2', ok: true }), { save: null, ask: false });
  // an update lost it: ask once
  const lost = permissionStep({ allowed: '1.3.1' }, { version: '1.3.2', ok: false });
  assert.equal(lost.ask, true);
  assert.deepEqual(
    permissionStep(lost.save, { version: '1.3.2', ok: false }),
    { save: null, ask: false },
    'not again for the same version',
  );
  // someone who has used the app before, from a version that did not remember: ask once
  assert.equal(permissionStep({}, { version: '1.3.2', ok: false, usedBefore: true }).ask, true);
  // a first run is left to Get started, which explains the permission first
  assert.equal(permissionStep({}, { version: '1.3.2', ok: false }).ask, false);
});
