// Loads the built extension into a throwaway browser profile (Google Chrome or Microsoft Edge) and types
// shortcuts into a local test page.
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { demoLibrary } from './demo-library.mjs';
import { findBrowser, launchBrowser, sleep } from './browser.mjs';

/** name: 'Chrome' or 'Edge'. */
export async function extensionCheck(root, name) {
  const results = [];
  const check = (what, ok, detail = '') => results.push({ name: `extension in ${name}: ${what}`, ok: !!ok, detail });
  const program = findBrowser(name);
  if (!program) return [{ name: `browser extension in ${name}`, ok: true, skipped: true, detail: `${name} is not installed here` }];

  const work = mkdtempSync(join(tmpdir(), 'arc-extension-check-'));
  cpSync(join(root, 'build', 'extension'), join(work, 'ext'), { recursive: true });
  const server = createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end('<!doctype html><textarea id="t"></textarea><div id="ce" contenteditable="true"></div>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const site = `http://127.0.0.1:${server.address().port}/`;
  const browser = launchBrowser(program, work);
  const { open } = browser;

  try {
    const ext = await browser.loadExtension(join(work, 'ext'));
    const dash = await browser.openExtensionPage(ext, 'dashboard.html#/settings/ai');
    const fresh = await dash.ev(
      `chrome.storage.local.get('library').then((r) => r.library && { snippets: r.library.snippets.length, packs: Object.values(r.library.settings.packs).some(Boolean) })`,
    );
    check(
      'a fresh install has no snippets and every pack off',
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
    const hostsText = await dash.ev(`document.body.innerText.includes('Web addresses snippets can use')`);
    check('has no AI drafting', aiMsg === 'none' && !aiText && hostsText, `message ${aiMsg}, tabs ${tabs}`);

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
    check('plain text snippet expands', (await value('#t')) === 'Thank you for getting in touch.', await value('#t'));
    const backspace = () =>
      page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await backspace();
    await sleep(600);
    check('Backspace straight after a snippet puts the shortcut back', (await value('#t')) === '/ty', await value('#t'));
    await clear();
    await type('#t', 'Hi /ty');
    await type('#t', 'x');
    await backspace();
    await sleep(600);
    check(
      'Backspace after typing more only deletes one character',
      (await value('#t')) === 'Hi Thank you for getting in touch.',
      await value('#t'),
    );
    await clear();
    // rich text boxes, as in web apps such as ticketing systems
    await type('#ce', '/ty');
    await backspace();
    await sleep(600);
    const ce = await page.ev(`document.querySelector('#ce').textContent`);
    check('Backspace undo works in a rich text box too', ce === '/ty', ce);
    await clear();
    await type('#t', '/dt');
    check('working-day date expands', /^Due \d{1,2} [A-Z][a-z]+ \d{4}$/.test(await value('#t')), await value('#t'));
    await clear();
    await type('#ce', '/rb');
    check('rich text keeps its formatting', /<b>Bold<\/b> text/.test(await value('#ce')), await value('#ce'));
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
    check('form opens and fits a one-field form', box && box.height < 260, box ? `${box.height}px tall` : 'no form');
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await sleep(500);

    await page.ev(
      `(() => { const t = document.querySelector('#t'); t.value = '/ty'; t.focus(); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', bubbles: true })); t.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'y', inputType: 'insertText' })); return 1; })()`,
    );
    await sleep(1200);
    check('keystrokes faked by a web page are ignored', (await value('#t')) === '/ty', await value('#t'));

    // A folder limited to some apps and websites: not here while it lists only Outlook, here once it lists this site
    const limit = (list) =>
      dash.ev(
        `chrome.storage.local.get('library').then(({ library }) => { library.folders[0].onlyIn = ${JSON.stringify(list)}; library.updatedAt = Date.now(); return chrome.storage.local.set({ library }); }).then(() => 1)`,
      );
    await limit(['Outlook']);
    await sleep(500);
    await clear();
    await type('#t', '/ty');
    const notHere = await value('#t');
    await limit(['Outlook', '127.0.0.1']);
    await sleep(500);
    await clear();
    await type('#t', '/ty');
    const here = await value('#t');
    await limit([]);
    await sleep(300);
    check(
      'a folder limited to some apps and websites only fires there',
      notHere === '/ty' && here === 'Thank you for getting in touch.',
      `${notHere} / ${here}`,
    );

    // Selected text on a page becomes a snippet, keeping its line breaks (Edge's right-click menu and search)
    await page.ev(
      `(() => { const c = document.querySelector('#ce'); c.innerHTML = 'Kind regards,<br>Sam Patel'; const r = document.createRange(); r.selectNodeContents(c); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return 1; })()`,
    );
    const picked = await dash.ev(
      `new Promise((r) => chrome.tabs.query({}, (tabs) => { const t = tabs.find((x) => /^https?:/.test(x.url || '')); chrome.tabs.sendMessage(t.id, { type: 'get-selection' }, (res) => { void chrome.runtime.lastError; r(res); }); }))`,
    );
    const msg = JSON.stringify({ type: 'save-selection', ...(picked || {}) });
    await dash.ev(`new Promise((r) => chrome.runtime.sendMessage(${msg}, () => r(1)))`);
    await sleep(500);
    const made = await dash.ev(
      `chrome.storage.local.get('library').then(({ library }) => library.snippets.find((x) => x.name === 'Kind regards,')?.content || '')`,
    );
    check('selected text becomes a snippet, line breaks kept', made === 'Kind regards,\nSam Patel', JSON.stringify(made));
  } catch (e) {
    results.push({ name: `browser extension in ${name}`, ok: false, detail: e.message });
  } finally {
    browser.close();
    server.close();
    await sleep(500);
    rmSync(work, { recursive: true, force: true });
  }
  return results;
}
