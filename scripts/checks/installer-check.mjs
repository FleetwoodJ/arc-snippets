// Windows installer check, for the automatic checks on GitHub only: it installs and removes the app,
// so it refuses to run anywhere else.
//   1. Installs the latest earlier release silently, as someone already using Arc Snippets has it.
//   2. Installs this build over it silently, as an update does.
//   3. Checks the version, the name Windows shows, the Start menu shortcut, and that the data folder
//      is left alone.
//   4. Runs the start check against the installed copy (scripts/checks/start-check.mjs --app).
//   5. Uninstalls silently and checks the program and shortcut are gone, and the data folder is kept.
// Run after: npm run build && node scripts/fetch-koffi.mjs && npx electron-builder --win nsis --x64 --publish never
// Then: node scripts/checks/installer-check.mjs [--built <folder the installer was built into>]
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32' || !process.env.GITHUB_ACTIONS) {
  console.log('The installer check runs only in the automatic Windows checks on GitHub, as it installs and removes the app.');
  process.exit(1);
}

const root = fileURLToPath(new URL('../..', import.meta.url));
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const dir = join(process.env.LOCALAPPDATA, 'Programs', 'Arc Snippets');
const exe = join(dir, 'Arc Snippets.exe');
const uninstaller = join(dir, 'Uninstall Arc Snippets.exe');
const shortcut = join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Arc Snippets.lnk');
const dataDir = join(process.env.APPDATA, 'Arc Snippets');
const marker = join(dataDir, 'installer-check.txt');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail) });
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `  (${detail})`}`);
};
const run = (file, args) => spawnSync(file, args, { encoding: 'utf8', timeout: 180_000 });
const ps = (command) => execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim();
const info = () =>
  JSON.parse(ps(`(Get-Item '${exe}').VersionInfo | Select-Object ProductVersion, ProductName, FileDescription | ConvertTo-Json`));
// A silent install may start the app. It is stopped, so the checks below start their own copy.
const stopApp = async () => {
  await sleep(3000);
  run('taskkill', ['/IM', 'Arc Snippets.exe', '/F', '/T']);
  await sleep(1000);
};
const waitFor = async (test, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) if (test()) return true;
  return test();
};

// 1. The latest earlier release, from GitHub.
const releases = JSON.parse(
  execFileSync('gh', ['release', 'list', '--repo', process.env.GITHUB_REPOSITORY, '--limit', '20', '--json', 'tagName,isDraft'], {
    encoding: 'utf8',
  }),
);
const previous = releases.find((r) => !r.isDraft && r.tagName !== `v${version}`)?.tagName;
if (previous) {
  const download = mkdtempSync(join(tmpdir(), 'arc-installer-'));
  execFileSync('gh', [
    'release',
    'download',
    previous,
    '--repo',
    process.env.GITHUB_REPOSITORY,
    '--pattern',
    'Arc-Snippets-Setup-*-windows-x64.exe',
    '--dir',
    download,
  ]);
  const old = readdirSync(download).find((f) => f.endsWith('.exe'));
  run(join(download, old), ['/S']);
  await stopApp();
  const was = existsSync(exe) ? info().ProductVersion : 'not installed';
  check(`the earlier release (${previous}) installs silently`, was.startsWith(previous.slice(1)), was);
} else {
  check('an earlier release to update from', false, 'none found on GitHub');
}
mkdirSync(dataDir, { recursive: true });
writeFileSync(marker, 'Made-up data for the installer check.');

// 2. This build, over the top. --built names the folder the installer was built into (release/ if not given).
const at = process.argv.indexOf('--built');
const releaseDir = at > 0 ? process.argv[at + 1] : join(root, 'release');
const built = join(releaseDir, `Arc Snippets Setup ${version}-x64.exe`);
if (!existsSync(built)) {
  check('this build has an installer', false, `${built} is missing`);
  process.exit(1);
}
const install = run(built, ['/S']);
await stopApp();
check('this build installs silently over the earlier release', install.status === 0 && existsSync(exe), `exit ${install.status}`);

// 3. What Windows shows.
if (!existsSync(exe)) process.exit(1);
const shown = info();
check(`the installed app is version ${version}`, shown.ProductVersion.startsWith(version), shown.ProductVersion);
check(
  'Windows shows the app as Arc Snippets',
  shown.ProductName === 'Arc Snippets' && shown.FileDescription === 'Arc Snippets',
  JSON.stringify(shown),
);
check('the Start menu shortcut is there', existsSync(shortcut), shortcut);
check('the update leaves the data folder alone', existsSync(marker), marker);

// 4. The installed copy starts and works.
const start = run(process.execPath, [join(root, 'scripts', 'checks', 'start-check.mjs'), '--app', exe]);
process.stdout.write(start.stdout || '');
check('the installed app passes the start check', start.status === 0, (start.stderr || '').slice(0, 300) || `exit ${start.status}`);

// 5. Uninstall. The uninstaller hands over to a copy of itself, so wait for the files to go.
run(uninstaller, ['/S']);
const gone = await waitFor(() => !existsSync(exe) && !existsSync(shortcut), 60_000);
check('it uninstalls silently', gone, `${exe} is still there`);
check('the Start menu shortcut is removed', !existsSync(shortcut), shortcut);
check('uninstalling keeps the snippets (the data folder)', existsSync(marker), marker);

process.exit(results.every((r) => r.ok) ? 0 : 1);
