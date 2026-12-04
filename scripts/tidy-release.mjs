// Runs after electron-builder. Two jobs:
//   1. Checks that every packed app holds only the built app (build/), package.json and its
//      node_modules. Anything else, such as a stray export or notes file in the project folder,
//      fails the build and the installers are deleted so they cannot be published. Also checks each
//      app has its licence files, and that Windows apps have koffi's native file for their own chip.
//   2. Removes the unpacked app folders electron-builder leaves in release/. The .app copies in them
//      otherwise show up in Launchpad and Spotlight as extra Arc Snippets apps.
import { readdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listPackage } from '@electron/asar';

const dir = fileURLToPath(new URL('../release/', import.meta.url));
let names = [];
try {
  names = readdirSync(dir);
} catch {
  process.exit(0);
}
const unpacked = names.filter((n) => /^(mac(-arm64|-universal)?|.*-unpacked)$/.test(n));

const ALLOWED = /^[\\/](build|node_modules)([\\/]|$)|^[\\/]package\.json$/;
const strays = new Set();
const problems = [];
for (const name of unpacked) {
  const mac = name.startsWith('mac');
  const resources = mac ? join(dir, name, 'Arc Snippets.app', 'Contents', 'Resources') : join(dir, name, 'resources');
  const asar = join(resources, 'app.asar');
  if (!existsSync(asar)) continue;
  for (const entry of listPackage(asar)) if (!ALLOWED.test(entry)) strays.add(entry.split(/[\\/]/)[1]);
  const need = ['LICENSE.txt', 'THIRD_PARTY_NOTICES.md', join('licenses', 'LGPL-3.0.txt')];
  if (!mac) need.push(join('koffi', `win32_${name.includes('arm64') ? 'arm64' : 'x64'}`, 'koffi.node'));
  for (const f of need) if (!existsSync(join(resources, f))) problems.push(`${name} is missing ${f}`);
  if (mac && existsSync(join(resources, 'koffi'))) problems.push(`${name} contains koffi, which only Windows needs`);
}
if (strays.size) problems.unshift(`the packed app contains files that should not ship: ${[...strays].join(', ')}`);

for (const name of unpacked) {
  rmSync(join(dir, name), { recursive: true, force: true });
  console.log('Removed release/' + name);
}

if (problems.length) {
  for (const name of readdirSync(dir)) if (/\.(exe|dmg|zip|blockmap|yml)$/.test(name)) rmSync(join(dir, name), { force: true });
  console.error(`\nStopped: ${problems.join('; ')}.\nThe installers were deleted. Fix the build settings in package.json and build again.`);
  process.exit(1);
}
console.log(
  `Checked ${unpacked.length} packed apps: only the built app, with licences${unpacked.some((n) => !n.startsWith('mac')) ? ' and koffi for Windows' : ''}.`,
);
