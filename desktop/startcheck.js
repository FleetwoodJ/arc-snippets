// Start-up check, used by the automatic Windows checks on GitHub (scripts/checks/start-check.mjs).
// Runs only when ARC_START_CHECK is set: the app starts as normal, then this tries the parts that
// differ by system, prints one line of results and quits. The clipboard is put back afterwards.
import { app, clipboard } from 'electron';
import { saveClipboard, restoreClipboard, writeSnippet } from './inserter.js';

const report = (r) => {
  console.log('ARC_START_CHECK ' + JSON.stringify(r));
  app.exit(r.every((x) => x.ok) ? 0 : 1);
};

export function runStartCheck({ showDashboard, getDashboard, hookRunning, foregroundApp }) {
  const fail = (e) => report([{ name: 'the app runs without an uncaught error', ok: false, detail: String(e?.stack || e).slice(0, 400) }]);
  process.on('uncaughtException', fail);
  process.on('unhandledRejection', fail);
  setTimeout(async () => {
    const results = [];
    const check = async (name, fn) => {
      try {
        const detail = await fn();
        results.push({ name, ok: detail === true, detail: detail === true ? '' : String(detail) });
      } catch (e) {
        results.push({ name, ok: false, detail: String(e?.message || e).slice(0, 300) });
      }
    };
    // On a Mac the listener waits for Accessibility permission, which a check run does not have.
    if (process.platform !== 'darwin') await check('the keyboard listener starts', () => hookRunning() || 'not running');
    await check('the app in front can be read', async () => {
      const fg = await foregroundApp();
      return (fg && typeof fg.name === 'string') || JSON.stringify(fg);
    });
    await check('the clipboard keeps formatting and is put back afterwards', async () => {
      const original = await saveClipboard();
      try {
        await writeSnippet('Before', '<b>Before</b>');
        const saved = await saveClipboard();
        await writeSnippet('Hello Sam', '<b>Hello</b> Sam');
        const during = await clipboard.readText();
        const html = (await clipboard.read()).some((i) => i.types.includes('text/html'));
        await restoreClipboard(saved);
        const after = await clipboard.readText();
        return (during === 'Hello Sam' && html && after === 'Before') || JSON.stringify({ during, html, after });
      } finally {
        await restoreClipboard(original);
      }
    });
    await check('the dashboard opens and draws', async () => {
      showDashboard();
      const wc = getDashboard().webContents;
      if (wc.isLoading()) await new Promise((r) => wc.once('did-finish-load', r));
      for (let i = 0; i < 40; i++) {
        const h1 = await wc.executeJavaScript(`document.querySelector('h1')?.textContent || ''`);
        if (h1) return true;
        await new Promise((r) => setTimeout(r, 250));
      }
      return 'no heading drawn';
    });
    report(results);
  }, 4000);
}
