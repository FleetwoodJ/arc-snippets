// Gets koffi's native files for Windows (x64 and ARM) into build/koffi, for the Windows installers.
// npm only installs koffi's native file for the computer it runs on, so a Mac cannot build for Windows
// without this. Each file is downloaded once from the npm registry (npm checks the package's
// integrity), then checked against the SHA-256 below, so a changed file stops the build.
// When koffi is updated, run with --update to record the new hashes after checking the release.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, copyFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const version = JSON.parse(readFileSync(join(root, 'node_modules', 'koffi', 'package.json'), 'utf8')).version;
const hashesFile = join(root, 'scripts', 'koffi-windows.json');
const known = JSON.parse(readFileSync(hashesFile, 'utf8'));
const update = process.argv.includes('--update');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

if (!update && known.version !== version) {
  console.error(`koffi is ${version} but scripts/koffi-windows.json lists ${known.version}. Run node scripts/fetch-koffi.mjs --update.`);
  process.exit(1);
}

const hashes = {};
for (const arch of ['x64', 'arm64']) {
  const dest = join(root, 'build', 'koffi', `win32_${arch}`, 'koffi.node');
  if (!existsSync(dest) || update || sha256(dest) !== known.sha256?.[arch]) {
    const tmp = mkdtempSync(join(tmpdir(), 'arc-koffi-'));
    try {
      const out = execFileSync(npm, ['pack', `@koromix/koffi-win32-${arch}@${version}`, '--pack-destination', tmp, '--json', '--silent'], {
        encoding: 'utf8',
        shell: process.platform === 'win32',
      });
      const tgz = join(tmp, JSON.parse(out)[0].filename);
      execFileSync('tar', ['-xzf', tgz, '-C', tmp]);
      mkdirSync(join(root, 'build', 'koffi', `win32_${arch}`), { recursive: true });
      copyFileSync(join(tmp, 'package', `win32_${arch}`, 'koffi.node'), dest);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  hashes[arch] = sha256(dest);
  if (!update && hashes[arch] !== known.sha256?.[arch]) {
    rmSync(dest, { force: true });
    console.error(`Stopped: koffi's Windows ${arch} file does not match the recorded SHA-256.`);
    process.exit(1);
  }
}

if (update) {
  writeFileSync(hashesFile, JSON.stringify({ version, sha256: hashes }, null, 2) + '\n');
  console.log(`Recorded koffi ${version} Windows hashes.`);
} else console.log(`koffi ${version} Windows files ready.`);
