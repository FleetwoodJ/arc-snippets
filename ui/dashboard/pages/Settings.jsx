// Settings: general, profile, command packs, AI and web addresses, and your data.
import { useState, useEffect } from 'preact/hooks';
import { H1 } from '../ui.jsx';
import { PACKS } from '../../../core/packs.js';
import { normaliseLibrary, emptyLibrary, PRODUCT_NAME } from '../../../core/library.js';
import { getPlatform } from '../../platform.js';
import { Tabs, modKey } from './common.jsx';
import { ask, tell } from '../dialogs.jsx';
import { keepCopy, listCopies, getCopy } from '../safety.js';
import { buildDiagnostics } from '../diagnostics.js';

// AI drafting is in the desktop app only, so elsewhere that tab is just about web addresses.
// The desktop app and the extension each get a tab of their own settings; the web preview has none.
const settingsTabs = (kind) => [
  ['general', 'General'],
  ...(kind === 'desktop' ? [['app', 'Desktop app']] : kind === 'extension' ? [['app', 'Browser extension']] : []),
  ['profile', 'Profile'],
  ['packs', 'Command packs'],
  ['ai', kind === 'desktop' ? 'AI and web' : 'Web addresses'],
  ['data', 'Your data'],
];

export function SettingsPage({ lib, update, route, toast }) {
  const p = getPlatform();
  const tabs = settingsTabs(p.kind);
  const tab = tabs.some(([id]) => id === route[1]) ? route[1] : 'general';
  const set = (patch) =>
    update((l) => {
      l.settings = { ...l.settings, ...patch };
    });
  return (
    <div class="page">
      <H1>Settings</H1>
      <Tabs base="settings" tabs={tabs} current={tab} />
      {tab === 'general' && <GeneralSettings lib={lib} set={set} toast={toast} />}
      {tab === 'app' && p.kind === 'desktop' && (
        <>
          {p.updates && <UpdatesPanel lib={lib} set={set} />}
          <DesktopSettings lib={lib} set={set} toast={toast} />
        </>
      )}
      {tab === 'app' && p.kind === 'extension' && <ExtensionSettings lib={lib} set={set} toast={toast} />}
      {tab === 'profile' && <ProfileSettings lib={lib} update={update} />}
      {tab === 'packs' && <PacksSettings lib={lib} update={update} />}
      {tab === 'ai' && (
        <>
          <AiSettings lib={lib} set={set} toast={toast} />
          <AllowedHosts lib={lib} set={set} />
        </>
      )}
      {tab === 'data' && <DataSettings lib={lib} update={update} toast={toast} />}
      <p class="small muted gap-top-xl settings-foot">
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
          <div>
            <h3>Expand shortcuts</h3>
            <p class="muted small">
              Turn off to pause every snippet. You can also pause from the {p.kind === 'extension' ? 'toolbar button' : 'tray icon'}.
            </p>
          </div>
          <label class={'ab-toggle big' + (s.expansionEnabled ? ' on' : '')}>
            <input type="checkbox" checked={s.expansionEnabled} onChange={(e) => set({ expansionEnabled: e.currentTarget.checked })} />
            <span class="ab-switch" aria-hidden="true" />
            {s.expansionEnabled ? 'On' : 'Paused'}
          </label>
        </div>
      </section>
      <section class="panel">
        <h3>Language and appearance</h3>
        <div class="form-grid">
          <label class="lbl">
            Date and number language
            <select class="select" value={s.locale} onChange={(e) => set({ locale: e.currentTarget.value })}>
              {[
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
              ].map(([v, l]) => (
                <option value={v}>{l}</option>
              ))}
            </select>
          </label>
          <label class="lbl">
            Appearance
            <select class="select" value={s.theme} onChange={(e) => set({ theme: e.currentTarget.value })}>
              <option value="system">Match my system</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
        </div>
      </section>
      <section class="panel">
        <h3>Time saved</h3>
        <p class="muted small">Used to work out the hours and money on the Time saved page.</p>
        <div class="form-grid">
          <label class="lbl">
            Typing speed (characters a minute)
            <input
              class="input"
              type="number"
              min="50"
              max="800"
              value={s.typingSpeed}
              onInput={(e) => set({ typingSpeed: Number(e.currentTarget.value) || 200 })}
            />
          </label>
          <label class="lbl">
            Value of an hour
            <input
              class="input"
              type="number"
              min="0"
              value={s.hourlyRate}
              onInput={(e) => set({ hourlyRate: Number(e.currentTarget.value) || 0 })}
            />
          </label>
          <label class="lbl">
            Currency
            <select class="select" value={s.currency} onChange={(e) => set({ currency: e.currentTarget.value })}>
              {['GBP', 'EUR', 'USD'].map((c) => (
                <option>{c}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {p.kind !== 'web' && (
        <section class="panel">
          <div class="panel-row">
            <div>
              <h3 id="notify-label">Notifications</h3>
              <p class="muted small">
                Problems are things that went wrong or need you, such as a shortcut that clashes. Other notifications are updates and
                changes to shared libraries.
              </p>
            </div>
            <select
              class="select narrow"
              aria-labelledby="notify-label"
              value={s.notifications}
              onChange={(e) => set({ notifications: e.currentTarget.value })}
            >
              <option value="all">Show all</option>
              <option value="problems">Problems only</option>
              <option value="off">Off</option>
            </select>
          </div>
        </section>
      )}
    </>
  );
}

function DataSettings({ lib, update, toast }) {
  const p = getPlatform();
  const [copies, setCopies] = useState(null);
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

  return (
    <>
      <section class="panel">
        <h3>Backups</h3>
        <p class="muted small">
          Your library is stored on this device and is only sent anywhere if you share it. A backup holds every snippet and setting
          {p.kind === 'desktop' ? ', but never your AI key' : ''}.
        </p>
        <div class="row gap-top">
          <button
            class="ab-btn ghost"
            onClick={() => p.saveFile(`arc-snippets-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(lib, null, 2))}
          >
            Download full backup
          </button>
          <button class="ab-btn ghost" onClick={restoreFile}>
            Restore a backup
          </button>
        </div>
      </section>
      <section class="panel">
        <h3>Automatic copies</h3>
        <p class="muted small">Kept on this device once a day, and before a restore, an import or starting again.</p>
        {copies && copies.length === 0 && <p class="empty-note">None yet.</p>}
        {copies && copies.length > 0 && (
          <ul class="copy-list">
            {copies.map((c) => (
              <li>
                <span>
                  <strong>{c.reason}</strong>
                  <span class="muted small">
                    {when(c.at)} · {c.snippets} snippet{c.snippets === 1 ? '' : 's'}
                  </span>
                </span>
                <button class="ab-btn small ghost" onClick={() => putBack(c)}>
                  Put back
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section class="panel">
        <div class="panel-row">
          <div>
            <h3>Start again</h3>
            <p class="muted small">Deletes every snippet, folder and setting on this device.</p>
          </div>
          <button class="ab-btn danger" onClick={reset}>
            Reset everything
          </button>
        </div>
      </section>
    </>
  );
}

const when = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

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
    <>
      <section class="panel">
        <h3>AI drafting</h3>
        <p class="muted small">
          Draft with AI writes a snippet from a plain description, using Claude with your own Anthropic API key. It is off until you add a
          key. The key stays on this device{p.kind === 'desktop' ? ', encrypted by your operating system' : ''}, is never synced, backed up
          or shared, and is sent only to Anthropic.
        </p>
        <div class="form-grid">
          {ai.hasKey ? (
            <div class="lbl">
              Anthropic API key
              <div class="row">
                <span class="pill">
                  <span class="led" />
                  Saved{p.kind === 'desktop' ? ' and encrypted' : ''}
                </span>
                <button class="ab-btn ghost small" disabled={busy} onClick={() => saveKey('')}>
                  Remove key
                </button>
              </div>
            </div>
          ) : (
            <label class="lbl">
              Anthropic API key
              <div class="row">
                <input
                  class="input mono"
                  type="password"
                  autocomplete="off"
                  value={key}
                  placeholder="sk-ant-..."
                  onInput={(e) => setKey(e.currentTarget.value.trim())}
                  onKeyDown={(e) => e.key === 'Enter' && key && saveKey(key)}
                />
                <button class="ab-btn small" disabled={!key || busy} onClick={() => saveKey(key)}>
                  Save key
                </button>
              </div>
            </label>
          )}
          <label class="lbl">
            Model
            <select class="select" value={ai.model} onChange={(e) => set({ ai: { ...ai, model: e.currentTarget.value } })}>
              <option value="claude-opus-5-5">Claude Opus 5.5 (recommended)</option>
              <option value="claude-sonnet-5-5">Claude Sonnet 5.5</option>
              <option value="claude-haiku-5-5">Claude Haiku 5.5</option>
            </select>
          </label>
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
        <p class="muted small">
          Snippets with {'{urlload}'} or {'{urlsend}'} can only contact a web address after you allow it, the first time a snippet asks.
          Remove any you no longer trust.
        </p>
        {hosts.length === 0 ? (
          <p class="empty-note">None allowed yet.</p>
        ) : (
          <ul class="host-list">
            {hosts.map((h) => (
              <li>
                <span class="mono">{h}</span>
                <button class="ab-btn ghost small" onClick={() => set({ allowedHosts: hosts.filter((x) => x !== h) })}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function UpdatesPanel({ lib, set }) {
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
    <section class="panel">
      <div class="panel-row">
        <div>
          <h3>Updates</h3>
          <p class="muted small" aria-live="polite">
            {line}
          </p>
          {st.error && (
            <p class="small warn" role="alert">
              {st.error}
            </p>
          )}
        </div>
        {st.status === 'available' ? (
          <button class="ab-btn" onClick={() => (st.canInstall ? u.install() : u.openPage())}>
            {st.canInstall ? 'Update now' : 'Download'}
          </button>
        ) : (
          <button class="ab-btn ghost" disabled={busy} onClick={() => u.check()}>
            Check for updates
          </button>
        )}
      </div>
      {st.status === 'downloading' && (
        <div class="progress" role="progressbar" aria-valuenow={st.progress} aria-valuemin={0} aria-valuemax={100}>
          <span style={`width:${st.progress}%`} />
        </div>
      )}
      <label class="check gap-top-s">
        <input type="checkbox" checked={auto} onChange={(e) => set({ checkUpdates: e.currentTarget.checked })} />
        <span>
          Check for updates automatically
          <br />
          <span class="muted small">
            When the app opens and once a day. Only the version number is checked, and nothing about you is sent.
          </span>
        </span>
      </label>
    </section>
  );
}

function DesktopSettings({ lib, set, toast }) {
  const d = getPlatform().desktop;
  const s = lib.settings;
  const [pair, setPair] = useState(null);
  const [apps, setApps] = useState(s.excludedApps.join('\n'));
  useEffect(() => {
    d.pairing().then(setPair);
  }, []);
  return (
    <>
      <section class="panel">
        <h3>Desktop app</h3>
        <div class="form-grid">
          <label class="lbl">
            Search snippets hotkey
            <input class="input mono" value={s.assistantHotkey} onChange={(e) => set({ assistantHotkey: e.currentTarget.value.trim() })} />
            <span class="small muted plain">For example CommandOrControl+Shift+/ or Alt+Space.</span>
          </label>
          <label class="lbl">
            Keyboard layout
            <select class="select" value={s.keyboardLayout} onChange={(e) => set({ keyboardLayout: e.currentTarget.value })}>
              <option value="uk">UK</option>
              <option value="us">US</option>
            </select>
            <span class="small muted plain">Used to read punctuation in shortcuts, such as " and @.</span>
          </label>
        </div>
        <label class="check">
          <input type="checkbox" checked={s.launchAtLogin} onChange={(e) => set({ launchAtLogin: e.currentTarget.checked })} />
          <span>Start when I sign in</span>
        </label>
        <label class="check">
          <input type="checkbox" checked={s.restoreClipboard} onChange={(e) => set({ restoreClipboard: e.currentTarget.checked })} />
          <span>
            Put my clipboard back after inserting
            <br />
            <span class="muted small">Snippets are pasted through the clipboard so formatting is kept.</span>
          </span>
        </label>
        <label class="check">
          <input
            type="checkbox"
            checked={s.ignoreBrowsersWhenExtensionConnected}
            onChange={(e) => set({ ignoreBrowsersWhenExtensionConnected: e.currentTarget.checked })}
          />
          <span>
            Let the browser extension handle Chrome and Edge when it is connected
            <br />
            <span class="muted small">Stops snippets expanding twice.</span>
          </span>
        </label>
        <label class="lbl gap-top field-max">
          Apps where shortcuts are off (one per line)
          <textarea
            class="input mono"
            rows={3}
            value={apps}
            placeholder={'KeePass.exe\nmstsc.exe'}
            onInput={(e) => setApps(e.currentTarget.value)}
            onBlur={() =>
              set({
                excludedApps: apps
                  .split('\n')
                  .map((x) => x.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
      </section>
      <section class="panel">
        <h3>Browser extension connection</h3>
        <p class="muted small">
          Paste this code into the extension's Settings to share one library between the desktop app and Chrome or Edge.
        </p>
        {pair && (
          <div class="row">
            <code class="pair-code">{pair.token}</code>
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
            {pair.connected && (
              <span class="pill">
                <span class="led" />
                Extension connected
              </span>
            )}
          </div>
        )}
      </section>
    </>
  );
}

function ExtensionSettings({ lib, set, toast }) {
  const x = getPlatform().extension;
  const s = lib.settings;
  const [status, setStatus] = useState(null);
  const [token, setToken] = useState('');
  const [sites, setSites] = useState(s.siteBlocklist.join('\n'));
  useEffect(() => {
    x.desktopStatus().then(setStatus);
  }, []);
  return (
    <>
      <section class="panel">
        <h3>Browser extension</h3>
        <p class="muted small">
          The search hotkey is {modKey()} + Shift + Space. Change it at <code>chrome://extensions/shortcuts</code> (or{' '}
          <code>edge://extensions/shortcuts</code>).
        </p>
        <label class="lbl field-max">
          Websites where shortcuts are off (one per line)
          <textarea
            class="input mono"
            rows={3}
            value={sites}
            placeholder={'example.com'}
            onInput={(e) => setSites(e.currentTarget.value)}
            onBlur={() =>
              set({
                siteBlocklist: sites
                  .split('\n')
                  .map((v) => v.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
      </section>
      <section class="panel">
        <h3>Connect to the desktop app</h3>
        {status?.connected ? (
          <div class="row">
            <span class="pill">
              <span class="led" />
              Connected. Your library is shared with the desktop app.
            </span>
            <button
              class="ab-btn small ghost"
              onClick={async () => {
                await x.disconnectDesktop();
                setStatus(await x.desktopStatus());
              }}
            >
              Disconnect
            </button>
          </div>
        ) : (
          <div class="row">
            <input
              class="input mono"
              placeholder="Code from the desktop app's Settings"
              value={token}
              onInput={(e) => setToken(e.currentTarget.value.trim())}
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
            {status?.error && <span class="warn">{status.error}</span>}
          </div>
        )}
      </section>
    </>
  );
}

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
      <section class="panel">
        <h3>Your details</h3>
        <p class="muted small">
          These fill in <code>{'{user: ...}'}</code> commands, so one shared snippet signs off correctly for everyone on the team.
        </p>
        <div class="form-grid">
          <label class="lbl">
            Name, for {'{user: name}'}
            <input
              class="input"
              value={lib.profile.name}
              placeholder="Sam Patel"
              onInput={(e) => setProfile({ name: e.currentTarget.value })}
            />
          </label>
          <label class="lbl">
            Email, for {'{user: email}'}
            <input
              class="input"
              type="email"
              value={lib.profile.email}
              placeholder="sam.patel@example.com"
              onInput={(e) => setProfile({ email: e.currentTarget.value })}
            />
          </label>
        </div>
      </section>
      <section class="panel">
        <h3>Custom properties</h3>
        <p class="muted small">
          Anything else your snippets need, such as job title, direct line or team. Use them as <code>{'{user: job title}'}</code>.
        </p>
        {props.length > 0 && (
          <ul class="prop-list">
            {props.map(([k, v]) => (
              <li>
                <span class="prop-key">{k}</span>
                <input class="input" value={v} aria-label={k} onInput={(e) => setProp(k, e.currentTarget.value)} />
                <button
                  class="ab-btn small ghost"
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
              </li>
            ))}
          </ul>
        )}
        <form
          class="row prop-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (newKey.trim()) {
              setProp(newKey.trim(), '');
              setNewKey('');
            }
          }}
        >
          <input
            class="input"
            placeholder="New property, such as job title"
            aria-label="New property name"
            value={newKey}
            onInput={(e) => setNewKey(e.currentTarget.value)}
          />
          <button class="ab-btn small ghost" type="submit" disabled={!newKey.trim()}>
            Add property
          </button>
        </form>
      </section>
    </>
  );
}

function PacksSettings({ lib, update }) {
  return (
    <>
      <p class="lede">Extra commands for your snippets. Turn on only the ones you need.</p>
      <div class="grid cols-2">
        {PACKS.map((p) => {
          const on = lib.settings.packs[p.id] === true;
          return (
            <div class="card">
              <div class="row">
                <h3 class="spacer">{p.name}</h3>
                <label class={'ab-toggle' + (on ? ' on' : '')}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) => {
                      const v = e.currentTarget.checked;
                      update((l) => {
                        l.settings.packs = { ...l.settings.packs, [p.id]: v };
                      });
                    }}
                  />
                  <span class="ab-switch" aria-hidden="true" />
                  {on ? 'On' : 'Off'}
                </label>
              </div>
              <p class="muted">{p.description}</p>
              <p class="small muted">
                <strong>Access:</strong> {p.permissions}
              </p>
              {on && (
                <table class="tbl compact">
                  <tbody>
                    {p.commands.map((c) => (
                      <tr>
                        <td>
                          <code>{c.syntax}</code>
                        </td>
                        <td class="muted small">{c.help}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
