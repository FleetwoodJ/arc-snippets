// The program the checks start the desktop app with.
// On a Mac the development copy of the runtime shows its own name and icon in the Dock, the menu bar
// and any crash report. So the checks use a copy named Arc Snippets, with the Arc icon, made once
// per runtime version in node_modules/.cache (never committed or shipped). Elsewhere, and if the copy
// cannot be made, the development copy is used as it is.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function runtimePath(root) {
  const require = createRequire(join(root, 'package.json'));
  const stock = require('electron');
  if (process.platform !== 'darwin') return stock;
  try {
    const version = require('electron/package.json').version;
    const dir = join(root, 'node_modules', '.cache', 'arc-runtime');
    const app = join(dir, 'Arc Snippets.app');
    const program = join(app, 'Contents', 'MacOS', 'Electron');
    const stamp = join(dir, 'version');
    if (existsSync(program) && existsSync(stamp) && readFileSync(stamp, 'utf8') === version) return program;

    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    execFileSync('ditto', [stock.replace(/\/Contents\/MacOS\/Electron$/, ''), app]);
    const plist = join(app, 'Contents', 'Info.plist');
    for (const key of ['CFBundleName', 'CFBundleDisplayName']) execFileSync('plutil', ['-replace', key, '-string', 'Arc Snippets', plist]);
    // The Arc icon, made from the build icon with the Mac's own tools.
    const set = join(dir, 'icon.iconset');
    mkdirSync(set);
    const png = join(root, 'assets', 'build', 'icon.png');
    for (const size of [16, 32, 128, 256, 512]) {
      execFileSync('sips', ['-z', String(size), String(size), png, '--out', join(set, `icon_${size}x${size}.png`)], { stdio: 'ignore' });
      execFileSync('sips', ['-z', String(size * 2), String(size * 2), png, '--out', join(set, `icon_${size}x${size}@2x.png`)], {
        stdio: 'ignore',
      });
    }
    const old = execFileSync('plutil', ['-extract', 'CFBundleIconFile', 'raw', plist], { encoding: 'utf8' }).trim();
    rmSync(join(app, 'Contents', 'Resources', old.endsWith('.icns') ? old : old + '.icns'), { force: true });
    execFileSync('iconutil', ['-c', 'icns', set, '-o', join(app, 'Contents', 'Resources', 'icon.icns')]);
    execFileSync('plutil', ['-replace', 'CFBundleIconFile', '-string', 'icon.icns', plist]);
    rmSync(set, { recursive: true, force: true });
    // Signed again (ad hoc), as the changes above break the copy's signature.
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'ignore' });
    writeFileSync(stamp, version);
    return program;
  } catch {
    return stock;
  }
}
