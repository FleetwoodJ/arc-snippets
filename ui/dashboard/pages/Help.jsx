// Help: Get started, the Guide to every command, and Get the apps.
import { useState, useEffect } from 'preact/hooks';
import { H1 } from '../ui.jsx';
import { COMMANDS, COMMAND_GROUPS, FORMULA_FUNCTIONS } from '../../commandDefs.js';
import { PRODUCT_NAME } from '../../../core/library.js';
import { getPlatform } from '../../platform.js';
import { Tabs, modKey } from './common.jsx';
import { GetStarted } from './GetStarted.jsx';

const HELP_TABS = [
  ['start', 'Get started'],
  ['guide', 'Guide'],
  ['apps', 'Get the apps'],
];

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

const GUIDE_SECTIONS = [
  ['insert', 'Inserting'],
  ['writing', 'Writing commands'],
  ['commands', 'Commands'],
  ['dates', 'Dates'],
  ['formulas', 'Formula functions'],
  ['autopilot', 'Autopilot'],
  ['trouble', 'Troubleshooting'],
];

// The page uses the address for its own routes, so contents links scroll instead of changing it.
function jump(id) {
  const h = document.getElementById('guide-' + id);
  if (!h) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  h.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  h.focus({ preventScroll: true });
}

const Section = ({ id, children }) => (
  <h2 id={'guide-' + id} tabIndex={-1}>
    {children}
  </h2>
);

