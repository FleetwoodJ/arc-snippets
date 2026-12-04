// Runs after electron-builder packs each app, before the installers are made. The app is named
// Arc Snippets everywhere a person can see it:
//   macOS: the helper apps' internal names (shown in some crash reports and permission lists) say
//   Arc Snippets Helper, and the app is signed again (ad hoc, as before) so macOS still trusts it.
//   Both: the runtime's MIT licence moves into the licences folder as runtime-MIT.txt. Its text,
//   which credits the runtime's authors, is unchanged, as the licence requires.
// The runtime's own framework folder inside the Mac app keeps its name: the runtime loads it by that
// name. It is only seen by opening the app with Show Package Contents.
const { existsSync, mkdirSync, renameSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { execFileSync } = require('node:child_process');

exports.default = async function afterPack(context) {
  const mac = context.electronPlatformName === 'darwin';
  const app = mac ? join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`) : context.appOutDir;
  const resources = mac ? join(app, 'Contents', 'Resources') : context.appOutDir;

  // On Windows the runtime's licence sits next to the program; on a Mac, in Resources. Either way it
  // joins the other licences in Resources (resources on Windows).
  const licence = join(mac ? resources : context.appOutDir, 'LICENSE.electron.txt');
  const licences = join(mac ? resources : join(context.appOutDir, 'resources'), 'licenses');
  if (existsSync(licence)) {
    mkdirSync(licences, { recursive: true });
    renameSync(licence, join(licences, 'runtime-MIT.txt'));
  }

  if (!mac) return;
  const frameworks = join(app, 'Contents', 'Frameworks');
  for (const helper of readdirSync(frameworks).filter((n) => n.endsWith('.app'))) {
    const plist = join(frameworks, helper, 'Contents', 'Info.plist');
    const shown = execFileSync('plutil', ['-extract', 'CFBundleDisplayName', 'raw', plist], { encoding: 'utf8' }).trim();
    execFileSync('plutil', ['-replace', 'CFBundleName', '-string', shown, plist]);
  }
  // Changing Info.plist files breaks the existing signature, so sign again and check it.
  if (process.platform === 'darwin') {
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app]);
    execFileSync('codesign', ['--verify', '--deep', '--strict', app]);
  }
};
