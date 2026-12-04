// npm run check: everything worth knowing before a release.
//   1. unit tests   2. a full type check   3. the linter   4. a fresh build
//   5. every dashboard page and the popup in the desktop runtime
//   6. the browser extension in Google Chrome (skipped if Chrome is not installed)
// Uses made-up data only, in throwaway profiles that are deleted afterwards.
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extensionCheck } from './checks/extension-check.mjs';
import { typecheck } from './checks/typecheck.mjs';
import { runtimePath } from './checks/runtime.mjs';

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

// The engine and library tests, then the dashboard's own.
const tests = ['core/test', 'ui/test'].flatMap((d) =>
  readdirSync(join(root, d))
    .filter((f) => f.endsWith('.test.js'))
    .map((f) => join(root, d, f)),
);
step('unit tests pass', () => execFileSync(process.execPath, ['--test', ...tests], { cwd: root, encoding: 'utf8', stdio: 'pipe' }));
step('the type check finds no problems', () => {
  const { real } = typecheck(root);
  if (real.length) throw new Error(real.slice(0, 3).join(' | '));
});
// The linter: likely mistakes such as unused variables, misspelt names and code that can never run.
step('the linter finds no problems', () =>
  execFileSync(process.execPath, [join(root, 'node_modules', 'eslint', 'bin', 'eslint.js'), '.'], {
    cwd: root,
    encoding: 'utf8',
    stdio: 'pipe',
  }),
);
step('the app builds', () => execFileSync(process.execPath, [join(root, 'scripts', 'build.mjs')], { cwd: root, stdio: 'pipe' }));

// A script that does not parse makes the runtime show an error box and wait, so check it first.
step('the desktop check script parses', () =>
  execFileSync(process.execPath, ['--check', join(root, 'scripts', 'checks', 'desktop-check.mjs')], { stdio: 'pipe' }),
);
// The runtime program itself, not the electron.cmd wrapper, which Windows will not start without a shell.
// On a Mac, a copy named Arc Snippets (see checks/runtime.mjs).
const electron = runtimePath(root);
const parses = results.at(-1).ok;
const run = !parses
  ? { stdout: '', stderr: 'skipped: the script does not parse' }
  : spawnSync(electron, [join(root, 'scripts', 'checks', 'desktop-check.mjs')], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, ARC_ROOT: root },
      timeout: 120_000,
    });
const line = (run.stdout || '').split('\n').find((l) => l.startsWith('['));
if (line) results.push(...JSON.parse(line));
else results.push({ name: 'dashboard and popup in the desktop app', ok: false, detail: (run.stderr || 'no result').slice(0, 300) });

for (const browser of ['Chrome', 'Edge']) results.push(...(await extensionCheck(root, browser)));

let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.skipped ? '–' : r.ok ? '✓' : '✗'} ${r.name}${r.skipped || !r.ok ? `  (${r.detail})` : ''}`);
}
console.log(failed ? `\n${failed} check${failed === 1 ? '' : 's'} failed.` : `\nAll ${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
