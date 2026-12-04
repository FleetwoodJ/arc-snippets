// Builds everything into ./build:
//   build/ui         dashboard and popups for the desktop app
//   build/desktop    Electron main process and preload scripts
//   build/extension  unpacked Chrome / Edge extension (load this folder, or zip it)
// Usage: node scripts/build.mjs [ui] [desktop] [extension]   (no arguments builds all three)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const want = new Set(process.argv.slice(2));
const all = want.size === 0;
const out = (...p) => join(root, 'build', ...p);
const src = (...p) => join(root, ...p);

const common = {
  bundle: true,
  minify: true,
  sourcemap: false,
  logLevel: 'warning',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  loader: { '.css': 'text', '.svg': 'text' },
  define: { __VERSION__: JSON.stringify(pkg.version) },
  legalComments: 'none',
};

// The dashboard styles, one file per area, joined in this order. Later rules win over earlier ones, so keep it.
const DASHBOARD_STYLES = ['base', 'shell', 'snippets', 'components', 'pages', 'helpers', 'search', 'home-help', 'settings'];
const css = (...files) => files.map((f) => readFileSync(src('ui', f), 'utf8')).join('\n');

function copyAssets(dir) {
  mkdirSync(dir, { recursive: true });
  cpSync(src('assets/fonts'), join(dir, 'fonts'), { recursive: true });
  cpSync(src('assets/logos'), join(dir, 'logos'), { recursive: true });
  if (existsSync(src('assets/icons'))) cpSync(src('assets/icons'), join(dir, 'icons'), { recursive: true });
}

async function buildUi(dir, entry = src('ui/dashboard/main.jsx')) {
  copyAssets(dir);
  await build({
    ...common,
    entryPoints: [entry],
    outfile: join(dir, 'dashboard.js'),
    format: 'iife',
    platform: 'browser',
    target: ['chrome120'],
  });
  writeFileSync(join(dir, 'dashboard.css'), css('tokens.css', 'form.css', ...DASHBOARD_STYLES.map((f) => `dashboard/styles/${f}.css`)));
  writeFileSync(join(dir, 'dashboard.html'), readFileSync(src('ui/dashboard.html'), 'utf8'));
}

async function buildDesktopUi() {
  const ui = out('ui');
  rmSync(ui, { recursive: true, force: true });
  await buildUi(ui);
  await build({
    ...common,
    entryPoints: [src('ui/popup.jsx')],
    outfile: join(ui, 'popup.js'),
    format: 'iife',
    platform: 'browser',
    target: ['chrome120'],
  });
  writeFileSync(join(ui, 'popup.css'), css('tokens.css', 'form.css', 'popup.css'));
  writeFileSync(join(ui, 'popup.html'), readFileSync(src('ui/popup.html'), 'utf8'));
}

async function buildDesktop() {
  await buildDesktopUi();

  const d = out('desktop');
  rmSync(d, { recursive: true, force: true });
  // koffi (Windows calls) is bundled from its CommonJS entry; its ESM entry relies on import.meta, which a
  // CommonJS bundle does not have. Its native file is not bundled: the Windows installers ship it in
  // resources/koffi, where koffi looks for it (see scripts/fetch-koffi.mjs).
  const koffiCjs = {
    name: 'koffi-cjs',
    setup(b) {
      b.onResolve({ filter: /^koffi$/ }, () => ({ path: src('node_modules/koffi/index.cjs') }));
    },
  };
  const node = {
    ...common,
    minify: false,
    platform: 'node',
    format: 'cjs',
    target: ['node22'],
    external: ['electron', 'uiohook-napi', '@koromix/*'],
    plugins: [koffiCjs],
  };
  await build({ ...node, entryPoints: [src('desktop/main.js')], outfile: join(d, 'main.cjs') });
  await build({ ...node, entryPoints: [src('desktop/preload.js')], outfile: join(d, 'preload.cjs') });
}

async function buildExtension() {
  const e = out('extension');
  rmSync(e, { recursive: true, force: true });
  await buildUi(e, src('extension/dashboard-entry.jsx'));
  const web = { ...common, platform: 'browser', target: ['chrome120'] };
  await build({ ...web, entryPoints: [src('extension/background.js')], outfile: join(e, 'background.js'), format: 'esm' });
  await build({ ...web, entryPoints: [src('extension/content.jsx')], outfile: join(e, 'content.js'), format: 'iife' });
  await build({ ...web, entryPoints: [src('extension/offscreen.js')], outfile: join(e, 'offscreen.js'), format: 'iife' });
  await build({ ...web, entryPoints: [src('extension/action.jsx')], outfile: join(e, 'action.js'), format: 'iife' });
  for (const f of ['offscreen.html', 'action.html']) cpSync(src('extension', f), join(e, f));
  // licence and notices; the extension contains Preact and the Inter font, both covered in the notices
  cpSync(src('LICENSE'), join(e, 'LICENSE.txt'));
  cpSync(src('THIRD_PARTY_NOTICES.md'), join(e, 'THIRD_PARTY_NOTICES.md'));
  cpSync(src('licenses', 'OFL-1.1.txt'), join(e, 'licenses', 'OFL-1.1.txt'));
  rmSync(join(e, 'icons', 'icon.svg'), { force: true });
  writeFileSync(join(e, 'action.css'), css('tokens.css', 'form.css', 'popup.css'));
  const manifest = JSON.parse(readFileSync(src('extension/manifest.json'), 'utf8'));
  manifest.version = pkg.version;
  writeFileSync(join(e, 'manifest.json'), JSON.stringify(manifest, null, 2));
}

const t0 = Date.now();
if (all || want.has('desktop')) await buildDesktop();
else if (want.has('ui')) await buildDesktopUi();
if (all || want.has('extension')) await buildExtension();
console.log(`Built ${[...(all ? ['desktop', 'extension'] : want)].join(', ')} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
