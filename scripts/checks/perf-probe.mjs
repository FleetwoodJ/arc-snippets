// Measures the dashboard with a large made-up library (5,000 snippets in 50 folders).
// Run: ARC_ROOT="$PWD" ./node_modules/.bin/electron scripts/checks/perf-probe.mjs
import { app, BrowserWindow } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { demoLibrary } from './demo-library.mjs';
import { uid } from '../../core/library.js';

const UI = join(process.env.ARC_ROOT, 'build', 'ui');
// pathToFileURL handles Windows drive letters and backslashes.
const fileUrl = (p) => pathToFileURL(p).href;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function bigLibrary(folders = 50, each = 100) {
  const lib = demoLibrary();
  const now = Date.now();
  for (let f = 0; f < folders; f++) {
    const id = uid('f_');
    lib.folders.push({ id, name: `Team folder ${f + 1}`, trigger: 'start', order: f + 1, created: now, updated: now });
    for (let i = 0; i < each; i++)
      lib.snippets.push({
        id: uid('s_'),
        folderId: id,
        name: `Reply ${f + 1}.${i + 1}`,
        shortcut: `/r${f}x${i}`,
        content: `Hello {formtext: name=name}, this is reply ${i} for team ${f}. `.repeat(4),
        rich: false,
        created: now,
        updated: now,
        history: [],
        comments: [],
      });
  }
  return lib;
}

app.whenReady().then(async () => {
  const lib = bigLibrary(Number(process.env.FOLDERS || 50), Number(process.env.EACH || 100));
  const win = new BrowserWindow({ width: 1280, height: 800, show: false, webPreferences: { partition: 'perf-' + Date.now() } });
  await win.loadURL(fileUrl(join(UI, 'popup.css')));
  await win.webContents.executeJavaScript(`localStorage.setItem('arc-snippets-library', ${JSON.stringify(JSON.stringify(lib))}); 1`);
  const s = lib.snippets[lib.snippets.length - 1];
  const dbg = win.webContents.debugger;
  if (process.env.PROFILE) {
    dbg.attach('1.3');
    await dbg.sendCommand('Profiler.enable');
    await dbg.sendCommand('Profiler.start');
  }
  const t0 = Date.now();
  await win.loadURL(fileUrl(join(UI, 'dashboard.html')) + `#/snippets/${s.folderId}/${s.id}`);
  await win.webContents.executeJavaScript(
    `new Promise((r) => { const t = () => document.querySelector('.snip-row') ? r() : setTimeout(t, 5); t(); })`,
  );
  const load = Date.now() - t0;
  if (process.env.PROFILE) {
    const { profile } = await dbg.sendCommand('Profiler.stop');
    const self = new Map();
    const dt = profile.timeDeltas;
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    profile.samples.forEach((id, i) => {
      const n = byId.get(id).callFrame;
      const k = `${n.functionName || '(anon)'} ${n.url.split('/').pop()}:${n.lineNumber}:${n.columnNumber}`;
      self.set(k, (self.get(k) || 0) + (dt[i] || 0) / 1000);
    });
    console.log(
      [...self]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15)
        .map(([k, v]) => `${Math.round(v)} ms  ${k}`)
        .join('\n'),
    );
  }
  await sleep(500);
  const out = await win.webContents.executeJavaScript(`(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    const typeIn = async (el, n) => {
      const times = [];
      for (let i = 0; i < n; i++) {
        const t = performance.now();
        el.value = el.value + 'a';
        el.dispatchEvent(new Event('input', { bubbles: true }));
        await frame();
        times.push(performance.now() - t);
      }
      times.sort((a, b) => a - b);
      return Math.round(times[Math.floor(n / 2)]) + ' ms median, ' + Math.round(times[n - 1]) + ' ms worst';
    };
    const name = document.querySelector('.editor input.input, .main input.input');
    const search = document.querySelector('.tree-head .search');
    const rows = document.querySelectorAll('.snip-row').length;
    const longest = async (fn, wait) => {
      const seen = [];
      const ob = new PerformanceObserver((l) => l.getEntries().forEach((e) => seen.push(e.duration)));
      ob.observe({ type: 'longtask' });
      await fn();
      await new Promise((r) => setTimeout(r, wait));
      ob.disconnect();
      return seen.length ? Math.round(Math.max(...seen)) + ' ms longest pause (' + seen.length + ')' : 'no pause over 50 ms';
    };
    const edit = await typeIn(name, 15);
    const save = await longest(async () => { name.value += 'b'; name.dispatchEvent(new Event('input', { bubbles: true })); }, 1500);
    const find = await typeIn(search, 4);
    const clear = await longest(async () => { search.value = ''; search.dispatchEvent(new Event('input', { bubbles: true })); }, 300);
    return { rows, edit, save, find, clear };
  })()`);
  console.log(JSON.stringify({ snippets: lib.snippets.length, loadMs: load, ...out }));
  app.exit(0);
});