function Guide() {
  const [group, setGroup] = useState('all');
  // Search can open the Guide on one command.
  const [query, setQuery] = useState(() => {
    const q = sessionStorage.getItem('arc-guide-query') || '';
    sessionStorage.removeItem('arc-guide-query');
    return q;
  });
  useEffect(() => {
    if (query) setTimeout(() => jump('commands'), 50);
  }, []);
  const q = query.trim().toLowerCase();
  const list = COMMANDS.filter((c) => group === 'all' || c.group === group).filter(
    (c) => !q || [c.label, c.id, c.desc].some((t) => (t || '').toLowerCase().includes(q)),
  );
  return (
    <>
      <p class="lede">
        Everything a snippet can do. Insert any command from the editor's toolbar, which builds it for you, or type it yourself.
      </p>
      <nav class="guide-toc" aria-label="On this page">
        {GUIDE_SECTIONS.map(([id, label]) => (
          <button class="ab-linkbtn" onClick={() => jump(id)}>
            {label}
          </button>
        ))}
      </nav>
      <Section id="insert">Ways to insert a snippet</Section>
      <ul class="arrows">
        <li>Type its shortcut in any text box. The shortcut is replaced by the snippet.</li>
        <li>
          Search: <span class="ab-kbd">{modKey()}</span> + <span class="ab-kbd">Shift</span> + <span class="ab-kbd">/</span> in the desktop
          app, <span class="ab-kbd">{modKey()}</span> + <span class="ab-kbd">Shift</span> + <span class="ab-kbd">Space</span> in the
          browser.
        </li>
        <li>
          In Chrome or Edge, right-click a text box and choose {PRODUCT_NAME}, or type <code>as</code> and a space in the address bar.
        </li>
      </ul>
      <Section id="writing">Writing commands</Section>
      <ul class="arrows">
        <li>
          Commands sit in braces: <code>{'{formtext: name=first name; default=there}'}</code>. Settings are separated by semicolons.
        </li>
        <li>
          Fields with the same name share one value, and the name works in formulas: <code>{'{=upper(`first name`)}'}</code>.
        </li>
        <li>
          To type a literal brace, semicolon or equals sign inside a command, put a backslash before it: <code>\;</code>
        </li>
        <li>
          Every command accepts <code>trim=yes</code>, <code>left</code> or <code>right</code> to remove the spaces and new lines around it.
        </li>
      </ul>
      <Section id="commands">Commands</Section>
      <div class="guide-filter">
        <input
          class="input"
          type="search"
          aria-label="Search commands"
          placeholder="Search commands"
          value={query}
          onInput={(e) => setQuery(e.currentTarget.value)}
        />
        <div class="chips">
          {[['all', 'All'], ...COMMAND_GROUPS.map((g) => [g.id, g.label])].map(([id, l]) => (
            <button class={'chip-btn' + (group === id ? ' on' : '')} onClick={() => setGroup(id)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <p class="sr-only" aria-live="polite">
        {list.length} {list.length === 1 ? 'command' : 'commands'}
      </p>
      {list.length === 0 && <p class="empty-note">No commands match "{query.trim()}".</p>}
      <table class="tbl" hidden={list.length === 0}>
        <thead>
          <tr>
            <th class="col-cmd">Command</th>
            <th>What it does</th>
            <th>Example</th>
          </tr>
        </thead>
        <tbody>
          {list.map((c) => (
            <tr>
              <td>
                <strong>{c.label}</strong>
                <div class="mono small muted">{c.id === '=' ? '{=...}' : `{${c.id}}`}</div>
              </td>
              <td>
                {c.desc}
                {c.fields.length > 0 && (
                  <div class="small muted gap-top-xs">
                    Settings:{' '}
                    {c.fields
                      .filter((f) => !f.key.startsWith('_'))
                      .map((f) => f.key)
                      .join(', ') || 'positional value only'}
                  </div>
                )}
              </td>
              <td>
                <code class="pre-wrap">{c.example}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <Section id="dates">Dates</Section>
      <p class="muted">
        Formats: <code>D</code> 3, <code>Do</code> 3rd, <code>DD</code> 03, <code>ddd</code> Thu, <code>dddd</code> Thursday, <code>M</code>{' '}
        12, <code>MMM</code> Dec, <code>MMMM</code> December, <code>YY</code> 26, <code>YYYY</code> 2026, <code>HH:mm</code> 14:05,{' '}
        <code>h:mm a</code> 2:05 pm, <code>LL</code> 3 December 2026. Put plain words in square brackets: <code>[at]</code>.
      </p>
      <p class="muted">
        Shifts: <code>+7D</code>, <code>-1M</code>, <code>+2W</code>, <code>+1Y</code>, <code>&lt;M</code> start of month,{' '}
        <code>&gt;M</code> end of month, <code>&gt;MON</code> next Monday, <code>+3D(skip=SAT, SUN)</code> three working days.
      </p>
      <Section id="formulas">Formula functions</Section>
      <table class="tbl">
        <tbody>
          {FORMULA_FUNCTIONS.map(([g, l]) => (
            <tr>
              <td class="col-cmd">
                <strong>{g}</strong>
              </td>
              <td class="mono small">{l}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p class="muted gap-top">
        Number formats for <code>{'{=...; format=...}'}</code>: <code>$,.2f</code> £1,234.50 · <code>,.0f</code> 1,235 · <code>.1%</code>{' '}
        12.5% · <code>05d</code> 00042.
      </p>
      <Section id="autopilot">Autopilot</Section>
      <p class="muted">
        <code>{'{key}'}</code> and <code>{'{wait}'}</code> work everywhere. <code>{'{click}'}</code> and <code>{'{site}'}</code> work in
        Chrome and Edge with the extension. Use them to fill several fields in one go, for example{' '}
        <code>{'Subject{key: tab}Body{key: tab}{key: enter}'}</code>.
      </p>
      <Section id="trouble">Troubleshooting</Section>
      <ul class="arrows">
        <li>Shortcut does nothing on a Mac: allow {PRODUCT_NAME} under System Settings, Privacy and Security, Accessibility.</li>
        <li>
          Snippet appears twice in the browser: connect the extension to the desktop app in Settings, so the extension handles the browser.
        </li>
        <li>
          Shortcut fires too early: another shortcut starts with the same letters. Rename one, or set the folder to "Started and ended by a
          word break".
        </li>
        <li>Web page not responding to snippets after installing the extension: reload the page once.</li>
        <li>
          Google Docs and Slides: these draw text in a way browser extensions cannot type into, so the desktop app handles them, even when
          the extension is connected. Install the desktop app to use snippets there.
        </li>
      </ul>
    </>
  );
}

/* ---------- Get the apps ---------- */
function GetApps() {
  const p = getPlatform();
  return (
    <>
      <p class="lede">
        Use {PRODUCT_NAME} everywhere you type. The desktop apps work in every program; the browser extension adds website features. Install
        both and connect them to share one library.
      </p>
      <div class="grid cols-3">
        <div class="card">
          <span class="kicker">Windows 10 and 11</span>
          <h3>Windows app</h3>
          <ul class="arrows small">
            <li>Works in Outlook, Word, Teams, Excel and every other app</li>
            <li>Search with Ctrl + Shift + /</li>
            <li>Runs in the system tray</li>
          </ul>
          <p class="small muted">
            Run the installer for your PC (x64, or ARM for Surface Pro X and Copilot+ PCs), or the portable version with no install.
          </p>
        </div>
        <div class="card">
          <span class="kicker">macOS 12 or later</span>
          <h3>Mac app</h3>
          <ul class="arrows small">
            <li>Works in Mail, Pages, Slack and every other app</li>
            <li>Search with Cmd + Shift + /</li>
            <li>Runs in the menu bar</li>
          </ul>
          <p class="small muted">Open the .dmg and drag {PRODUCT_NAME} to Applications. The first time, right-click it and choose Open.</p>
        </div>
        <div class="card">
          <span class="kicker">Chrome and Edge</span>
          <h3>Browser extension</h3>
          <ul class="arrows small">
            <li>
              Reads page data with {'{site}'} and clicks buttons with {'{click}'}
            </li>
            <li>Right-click menu and address bar search</li>
            <li>Search with {modKey()} + Shift + Space</li>
          </ul>
          <p class="small muted">
            Open chrome://extensions or edge://extensions, switch on Developer mode, choose Load unpacked and select the extension folder.
          </p>
        </div>
      </div>
      <p class="small muted gap-top">
        You are using the {p.kind === 'desktop' ? 'desktop app' : p.kind === 'extension' ? 'browser extension' : 'web preview'}.
      </p>
    </>
  );
}
