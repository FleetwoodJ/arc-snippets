// Type checks the JavaScript source with TypeScript (nothing is compiled). Every note fails the check:
// a missing name or import, a misspelt property, a wrong number of arguments, or a call the library no
// longer has (this is how Electron 45's new clipboard was caught). Where a value really is loose, the
// source says so with a short JSDoc note.
// Run alone with: npm run typecheck
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function typecheck(root) {
  // TypeScript's own script run by Node, so no shell is needed on Windows and spaces in paths are fine.
  const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc');
  const run = spawnSync(process.execPath, [tsc, '-p', root, '--pretty', 'false'], { cwd: root, encoding: 'utf8' });
  const real = (run.stdout || '').split('\n').filter((l) => / error TS\d+/.test(l));
  if (run.status !== 0 && !real.length) real.push(`TypeScript stopped: ${(run.stderr || run.stdout || 'no output').trim().slice(0, 200)}`);
  return { real, other: 0 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { real } = typecheck(fileURLToPath(new URL('../..', import.meta.url)));
  for (const l of real) console.log(l);
  console.log(real.length ? `\n${real.length} type problem${real.length === 1 ? '' : 's'}.` : 'No type problems.');
  process.exit(real.length ? 1 : 0);
}
