import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderSnippet, buildInsertion, newState, clickButton, canInsert, undoLength } from '../render.js';
import { parseTemplate } from '../template.js';
import { formatDate, shiftDate, parseDate } from '../timefmt.js';
import { formatNumber } from '../numfmt.js';
import { buildIndex, matchShortcut, findConflicts, suggestShortcuts, shortcutFree, folderAllowedHere, searchSnippets } from '../matcher.js';
import { emptyLibrary, mergeLibraries, exportFolders, importFolders, saveSnippet, unusedSnippets } from '../library.js';

const NOW = new Date(2026, 11, 3, 14, 5, 9); // Thu 3 Dec 2026 14:05:09
const env = {
  now: () => new Date(NOW),
  locale: 'en-GB',
  clipboard: 'Order #12345 for Jane',
  user: { name: 'Sam Patel', email: 'sam@example.com', props: { team: 'Service desk' } },
};

function out(content, opts = {}) {
  const r = renderSnippet(
    { id: 's1', content, shortcut: '/t', rich: !!opts.rich },
    { env, state: opts.state, library: opts.library, trigger: opts.trigger },
  );
  const steps = buildInsertion(r);
  return {
    text: steps
      .filter((s) => s.type === 'insert')
      .map((s) => s.text)
      .join(''),
    r,
    steps,
  };
}

test('plain text and escapes', () => {
  assert.equal(out('Hello world').text, 'Hello world');
  assert.equal(out('Braces \\{like this\\}').text, 'Braces {like this}');
  assert.equal(out('Not a command {hello there} and {json: 1}').text, 'Not a command {hello there} and {json: 1}');
});

test('formulas and assignment', () => {
  assert.equal(out('{=1+2*3}').text, '7');
  assert.equal(out('{x=10}{y=20; trim=yes} {=x+y}').text, '30');
  assert.equal(out('{=73 / 51; format=$,.2f}').text, '£1.43');
  assert.equal(out('{="abc" & "xyz" & 1}').text, 'abcxyz1');
  assert.equal(out('{=2 = "2"}').text, 'yes');
  assert.equal(out('{=upper("hi") if 3 > 2 else "no"}').text, 'HI');
  assert.equal(out('{=sqrt(49)}').text, '7');
  assert.equal(out('{=round(2.456, 2)}').text, '2.46');
  assert.equal(out('{=join(["Red","Green","Blue"], "ARC_AND")}').text, 'Red, Green, and Blue');
  assert.equal(out('{=[x^2 for x in [1,2,3] if x > 1]}').text, '4, 9');
  assert.equal(out('{l=["a": 1, "b": 2]}{=l.b + l["a"]}').text, '3');
  assert.equal(out('{sq=(x) -> x^2}{=sq(3)}').text, '9');
  assert.equal(out('{=(x -> x * 2)(4)}').text, '8');
  assert.equal(out('{=map([1,2], (v, i) -> v * i)}').text, '1, 4');
  assert.equal(out('{=reduce([1,2,3], 0, (a, v) -> a + v)}').text, '6');
  assert.equal(out('{=catch(1/0, "oops")}').text, 'oops');
  assert.equal(out('{`Base Price`=5}{=`base price` * 2}').text, '10');
  assert.equal(out('{=extractregex("Order #12345", "#(\\\\d+)")}').text, '12345');
  assert.equal(out('{=proper("hello wORLD")}').text, 'Hello World');
  assert.equal(out('{=substring("abcdef", 2, 3)}').text, 'bcd');
  assert.equal(out('{=datetimeadd("2020-01-23", 9, "D")}').text, '2020-02-01');
  assert.equal(out('{=datetimeparse("Jan 23, 2020", "MMM D, YYYY")}').text, '2020-01-23');
  assert.equal(out('{=datetimediff("2020-01-01", "2020-03-01", "M")}').text, '2');
  assert.equal(out('{=count(fromjson("[1,2,3]"))}').text, '3');
  assert.equal(out('{=fromjson("{\\"a\\": {\\"b\\": 5}}").a.b}').text, '5');
  assert.equal(out('{=sort([3,1,2], (a, b) -> a - b)}').text, '1, 2, 3');
  assert.equal(out('{=seq(1, 5, 2)}').text, '1, 3, 5');
  assert.equal(out('{=base(123, 16)}').text, '7b');
});

