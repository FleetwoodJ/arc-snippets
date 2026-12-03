// Generates the app, extension and tray icons from one SVG mark:
// an Arc dark rounded square with a white forward slash (the shortcut) and the Arc green dot.
// The Arc logo itself is used unaltered elsewhere; this mark does not modify it.
import sharp from 'sharp';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const icons = join(root, 'assets/icons');
const build = join(root, 'assets/build');
mkdirSync(icons, { recursive: true });
mkdirSync(build, { recursive: true });

const mark = (size, { bg = true, ink = '#FFFFFF', dot = '#14F2AF' } = {}) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
  ${bg ? '<rect x="64" y="64" width="896" height="896" rx="208" fill="#302A32"/>' : ''}
  <path d="M600 236 L372 788" stroke="${ink}" stroke-width="${bg ? 104 : 150}" stroke-linecap="round"/>
  <circle cx="${bg ? 704 : 780}" cy="${bg ? 728 : 760}" r="${bg ? 74 : 110}" fill="${dot}"/>
</svg>`;

const png = (svg, file) => sharp(Buffer.from(svg)).png().toFile(file);

writeFileSync(join(icons, 'icon.svg'), mark(1024));
await png(mark(1024), join(build, 'icon.png'));
for (const s of [16, 32, 48, 128, 256, 512]) await png(mark(s), join(icons, `icon-${s}.png`));
// Windows tray: full colour. macOS menu bar: black template image, the system tints it.
await png(mark(32), join(icons, 'tray.png'));
await png(mark(16, { bg: false, ink: '#000000', dot: '#000000' }), join(icons, 'trayTemplate.png'));
await png(mark(32, { bg: false, ink: '#000000', dot: '#000000' }), join(icons, 'trayTemplate@2x.png'));
console.log('Icons written to assets/icons and assets/build');
