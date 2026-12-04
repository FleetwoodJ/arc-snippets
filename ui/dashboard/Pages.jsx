import { useState, useEffect, useMemo, useRef } from 'preact/hooks';
import { H1, Modal } from './ui.jsx';
import { go } from './store.js';
import { PACKS } from '../../core/packs.js';
import { COMMANDS, COMMAND_GROUPS, FORMULA_FUNCTIONS } from '../commandDefs.js';
import { FormView } from '../components/FormView.jsx';
import { exportFolders, usageSummary, uid, normaliseLibrary, emptyLibrary, saveSnippet, unapprovedHosts, PRODUCT_NAME } from '../../core/library.js';
import { stripHtml, renderSnippet, buildInsertion, canInsert, newState } from '../../core/render.js';
import { getPlatform } from '../platform.js';
import { importFromFile } from './importer.js';
import { buildEnv } from '../env.js';

const modKey = () => (getPlatform().os === 'mac' ? 'Cmd' : 'Ctrl');
const fmtMoney = (n, currency) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency || 'GBP', maximumFractionDigits: 0 }).format(n || 0);
const fmtInt = (n) => new Intl.NumberFormat('en-GB').format(Math.round(n || 0));

/* ---------- Home: how it works ---------- */
/* ---------- Section tabs, for Settings and Help ---------- */
function Tabs({ base, tabs, current }) {
  return (
    <div class="subtabs" role="tablist" aria-label={base}>
      {tabs.map(([id, label]) => <a href={`#/${base}/${id}`} role="tab" aria-selected={current === id} class={current === id ? 'active' : ''}>{label}</a>)}
    </div>
  );
}

function GetStarted({ lib, update, toast }) {
  const p = getPlatform();
  const newSnippet = () => {
    const folder = lib.folders.find((f) => !f.readOnly) || lib.folders[0];
    const id = uid('s_');
    update((l) => saveSnippet(l, { id, folderId: folder.id, name: 'New snippet', shortcut: '', content: '', rich: false }), { immediate: true });
    go('snippets', folder.id, id);
  };
  return (
    <>
      <p class="lede">Stop retyping the same messages. Save text you use often as a snippet with a short shortcut, then type the shortcut in any app and {PRODUCT_NAME} types the text for you. Free, with no limits.</p>
      <div class="steps">
        <div class="step"><h3>Make a snippet</h3><p class="muted">Write the text once, or import snippets you already have from a JSON file.</p></div>
        <div class="step"><h3>Give it a shortcut</h3><p class="muted">Something short you would never type by accident, such as <code>/ty</code> for a thank-you note.</p></div>
        <div class="step"><h3>Type it anywhere</h3><p class="muted">Outlook, Teams, Word, your browser or ticketing system. Or press <span class="ab-kbd">{modKey()}</span> + <span class="ab-kbd">Shift</span> + <span class="ab-kbd">/</span> to search.</p></div>
      </div>
      <div class="row" style="margin-top:20px">
        <button class="ab-btn" onClick={newSnippet}>Make your first snippet</button>
        <button class="ab-btn ghost" onClick={() => importFromFile(update, toast).then((ids) => ids && go('snippets', ids[0]))}>Import from a file</button>
      </div>
      {p.kind === 'desktop' && p.desktop && <AccessibilityCard />}
      <h2>Try it here</h2>
      <p class="muted">Type a shortcut in the box below to see what happens in other apps.</p>
      <TryIt lib={lib} />
      <h2>When you are ready</h2>
      <div class="grid cols-3">
        <div class="card pale"><h3>Share with your team</h3><p class="muted">Keep a shared library on OneDrive, SharePoint or a network drive, so everyone has the same snippets.</p><div class="foot"><button class="ab-btn small ghost" onClick={() => go('sharing')}>Set up sharing</button></div></div>
        <div class="card pale"><h3>Add forms and dates</h3><p class="muted">Fill-in fields, menus and dates for the parts that change each time.</p><div class="foot"><button class="ab-btn small ghost" onClick={() => go('help', 'guide')}>Open the guide</button></div></div>
        <div class="card pale"><h3>Install everywhere</h3><p class="muted">The desktop app for Windows and macOS, and the extension for Chrome and Edge.</p><div class="foot"><button class="ab-btn small ghost" onClick={() => go('help', 'apps')}>Get the apps</button></div></div>
      </div>
      {!lib.onboarded && <div class="row" style="margin-top:24px"><button class="ab-btn ghost" onClick={() => { update((l) => { l.onboarded = true; }); go('snippets'); }}>Done, show my snippets</button></div>}
    </>
  );
}

function AccessibilityCard() {
  const [status, setStatus] = useState(null);
  const d = getPlatform().desktop;
  useEffect(() => { d.status().then(setStatus); const t = setInterval(() => d.status().then(setStatus), 3000); return () => clearInterval(t); }, []);
  if (!status) return null;
  if (status.os !== 'mac') return <p class="pill" style="margin-top:18px"><span class={'led' + (status.hookRunning ? '' : ' bad')} />{status.hookRunning ? 'Shortcuts are working in every app' : 'The keyboard listener is not running. Restart the app.'}</p>;
  return (
    <div class="card pale" style="margin-top:18px">
      <h3>macOS permission</h3>
      {status.accessibility ? <p class="pill"><span class="led" />Accessibility access is on. Shortcuts work in every app.</p> : <>
        <p>macOS needs you to allow {PRODUCT_NAME} under Privacy and Security, Accessibility, so it can see your shortcuts and type snippets.</p>
        <div class="row"><button class="ab-btn" onClick={() => d.requestAccessibility()}>Open Accessibility settings</button><span class="muted small">Switch {PRODUCT_NAME} on, then come back here.</span></div>
      </>}
    </div>
  );
}

// A built-in example, so the box works before the user has any snippets. Never saved to the library.
const DEMO = { id: 'demo', name: 'Hello', shortcut: '/hello', content: 'Hello, thanks for getting in touch. I will come back to you shortly.' };

