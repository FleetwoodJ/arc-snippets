// Settings, General: theme, language, notifications, time saved and updates.
import { useState, useEffect } from 'preact/hooks';
import { PRODUCT_NAME } from '../../../../core/library.js';
import { getPlatform } from '../../../platform.js';
import { buildDiagnostics } from '../../diagnostics.js';
import { resetTimeSaved } from '../TimeSaved.jsx';
import { Group, Setting, Switch, named } from './rows.jsx';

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

export function GeneralSettings({ lib, set, update, toast }) {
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
