// Runs after electron-builder. Two jobs:
//   1. Checks that every packed app holds only the built app (build/), package.json and its
//      node_modules. Anything else, such as a stray export or notes file in the project folder,
//      fails the build and the installers are deleted so they cannot be published.
//   2. Removes the unpacked app folders electron-builder leaves in release/. The .app copies in them
//      otherwise show up in Launchpad and Spotlight as extra Arc Snippets apps.
import { readdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listPackage } from '@electron/asar';

const dir = fileURLToPath(new URL('../release/', import.meta.url));
let names = [];
try { names = readdirSync(dir); } catch { process.exit(0); }
const unpacked = names.filter((n) => /^(mac(-arm64|-universal)?|.*-unpacked)$/.test(n));

const ALLOWED = /^[\\/](build|node_modules)([\\/]|$)|^[\\/]package\.json$/;
const strays = new Set();
for (const name of unpacked) {
  const asars = [join(dir, name, 'resources', 'app.asar'), join(dir, name, 'Arc Snippets.app', 'Contents', 'Resources', 'app.asar')];
  for (const asar of asars.filter(existsSync)) {
    for (const entry of listPackage(asar)) if (!ALLOWED.test(entry)) strays.add(entry.split(/[\\/]/)[1]);
  }
}

for (const name of unpacked) {
  rmSync(join(dir, name), { recursive: true, force: true });
  console.log('Removed release/' + name);
}

if (strays.size) {
  for (const name of readdirSync(dir)) if (/\.(exe|dmg|zip|blockmap|yml)$/.test(name)) rmSync(join(dir, name), { force: true });
  console.error(`\nStopped: the packed app contains files that should not ship: ${[...strays].join(', ')}.\nThe installers were deleted. Fix the "files" rules in package.json and build again.`);
  process.exit(1);
}
console.log('Checked: the packed apps contain only the built app.');
