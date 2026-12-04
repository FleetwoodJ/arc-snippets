// Settings: five tabs of short lists. Each setting is one row: its name and a short hint on the left,
// its control on the right. Groups are headed, and a group's note says what the whole group is for.
import { useState, useEffect } from 'preact/hooks';
import { H1 } from '../ui.jsx';
import { PACKS } from '../../../core/packs.js';
import { normaliseLibrary, emptyLibrary, PRODUCT_NAME } from '../../../core/library.js';
import { getPlatform } from '../../platform.js';
import { Tabs, modKey } from './common.jsx';
import { ask, tell } from '../dialogs.jsx';
import { keepCopy, listCopies, getCopy } from '../safety.js';
import { buildDiagnostics } from '../diagnostics.js';
import { resetTimeSaved } from './TimeSaved.jsx';

// Typing is the desktop app's or the extension's own settings; the web preview has none.
// AI drafting is in the desktop app only.
const settingsTabs = (kind) => [
  ['general', 'General'],
  ...(kind === 'desktop' || kind === 'extension' ? [['typing', 'Typing']] : []),
  ['profile', 'Profile'],
  ['commands', kind === 'desktop' ? 'Commands and AI' : 'Commands'],
  ['data', 'Your data'],
];
// Addresses from before the tabs were combined still open the right tab.
const OLD_TABS = { app: 'typing', packs: 'commands', ai: 'commands' };

/** The tab an address such as #/settings/typing opens. Anything unknown, or not offered here, opens General. */
export function settingsTab(kind, asked) {
  const id = OLD_TABS[asked] || asked;
  return settingsTabs(kind).some(([t]) => t === id) ? id : 'general';
}

export function SettingsPage({ lib, update, route, toast }) {
  const p = getPlatform();
  const tabs = settingsTabs(p.kind);
  const tab = settingsTab(p.kind, route[1]);
  const set = (patch) =>
    update((l) => {
      l.settings = { ...l.settings, ...patch };
    });
  return (
    <div class="page settings-page">
      <H1>Settings</H1>
      <Tabs base="settings" tabs={tabs} current={tab} />
      {tab === 'general' && <GeneralSettings lib={lib} set={set} update={update} toast={toast} />}
      {tab === 'typing' && p.kind === 'desktop' && <DesktopSettings lib={lib} set={set} toast={toast} />}
      {tab === 'typing' && p.kind === 'extension' && <ExtensionSettings lib={lib} set={set} toast={toast} />}
      {tab === 'profile' && <ProfileSettings lib={lib} update={update} />}
      {tab === 'commands' && (
        <>
          <PacksSettings lib={lib} update={update} />
          <AiSettings lib={lib} set={set} toast={toast} />
          <AllowedHosts lib={lib} set={set} />
        </>
      )}
      {tab === 'data' && <DataSettings lib={lib} update={update} toast={toast} />}
    </div>
  );
}

/* ---------- building blocks ---------- */

/** @param {{ title: any, note?: any, children?: any, listClass?: string }} props */
function Group({ title, note, children, listClass = '' }) {
  return (
    <section class="set-group">
      <h2 class="set-group-title">{title}</h2>
      {note && <p class="set-note">{note}</p>}
      <div class={'set-list ' + listClass}>{children}</div>
    </section>
  );
}

// stack puts the control under the text, for wide controls such as a list of apps.
/** @param {{ id: string, title: any, hint?: any, children?: any, stack?: boolean, below?: any }} props */
function Setting({ id, title, hint, children, stack, below }) {
  return (
    <div class={'set-row' + (stack ? ' stack' : '')}>
      <div class="set-text">
        <span class="set-title" id={id}>
          {title}
        </span>
        {hint && (
          <span class="set-hint" id={id + '-hint'}>
            {hint}
          </span>
        )}
      </div>
      {children && <div class="set-control">{children}</div>}
      {below && <div class="set-below">{below}</div>}
    </div>
  );
}

// Names a control after its row, and points to the row's hint when there is one.
const named = (id, hint = true) => ({ 'aria-labelledby': id, ...(hint ? { 'aria-describedby': id + '-hint' } : {}) });

/** @param {{ on: boolean, onChange: (on: boolean) => void, [aria: string]: any }} props */
function Switch({ on, onChange, ...aria }) {
  return (
    <label class={'ab-toggle' + (on ? ' on' : '')}>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.currentTarget.checked)} {...aria} />
      <span class="ab-switch" aria-hidden="true" />
      {on ? 'On' : 'Off'}
    </label>
  );
}

