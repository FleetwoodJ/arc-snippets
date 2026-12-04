// Loads the built extension into a throwaway Google Chrome profile and types shortcuts into a local test page.
// Chrome no longer accepts --load-extension, so the extension is loaded over the DevTools pipe.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { demoLibrary } from './demo-library.mjs';

const CHROME = {
  darwin: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  win32: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  linux: '/usr/bin/google-chrome',
}[process.platform];

export async function chromeCheck(root) {
  const results = [];
  const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });
  if (!CHROME || !existsSync(CHROME))
    return [{ name: 'browser extension in Chrome', ok: true, skipped: true, detail: 'Google Chrome is not installed here' }];

  const work = mkdtempSync(join(tmpdir(), 'arc-chrome-check-'));
  cpSync(join(root, 'build', 'extension'), join(work, 'ext'), { recursive: true });
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end('<!doctype html><textarea id="t"></textarea><div id="ce" contenteditable="true"></div>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = `http://127.0.0.1:${server.address().port}/`;

  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      `--user-data-dir=${join(work, 'profile')}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-pipe',
      '--enable-unsafe-extension-debugging',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] },
  );
  const toChrome = chrome.stdio[3],
    fromChrome = chrome.stdio[4];
  let n = 0,
    buf = '';
  const waiting = new Map();
  fromChrome.on('data', (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\0')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (m.id && waiting.has(m.id)) {
        waiting.get(m.id)(m);
        waiting.delete(m.id);
      }
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve) => {
      const id = ++n;
      waiting.set(id, resolve);
      toChrome.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
    });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const open = async (url) => {
    const {
      result: { targetId },
    } = await send('Target.createTarget', { url });
    const {
      result: { sessionId },
    } = await send('Target.attachToTarget', { targetId, flatten: true });
    const ev = async (expression) =>
      (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId)).result?.result?.value;
    return { ev, send: (m, p) => send(m, p, sessionId) };
  };

  try {
    const loaded = await send('Extensions.loadUnpacked', { path: join(work, 'ext') });
    if (!loaded.result) throw new Error('Chrome would not load the extension: ' + JSON.stringify(loaded.error));
    const ext = loaded.result.id;
    await sleep(1200);
    const dash = await open(`chrome-extension://${ext}/dashboard.html#/settings/ai`);
    await sleep(1500);
    const fresh = await dash.ev(
      `chrome.storage.local.get('library').then((r) => r.library && { snippets: r.library.snippets.length, packs: Object.values(r.library.settings.packs).some(Boolean) })`,
    );
    check(
      'extension: a fresh install has no snippets and every pack off',
      fresh && fresh.snippets === 0 && fresh.packs === false,
      JSON.stringify(fresh),
    );
    const tabs = await dash.ev(
      `[...document.querySelectorAll('.subtabs a, .tabs a, [role=tab]')].map((a) => a.textContent.trim()).join('|')`,
    );
    const aiMsg = await dash.ev(
      `new Promise((r) => chrome.runtime.sendMessage({ type: 'ai', system: '', prompt: 'x' }, (res) => { void chrome.runtime.lastError; r(res === undefined ? 'none' : 'answered'); }))`,
    );
    const aiText = await dash.ev(`document.body.innerText.includes('Anthropic')`);
    check(
      'extension: has no AI drafting',
      aiMsg === 'none' && !aiText && /Web addresses/.test(tabs || ''),
      `message ${aiMsg}, tabs ${tabs}`,
    );

    await dash.ev(`chrome.storage.local.set({ library: ${JSON.stringify(demoLibrary())} }).then(() => 1)`);
    await sleep(800);
    const page = await open(site);
    await sleep(1500);
    const type = async (sel, text) => {
      await page.ev(`document.querySelector('${sel}').focus(); 1`);
      for (const ch of text) {
        await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, unmodifiedText: ch });
        await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
        await sleep(40);
      }
      await sleep(1200);
    };
    const value = (sel) =>
      page.ev(`(() => { const e = document.querySelector('${sel}'); return 'value' in e ? e.value : e.innerHTML; })()`);
    const clear = () => page.ev(`document.querySelector('#t').value = ''; document.querySelector('#ce').innerHTML = ''; 1`);

    await type('#t', '/ty');
    check('extension: plain text snippet expands', (await value('#t')) === 'Thank you for getting in touch.', await value('#t'));
    await clear();
    await type('#t', '/dt');
    check('extension: working-day date expands', /^Due \d{1,2} [A-Z][a-z]+ \d{4}$/.test(await value('#t')), await value('#t'));
    await clear();
    await type('#ce', '/rb');
    check('extension: rich text keeps its formatting', /<b>Bold<\/b> text/.test(await value('#ce')), await value('#ce'));
    await clear();
    await type('#t', '/one');
    // the form lives in a closed shadow root, which DevTools can still see into
    const {
      result: { root: doc },
    } = await page.send('DOM.getDocument', { depth: -1, pierce: true });
    const find = (node) => {
      if (node.attributes)
        for (let i = 0; i < node.attributes.length; i += 2)
          if (node.attributes[i] === 'class' && node.attributes[i + 1].split(' ').includes('ab-panel')) return node;
      for (const c of [...(node.children || []), ...(node.shadowRoots || [])]) {
        const f = find(c);
        if (f) return f;
      }
      return null;
    };
    const panel = find(doc);
    const box = panel && (await page.send('DOM.getBoxModel', { nodeId: panel.nodeId })).result?.model;
    check('extension: form opens and fits a one-field form', box && box.height < 260, box ? `${box.height}px tall` : 'no form');
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(500);

    await page.ev(
      `(() => { const t = document.querySelector('#t'); t.value = '/ty'; t.focus(); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', bubbles: true })); t.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'y', inputType: 'insertText' })); return 1; })()`,
    );
    await sleep(1200);
    check('extension: keystrokes faked by a web page are ignored', (await value('#t')) === '/ty', await value('#t'));
  } catch (e) {
    check('browser extension in Chrome', false, e.message);
  } finally {
    chrome.kill();
    server.close();
    await sleep(500);
    rmSync(work, { recursive: true, force: true });
  }
  return results;
}
