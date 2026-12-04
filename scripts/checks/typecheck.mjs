// Type checks the JavaScript source with TypeScript (nothing is compiled). Fails only on errors that
// are always real bugs: a name or import that does not exist, or a misspelt property. Looser errors,
// such as untyped component props, are counted but do not fail, because the source has no type notes.
// Run alone with: npm run typecheck
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REAL = {
  TS2304: 'name does not exist',
  TS2552: 'name does not exist',
  TS2305: 'import does not exist',
  TS2724: 'import does not exist',
  TS2307: 'module not found',
  TS2551: 'misspelt property',
  TS2300: 'declared twice',
  TS2451: 'declared twice',
  TS2393: 'declared twice',
};

export function typecheck(root) {
  const tsc = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsc.cmd' : 'tsc');
  const run = spawnSync(tsc, ['-p', root, '--pretty', 'false'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  const lines = (run.stdout || '').split('\n').filter((l) => / error TS\d+/.test(l));
  const real = lines.filter((l) => REAL[l.match(/error (TS\d+)/)[1]] || /error TS1\d{3}/.test(l));
  return { real, other: lines.length - real.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { real, other } = typecheck(fileURLToPath(new URL('../..', import.meta.url)));
  for (const l of real) console.log(l);
  console.log(
    real.length
      ? `\n${real.length} real problem${real.length === 1 ? '' : 's'}.`
      : `No missing names, imports or misspelt properties.${other ? ` (${other} looser type notes, not checked.)` : ''}`,
  );
  process.exit(real.length ? 1 : 0);
}