// A list typed one item per line, saved when the box is left.
/** @param {{ value: string[], onSave: (lines: string[]) => void, placeholder?: string, [aria: string]: any }} props */
function LinesBox({ value, onSave, placeholder, ...aria }) {
  const [text, setText] = useState(value.join('\n'));
  return (
    <textarea
      class="input mono set-lines"
      rows={3}
      value={text}
      placeholder={placeholder}
      onInput={(e) => setText(e.currentTarget.value)}
      onBlur={() =>
        onSave(
          text
            .split('\n')
            .map((x) => x.trim())
            .filter(Boolean),
        )
      }
      {...aria}
    />
  );
}

/* ---------- General ---------- */

const LOCALES = [
  ['en-GB', 'English (UK)'],
  ['en-US', 'English (US)'],
  ['en-IE', 'English (Ireland)'],
  ['fr', 'French'],
  ['de', 'German'],
  ['es', 'Spanish'],
  ['it', 'Italian'],
  ['nl', 'Dutch'],
  ['pl', 'Polish'],
  ['pt', 'Portuguese'],
];

function GeneralSettings({ lib, set, update, toast }) {
  const p = getPlatform();
  const s = lib.settings;
  const recorded = Object.keys(lib.usage.daily).length + Object.keys(lib.usage.perSnippet).length > 0;
  return (
    <>
      <Group title="Look and language">
        <Setting id="set-theme" title="Appearance">
          <select class="select" value={s.theme} onChange={(e) => set({ theme: e.currentTarget.value })} {...named('set-theme', false)}>
            <option value="system">Match my system</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </Setting>
        <Setting id="set-locale" title="Date and number language" hint="How dates and numbers are written in your snippets.">
          <select class="select" value={s.locale} onChange={(e) => set({ locale: e.currentTarget.value })} {...named('set-locale')}>
            {LOCALES.map(([v, l]) => (
              <option value={v}>{l}</option>
            ))}
          </select>
        </Setting>
      </Group>

      {p.kind !== 'web' && (
        <Group title={p.kind === 'desktop' ? 'App and updates' : 'Notifications'}>
          {p.kind === 'desktop' && (
            <Setting id="set-login" title="Start when I sign in">
              <Switch on={s.launchAtLogin} onChange={(v) => set({ launchAtLogin: v })} {...named('set-login', false)} />
            </Setting>
          )}
          <Setting id="set-notify" title="Notifications" hint="Problems are things that need you, such as a shortcut that clashes.">
            <select
              class="select"
              value={s.notifications}
              onChange={(e) => set({ notifications: e.currentTarget.value })}
              {...named('set-notify')}
            >
              <option value="all">Show all</option>
              <option value="problems">Problems only</option>
              <option value="off">Off</option>
            </select>
          </Setting>
          {p.kind === 'desktop' && p.updates && <UpdatesRows lib={lib} set={set} />}
        </Group>
      )}

      <Group title="Time saved" note="Used to work out the time and money saved, shown on Home.">
        <Setting id="set-speed" title="Typing speed" hint="Characters a minute. Most people type 150 to 250.">
          <input
            class="input set-num"
            type="number"
            min="50"
            max="800"
            value={s.typingSpeed}
            onInput={(e) => set({ typingSpeed: Number(e.currentTarget.value) || 200 })}
            {...named('set-speed')}
          />
        </Setting>
        <Setting id="set-rate" title="Value of an hour">
          <div class="set-pair">
            <select class="select" value={s.currency} aria-label="Currency" onChange={(e) => set({ currency: e.currentTarget.value })}>
              {['GBP', 'EUR', 'USD'].map((c) => (
                <option>{c}</option>
              ))}
            </select>
            <input
              class="input set-num"
              type="number"
              min="0"
              value={s.hourlyRate}
              onInput={(e) => set({ hourlyRate: Number(e.currentTarget.value) || 0 })}
              {...named('set-rate', false)}
            />
          </div>
        </Setting>
        <Setting
          id="set-reset-time"
          title="Reset time saved"
          hint={recorded ? 'Starts the figures on Home from zero. Your snippets and settings stay.' : 'Nothing recorded yet.'}
        >
          <button class="ab-btn ghost" disabled={!recorded} onClick={() => resetTimeSaved(lib, update, toast)} {...named('set-reset-time')}>
            Reset
          </button>
        </Setting>
      </Group>

      <p class="small muted settings-foot">
        <span>
          {PRODUCT_NAME} {p.version} · Arc (U.K.) Systems Ltd
        </span>
        <button
          class="ab-btn small ghost"
          title="Copies the version, system and recent problems, to paste into a problem report. Nothing is sent."
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(await buildDiagnostics(lib));
              toast('Diagnostics copied. Nothing was sent, so paste them into your problem report.');
            } catch {
              toast('Could not copy the diagnostics');
            }
          }}
        >
          Copy diagnostics
        </button>
      </p>
    </>
  );
}

