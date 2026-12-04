// Starts the real desktop app in check mode and reports what works: the keyboard listener, reading the
// app in front, the clipboard, the dashboard, and pairing with the browser extension in Microsoft Edge
// (or Google Chrome). Used by the automatic Windows checks on GitHub.
// The app uses a throwaway data folder. Pairing is skipped while Arc Snippets itself is running, as both
// would use the same connection port for the browser extension.
// Run with: npm run build && node scripts/checks/start-check.mjs
// To check an installed copy instead: node scripts/checks/start-check.mjs --app "<path to Arc Snippets.exe>"
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runtimePath } from './runtime.mjs';
import { pairingBrowser, pairWithDesktop, syncPortFree } from './pairing-check.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const at = process.argv.indexOf('--app');
const installed = at > 0 ? process.argv[at + 1] : null;
// The runtime program itself, not the electron.cmd wrapper, which Windows will not start without a shell.
// On a Mac, a copy named Arc Snippets (see runtime.mjs).
const program = installed || runtimePath(root);
const data = mkdtempSync(join(tmpdir(), 'arc-start-check-'));

const browser = pairingBrowser();
const portFree = await syncPortFree();
const pairing = !!browser && portFree;
const skipped = [];
if (!pairing)
  skipped.push({
    name: 'pairing with the browser extension',
    ok: true,
    skipped: true,
    detail: browser ? 'Arc Snippets is running here, so the connection port is in use' : 'neither Edge nor Chrome is installed here',
  });

// --hidden starts in the tray, as at sign-in, so the check decides what opens.
const app = spawn(program, installed ? ['--hidden'] : ['.', '--hidden'], {
  cwd: root,
  env: { ...process.env, ARC_START_CHECK: data, ...(pairing ? { ARC_START_CHECK_PAIRING: '1' } : {}) },
});
let stdout = '',
  stderr = '',
  exited = false;
app.stdout.on('data', (d) => (stdout += d));
app.stderr.on('data', (d) => (stderr += d));
const done = new Promise((resolve) =>
  app.once('close', () => {
    exited = true;
    resolve();
  }),
);
app.once('error', (e) => {
  stderr += e.message;
  exited = true;
});
const timer = setTimeout(() => app.kill(), 150_000);

const browserResults = pairing ? await pairWithDesktop({ root, data, browser, stopped: () => exited }) : [];
await Promise.race([done, new Promise((r) => setTimeout(r, 155_000))]);
clearTimeout(timer);
rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });

const line = stdout.split('\n').find((l) => l.startsWith('ARC_START_CHECK '));
const results = [
  ...(line
    ? JSON.parse(line.slice('ARC_START_CHECK '.length))
    : [{ name: 'the desktop app starts', ok: false, detail: (stderr || 'no result').slice(0, 400) }]),
  ...browserResults,
  ...skipped,
];
for (const r of results) console.log(`${r.skipped ? '–' : r.ok ? '✓' : '✗'} ${r.name}${r.skipped || !r.ok ? `  (${r.detail})` : ''}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