function TryIt({ lib }) {
  const [text, setText] = useState('');
  const [form, setForm] = useState(null);
  const own = lib.snippets.filter((s) => s.shortcut && !s.disabled);
  const list = own.length ? own : [DEMO];
  const examples = list.slice(0, 3).map((s) => s.shortcut);
  const onInput = (e) => {
    const v = e.currentTarget.value;
    setText(v);
    const hit = [...list].sort((a, b) => b.shortcut.length - a.shortcut.length).find((s) => v.toLowerCase().endsWith(s.shortcut.toLowerCase()));
    if (!hit) return;
    const before = v.slice(0, v.length - hit.shortcut.length);
    const env = buildEnv(lib, getPlatform(), { clipboard: '' });
    let result = null;
    try { result = renderSnippet(hit, { state: newState(), env: { ...env, onAsync: () => {} }, library: lib, trigger: hit.shortcut }); } catch { /* the form shows the error */ }
    if (result && !result.hasForm && canInsert(result) && !unapprovedHosts(result, lib.settings).length) setText(before + insertedText(buildInsertion(result)));
    else setForm({ snippet: hit, before });
  };
  return (
    <div>
      <textarea class="input tryit" rows={3} placeholder={`Type ${examples.join(', ')} here`} value={text} onInput={onInput} />
      {form && (
        <div class="backdrop"><div class="modal" style="height:min(640px, 90vh)">
          <FormView snippet={form.snippet} library={lib} env={buildEnv(lib, getPlatform(), { clipboard: '' })} trigger={form.snippet.shortcut}
            onCancel={() => setForm(null)} onInsert={(steps) => { setText(form.before + insertedText(steps)); setForm(null); }} />
        </div></div>
      )}
    </div>
  );
}

const insertedText = (steps) => steps.filter((s) => s.type === 'insert').map((s) => s.text).join('');

