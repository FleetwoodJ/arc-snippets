// Publishes the installers in release/ to the public releases repository, where the desktop app looks
// for updates. Run `npm run dist:all` first.
//   npm run release -- --notes path/to/notes.md
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const REPO = 'FleetwoodJ/arc-snippets-releases';
const root = fileURLToPath(new URL('..', import.meta.url));
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const rel = (f) => join(root, 'release', f);

// built name -> published name (the app looks for these published names)
const files = {
  [`Arc Snippets Setup ${version}.exe`]: `Arc-Snippets-Setup-${version}-windows.exe`,
  [`Arc Snippets-${version}-portable.exe`]: `Arc-Snippets-${version}-windows-portable.exe`,
  [`Arc Snippets-${version}-arm64.dmg`]: `Arc-Snippets-${version}-mac-apple-silicon.dmg`,
  [`Arc Snippets-${version}.dmg`]: `Arc-Snippets-${version}-mac-intel.dmg`,
  [`Arc-Snippets-extension-${version}.zip`]: `Arc-Snippets-extension-${version}.zip`,
};
const missing = Object.keys(files).filter((f) => !existsSync(rel(f)));
if (missing.length) { console.error(`Missing from release/: ${missing.join(', ')}. Run npm run dist:all first.`); process.exit(1); }

const i = process.argv.indexOf('--notes');
const notesFile = i > -1 ? process.argv[i + 1] : null;
if (notesFile && !existsSync(notesFile)) { console.error(`No notes file at ${notesFile}`); process.exit(1); }

const work = mkdtempSync(join(tmpdir(), 'arc-publish-'));
try {
  const upload = Object.entries(files).map(([from, to]) => { copyFileSync(rel(from), join(work, to)); return join(work, to); });
  const notes = notesFile || join(work, 'notes.md');
  if (!notesFile) writeFileSync(notes, `Arc Snippets ${version}. Download the file for your computer below. The desktop app will offer this update itself.\n`);
  execFileSync('gh', ['release', 'create', `v${version}`, '--repo', REPO, '--title', `Arc Snippets ${version}`, '--notes-file', notes, ...upload], { stdio: 'inherit' });
  console.log(`Published https://github.com/${REPO}/releases/tag/v${version}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
