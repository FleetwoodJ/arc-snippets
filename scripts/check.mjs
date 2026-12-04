// npm run check: everything worth knowing before a release.
//   1. unit tests   2. type check for missing names and imports   3. a fresh build
//   4. every dashboard page and the popup in Electron
//   5. the browser extension in Google Chrome (skipped if Chrome is not installed)
// Uses made-up data only, in throwaway profiles that are deleted afterwards.
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromeCheck } from './checks/chrome-check.mjs';
import { typecheck } from './checks/typecheck.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const results = [];
const step = (name, fn) => {
  try {
    fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({
      name,
      ok: false,
      detail: String(e.stdout || e.message)
        .split('\n')
        .filter((l) => /not ok|Error|error/.test(l))
        .slice(0, 3)
        .join(' | '),
    });
  }
};

const tests = readdirSync(join(root, 'core', 'test'))
  .filter((f) => f.endsWith('.test.js'))
  .map((f) => join(root, 'core', 'test', f));
step('unit tests pass', () => execFileSync(process.execPath, ['--test', ...tests], { cwd: root, encoding: 'utf8', stdio: 'pipe' }));
step('no missing names, imports or misspelt properties', () => {
  const { real } = typecheck(root);
  if (real.length) throw new Error(real.slice(0, 3).join(' | '));
});
step('the app builds', () => execFileSync(process.execPath, [join(root, 'scripts', 'build.mjs')], { cwd: root, stdio: 'pipe' }));

const electron = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
const run = spawnSync(electron, [join(root, 'scripts', 'checks', 'electron-check.mjs')], {
  cwd: root,
  encoding: 'utf8',
  env: { ...process.env, ARC_ROOT: root },
  timeout: 120_000,
});
const line = (run.stdout || '').split('\n').find((l) => l.startsWith('['));
if (line) results.push(...JSON.parse(line));
else results.push({ name: 'dashboard and popup in Electron', ok: false, detail: (run.stderr || 'no result').slice(0, 300) });

results.push(...(await chromeCheck(root)));

let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.skipped ? '–' : r.ok ? '✓' : '✗'} ${r.name}${r.skipped || !r.ok ? `  (${r.detail})` : ''}`);
}
console.log(failed ? `\n${failed} check${failed === 1 ? '' : 's'} failed.` : `\nAll ${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
