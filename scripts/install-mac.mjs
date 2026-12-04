// Installs the freshly built .dmg for this Mac into /Applications, replacing the current copy.
// Your snippets and settings live in your profile folder and are not touched.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { arch, platform } from 'node:process';
import { fileURLToPath } from 'node:url';

if (platform !== 'darwin') {
  console.error('install:mac only runs on macOS.');
  process.exit(1);
}
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url)));
const dmg = fileURLToPath(new URL(`../release/Arc Snippets-${version}${arch === 'arm64' ? '-arm64' : ''}.dmg`, import.meta.url));
if (!existsSync(dmg)) {
  console.error(`No installer at ${dmg}. Run npm run dist:mac first.`);
  process.exit(1);
}
const target = '/Applications/Arc Snippets.app';
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', ...opts });

// Ask the running app to quit, then wait for it to close.
try {
  run('osascript', ['-e', 'tell application id "uk.co.arcsystems.arcsnippets" to quit']);
} catch {}
for (let i = 0; i < 20; i++) {
  try {
    run('pgrep', ['-f', `${target}/Contents/MacOS/`]);
  } catch {
    break;
  }
  execFileSync('sleep', ['0.5']);
}

const out = run('hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', dmg]);
const mount = out
  .split('\n')
  .map((l) => l.split('\t').pop().trim())
  .find((m) => m.startsWith('/Volumes/'));
try {
  run('rm', ['-rf', target]);
  run('ditto', [`${mount}/Arc Snippets.app`, target]);
} finally {
  run('hdiutil', ['detach', '-quiet', mount]);
}
console.log(`Installed Arc Snippets ${version} to /Applications.`);
run('open', ['-a', target]);