function UpdatesRows({ lib, set }) {
  const u = getPlatform().updates;
  const [st, setSt] = useState(null);
  useEffect(() => {
    u.status().then(setSt);
    return u.onChange(setSt);
  }, []);
  if (!st) return null;
  const auto = lib.settings.checkUpdates !== false;
  const busy = ['checking', 'downloading', 'installing'].includes(st.status);
  let line;
  switch (st.status) {
    case 'checking':
      line = 'Checking for updates...';
      break;
    case 'current':
      line = `You have the latest version, ${st.current}.`;
      break;
    case 'available':
      line = `Version ${st.latest} is ready. You have ${st.current}.`;
      break;
    case 'downloading':
      line = `Downloading version ${st.latest}... ${st.progress}%`;
      break;
    case 'installing':
      line = `Installing version ${st.latest}. Arc Snippets will close and open again.`;
      break;
    case 'saved':
      line = st.message;
      break;
    default:
      line = `You have version ${st.current}.`;
  }
  return (
    <>
      <Setting
        id="set-updates"
        title="Updates"
        hint={<span aria-live="polite">{line}</span>}
        below={
          <>
            {st.error && (
              <p class="small warn" role="alert">
                {st.error}
              </p>
            )}
            {st.status === 'downloading' && (
              <div class="progress" role="progressbar" aria-valuenow={st.progress} aria-valuemin={0} aria-valuemax={100}>
                <span style={`width:${st.progress}%`} />
              </div>
            )}
          </>
        }
      >
        {st.status === 'available' ? (
          <button class="ab-btn" onClick={() => (st.canInstall ? u.install() : u.openPage())}>
            {st.canInstall ? 'Update now' : 'Download'}
          </button>
        ) : (
          <button class="ab-btn ghost" disabled={busy} onClick={() => u.check()}>
            Check now
          </button>
        )}
      </Setting>
      <Setting
        id="set-autoupdate"
        title="Check for updates automatically"
        hint="When the app opens and once a day. Nothing about you is sent."
      >
        <Switch on={auto} onChange={(v) => set({ checkUpdates: v })} {...named('set-autoupdate')} />
      </Setting>
    </>
  );
}

// Desktop: a copy of the library every day in a folder you choose, such as one in OneDrive. Off by default.
function FolderBackupRow({ lib, toast }) {
  const api = getPlatform().desktop.backup;
  const [status, setStatus] = useState({ at: 0, error: '' });
  useEffect(() => {
    api.status().then(setStatus, () => {});
    return api.onChange(setStatus);
  }, []);
  const folder = lib.settings.backupFolder;
  const choose = async () => {
    const r = await api.choose();
    if (r) {
      setStatus(r);
      if (!r.error) toast('Backed up to the folder');
    }
  };
  const hint = !folder ? (
    'Off. A copy a day, the last 14 kept. A OneDrive folder keeps them off this computer.'
  ) : status.error ? (
    <span class="warn">{status.error}</span>
  ) : (
    <>
      <span class="mono break-all">{folder}</span>
      {status.at
        ? ` · last copy ${new Date(status.at).toLocaleString(lib.settings.locale, { dateStyle: 'medium', timeStyle: 'short' })}`
        : ''}
    </>
  );
  return (
    <Setting id="set-folder-backup" title="Back up every day to a folder" hint={hint}>
      <span class="row">
        <button class="ab-btn ghost" onClick={choose} {...named('set-folder-backup')}>
          {folder ? 'Change' : 'Choose folder'}
        </button>
        {folder && (
          <button class="ab-btn ghost" onClick={() => api.off().then(setStatus)}>
            Turn off
          </button>
        )}
      </span>
    </Setting>
  );
}