test('time command', () => {
  assert.equal(out('{time: YYYY-MM-DD}').text, '2026-12-03');
  assert.equal(out('{time: dddd D MMMM YYYY}').text, 'Thursday 3 December 2026');
  assert.equal(out('{time: Do MMM; shift=+10D}').text, '13th Dec');
  assert.equal(out('{time: YYYY-MM-DD; shift=>MON}').text, '2026-12-07');
  assert.equal(out('{time: YYYY-MM-DD; shift=<M}').text, '2026-12-01');
  assert.equal(out('{time: YYYY-MM-DD; shift=+2D(skip=SAT, SUN)}').text, '2026-12-07');
  assert.equal(out('{time: dddd MMM D, YYYY; at=2000-01-01; shift=+3Y}').text, 'Wednesday Jan 1, 2003');
  assert.equal(out('{time: ll; at=2000.01.01; pattern=YYYY.MM.DD}').text, '1 Jan 2000');
  assert.equal(out('{time: HH:mm [at] h a}').text, '14:05 at 2 pm');
  assert.equal(out('{time: MMMM; locale=fr}').text, 'décembre');
});

test('form fields and state', () => {
  const state = newState();
  let r = out('Hi {formtext: name=first; default=John}, {formmenu: Red; Blue; name=colour}!', { state });
  assert.equal(r.text, 'Hi John, Red!');
  assert.equal(r.r.fields.length, 2);
  state.values.set('first', 'Ada');
  state.values.set('colour', 'Blue');
  r = out('Hi {formtext: name=first; default=John}, {formmenu: Red; Blue; name=colour}! {=upper(first)}', { state });
  assert.equal(r.text, 'Hi Ada, Blue! ADA');
});

test('formula can use a field defined later', () => {
  assert.equal(out('Total {=qty * 2} for {formtext: name=qty; default=4}').text, 'Total 8 for 4');
});

test('multiple menu, formatter, itemformatter', () => {
  const t =
    '{formmenu: Item A; Item B; multiple=yes; default=Item A; itemformatter=item -> upper(item); formatter=items -> join(items, "; ") if count(items) > 0 else "None"}';
  assert.equal(out(t).text, 'ITEM A');
  const state = newState();
  state.values.set('#' + parseTemplate(t)[0].id, []);
  // ids differ between parses only when content differs, so use the rendered field id
  const r1 = out(t, { state: newState() });
  const st = newState();
  st.values.set(r1.r.fields[0].id, ['Item A', 'Item B']);
  assert.equal(out(t, { state: st }).text, 'ITEM A; ITEM B');
  assert.equal(out('{formmenu: Item A; Item B; itemformatter=(item, index) -> index & ". " & item}').text, '1. Item A');
});

test('if / elseif / else', () => {
  const t = '{x=5}{y=3}{if: x > y}greater{elseif: x < y}less{else}equal{endif}';
  assert.equal(out(t).text, 'greater');
  assert.equal(out('{if: no}a{else}b{endif}').text, 'b');
  assert.equal(out('A\n{if: yes; trim=yes}\nB\n{endif: trim=yes}\nC').text, 'ABC');
});

test('toggle with and without closing tag', () => {
  assert.equal(out('{formtoggle: name=extra; default=yes}More text{endformtoggle} end').text, 'More text end');
  assert.equal(out('{formtoggle: name=extra; default=no}More text{endformtoggle}end').text, 'end');
  assert.equal(out('Married: {formtoggle: name=m; default=yes; formatter=(v) -> "Yes" if v else "No"}').text, 'Married: Yes');
});

test('repeat', () => {
  assert.equal(out('{repeat: 3}x{endrepeat}').text, 'xxx');
  assert.equal(out('{repeat: for c in ["a", "b"]}[{=c}]{endrepeat}').text, '[a][b]');
  assert.equal(out('{repeat: for (c, i) in ["a", "b"]}{=i}{=c} {endrepeat}').text, '1a 2b ');
  const r = out('{repeat: 2}{formtext: name=item; default=x}{endrepeat}');
  assert.equal(r.r.fields.length, 2);
  assert.notEqual(r.r.fields[0].id, r.r.fields[1].id);
});

