// Starts the real desktop app in check mode and reports what works: the keyboard listener, reading the
// app in front, the clipboard, and the dashboard. Used by the automatic Windows checks on GitHub.
// The app uses a throwaway data folder. Quit Arc Snippets first if you run this on your own computer,
// as both would use the same connection port for the browser extension.
// Run with: npm run build && node scripts/checks/start-check.mjs
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runtimePath } from './runtime.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
// The runtime program itself, not the electron.cmd wrapper, which Windows will not start without a shell.
// On a Mac, a copy named Arc Snippets (see runtime.mjs).
const electron = runtimePath(root);
const data = mkdtempSync(join(tmpdir(), 'arc-start-check-'));
// --hidden starts in the tray, as at sign-in, so the check decides what opens.
const run = spawnSync(electron, ['.', '--hidden'], {
  cwd: root,
  encoding: 'utf8',
  env: { ...process.env, ARC_START_CHECK: data },
  timeout: 90_000,
});
rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
const line = (run.stdout || '').split('\n').find((l) => l.startsWith('ARC_START_CHECK '));
const results = line
  ? JSON.parse(line.slice('ARC_START_CHECK '.length))
  : [{ name: 'the desktop app starts', ok: false, detail: (run.stderr || run.error?.message || 'no result').slice(0, 400) }];
for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : `  (${r.detail})`}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