function DataSettings({ lib, update, toast }) {
  const p = getPlatform();
  const [copies, setCopies] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const refresh = () => listCopies().then(setCopies);
  useEffect(() => {
    refresh();
  }, []);

  // Swaps in a whole library, keeping a copy of the current one first. The AI key and allowed web
  // addresses are this device's own choices, so they are kept.
  const replaceWith = async (data, reason, done) => {
    await keepCopy(lib, reason);
    update(
      (l) => {
        Object.keys(l).forEach((k) => delete l[k]);
        Object.assign(l, data, { settings: { ...data.settings, ai: lib.settings.ai, allowedHosts: lib.settings.allowedHosts } });
      },
      { immediate: true },
    );
    toast(done);
    refresh();
  };

  const restoreFile = async () => {
    const f = await p.openFile('.json');
    if (!f) return;
    let data;
    try {
      data = normaliseLibrary(JSON.parse(f.text));
    } catch (e) {
      tell({ title: 'Could not read that backup', message: e.message });
      return;
    }
    const ok = await ask({
      title: 'Replace your library with this backup?',
      message: `Your library is replaced with the ${data.snippets.length} snippets in ${f.name}. A copy of your current library is kept below, under Automatic copies.`,
      confirmLabel: 'Restore backup',
      danger: true,
    });
    if (ok) replaceWith(data, 'Before restoring ' + f.name, 'Backup restored');
  };

  const putBack = async (c) => {
    const ok = await ask({
      title: 'Put this copy back?',
      message: `Your library is replaced with the copy from ${when(c.at)}, which has ${c.snippets} snippets. A copy of your current library is kept first.`,
      confirmLabel: 'Put back',
      danger: true,
    });
    if (!ok) return;
    const data = await getCopy(c.at);
    if (data) replaceWith(normaliseLibrary(data), 'Before putting back an earlier copy', 'Copy put back');
  };

  const reset = async () => {
    const ok = await ask({
      title: 'Start again?',
      message:
        'Every snippet, folder and setting on this device is deleted. A copy is kept below, under Automatic copies, in case you change your mind.',
      confirmLabel: 'Delete everything',
      danger: true,
    });
    if (!ok) return;
    await keepCopy(lib, 'Before starting again');
    if (lib.settings.ai.hasKey && p.setAiKey) p.setAiKey('').catch(() => {});
    update(
      (l) => {
        const fresh = emptyLibrary();
        Object.keys(l).forEach((k) => delete l[k]);
        Object.assign(l, fresh);
      },
      { immediate: true },
    );
    refresh();
  };

  const shown = copies && (showAll ? copies : copies.slice(0, 4));
  return (
    <>
      <Group title="Backups" note="Your library is stored on this device, and is only sent anywhere if you share it.">
        <Setting
          id="set-backup"
          title="Download a full backup"
          hint={`Every snippet and setting${p.kind === 'desktop' ? ', but never your AI key' : ''}.`}
        >
          <button
            class="ab-btn ghost"
            onClick={() => p.saveFile(`arc-snippets-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(lib, null, 2))}
            {...named('set-backup')}
          >
            Download
          </button>
        </Setting>
        {p.kind === 'desktop' && <FolderBackupRow lib={lib} toast={toast} />}
        <Setting id="set-restore" title="Restore a backup" hint="Replaces your library. A copy of the current one is kept first.">
          <button class="ab-btn ghost" onClick={restoreFile} {...named('set-restore')}>
            Restore
          </button>
        </Setting>
      </Group>

      <Group
        title="Automatic copies"
        note="Kept on this device once a day, and before a restore, an import or starting again."
        listClass="copy-list"
      >
        {copies && copies.length === 0 && <p class="set-empty">None yet.</p>}
        {shown &&
          shown.map((c, i) => (
            <Setting id={'set-copy-' + i} title={c.reason} hint={`${when(c.at)} · ${c.snippets} snippet${c.snippets === 1 ? '' : 's'}`}>
              <button class="ab-btn small ghost" onClick={() => putBack(c)} {...named('set-copy-' + i)}>
                Put back
              </button>
            </Setting>
          ))}
        {copies && copies.length > 4 && (
          <div class="set-more">
            <button class="ab-btn small ghost" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer' : `Show all ${copies.length}`}
            </button>
          </div>
        )}
      </Group>

      <Group title="Start again">
        <Setting id="set-reset" title="Delete everything" hint="Every snippet, folder and setting on this device. A copy is kept first.">
          <button class="ab-btn danger" onClick={reset} {...named('set-reset')}>
            Reset everything
          </button>
        </Setting>
      </Group>
    </>
  );
}

const when = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/* ---------- Commands and AI ---------- */

function AiSettings({ lib, set, toast }) {
  const p = getPlatform();
  const ai = lib.settings.ai;
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const saveKey = async (value) => {
    setBusy(true);
    try {
      await p.setAiKey(value);
      setKey('');
      toast(value ? 'API key saved' : 'API key removed');
    } catch (e) {
      tell({ title: 'Could not save the key', message: e.message });
    } finally {
      setBusy(false);
    }
  };
  if (p.kind !== 'desktop') return null;
  return (
    <Group
      title="AI drafting"
      note="Draft with AI writes a snippet from a plain description, using Claude with your own Anthropic API key. The key stays on this device, encrypted, and is sent only to Anthropic."
    >
      <Setting
        id="set-aikey"
        title="Anthropic API key"
        hint={ai.hasKey ? 'Saved and encrypted. Never synced, backed up or shared.' : 'Off until you add a key.'}
      >
        {ai.hasKey ? (
          <button class="ab-btn ghost small" disabled={busy} onClick={() => saveKey('')}>
            Remove key
          </button>
        ) : (
          <div class="set-pair">
            <input
              class="input mono set-key"
              type="password"
              autocomplete="off"
              value={key}
              placeholder="sk-ant-..."
              onInput={(e) => setKey(e.currentTarget.value.trim())}
              onKeyDown={(e) => e.key === 'Enter' && key && saveKey(key)}
              {...named('set-aikey')}
            />
            <button class="ab-btn small" disabled={!key || busy} onClick={() => saveKey(key)}>
              Save key
            </button>
          </div>
        )}
      </Setting>
      <Setting id="set-model" title="Model">
        <select
          class="select"
          value={ai.model}
          onChange={(e) => set({ ai: { ...ai, model: e.currentTarget.value } })}
          {...named('set-model', false)}
        >
          <option value="claude-opus-5-5">Claude Opus 5.5 (recommended)</option>
          <option value="claude-sonnet-5-5">Claude Sonnet 5.5</option>
          <option value="claude-haiku-5-5">Claude Haiku 5.5</option>
        </select>
      </Setting>
    </Group>
  );
}

function AllowedHosts({ lib, set }) {
  const hosts = lib.settings.allowedHosts;
  return (
    <Group
      title="Web addresses snippets can use"
      note={
        <>
          Snippets with <code>{'{urlload}'}</code> or <code>{'{urlsend}'}</code> ask before they first contact a web address. Remove any you
          no longer trust.
        </>
      }
    >
      {hosts.length === 0 && <p class="set-empty">None allowed yet.</p>}
      {hosts.map((h, i) => (
        <Setting id={'set-host-' + i} title={<span class="mono">{h}</span>}>
          <button
            class="ab-btn ghost small"
            onClick={() => set({ allowedHosts: hosts.filter((x) => x !== h) })}
            {...named('set-host-' + i, false)}
          >
            Remove
          </button>
        </Setting>
      ))}
    </Group>
  );
}

function PacksSettings({ lib, update }) {
  return (
    <Group title="Command packs" note="Extra commands for your snippets. Turn on only the ones you need.">
      {PACKS.map((pk) => {
        const on = lib.settings.packs[pk.id] === true;
        const id = 'set-pack-' + pk.id;
        return (
          <Setting
            id={id}
            title={pk.name}
            hint={
              <>
                {pk.description} <span class="set-access">{pk.permissions}</span>
              </>
            }
            below={
              on && (
                <table class="tbl compact">
                  <caption class="sr-only">{pk.name} commands</caption>
                  <tbody>
                    {pk.commands.map((c) => (
                      <tr>
                        <td>
                          <code>{c.syntax}</code>
                        </td>
                        <td class="muted small">{c.help}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            }
          >
            <Switch
              on={on}
              onChange={(v) =>
                update((l) => {
                  l.settings.packs = { ...l.settings.packs, [pk.id]: v };
                })
              }
              {...named(id)}
            />
          </Setting>
        );
      })}
    </Group>
  );
}

/* ---------- Typing ---------- */

function DesktopSettings({ lib, set, toast }) {
  const d = getPlatform().desktop;
  const s = lib.settings;
  const [pair, setPair] = useState(null);
  useEffect(() => {
    d.pairing().then(setPair);
  }, []);
  return (
    <>
      <Group title="Shortcuts">
        <Setting id="set-hotkey" title="Search snippets hotkey" hint="Opens snippet search in any app. For example Alt+Space.">
          <input
            class="input mono set-hotkey"
            value={s.assistantHotkey}
            onChange={(e) => set({ assistantHotkey: e.currentTarget.value.trim() })}
            {...named('set-hotkey')}
          />
        </Setting>
        <Setting id="set-layout" title="Keyboard layout" hint={'Used to read punctuation in shortcuts, such as " and @.'}>
          <select
            class="select"
            value={s.keyboardLayout}
            onChange={(e) => set({ keyboardLayout: e.currentTarget.value })}
            {...named('set-layout')}
          >
            <option value="uk">UK</option>
            <option value="us">US</option>
          </select>
        </Setting>
        <Setting
          id="set-clip"
          title="Put my clipboard back after inserting"
          hint="Snippets are pasted through the clipboard, so formatting is kept."
        >
          <Switch on={s.restoreClipboard} onChange={(v) => set({ restoreClipboard: v })} {...named('set-clip')} />
        </Setting>
        <Setting
          id="set-undo"
          title="Backspace puts the shortcut back"
          hint="Straight after a snippet goes in, Backspace takes it out and leaves the shortcut you typed."
        >
          <Switch on={s.backspaceUndo !== false} onChange={(v) => set({ backspaceUndo: v })} {...named('set-undo')} />
        </Setting>
        <Setting id="set-apps" title="Apps where shortcuts are off" hint="One app per line." stack>
          <LinesBox
            value={s.excludedApps}
            placeholder={'KeePass.exe\nmstsc.exe'}
            onSave={(excludedApps) => set({ excludedApps })}
            {...named('set-apps')}
          />
        </Setting>
      </Group>
      <Group title="Browser extension">
        <Setting
          id="set-pair"
          title="Connection code"
          hint={
            pair?.connected ? (
              <span class="set-status">
                <span class="led" aria-hidden="true" />
                Connected. Your library is shared with Chrome or Edge.
              </span>
            ) : (
              "Paste it into the extension's Settings to share one library."
            )
          }
          stack
        >
          {pair && (
            <div class="set-pair">
              <code class="pair-code" {...named('set-pair')}>
                {pair.token}
              </code>
              <button
                class="ab-btn small ghost"
                onClick={() => {
                  navigator.clipboard.writeText(pair.token);
                  toast('Code copied');
                }}
              >
                Copy
              </button>
              <button
                class="ab-btn small ghost"
                onClick={async () => {
                  setPair(await d.resetPairing());
                  toast('New code made. Reconnect the extension.');
                }}
              >
                Make a new code
              </button>
            </div>
          )}
        </Setting>
        <Setting
          id="set-browsers"
          title="Let the extension handle Chrome and Edge"
          hint="While it is connected. Stops snippets expanding twice."
        >
          <Switch
            on={s.ignoreBrowsersWhenExtensionConnected}
            onChange={(v) => set({ ignoreBrowsersWhenExtensionConnected: v })}
            {...named('set-browsers')}
          />
        </Setting>
      </Group>
    </>
  );
}

function ExtensionSettings({ lib, set, toast }) {
  const x = getPlatform().extension;
  const s = lib.settings;
  const [status, setStatus] = useState(null);
  const [token, setToken] = useState('');
  useEffect(() => {
    x.desktopStatus().then(setStatus);
  }, []);
  return (
    <>
      <Group title="Shortcuts">
        <Setting
          id="set-hotkey"
          title="Search snippets hotkey"
          hint={
            <>
              Change it at <code>chrome://extensions/shortcuts</code> or <code>edge://extensions/shortcuts</code>.
            </>
          }
        >
          <kbd class="set-kbd">{modKey()} + Shift + Space</kbd>
        </Setting>
        <Setting
          id="set-undo"
          title="Backspace puts the shortcut back"
          hint="Straight after a snippet goes in, Backspace takes it out and leaves the shortcut you typed."
        >
          <Switch on={s.backspaceUndo !== false} onChange={(v) => set({ backspaceUndo: v })} {...named('set-undo')} />
        </Setting>
        <Setting id="set-sites" title="Websites where shortcuts are off" hint="One website per line." stack>
          <LinesBox
            value={s.siteBlocklist}
            placeholder="example.com"
            onSave={(siteBlocklist) => set({ siteBlocklist })}
            {...named('set-sites')}
          />
        </Setting>
      </Group>
      <Group title="Desktop app">
        {status?.connected ? (
          <Setting
            id="set-desk"
            title="Connected"
            hint={
              <span class="set-status">
                <span class="led" aria-hidden="true" />
                Your library is shared with the desktop app.
              </span>
            }
          >
            <button
              class="ab-btn small ghost"
              onClick={async () => {
                await x.disconnectDesktop();
                setStatus(await x.desktopStatus());
              }}
            >
              Disconnect
            </button>
          </Setting>
        ) : (
          <Setting
            id="set-desk"
            title="Connect to the desktop app"
            hint={
              status?.error ? <span class="warn">{status.error}</span> : "Paste the code from the desktop app's Settings, under Typing."
            }
            stack
          >
            <div class="set-pair">
              <input
                class="input mono set-key"
                placeholder="Connection code"
                value={token}
                onInput={(e) => setToken(e.currentTarget.value.trim())}
                {...named('set-desk')}
              />
              <button
                class="ab-btn"
                disabled={!token}
                onClick={async () => {
                  const r = await x.connectDesktop(token);
                  setStatus(r);
                  toast(r.connected ? 'Connected to the desktop app' : r.error || 'Could not connect');
                }}
              >
                Connect
              </button>
            </div>
          </Setting>
        )}
      </Group>
    </>
  );
}

/* ---------- Profile ---------- */

function ProfileSettings({ lib, update }) {
  const props = Object.entries(lib.profile.props || {});
  const [newKey, setNewKey] = useState('');
  const setProfile = (patch) =>
    update((l) => {
      l.profile = { ...l.profile, ...patch };
    });
  const setProp = (k, v) =>
    update((l) => {
      l.profile = { ...l.profile, props: { ...l.profile.props, [k]: v } };
    });
  return (
    <>
      <Group
        title="Your details"
        note={
          <>
            These fill in <code>{'{user: ...}'}</code> commands, so one shared snippet signs off correctly for everyone on the team.
          </>
        }
      >
        <Setting id="set-name" title="Name" hint={<code>{'{user: name}'}</code>}>
          <input
            class="input set-text-input"
            value={lib.profile.name}
            placeholder="Sam Patel"
            onInput={(e) => setProfile({ name: e.currentTarget.value })}
            {...named('set-name')}
          />
        </Setting>
        <Setting id="set-email" title="Email" hint={<code>{'{user: email}'}</code>}>
          <input
            class="input set-text-input"
            type="email"
            value={lib.profile.email}
            placeholder="sam.patel@example.com"
            onInput={(e) => setProfile({ email: e.currentTarget.value })}
            {...named('set-email')}
          />
        </Setting>
      </Group>
      <Group title="Custom properties" note="Anything else your snippets need, such as job title, direct line or team.">
        {props.map(([k, v], i) => (
          <Setting id={'set-prop-' + i} title={k} hint={<code>{`{user: ${k}}`}</code>}>
            <div class="set-pair">
              <input
                class="input set-text-input"
                value={v}
                onInput={(e) => setProp(k, e.currentTarget.value)}
                {...named('set-prop-' + i)}
              />
              <button
                class="ab-btn small ghost"
                aria-label={'Remove ' + k}
                onClick={() =>
                  update((l) => {
                    const p2 = { ...l.profile.props };
                    delete p2[k];
                    l.profile = { ...l.profile, props: p2 };
                  })
                }
              >
                Remove
              </button>
            </div>
          </Setting>
        ))}
        <form
          class="set-row set-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (newKey.trim()) {
              setProp(newKey.trim(), '');
              setNewKey('');
            }
          }}
        >
          <input
            class="input set-text-input"
            placeholder="New property, such as job title"
            aria-label="New property name"
            value={newKey}
            onInput={(e) => setNewKey(e.currentTarget.value)}
          />
          <button class="ab-btn small ghost" type="submit" disabled={!newKey.trim()}>
            Add property
          </button>
        </form>
      </Group>
    </>
  );
}
