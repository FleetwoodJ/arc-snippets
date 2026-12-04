// Help: Get started, the Guide to every command, and Get the apps.
import { useState, useEffect } from 'preact/hooks';
import { H1, Icon } from '../ui.jsx';
import { COMMANDS, COMMAND_GROUPS, FORMULA_FUNCTIONS } from '../../commandDefs.js';
import { PRODUCT_NAME } from '../../../core/library.js';
import { UPDATE_REPO } from '../../../core/updates.js';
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
  const mod = modKey();
  return (
    <>
      <p class="lede">Everything a snippet can do. The editor's toolbar builds each command for you, so you rarely need to type one.</p>
      <nav class="guide-toc" aria-label="On this page">
        {GUIDE_SECTIONS.map(([id, label]) => (
          <button class="ab-linkbtn" onClick={() => jump(id)}>
            {label}
          </button>
        ))}
      </nav>
      <Section id="insert">Ways to insert a snippet</Section>
      <div class="grid cols-3">
        <HelpCard icon="keyboard" title="Type the shortcut">
          In any text box, in any app. The shortcut is replaced by the snippet.
        </HelpCard>
        <HelpCard icon="search" title="Search for it">
          <span class="key-line">
            Desktop app: <Keys keys={[mod, 'Shift', '/']} />
          </span>
          <span class="key-line">
            Browser: <Keys keys={[mod, 'Shift', 'Space']} />
          </span>
        </HelpCard>
        <HelpCard icon="pointer" title="Right-click">
          In Chrome or Edge, right-click a text box and choose {PRODUCT_NAME}, or type <code>as</code> and a space in the address bar.
        </HelpCard>
      </div>
      <Section id="writing">Writing commands</Section>
      <p class="muted">Commands sit in braces. Each one has a name, then settings separated by semicolons.</p>
      <div class="anatomy" role="list">
        <div class="part" role="listitem">
          <code>{'{formtext:'}</code>
          <span>The command</span>
        </div>
        <div class="part" role="listitem">
          <code>name=first name;</code>
          <span>A setting, ended by a semicolon</span>
        </div>
        <div class="part" role="listitem">
          <code>{'default=there}'}</code>
          <span>Another setting</span>
        </div>
      </div>
      <div class="grid cols-3 gap-top">
        <div class="card pale">
          <h3>Shared names</h3>
          <p class="muted small">
            Fields with the same name share one value, and the name works in formulas: <code>{'{=upper(`first name`)}'}</code>
          </p>
        </div>
        <div class="card pale">
          <h3>Braces and semicolons as text</h3>
          <p class="muted small">
            Put a backslash before a brace, semicolon or equals sign inside a command: <code>\;</code>
          </p>
        </div>
        <div class="card pale">
          <h3>Spaces around a command</h3>
          <p class="muted small">
            Add <code>trim=yes</code>, <code>left</code> or <code>right</code> to remove the spaces and new lines around it.
          </p>
        </div>
      </div>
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
        {COMMAND_GROUPS.filter((g) => list.some((c) => c.group === g.id)).map((g) => (
          <tbody>
            <tr class="group-row">
              <th colSpan={3} scope="colgroup">
                {g.label}
              </th>
            </tr>
            {list
              .filter((c) => c.group === g.id)
              .map((c) => (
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
        ))}
      </table>
      <Section id="dates">Dates</Section>
      <div class="grid cols-2">
        <div class="card">
          <h3>Formats</h3>
          <Tokens
            rows={[
              ['D', '3'],
              ['Do', '3rd'],
              ['DD', '03'],
              ['ddd', 'Thu'],
              ['dddd', 'Thursday'],
              ['MMM', 'Dec'],
              ['MMMM', 'December'],
              ['YYYY', '2026'],
              ['HH:mm', '14:05'],
              ['h:mm a', '2:05 pm'],
              ['LL', '3 December 2026'],
              ['[at]', 'Plain words, in square brackets'],
            ]}
          />
        </div>
        <div class="card">
          <h3>Shifts</h3>
          <Tokens
            rows={[
              ['+7D', '7 days later'],
              ['-1M', 'A month earlier'],
              ['+2W', '2 weeks later'],
              ['+1Y', 'A year later'],
              ['<M', 'Start of the month'],
              ['>M', 'End of the month'],
              ['>MON', 'Next Monday'],
              ['+3D(skip=SAT, SUN)', '3 working days later'],
            ]}
          />
        </div>
      </div>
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
      <div class="card gap-top narrow">
        <h3>Number formats</h3>
        <p class="muted small">
          For <code>{'{=...; format=...}'}</code>
        </p>
        <Tokens
          rows={[
            ['$,.2f', '£1,234.50'],
            [',.0f', '1,235'],
            ['.1%', '12.5%'],
            ['05d', '00042'],
          ]}
        />
      </div>
      <Section id="autopilot">Autopilot</Section>
      <div class="card pale">
        <p>
          Fill several fields in one go. <code>{'{key}'}</code> and <code>{'{wait}'}</code> work everywhere; <code>{'{click}'}</code> and{' '}
          <code>{'{site}'}</code> work in Chrome and Edge with the extension.
        </p>
        <code class="pre-wrap">{'Subject{key: tab}Body{key: tab}{key: enter}'}</code>
      </div>
      <Section id="trouble">Troubleshooting</Section>
      <div class="grid cols-2">
        {TROUBLE.map(([title, fix]) => (
          <div class="card">
            <h3>{title}</h3>
            <p class="muted small">{fix}</p>
          </div>
        ))}
      </div>
      <p class="muted small gap-top">
        Still stuck? Use Copy diagnostics at the bottom of <a href="#/settings">Settings</a> and paste it into your message. It leaves out
        names, email addresses and snippet text.
      </p>
    </>
  );
}

const TROUBLE = [
  ['Shortcuts do nothing on a Mac', `Allow ${PRODUCT_NAME} under System Settings, Privacy and Security, Accessibility, then try again.`],
  [
    'Shortcuts do nothing anywhere',
    'Check that Shortcuts on, at the bottom of the menu, is switched on, and that the snippet itself is not switched off.',
  ],
  [
    'Nothing happens in one Windows app',
    'If that app was started as administrator, Windows does not let other apps type into it. Start it normally, or start Arc Snippets as administrator too.',
  ],
  [
    'Another text expander is installed',
    'Text Blaze and similar tools watch the same keys, so two can react to one shortcut, or one can stop the other. Pause or uninstall the other tool. The desktop app points out any it finds, on Home.',
  ],
  [
    'A snippet appears twice in the browser',
    'Connect the extension to the desktop app in Settings, so the extension handles the browser and the desktop app handles everything else.',
  ],
  [
    'A shortcut fires too early',
    'Another shortcut starts with the same letters. Rename one, or set the folder to "Started and ended by a word break".',
  ],
  ['A web page ignores snippets after installing the extension', 'Reload the page once.'],
  [
    'Google Docs and Slides',
    'These draw text in a way browser extensions cannot type into, so the desktop app handles them, even when the extension is connected.',
  ],
];

// An icon, a short heading and one or two sentences.
const HelpCard = ({ icon, title, children }) => (
  <div class="card help-card">
    <span class="help-icon">
      <Icon name={icon} />
    </span>
    <h3>{title}</h3>
    <p class="muted small">{children}</p>
  </div>
);

const Keys = ({ keys }) =>
  keys.map((k, i) => (
    <>
      {i > 0 && ' + '}
      <span class="ab-kbd">{k}</span>
    </>
  ));

// Code on the left, what it gives on the right.
const Tokens = ({ rows }) => (
  <dl class="tokens">
    {rows.map(([code, out]) => (
      <>
        <dt>
          <code>{code}</code>
        </dt>
        <dd>{out}</dd>
      </>
    ))}
  </dl>
);

/* ---------- Get the apps ---------- */
const RELEASES = `https://github.com/${UPDATE_REPO}/releases/latest`;

function GetApps() {
  const p = getPlatform();
  const apps = [
    {
      icon: 'window',
      kicker: 'Windows 10 and 11',
      title: 'Windows app',
      works: 'Outlook, Word, Teams, Excel and every other app. Lives in the system tray.',
      steps: [
        'Download the Setup file: x64 for most PCs, arm64 for Surface Pro X and Copilot+ PCs. The portable file needs no install.',
        'If Windows SmartScreen warns you, choose More info, then Run anyway.',
      ],
      here: p.kind === 'desktop' && p.os === 'win',
    },
    {
      icon: 'laptop',
      kicker: 'macOS 12 or later',
      title: 'Mac app',
      works: 'Mail, Pages, Slack and every other app. Lives in the menu bar.',
      steps: [
        'Download the .dmg for Apple silicon or Intel, open it and drag the app to Applications.',
        'The first time, right-click it and choose Open.',
        'Allow it under System Settings, Privacy and Security, Accessibility.',
      ],
      here: p.kind === 'desktop' && p.os === 'mac',
    },
    {
      icon: 'globe',
      kicker: 'Chrome and Edge',
      title: 'Browser extension',
      works: 'Adds a right-click menu, address bar search, and page data with {site} and {click}.',
      steps: [
        'Download the extension .zip and unzip it.',
        'Open chrome://extensions or edge://extensions and switch on Developer mode.',
        'Choose Load unpacked and select the unzipped folder.',
      ],
      here: p.kind === 'extension',
    },
  ];
  return (
    <>
      <p class="lede">
        The desktop apps work in every program. The browser extension adds website features. Use both to share one library.
      </p>
      <div class="grid cols-3">
        {apps.map((a) => (
          <section class={'card help-card app-card' + (a.here ? ' here' : '')} aria-label={a.title}>
            <div class="row">
              <span class="help-icon">
                <Icon name={a.icon} />
              </span>
              <span class="kicker">{a.kicker}</span>
            </div>
            <h3>{a.title}</h3>
            <p class="muted small">{a.works}</p>
            <ol class="mini-steps">
              {a.steps.map((t) => (
                <li>{t}</li>
              ))}
            </ol>
            <div class="foot">
              {a.here ? (
                <span class="pill">
                  <span class="led" />
                  You are using this
                </span>
              ) : (
                <a class="ab-btn small ghost" href={RELEASES} target="_blank" rel="noopener">
                  Download
                </a>
              )}
            </div>
          </section>
        ))}
      </div>
      <div class="card pale connect-card gap-top-l">
        <span class="help-icon">
          <Icon name="link" />
        </span>
        <div>
          <h3>Connect the desktop app and the extension</h3>
          <p class="muted small">
            Copy the connection code from the desktop app's Settings, under Typing, into the extension's Settings. The extension then
            handles Chrome and Edge, the desktop app handles everything else, and snippets never appear twice.
          </p>
        </div>
        {p.kind !== 'web' && (
          <a class="ab-btn small ghost" href="#/settings/typing">
            Open connection settings
          </a>
        )}
      </div>
    </>
  );
}
