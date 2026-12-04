// Removes the unpacked app folders electron-builder leaves in release/ once the installers are made.
// The .app copies in them otherwise show up in Launchpad and Spotlight as extra Arc Snippets apps.
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../release/', import.meta.url));
let names = [];
try { names = readdirSync(dir); } catch { process.exit(0); }
for (const name of names) {
  if (/^(mac(-arm64|-universal)?|.*-unpacked)$/.test(name)) {
    rmSync(join(dir, name), { recursive: true, force: true });
    console.log('Removed release/' + name);
  }
}