test('notes, cursor, clipboard, user, snippet', () => {
  assert.equal(out('a{note}hidden{endnote}b').text, 'ab');
  assert.equal(out('a{note: insert=yes}shown{endnote}b').text, 'ashownb');
  const c = out('Hello {cursor}world');
  assert.equal(c.steps[0].cursorBack, 5);
  assert.equal(out('{clipboard}').text, 'Order #12345 for Jane');
  assert.equal(out('{=extractregex({clipboard}, "#(\\\\d+)")}').text, '12345');
  assert.equal(out('{user: name} / {user: team}').text, 'Sam Patel / Service desk');
  assert.equal(out('{snippet: trigger}', { trigger: '/T' }).text, '/T');
  assert.equal(
    out('{if: {snippet: trigger} = upper({snippet: trigger}); trim=yes} LOUD {else: trim=yes} quiet {endif: trim=yes}', { trigger: '/T' })
      .text,
    'LOUD',
  );
});

test('import', () => {
  const library = { snippets: [{ id: 'a', shortcut: '/sig', content: 'Regards, {formtext: name=who; default=Sam}' }] };
  assert.equal(out('Thanks.\n{import: /sig}', { library }).text, 'Thanks.\nRegards, Sam');
  assert.equal(out('{import: /none}', { library }).r.errors.length, 1);
});

test('autopilot actions split insertion', () => {
  const r = out('Subject{key: tab}Body{wait: delay=2s}{click: selector=#send}');
  const kinds = r.steps.map((s) => s.type);
  assert.deepEqual(kinds, ['insert', 'key', 'insert', 'wait', 'click']);
  assert.equal(r.steps[1].combo, 'tab');
  assert.equal(r.steps[3].ms, 2000);
});

test('error command and validation', () => {
  const r = out('{formtext: name=first}{if: first = ""}{error: Enter a name; block=yes}{endif}');
  assert.equal(canInsert(r.r), false);
  const s = newState();
  s.values.set('first', 'Ann');
  assert.equal(canInsert(out('{formtext: name=first}{if: first = ""}{error: Enter a name; block=yes}{endif}', { state: s }).r), true);
  const v = out('{formtext: name=e; default=bad; validate=["email"]}');
  assert.equal(canInsert(v.r), false);
});

test('run and button', () => {
  const snippet = { id: 'b', content: '{run: count = 5}Count: {formtext: name=count}{button: count = count + 1; label=Add}' };
  const state = newState();
  let r = renderSnippet(snippet, { env, state });
  assert.equal(buildInsertion(r)[0].text, 'Count: 5');
  const btn = r.segments.find((s) => s.t === 'button');
  clickButton(snippet, { env, state }, btn.id);
  r = renderSnippet(snippet, { env, state });
  assert.equal(buildInsertion(r)[0].text, 'Count: 6');
});

test('code blocks with for, if and try', () => {
  const snippet = {
    id: 'c',
    content:
      '{run: total = 0\nfor x in [1, 2, 3]\n  if x > 1\n    total = total + x\n  endif\nendfor\ntry\n  error("bad")\ncatcherror\n  msg = "caught"\nendtry}{=total} {=msg}',
  };
  const r = renderSnippet(snippet, { env, state: newState() });
  assert.equal(buildInsertion(r)[0].text, '5 caught');
});

test('rich snippets keep HTML and decode entities in commands', () => {
  const r = out('<b>Hi</b> {=1 &lt; 2}<br>{formtext: default=A &amp; B}', { rich: true });
  assert.equal(r.steps[0].html, '<b>Hi</b> yes<br>A &amp; B');
  assert.equal(r.steps[0].text, 'Hi yes\nA & B');
});

test('links and images', () => {
  const r = out('{link: https://example.com/a?b=1}Docs{endlink}', { rich: true });
  assert.equal(r.steps[0].html, '<a href="https://example.com/a?b=1" target="_blank">Docs</a>');
});

test('formdate', () => {
  const r = out('{formdate: DD/MM/YYYY; name=d}');
  assert.equal(r.text, '03/12/2026');
  assert.equal(r.r.fields[0].mode, 'date');
  const s = newState();
  s.values.set('d', '2027-01-05');
  assert.equal(out('{formdate: DD/MM/YYYY; name=d} {=d}', { state: s }).text, '05/01/2027 05/01/2027');
  const t = out('{formdate: HH:mm; default={time: HH:mm}}');
  assert.equal(t.r.fields[0].mode, 'time');
  const def = out('{formdate: D MMMM; default={time: YYYY-MM-DD; shift=+7D}}');
  assert.equal(def.text, '10 December');
});

test('command packs', () => {
  const r = out('{random-number: min=5; max=5} {random-item: a} {lorem: words=2}');
  assert.equal(r.text, '5 a Lorem ipsum.');
  const off = renderSnippet({ content: '{uuid}' }, { env: { ...env, packs: { randomize: false } } });
  assert.equal(off.errors.length, 1);
});