function PacksSettings({ lib, update }) {
  return (
    <>
      <p class="lede">Packs add extra commands to your snippets. They are all off to start with, so snippets stay simple. Turn on only the ones you need.</p>
      <div class="grid cols-2">
        {PACKS.map((p) => {
          const on = lib.settings.packs[p.id] === true;
          return (
            <div class="card">
              <div class="row"><h3 style="flex:1">{p.name}</h3><label class={'ab-toggle' + (on ? ' on' : '')}><input type="checkbox" checked={on} onChange={(e) => { const v = e.currentTarget.checked; update((l) => { l.settings.packs = { ...l.settings.packs, [p.id]: v }; }); }} /><span class="ab-switch" aria-hidden="true" />{on ? 'On' : 'Off'}</label></div>
              <p class="muted">{p.description}</p>
              <p class="small muted"><strong>Access:</strong> {p.permissions}</p>
              {on && <table class="tbl compact"><tbody>{p.commands.map((c) => <tr><td><code>{c.syntax}</code></td><td class="muted small">{c.help}</td></tr>)}</tbody></table>}
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ---------- Analytics ---------- */
function BarChart({ series, label }) {
  const [hover, setHover] = useState(null);
  // draw at the real width, so labels are never stretched
  const box = useRef();
  const [W, setW] = useState(720);
  useEffect(() => {
    if (!box.current) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const H = 220, P = { l: 34, r: 8, t: 12, b: 26 };
  const max = Math.max(4, ...series.map((d) => d.count));
  const nice = Math.ceil(max / 4) * 4;
  const bw = (W - P.l - P.r) / series.length;
  const y = (v) => P.t + (H - P.t - P.b) * (1 - v / nice);
  const ticks = [0, nice / 2, nice];
  const barPath = (x, top, w, base) => {
    const h = base - top;
    if (h <= 0) return '';
    const r = Math.min(4, h, w / 2);
    return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${base}Z`;
  };
  return (
    <div style="position:relative" ref={box}>
      <svg class="chart" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label}>
        {ticks.map((t) => <g><line class="axis" x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke-dasharray={t ? '2 4' : ''} /><text x={P.l - 6} y={y(t) + 4} text-anchor="end">{t}</text></g>)}
        {series.map((d, i) => {
          const w = Math.max(2, Math.min(28, bw - 4)), x = P.l + i * bw + (bw - w) / 2;
          return (
            <g onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={P.l + i * bw} y={P.t} width={bw} height={H - P.t - P.b} fill="transparent" />
              <path class="bar" d={barPath(x, y(d.count), w, y(0))} style={hover === i ? 'fill:var(--ink)' : ''} />
              {((i % 7 === 0 && series.length - 1 - i >= 4) || i === series.length - 1) && <text x={x + w / 2} y={H - 8} text-anchor="middle">{new Date(d.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</text>}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div class="card" style={`position:absolute;top:0;left:${Math.min(78, (hover / series.length) * 100)}%;padding:8px 12px;pointer-events:none;box-shadow:0 8px 20px rgba(48,42,50,.15);gap:2px`}>
          <strong>{new Date(series[hover].date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
          <span class="small">{series[hover].count} inserted · {fmtInt(series[hover].chars)} characters</span>
        </div>
      )}
    </div>
  );
}

export function AnalyticsPage({ lib, update }) {
  const [days, setDays] = useState(30);
  const [asTable, setAsTable] = useState(false);
  const s = useMemo(() => usageSummary(lib, days), [lib.usage, days, lib.settings]);
  const exportCsv = () => {
    const rows = [['Date', 'Snippets inserted', 'Characters'], ...Object.entries(lib.usage.daily).sort().map(([d, v]) => [d, v.count, v.chars])];
    getPlatform().saveFile('arc-snippets-usage.csv', rows.map((r) => r.join(',')).join('\n'), 'text/csv');
  };
  return (
    <div class="page">
      <H1>Time saved</H1>
      <p class="lede">How much typing your snippets do for you. Based on {lib.settings.typingSpeed} characters a minute and {fmtMoney(lib.settings.hourlyRate, lib.settings.currency)} an hour, which you can change in Settings. All figures stay on this device.</p>
      <div class="grid cols-4">
        <div class="tile"><div class="v">{fmtInt(s.count)}</div><div class="l">Snippets inserted, all time</div></div>
        <div class="tile"><div class="v">{fmtInt(s.chars)}</div><div class="l">Characters typed for you</div></div>
        <div class="tile"><div class="v">{s.hours.toFixed(1)}</div><div class="l">Hours saved</div></div>
        <div class="tile"><div class="v">{fmtMoney(s.money, lib.settings.currency)}</div><div class="l">Value of time saved</div></div>
      </div>
      <div class="row" style="margin-top:28px"><h2 style="margin:0;flex:1">Snippets inserted per day</h2>
        {[30, 90].map((d) => <button class={'chip-btn' + (days === d ? ' on' : '')} onClick={() => setDays(d)}>Last {d} days</button>)}
        <button class="ab-btn small ghost" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show as table'}</button>
      </div>
      {asTable ? (
        <table class="tbl" style="margin-top:10px"><thead><tr><th>Date</th><th class="num">Inserted</th><th class="num">Characters</th></tr></thead>
          <tbody>{[...s.series].reverse().filter((d) => d.count).map((d) => <tr><td>{d.date}</td><td class="num">{d.count}</td><td class="num">{fmtInt(d.chars)}</td></tr>)}</tbody></table>
      ) : <BarChart series={s.series} label={`Snippets inserted per day over the last ${days} days`} />}
      <h2>Top snippets</h2>
      {s.top.length === 0 ? <p class="muted">Use a few snippets and they will show up here.</p> : (
        <table class="tbl"><thead><tr><th>Snippet</th><th>Shortcut</th><th class="num">Uses</th><th class="num">Characters</th><th class="num">Time saved</th></tr></thead>
          <tbody>
            {s.top.map((t) => <tr><td><a href={`#/snippets/${t.snippet.folderId}/${t.snippet.id}`}>{t.snippet.name}</a></td><td class="mono">{t.snippet.shortcut}</td><td class="num">{t.count}</td><td class="num">{fmtInt(t.chars)}</td><td class="num">{(t.chars / lib.settings.typingSpeed).toFixed(0)} min</td></tr>)}
            <tr class="total"><td>Total</td><td /><td class="num">{fmtInt(s.top.reduce((a, t) => a + t.count, 0))}</td><td class="num">{fmtInt(s.top.reduce((a, t) => a + t.chars, 0))}</td><td class="num">{(s.top.reduce((a, t) => a + t.chars, 0) / lib.settings.typingSpeed).toFixed(0)} min</td></tr>
          </tbody></table>
      )}
      <div class="row" style="margin-top:18px"><button class="ab-btn ghost small" onClick={exportCsv}>Export usage as CSV</button><button class="ab-btn ghost small" onClick={() => { if (confirm('Clear all usage statistics? This cannot be undone.')) update((l) => { l.usage = { daily: {}, perSnippet: {} }; }); }}>Clear statistics</button></div>
    </div>
  );
}

/* ---------- Sharing ---------- */
export function SharingPage({ lib, update, toast }) {
  const p = getPlatform();
  const [sel, setSel] = useState(() => new Set());
  const [creating, setCreating] = useState(false);
  const own = lib.folders.filter((f) => !f.subscriptionId);
  const toggle = (id) => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n); };
  const doExport = async () => {
    const ids = sel.size ? [...sel] : own.map((f) => f.id);
    await p.saveFile(`arc-snippets-${new Date().toISOString().slice(0, 10)}.arcsnippets.json`, JSON.stringify(exportFolders(lib, ids), null, 2));
    toast('Exported');
  };
  const doImport = () => importFromFile(update, toast);
  const subscribeUrl = () => {
    const url = prompt('Web address of a shared library file (.arcsnippets.json), for example a SharePoint or intranet link');
    if (!url) return;
    update((l) => { l.subscriptions.push({ id: uid('sub_'), name: 'Shared library', url, role: 'viewer', lastSync: 0 }); }, { immediate: true });
    p.syncShared && p.syncShared();
    toast('Subscribed. Snippets will appear shortly.');
  };
  const connectFile = async () => {
    const r = await p.desktop.pickSharedLibrary('open');
    if (r) { toast(`Connected to ${r.name}`); }
  };
  return (
    <div class="page">
      <H1>Sharing</H1>
      <p class="lede">Share folders with your team so everyone uses the same wording, and updates reach everyone automatically. There is no account and no server: a shared library is a file in a place your team already shares.</p>

      <section class="panel wide">
      <h3>Shared libraries</h3>
      <ul class="arrows">
        <li><strong>Owner or editor:</strong> keep the library file in a synced OneDrive or SharePoint folder, or on a network drive. Your changes are saved to it straight away.</li>
        <li><strong>Viewer:</strong> connect to the same file read only, or subscribe to a web link. Your copy updates whenever the file changes.</li>
        <li>Each person's details come from their own Profile, so <code>{'{user: name}'}</code> fills in correctly for everyone.</li>
      </ul>
      {lib.subscriptions.length === 0 && <p class="muted">You are not connected to any shared libraries yet.</p>}
      {lib.subscriptions.length > 0 && (
        <table class="tbl"><thead><tr><th>Library</th><th>Location</th><th>Your role</th><th>Last updated</th><th /></tr></thead>
          <tbody>{lib.subscriptions.map((s) => (
            <tr>
              <td>{s.name}<div class="small muted">{lib.folders.filter((f) => f.subscriptionId === s.id).map((f) => f.name).join(', ') || 'No folders yet'}</div></td>
              <td class="small mono" style="word-break:break-all">{s.path || s.url}</td>
              <td>
                <select class="select" value={s.role} disabled={!!s.url} onChange={(e) => { const role = e.currentTarget.value; update((l) => { const x = l.subscriptions.find((y) => y.id === s.id); x.role = role; l.folders.filter((f) => f.subscriptionId === s.id).forEach((f) => { f.readOnly = role === 'viewer'; }); }); }}>
                  <option value="owner">Owner</option><option value="editor">Editor</option><option value="viewer">Viewer</option>
                </select>
              </td>
              <td class="small">{s.error ? <span class="warn">{s.error}</span> : s.lastSync ? new Date(s.lastSync).toLocaleString() : 'Waiting'}</td>
              <td><button class="ab-btn small ghost" onClick={() => { if (confirm('Disconnect this library? Its folders are removed from your snippets.')) update((l) => { l.folders.filter((f) => f.subscriptionId === s.id).forEach((f) => { l.snippets = l.snippets.filter((x) => x.folderId !== f.id); }); l.folders = l.folders.filter((f) => f.subscriptionId !== s.id); l.subscriptions = l.subscriptions.filter((x) => x.id !== s.id); }, { immediate: true }); }}>Disconnect</button></td>
            </tr>
          ))}</tbody></table>
      )}
      <div class="row" style="margin-top:14px">
        {p.desktop && <button class="ab-btn" onClick={() => setCreating(true)}>Create a shared library</button>}
        {p.desktop && <button class="ab-btn ghost" onClick={connectFile}>Connect to a library file</button>}
        <button class="ab-btn ghost" onClick={subscribeUrl}>Subscribe to a web link</button>
        {p.syncShared && lib.subscriptions.length > 0 && <button class="ab-btn ghost" onClick={() => { p.syncShared(); toast('Checking for updates'); }}>Check for updates now</button>}
      </div>
      {!p.desktop && <p class="small muted" style="margin-top:8px">Creating and editing shared library files needs the desktop app. Connect the extension to the desktop app in Settings to share the same library in the browser.</p>}
      </section>

      <section class="panel wide">
      <h3>Export and import</h3>
      <p class="muted">Send folders to someone as a file, or keep a backup. Choose folders, or leave all unticked to export everything.</p>
      <div class="grid cols-3" style="margin-bottom:12px">{own.map((f) => <label class="check"><input type="checkbox" checked={sel.has(f.id)} onChange={() => toggle(f.id)} /><span>{f.name} <span class="muted small">({lib.snippets.filter((s) => s.folderId === f.id).length})</span></span></label>)}</div>
      <div class="row"><button class="ab-btn" onClick={doExport}>Export {sel.size ? `${sel.size} folder${sel.size > 1 ? 's' : ''}` : 'all folders'}</button><button class="ab-btn ghost" onClick={doImport}>Import from a file</button></div>
      </section>

      <section class="panel wide">
        <div class="panel-row">
          <div><h3>Print your shortcuts</h3><p class="muted small">A one-page cheat sheet of every shortcut, grouped by folder.</p></div>
          <button class="ab-btn ghost" onClick={() => go('print')}>Open printable list</button>
        </div>
      </section>

      {lib.notifications.length > 0 && <>
        <h2>Recent changes</h2>
        <ul class="arrows">{lib.notifications.slice(0, 30).map((n) => <li>{n.text} <span class="muted small">{new Date(n.at).toLocaleString()}</span></li>)}</ul>
        <button class="ab-btn small ghost" onClick={() => update((l) => { l.notifications = []; })}>Clear</button>
      </>}
      {creating && <CreateSharedDialog lib={lib} onClose={() => setCreating(false)} toast={toast} />}
    </div>
  );
}

function CreateSharedDialog({ lib, onClose, toast }) {
  const own = lib.folders.filter((f) => !f.subscriptionId);
  const [sel, setSel] = useState(() => new Set(own.slice(0, 1).map((f) => f.id)));
  const [name, setName] = useState('Team snippets');
  const go2 = async () => {
    const r = await getPlatform().desktop.pickSharedLibrary('create', { name, folderIds: [...sel] });
    if (r) { toast(`Shared library saved to ${r.name}`); onClose(); }
  };
  return (
    <Modal title="Create a shared library" onClose={onClose} foot={<><span class="spacer" /><button class="ab-btn ghost" onClick={onClose}>Cancel</button><button class="ab-btn" disabled={!sel.size} onClick={go2}>Choose where to save</button></>}>
      <p class="muted">Pick the folders to share, then save the library file somewhere your team can reach, such as a synced SharePoint or OneDrive folder or a network drive. You become its owner.</p>
      <label class="lbl">Library name<input class="input" value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
      <h3>Folders</h3>
      {own.map((f) => <label class="check"><input type="checkbox" checked={sel.has(f.id)} onChange={() => { const n = new Set(sel); n.has(f.id) ? n.delete(f.id) : n.add(f.id); setSel(n); }} /><span>{f.name}</span></label>)}
      <p class="small muted">Teammates then choose Connect to a library file and pick the same file. Give viewers read-only access to the folder in SharePoint or Windows if you want to stop them editing.</p>
    </Modal>
  );
}

export function PrintPage({ lib }) {
  return (
    <div class="page print-sheet">
      <div class="row no-print" style="margin-bottom:16px"><button class="ab-btn" onClick={() => window.print()}>Print</button><button class="ab-btn ghost" onClick={() => go('sharing')}>Back</button></div>
      <H1>My shortcuts</H1>
      <p class="muted">{PRODUCT_NAME} · {lib.profile.name || ''} · {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      {lib.folders.map((f) => {
        const items = lib.snippets.filter((s) => s.folderId === f.id && s.shortcut).sort((a, b) => a.shortcut.localeCompare(b.shortcut));
        if (!items.length) return null;
        return <><h2>{f.name}</h2><table class="tbl"><thead><tr><th style="width:160px">Shortcut</th><th>Snippet</th><th>Starts with</th></tr></thead><tbody>{items.map((s) => <tr><td class="mono">{s.shortcut}</td><td>{s.name}</td><td class="muted small">{(s.rich ? stripHtml(s.content) : s.content).replace(/\{[^}]*\}/g, '…').slice(0, 70)}</td></tr>)}</tbody></table></>;
      })}
    </div>
  );
}

/* ---------- Profile ---------- */
function ProfileSettings({ lib, update }) {
  const props = Object.entries(lib.profile.props || {});
  const [newKey, setNewKey] = useState('');
  const setProfile = (patch) => update((l) => { l.profile = { ...l.profile, ...patch }; });
  const setProp = (k, v) => update((l) => { l.profile = { ...l.profile, props: { ...l.profile.props, [k]: v } }; });
  return (
    <>
      <section class="panel">
        <h3>Your details</h3>
        <p class="muted small">These fill in <code>{'{user: ...}'}</code> commands, so one shared snippet signs off correctly for everyone on the team.</p>
        <div class="form-grid">
          <label class="lbl">Name, for {'{user: name}'}<input class="input" value={lib.profile.name} placeholder="Sam Patel" onInput={(e) => setProfile({ name: e.currentTarget.value })} /></label>
          <label class="lbl">Email, for {'{user: email}'}<input class="input" type="email" value={lib.profile.email} placeholder="sam.patel@example.com" onInput={(e) => setProfile({ email: e.currentTarget.value })} /></label>
        </div>
      </section>
      <section class="panel">
        <h3>Custom properties</h3>
        <p class="muted small">Anything else your snippets need, such as job title, direct line or team. Use them as <code>{'{user: job title}'}</code>.</p>
        {props.length > 0 && (
          <ul class="prop-list">
            {props.map(([k, v]) => (
              <li>
                <span class="prop-key">{k}</span>
                <input class="input" value={v} aria-label={k} onInput={(e) => setProp(k, e.currentTarget.value)} />
                <button class="ab-btn small ghost" onClick={() => update((l) => { const p2 = { ...l.profile.props }; delete p2[k]; l.profile = { ...l.profile, props: p2 }; })}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        <form class="row prop-add" onSubmit={(e) => { e.preventDefault(); if (newKey.trim()) { setProp(newKey.trim(), ''); setNewKey(''); } }}>
          <input class="input" placeholder="New property, such as job title" aria-label="New property name" value={newKey} onInput={(e) => setNewKey(e.currentTarget.value)} />
          <button class="ab-btn small ghost" type="submit" disabled={!newKey.trim()}>Add property</button>
        </form>
      </section>
    </>
  );
}

/* ---------- Settings ---------- */
// AI drafting is in the desktop app only, so elsewhere that tab is just about web addresses.
const settingsTabs = (kind) => [['general', 'General'], ['profile', 'Profile'], ['packs', 'Command packs'], ['ai', kind === 'desktop' ? 'AI and web' : 'Web addresses'], ['data', 'Your data']];

export function SettingsPage({ lib, update, route, toast }) {
  const p = getPlatform();
  const tabs = settingsTabs(p.kind);
  const tab = tabs.some(([id]) => id === route[1]) ? route[1] : 'general';
  const set = (patch) => update((l) => { l.settings = { ...l.settings, ...patch }; });
  return (
    <div class="page">
      <H1>Settings</H1>
      <Tabs base="settings" tabs={tabs} current={tab} />
      {tab === 'general' && <GeneralSettings lib={lib} set={set} toast={toast} />}
      {tab === 'profile' && <ProfileSettings lib={lib} update={update} />}
      {tab === 'packs' && <PacksSettings lib={lib} update={update} />}
      {tab === 'ai' && <><AiSettings lib={lib} set={set} toast={toast} /><AllowedHosts lib={lib} set={set} /></>}
      {tab === 'data' && <DataSettings lib={lib} update={update} toast={toast} />}
      <p class="small muted" style="margin-top:32px">{PRODUCT_NAME} {p.version} · Free, with no limits · Arc (U.K.) Systems Ltd</p>
    </div>
  );
}

function GeneralSettings({ lib, set, toast }) {
  const p = getPlatform();
  const s = lib.settings;
  return (
    <>
      <section class="panel">
        <div class="panel-row">
          <div><h3>Expand shortcuts</h3><p class="muted small">Turn off to pause every snippet. You can also pause from the {p.kind === 'extension' ? 'toolbar button' : 'tray icon'}.</p></div>
          <label class={'ab-toggle big' + (s.expansionEnabled ? ' on' : '')}><input type="checkbox" checked={s.expansionEnabled} onChange={(e) => set({ expansionEnabled: e.currentTarget.checked })} /><span class="ab-switch" aria-hidden="true" />{s.expansionEnabled ? 'On' : 'Paused'}</label>
        </div>
      </section>
      <section class="panel">
        <h3>Language and appearance</h3>
      <div class="form-grid">
        <label class="lbl">Date and number language
          <select class="select" value={s.locale} onChange={(e) => set({ locale: e.currentTarget.value })}>
            {[['en-GB', 'English (UK)'], ['en-US', 'English (US)'], ['en-IE', 'English (Ireland)'], ['fr', 'French'], ['de', 'German'], ['es', 'Spanish'], ['it', 'Italian'], ['nl', 'Dutch'], ['pl', 'Polish'], ['pt', 'Portuguese']].map(([v, l]) => <option value={v}>{l}</option>)}
          </select>
        </label>
        <label class="lbl">Appearance
          <select class="select" value={s.theme} onChange={(e) => set({ theme: e.currentTarget.value })}><option value="system">Match my system</option><option value="light">Light</option><option value="dark">Dark</option></select>
        </label>
      </div>
      </section>
      <section class="panel">
        <h3>Time saved</h3>
        <p class="muted small">Used to work out the hours and money on the Time saved page.</p>
      <div class="form-grid">
        <label class="lbl">Typing speed (characters a minute)<input class="input" type="number" min="50" max="800" value={s.typingSpeed} onInput={(e) => set({ typingSpeed: Number(e.currentTarget.value) || 200 })} /></label>
        <label class="lbl">Value of an hour<input class="input" type="number" min="0" value={s.hourlyRate} onInput={(e) => set({ hourlyRate: Number(e.currentTarget.value) || 0 })} /></label>
        <label class="lbl">Currency<select class="select" value={s.currency} onChange={(e) => set({ currency: e.currentTarget.value })}>{['GBP', 'EUR', 'USD'].map((c) => <option>{c}</option>)}</select></label>
      </div>
      </section>

      {p.updates && <UpdatesPanel lib={lib} set={set} />}
      {p.kind === 'desktop' && <DesktopSettings lib={lib} set={set} toast={toast} />}
      {p.kind === 'extension' && <ExtensionSettings lib={lib} set={set} toast={toast} />}
    </>
  );
}

function DataSettings({ lib, update, toast }) {
  const p = getPlatform();
  return (
    <>
      <section class="panel">
        <h3>Backups</h3>
        <p class="muted small">Your library is stored on this device{p.kind === 'desktop' ? ' in your user profile folder' : ' in the browser'}. Nothing is sent anywhere unless you share it. A backup holds every snippet and setting, but never your AI key.</p>
        <div class="row" style="margin-top:12px">
        <button class="ab-btn ghost" onClick={() => p.saveFile(`arc-snippets-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(lib, null, 2))}>Download full backup</button>
        <button class="ab-btn ghost" onClick={async () => {
          const f = await p.openFile('.json'); if (!f) return;
          try { const data = normaliseLibrary(JSON.parse(f.text)); if (!confirm('Replace your whole library with this backup?')) return; update((l) => { Object.keys(l).forEach((k) => delete l[k]); Object.assign(l, data, { settings: { ...data.settings, ai: lib.settings.ai, allowedHosts: lib.settings.allowedHosts } }); }, { immediate: true }); toast('Backup restored'); } catch (e) { alert('Could not read that backup: ' + e.message); }
        }}>Restore a backup</button>
        </div>
      </section>
      <section class="panel">
        <div class="panel-row">
          <div><h3>Start again</h3><p class="muted small">Deletes every snippet, folder and setting on this device. This cannot be undone.</p></div>
        <button class="ab-btn danger" onClick={() => { if (confirm('Delete every snippet and setting and start again? This cannot be undone.')) { if (lib.settings.ai.hasKey && p.setAiKey) p.setAiKey('').catch(() => {}); } else return; update((l) => { const fresh = emptyLibrary(); Object.keys(l).forEach((k) => delete l[k]); Object.assign(l, fresh); }, { immediate: true }); }}>Reset everything</button>
        </div>
      </section>
    </>
  );
}

function AiSettings({ lib, set, toast }) {
  const p = getPlatform();
  const ai = lib.settings.ai;
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const saveKey = async (value) => {
    setBusy(true);
    try { await p.setAiKey(value); setKey(''); toast(value ? 'API key saved' : 'API key removed'); } catch (e) { alert(e.message); } finally { setBusy(false); }
  };
  if (p.kind !== 'desktop') return null;
  return (
    <>
      <section class="panel">
      <h3>AI drafting</h3>
      <p class="muted small">Draft with AI writes a snippet from a plain description, using Claude with your own Anthropic API key. It is off until you add a key. The key stays on this device{p.kind === 'desktop' ? ', encrypted by your operating system' : ''}, is never synced, backed up or shared, and is sent only to Anthropic.</p>
      <div class="form-grid">
        {ai.hasKey ? (
          <div class="lbl">Anthropic API key
            <div class="row"><span class="pill"><span class="led" />Saved{p.kind === 'desktop' ? ' and encrypted' : ''}</span><button class="ab-btn ghost small" disabled={busy} onClick={() => saveKey('')}>Remove key</button></div>
          </div>
        ) : (
          <label class="lbl">Anthropic API key
            <div class="row">
              <input class="input mono" type="password" autocomplete="off" value={key} placeholder="sk-ant-..." onInput={(e) => setKey(e.currentTarget.value.trim())} onKeyDown={(e) => e.key === 'Enter' && key && saveKey(key)} />
              <button class="ab-btn small" disabled={!key || busy} onClick={() => saveKey(key)}>Save key</button>
            </div>
          </label>
        )}
        <label class="lbl">Model<select class="select" value={ai.model} onChange={(e) => set({ ai: { ...ai, model: e.currentTarget.value } })}><option value="claude-opus-5-5">Claude Opus 5.5 (recommended)</option><option value="claude-sonnet-5-5">Claude Sonnet 5.5</option><option value="claude-haiku-5-5">Claude Haiku 5.5</option></select></label>
      </div>
      </section>
    </>
  );
}

function AllowedHosts({ lib, set }) {
  const hosts = lib.settings.allowedHosts;
  return (
    <>
      <section class="panel">
      <h3>Web addresses snippets can use</h3>
      <p class="muted small">Snippets with {'{urlload}'} or {'{urlsend}'} can only contact a web address after you allow it, the first time a snippet asks. Remove any you no longer trust.</p>
      {hosts.length === 0 ? <p class="empty-note">None allowed yet.</p> : (
        <ul class="host-list">
          {hosts.map((h) => <li><span class="mono">{h}</span><button class="ab-btn ghost small" onClick={() => set({ allowedHosts: hosts.filter((x) => x !== h) })}>Remove</button></li>)}
        </ul>
      )}
      </section>
    </>
  );
}

function UpdatesPanel({ lib, set }) {
  const u = getPlatform().updates;
  const [st, setSt] = useState(null);
  useEffect(() => { u.status().then(setSt); return u.onChange(setSt); }, []);
  if (!st) return null;
  const auto = lib.settings.checkUpdates !== false;
  const busy = ['checking', 'downloading', 'installing'].includes(st.status);
  let line;
  switch (st.status) {
    case 'checking': line = 'Checking for updates...'; break;
    case 'current': line = `You have the latest version, ${st.current}.`; break;
    case 'available': line = `Version ${st.latest} is ready. You have ${st.current}.`; break;
    case 'downloading': line = `Downloading version ${st.latest}... ${st.progress}%`; break;
    case 'installing': line = `Installing version ${st.latest}. Arc Snippets will close and open again.`; break;
    case 'saved': line = st.message; break;
    default: line = `You have version ${st.current}.`;
  }
  return (
    <section class="panel">
      <div class="panel-row">
        <div>
          <h3>Updates</h3>
          <p class="muted small" aria-live="polite">{line}</p>
          {st.error && <p class="small warn" role="alert">{st.error}</p>}
        </div>
        {st.status === 'available'
          ? <button class="ab-btn" onClick={() => (st.canInstall ? u.install() : u.openPage())}>{st.canInstall ? 'Update now' : 'Download'}</button>
          : <button class="ab-btn ghost" disabled={busy} onClick={() => u.check()}>Check for updates</button>}
      </div>
      {st.status === 'downloading' && <div class="progress" role="progressbar" aria-valuenow={st.progress} aria-valuemin={0} aria-valuemax={100}><span style={`width:${st.progress}%`} /></div>}
      <label class="check" style="margin-top:8px"><input type="checkbox" checked={auto} onChange={(e) => set({ checkUpdates: e.currentTarget.checked })} /><span>Check when Arc Snippets opens, and once a day, and tell me when a new version is ready<br /><span class="muted small">Only asks the public releases page which version is newest. Nothing about you is sent.</span></span></label>
    </section>
  );
}

function DesktopSettings({ lib, set, toast }) {
  const d = getPlatform().desktop;
  const s = lib.settings;
  const [pair, setPair] = useState(null);
  const [apps, setApps] = useState(s.excludedApps.join('\n'));
  useEffect(() => { d.pairing().then(setPair); }, []);
  return <>
    <section class="panel">
    <h3>Desktop app</h3>
    <div class="form-grid">
      <label class="lbl">Search snippets hotkey<input class="input mono" value={s.assistantHotkey} onChange={(e) => set({ assistantHotkey: e.currentTarget.value.trim() })} /><span class="small muted" style="font-weight:400">For example CommandOrControl+Shift+/ or Alt+Space.</span></label>
      <label class="lbl">Keyboard layout<select class="select" value={s.keyboardLayout} onChange={(e) => set({ keyboardLayout: e.currentTarget.value })}><option value="uk">UK</option><option value="us">US</option></select><span class="small muted" style="font-weight:400">Used to read punctuation in shortcuts, such as " and @.</span></label>
    </div>
    <label class="check"><input type="checkbox" checked={s.launchAtLogin} onChange={(e) => set({ launchAtLogin: e.currentTarget.checked })} /><span>Start when I sign in</span></label>
    <label class="check"><input type="checkbox" checked={s.restoreClipboard} onChange={(e) => set({ restoreClipboard: e.currentTarget.checked })} /><span>Put my clipboard back after inserting<br /><span class="muted small">Snippets are pasted through the clipboard so formatting is kept.</span></span></label>
    <label class="check"><input type="checkbox" checked={s.ignoreBrowsersWhenExtensionConnected} onChange={(e) => set({ ignoreBrowsersWhenExtensionConnected: e.currentTarget.checked })} /><span>Let the browser extension handle Chrome and Edge when it is connected<br /><span class="muted small">Stops snippets expanding twice.</span></span></label>
    <label class="lbl" style="margin-top:10px;max-width:420px">Apps where shortcuts are off (one per line)<textarea class="input mono" rows={3} value={apps} placeholder={'KeePass.exe\nmstsc.exe'} onInput={(e) => setApps(e.currentTarget.value)} onBlur={() => set({ excludedApps: apps.split('\n').map((x) => x.trim()).filter(Boolean) })} /></label>
    </section>
    <section class="panel">
    <h3>Browser extension connection</h3>
    <p class="muted small">Paste this code into the extension's Settings to share one library between the desktop app and Chrome or Edge.</p>
    {pair && <div class="row"><code style="font-size:15px;padding:6px 10px">{pair.token}</code><button class="ab-btn small ghost" onClick={() => { navigator.clipboard.writeText(pair.token); toast('Code copied'); }}>Copy</button><button class="ab-btn small ghost" onClick={async () => { setPair(await d.resetPairing()); toast('New code made. Reconnect the extension.'); }}>Make a new code</button>{pair.connected && <span class="pill"><span class="led" />Extension connected</span>}</div>}
    </section>
  </>;
}

function ExtensionSettings({ lib, set, toast }) {
  const x = getPlatform().extension;
  const s = lib.settings;
  const [status, setStatus] = useState(null);
  const [token, setToken] = useState('');
  const [sites, setSites] = useState(s.siteBlocklist.join('\n'));
  useEffect(() => { x.desktopStatus().then(setStatus); }, []);
  return <>
    <section class="panel">
    <h3>Browser extension</h3>
    <p class="muted small">The search hotkey is {modKey()} + Shift + Space. Change it at <code>chrome://extensions/shortcuts</code> (or <code>edge://extensions/shortcuts</code>).</p>
    <label class="lbl" style="max-width:420px">Websites where shortcuts are off (one per line)<textarea class="input mono" rows={3} value={sites} placeholder={'example.com'} onInput={(e) => setSites(e.currentTarget.value)} onBlur={() => set({ siteBlocklist: sites.split('\n').map((v) => v.trim()).filter(Boolean) })} /></label>
    </section>
    <section class="panel">
    <h3>Connect to the desktop app</h3>
    {status?.connected ? (
      <div class="row"><span class="pill"><span class="led" />Connected. Your library is shared with the desktop app.</span><button class="ab-btn small ghost" onClick={async () => { await x.disconnectDesktop(); setStatus(await x.desktopStatus()); }}>Disconnect</button></div>
    ) : (
      <div class="row"><input class="input mono" placeholder="Code from the desktop app's Settings" value={token} onInput={(e) => setToken(e.currentTarget.value.trim())} /><button class="ab-btn" disabled={!token} onClick={async () => { const r = await x.connectDesktop(token); setStatus(r); toast(r.connected ? 'Connected to the desktop app' : r.error || 'Could not connect'); }}>Connect</button>{status?.error && <span class="warn">{status.error}</span>}</div>
    )}
    </section>
  </>;
}

/* ---------- Help ---------- */
const HELP_TABS = [['start', 'Get started'], ['guide', 'Guide'], ['apps', 'Get the apps']];

export function HelpPage({ lib, update, route, toast }) {
  const tab = HELP_TABS.some(([id]) => id === route[1]) ? route[1] : 'guide';
  return (
    <div class="page">
      <H1>Help</H1>
      <Tabs base="help" tabs={HELP_TABS} current={tab} />
      {tab === 'start' && <GetStarted lib={lib} update={update} toast={toast} />}
      {tab === 'guide' && <Guide />}
      {tab === 'apps' && <GetApps />}
    </div>
  );
}

function Guide() {
  const [group, setGroup] = useState('all');
  const list = COMMANDS.filter((c) => group === 'all' || c.group === group);
  return (
    <>
      <p class="lede">Everything a snippet can do. Insert any command from the editor's toolbar, which builds it for you, or type it yourself.</p>
      <h2>Ways to insert a snippet</h2>
      <ul class="arrows">
        <li>Type its shortcut in any text box. The shortcut is replaced by the snippet.</li>
        <li>Search: <span class="ab-kbd">{modKey()}</span> + <span class="ab-kbd">Shift</span> + <span class="ab-kbd">/</span> in the desktop app, <span class="ab-kbd">{modKey()}</span> + <span class="ab-kbd">Shift</span> + <span class="ab-kbd">Space</span> in the browser.</li>
        <li>In Chrome or Edge, right-click a text box and choose {PRODUCT_NAME}, or type <code>as</code> and a space in the address bar.</li>
      </ul>
      <h2>Writing commands</h2>
      <ul class="arrows">
        <li>Commands sit in braces: <code>{'{formtext: name=first name; default=there}'}</code>. Settings are separated by semicolons.</li>
        <li>Fields with the same name share one value, and the name works in formulas: <code>{'{=upper(`first name`)}'}</code>.</li>
        <li>To type a literal brace, semicolon or equals sign inside a command, put a backslash before it: <code>\;</code></li>
        <li>Every command accepts <code>trim=yes</code>, <code>left</code> or <code>right</code> to remove the spaces and new lines around it.</li>
      </ul>
      <h2>Commands</h2>
      <div class="chips">{[['all', 'All'], ...COMMAND_GROUPS.map((g) => [g.id, g.label])].map(([id, l]) => <button class={'chip-btn' + (group === id ? ' on' : '')} onClick={() => setGroup(id)}>{l}</button>)}</div>
      <table class="tbl">
        <thead><tr><th style="width:190px">Command</th><th>What it does</th><th>Example</th></tr></thead>
        <tbody>{list.map((c) => <tr><td><strong>{c.label}</strong><div class="mono small muted">{c.id === '=' ? '{=...}' : `{${c.id}}`}</div></td><td>{c.desc}{c.fields.length > 0 && <div class="small muted" style="margin-top:4px">Settings: {c.fields.filter((f) => !f.key.startsWith('_')).map((f) => f.key).join(', ') || 'positional value only'}</div>}</td><td><code style="white-space:pre-wrap">{c.example}</code></td></tr>)}</tbody>
      </table>
      <h2>Dates</h2>
      <p class="muted">Formats: <code>D</code> 3, <code>Do</code> 3rd, <code>DD</code> 03, <code>ddd</code> Thu, <code>dddd</code> Thursday, <code>M</code> 12, <code>MMM</code> Dec, <code>MMMM</code> December, <code>YY</code> 26, <code>YYYY</code> 2026, <code>HH:mm</code> 14:05, <code>h:mm a</code> 2:05 pm, <code>LL</code> 3 December 2026. Put plain words in square brackets: <code>[at]</code>.</p>
      <p class="muted">Shifts: <code>+7D</code>, <code>-1M</code>, <code>+2W</code>, <code>+1Y</code>, <code>&lt;M</code> start of month, <code>&gt;M</code> end of month, <code>&gt;MON</code> next Monday, <code>+3D(skip=SAT, SUN)</code> three working days.</p>
      <h2>Formula functions</h2>
      <table class="tbl"><tbody>{FORMULA_FUNCTIONS.map(([g, l]) => <tr><td style="width:190px"><strong>{g}</strong></td><td class="mono small">{l}</td></tr>)}</tbody></table>
      <p class="muted" style="margin-top:10px">Number formats for <code>{'{=...; format=...}'}</code>: <code>$,.2f</code> £1,234.50 · <code>,.0f</code> 1,235 · <code>.1%</code> 12.5% · <code>05d</code> 00042.</p>
      <h2>Autopilot</h2>
      <p class="muted"><code>{'{key}'}</code> and <code>{'{wait}'}</code> work everywhere. <code>{'{click}'}</code> and <code>{'{site}'}</code> work in Chrome and Edge with the extension. Use them to fill several fields in one go, for example <code>{'Subject{key: tab}Body{key: tab}{key: enter}'}</code>.</p>
      <h2>Troubleshooting</h2>
      <ul class="arrows">
        <li>Shortcut does nothing on a Mac: allow {PRODUCT_NAME} under System Settings, Privacy and Security, Accessibility.</li>
        <li>Snippet appears twice in the browser: connect the extension to the desktop app in Settings, so the extension handles the browser.</li>
        <li>Shortcut fires too early: another shortcut starts with the same letters. Rename one, or set the folder to "Started and ended by a word break".</li>
        <li>Web page not responding to snippets after installing the extension: reload the page once.</li>
        <li>Google Docs and Slides: these draw text in a way browser extensions cannot type into, so the desktop app handles them, even when the extension is connected. Install the desktop app to use snippets there.</li>
      </ul>
    </>
  );
}

/* ---------- Get the apps ---------- */
function GetApps() {
  const p = getPlatform();
  return (
    <>
      <p class="lede">Use {PRODUCT_NAME} everywhere you type. The desktop apps work in every program; the browser extension adds website features. Install both and connect them to share one library.</p>
      <div class="grid cols-3">
        <div class="card"><span class="kicker">Windows 10 and 11</span><h3>Windows app</h3><ul class="arrows small"><li>Works in Outlook, Word, Teams, Excel and every other app</li><li>Search with Ctrl + Shift + /</li><li>Runs in the system tray</li></ul><p class="small muted">Install with <code>Arc Snippets Setup.exe</code>, or run the portable version with no install.</p></div>
        <div class="card"><span class="kicker">macOS 12 or later</span><h3>Mac app</h3><ul class="arrows small"><li>Works in Mail, Pages, Slack and every other app</li><li>Search with Cmd + Shift + /</li><li>Runs in the menu bar</li></ul><p class="small muted">Open the .dmg and drag {PRODUCT_NAME} to Applications. The first time, right-click it and choose Open.</p></div>
        <div class="card"><span class="kicker">Chrome and Edge</span><h3>Browser extension</h3><ul class="arrows small"><li>Reads page data with {'{site}'} and clicks buttons with {'{click}'}</li><li>Right-click menu and address bar search</li><li>Search with {modKey()} + Shift + Space</li></ul><p class="small muted">Open chrome://extensions or edge://extensions, switch on Developer mode, choose Load unpacked and select the extension folder.</p></div>
      </div>
      <p class="small muted" style="margin-top:16px">You are using the {p.kind === 'desktop' ? 'desktop app' : p.kind === 'extension' ? 'browser extension' : 'web preview'}.</p>
    </>
  );
}
