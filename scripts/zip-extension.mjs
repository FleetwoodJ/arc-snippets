// Zips build/extension into release/Arc-Snippets-extension-<version>.zip (for the Chrome Web Store,
// Edge Add-ons, or to unzip and use with Load unpacked).
import { ZipArchive } from 'archiver';
import { createWriteStream, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const src = join(root, 'build/extension');
if (!existsSync(join(src, 'manifest.json'))) {
  console.error('Run npm run build first');
  process.exit(1);
}
mkdirSync(join(root, 'release'), { recursive: true });
const file = join(root, 'release', `Arc-Snippets-extension-${version}.zip`);
const out = createWriteStream(file);
const zip = new ZipArchive({ zlib: { level: 9 } });
zip.pipe(out);
zip.directory(src, false);
await zip.finalize();
await new Promise((r) => out.on('close', r));
console.log(`Wrote ${file} (${(zip.pointer() / 1024).toFixed(0)} KB)`);