test('number formatting', () => {
  assert.equal(formatNumber(1245.67, '$,.0f', 'en-US'), '$1,246');
  assert.equal(formatNumber(0.934, '.3r'), '0.934');
  assert.equal(formatNumber(1245.67, '.3r'), '1250');
  assert.equal(formatNumber(1245.67, 's'), '1.24567k');
  assert.equal(formatNumber(0.25, '.0%'), '25%');
  assert.equal(formatNumber(-3.5, '+.1f'), '-3.5');
  assert.equal(formatNumber(42, '05d'), '00042');
});

test('date helpers', () => {
  assert.equal(formatDate(new Date(2026, 0, 2), 'Do [of] MMMM, YYYY'), '2nd of January, 2026');
  assert.equal(formatDate(shiftDate(new Date(2026, 0, 31), '+1M'), 'YYYY-MM-DD'), '2026-02-28');
  assert.equal(formatDate(parseDate('3 March 2026'), 'YYYY-MM-DD'), '2026-03-03');
  assert.equal(formatDate(parseDate('05/04/2026'), 'YYYY-MM-DD'), '2026-04-05');
});

test('shortcut matching', () => {
  const lib = {
    folders: [
      { id: 'a', trigger: 'start' },
      { id: 'b', trigger: 'both' },
      { id: 'c', trigger: 'anywhere' },
    ],
    snippets: [
      { id: '1', folderId: 'a', shortcut: '/ty' },
      { id: '2', folderId: 'a', shortcut: '/tyx' },
      { id: '3', folderId: 'b', shortcut: 'brb' },
      { id: '4', folderId: 'c', shortcut: '\\e' },
      { id: '5', folderId: 'a', shortcut: 'addr' },
    ],
  };
  const idx = buildIndex(lib);
  assert.equal(matchShortcut(idx, 'hello /ty').snippet.id, '1');
  assert.equal(matchShortcut(idx, 'hello /TY').trigger, '/TY');
  assert.equal(matchShortcut(idx, 'x /tyx').snippet.id, '2');
  assert.equal(matchShortcut(idx, 'ok brb'), null);
  const m = matchShortcut(idx, 'ok brb ');
  assert.equal(m.snippet.id, '3');
  assert.equal(m.deleteCount, 4);
  assert.equal(matchShortcut(idx, 'caf\\e').snippet.id, '4');
  assert.equal(matchShortcut(idx, 'myaddr'), null);
  assert.equal(matchShortcut(idx, 'my addr').snippet.id, '5');
  assert.equal(findConflicts(lib).get('1').length, 1);
});

test('library save, history, export, import, merge', () => {
  const lib = emptyLibrary();
  saveSnippet(lib, { id: 's_1', folderId: lib.folders[0].id, name: 'Hi', shortcut: '/hi', content: 'Hello' });
  saveSnippet(lib, { ...lib.snippets[0], content: 'Changed' });
  assert.equal(lib.snippets[0].history.length, 1);
  const data = exportFolders(lib, [lib.folders[0].id]);
  const other = emptyLibrary();
  importFolders(other, JSON.parse(JSON.stringify(data)));
  assert.equal(other.folders.length, 2);
  assert.equal(other.snippets.length, 1);
  const merged = mergeLibraries(lib, other);
  assert.ok(merged.snippets.length >= lib.snippets.length);
});

test('a fresh install has no snippets and every command pack off', () => {
  const lib = emptyLibrary();
  assert.equal(lib.snippets.length, 0);
  assert.equal(lib.folders.length, 1);
  assert.ok(Object.values(lib.settings.packs).every((on) => on === false));
  const r = renderSnippet({ id: 'x', content: '{uuid}' }, { env: { ...env, packs: lib.settings.packs }, library: lib });
  assert.ok(r.errors.length > 0, 'pack commands do not run while their pack is off');
});

test('formulas work without any pack', () => {
  const lib = emptyLibrary();
  const vat = {
    id: 'v',
    content: 'Net: {formtext: name=net; default=100}\nVAT: {=net * 20 / 100; format=$,.2f}\nTotal: {=net * 1.2; format=$,.2f}',
  };
  const text = buildInsertion(renderSnippet(vat, { env, library: lib }))[0].text;
  assert.match(text, /VAT: £20\.00/);
  assert.match(text, /Total: £120\.00/);
});

test('import reads folders of text and html snippets', () => {
  const lib = emptyLibrary();
  const file = {
    version: 7,
    folders: [
      {
        name: 'Team',
        snippets: [
          { name: 'Plain', shortcut: '/p', type: 'text', text: 'Hello {cursor}', html: '<p>ignored</p>' },
          { name: 'Rich', shortcut: '/r', type: 'html', text: 'Bold', html: '<p style="x" data-mce-style="x"><b>Bold</b></p>' },
        ],
      },
    ],
  };
  const ids = importFolders(lib, file, { cleanHtml: (h) => h.replace(/ data-mce-style="[^"]*"/g, '') });
  assert.equal(ids.length, 1);
  const [plain, rich] = lib.snippets;
  assert.deepEqual([plain.content, plain.rich], ['Hello {cursor}', false]);
  assert.deepEqual([rich.content, rich.rich], ['<p style="x"><b>Bold</b></p>', true]);
  assert.throws(() => importFolders(lib, { nothing: true }), /no snippets/);
});

test('B shifts by working days', () => {
  const fri = new Date(2026, 11, 4); // Friday 4 December 2026
  assert.equal(shiftDate(fri, '+1B').getDate(), 7);
  assert.equal(shiftDate(fri, '+3B').getDate(), 9);
  assert.equal(shiftDate(new Date(2026, 11, 7), '-1B').getDate(), 4);
});

test('Backspace undo: only insertions that editors count one character at a time can be taken back', () => {
  const plain = [{ type: 'insert', text: 'Thank you.\nSam', html: null, cursorBack: 0, hasCursor: false }];
  assert.equal(undoLength(plain), 14);
  const withSpace = [...plain, { type: 'insert', text: ' ', html: null, cursorBack: 0, hasCursor: false }];
  assert.equal(undoLength(withSpace), 15, 'the space that triggered it is counted too');
  assert.equal(undoLength([{ ...plain[0], hasCursor: true, cursorBack: 3 }]), 0, 'the caret was moved inside it');
  assert.equal(undoLength([...plain, { type: 'key', combo: 'tab' }]), 0, 'keys were pressed');
  assert.equal(undoLength([{ ...plain[0], html: '<b>Thank</b> you' }]), 14, 'bold and italic are fine');
  assert.equal(undoLength([{ ...plain[0], html: '<p>Thank you</p><p>Sam</p>' }]), 0, 'paragraphs are not');
  assert.equal(undoLength([{ ...plain[0], html: '<ul><li>a</li></ul>' }]), 0, 'lists are not');
  assert.equal(undoLength([{ ...plain[0], html: 'x<img src="a.png">' }]), 0, 'pictures are not');
});

test('shortcut suggestions come from the name, use the usual prefix and never clash', () => {
  const lib = emptyLibrary();
  const f = lib.folders[0].id;
  saveSnippet(lib, { id: 'a', folderId: f, name: 'Thanks', shortcut: ';tu', content: 'x' });
  saveSnippet(lib, { id: 'b', folderId: f, name: 'Other', shortcut: ';tick', content: 'x' });
  const me = { id: 'new', folderId: f, name: 'Ticket update', shortcut: '' };
  const got = suggestShortcuts(lib, me);
  assert.ok(got.length >= 2 && got.length <= 3, JSON.stringify(got));
  for (const c of got) {
    assert.ok(c.startsWith(';'), `${c} uses the prefix the other shortcuts use`);
    assert.ok(shortcutFree(lib, me, c), `${c} does not clash`);
  }
  assert.ok(!got.includes(';tu') && !got.includes(';tick'));
  assert.deepEqual(suggestShortcuts(lib, { ...me, name: '' }), []);
  assert.equal(suggestShortcuts(emptyLibrary(), { id: 'x', name: 'Due date' })[0], '/dd');
});

test('a folder limited to some apps and websites only fires there', () => {
  const out = { onlyIn: ['Outlook', 'autotask.net'] };
  const outlook = { name: 'OUTLOOK', id: 'outlook.exe' };
  const newOutlook = { name: 'olk', id: 'olk.exe' };
  const word = { name: 'WINWORD', id: 'winword.exe' };
  assert.ok(folderAllowedHere(out, { app: outlook }));
  assert.ok(folderAllowedHere(out, { app: newOutlook }), 'the new Outlook for Windows counts as Outlook');
  assert.ok(!folderAllowedHere(out, { app: word }));
  assert.ok(folderAllowedHere(out, { host: 'ww4.autotask.net', browser: true }));
  assert.ok(folderAllowedHere(out, { host: 'autotask.net', browser: true }));
  assert.ok(!folderAllowedHere(out, { host: 'notautotask.net', browser: true }));
  assert.ok(!folderAllowedHere(out, { host: 'mail.example.com', browser: true }));
  assert.ok(folderAllowedHere(out, { app: { name: 'msedge' }, browser: true }), 'the desktop app cannot see the website');
  assert.ok(folderAllowedHere({}, { app: word }) && folderAllowedHere({ onlyIn: [] }, { host: 'x.org' }), 'no list: everywhere');
  assert.ok(folderAllowedHere({ onlyIn: ['Edge'] }, { host: 'x.org', browser: true }));
  assert.ok(folderAllowedHere({ onlyIn: ['https://ww4.autotask.net/Mvc/'] }, { host: 'ww4.autotask.net' }));

  const lib = emptyLibrary();
  const f1 = lib.folders[0];
  f1.onlyIn = ['autotask.net'];
  lib.folders.push({ id: 'f2', name: 'Everywhere', order: 1 });
  saveSnippet(lib, { id: 'a', folderId: f1.id, name: 'Ticket', shortcut: '/sig', content: 'Autotask signature' });
  saveSnippet(lib, { id: 'b', folderId: 'f2', name: 'Other', shortcut: '/sig', content: 'Plain signature' });
  const index = buildIndex(lib);
  const at = (host) => matchShortcut(index, 'x /sig', (e) => folderAllowedHere(e.folder, { host, browser: true }))?.snippet.id;
  assert.equal(at('ww4.autotask.net'), 'a');
  assert.equal(at('example.com'), 'b', 'another snippet with the same shortcut fires elsewhere');
});

test('search shows pinned snippets, then the five used most recently, before anything is typed', () => {
  const lib = emptyLibrary();
  const f = lib.folders[0].id;
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    saveSnippet(lib, { id, folderId: f, name: 'Snippet ' + id, shortcut: '/' + id, content: id });
  lib.snippets.find((s) => s.id === 'h').pinned = true;
  lib.lastUsed = { a: 100, b: 700, c: 300, d: 500, e: 200, f: 600, g: 50 };
  const r = searchSnippets(lib, '');
  assert.deepEqual(
    r.slice(0, 6).map((x) => [x.snippet.id, x.group]),
    [
      ['h', 'Pinned'],
      ['b', 'Recent'],
      ['f', 'Recent'],
      ['d', 'Recent'],
      ['c', 'Recent'],
      ['e', 'Recent'],
    ],
  );
  assert.equal(r[6].group, undefined);
  assert.equal(searchSnippets(lib, 'snippet')[0].snippet.id, 'h', 'a pinned snippet is also nudged up when searching');
  assert.equal(searchSnippets(lib, '/c')[0].snippet.id, 'c', 'an exact shortcut still wins');
});

test('unused snippets: not used in 90 days, leaving out new ones and shared read-only folders', () => {
  const lib = emptyLibrary();
  const f = lib.folders[0].id;
  lib.folders.push({ id: 'ro', name: 'Team', readOnly: true });
  const day = 864e5;
  const now = 1000 * day;
  const add = (id, folderId, created, last) => {
    lib.snippets.push({ id, folderId, name: id, shortcut: '/' + id, content: id, created });
    if (last) lib.lastUsed[id] = last;
  };
  add('old-never', f, now - 400 * day);
  add('old-stale', f, now - 400 * day, now - 120 * day);
  add('old-used', f, now - 400 * day, now - 10 * day);
  add('new', f, now - 5 * day);
  add('team', 'ro', now - 400 * day);
  assert.deepEqual(
    unusedSnippets(lib, 90, now).map((x) => x.snippet.id),
    ['old-never', 'old-stale'],
  );
});

test('unused snippets leave out ones whose last use is not known', () => {
  const lib = emptyLibrary();
  const f = lib.folders[0].id;
  const day = 864e5;
  const now = 1000 * day;
  lib.snippets.push({ id: 'counted', folderId: f, name: 'a', content: 'a', created: now - 400 * day });
  lib.usage.perSnippet.counted = { count: 3, chars: 10 };
  assert.deepEqual(unusedSnippets(lib, 90, now), []);
  lib.usage.perSnippet = {};
  lib.usage.resetAt = now - 10 * day;
  assert.deepEqual(unusedSnippets(lib, 90, now), [], 'time saved was reset lately, so its history is gone');
  lib.usage.resetAt = now - 200 * day;
  assert.equal(unusedSnippets(lib, 90, now).length, 1);
});
