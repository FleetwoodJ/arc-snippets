import { useEffect, useState } from 'preact/hooks';
import { useLibrary, useHashRoute, useToast, go } from './store.js';
import { Icon } from './ui.jsx';
import { DialogHost } from './dialogs.jsx';
import { getPlatform } from '../platform.js';
import { SnippetsPage } from './Snippets.jsx';
import { AnalyticsPage } from './pages/Analytics.jsx';
import { SharingPage, PrintPage } from './pages/Sharing.jsx';
import { SettingsPage } from './pages/Settings.jsx';
import { HelpPage } from './pages/Help.jsx';

const NAV = [
  ['snippets', 'Snippets'],
  ['sharing', 'Sharing'],
  ['analytics', 'Time saved'],
  ['settings', 'Settings'],
  ['help', 'Help'],
];

const PAGES = { analytics: AnalyticsPage, sharing: SharingPage, print: PrintPage, settings: SettingsPage, help: HelpPage };

// Older addresses, from before Settings and Help had tabs.
// True when the system asks for dark, kept up to date if the user changes it while the app is open.
function useSystemDark() {
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  const [dark, setDark] = useState(!!mq?.matches);
  useEffect(() => {
    if (!mq) return undefined;
    const on = (e) => setDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return dark;
}

// A switch in the sidebar. The sidebar is always Arc dark, so it has its own switch style.
const NavSwitch = ({ icon, label, checked, onChange, title }) => (
  <button class="nav-switch" role="switch" aria-checked={checked} title={title} onClick={() => onChange(!checked)}>
    <Icon name={icon} />
    <span class="nav-switch-label">{label}</span>
    <span class="nav-switch-track" aria-hidden="true" />
  </button>
);

// Desktop app only: whether shortcuts can work (macOS permission, keyboard listener running).
function useShortcutHealth() {
  const d = getPlatform().desktop;
  const [health, setHealth] = useState(null);
  useEffect(() => {
    if (!d?.status) return undefined;
    const check = () => d.status().then((s) => setHealth({ ok: s.hookRunning !== false && (s.os !== 'mac' || s.accessibility) }), () => {});
    check();
    const t = setInterval(check, 5000);
    return () => clearInterval(t);
  }, []);
  return health;
}

const MOVED = { templates: 'snippets', home: 'help/start', apps: 'help/apps', profile: 'settings/profile', packs: 'settings/packs' };

export function App() {
  const [lib, update] = useLibrary();
  const route = useHashRoute();
  const [toastMsg, toast, hideToast] = useToast();
  const systemDark = useSystemDark();
  const health = useShortcutHealth();

  useEffect(() => {
    if (!lib) return;
    const t = lib.settings.theme;
    if (t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  }, [lib?.settings.theme]);

  useEffect(() => {
    if (lib && !lib.onboarded && !location.hash) go('help', 'start');
  }, [!!lib]);
  useEffect(() => {
    if (MOVED[route[0]]) location.replace('#/' + MOVED[route[0]]);
  }, [route[0]]);
  useEffect(() => {
    if (lib && route[0] === 'sharing' && lib.notifications.some((n) => !n.read))
      update((l) => {
        l.notifications = l.notifications.map((n) => ({ ...n, read: true }));
      });
  }, [route[0], lib?.notifications.length]);

  if (!lib)
    return (
      <div class="loading" role="status">
        Loading your snippets
      </div>
    );

  const page = route[0] || 'snippets';
  const Page = PAGES[page];
  const unread = lib.notifications.filter((n) => !n.read).length;
  const broken = lib.subscriptions.filter((s) => s.error).length;
  const active = page === 'print' ? 'sharing' : page;
  const on = lib.settings.expansionEnabled;
  const theme = lib.settings.theme;
  const dark = theme === 'dark' || (theme === 'system' && systemDark);

  return (
    <div class="app">
      <nav class="nav" aria-label="Main">
        <div class="brand" aria-label="Arc Snippets">
          <img src="logos/arc-logo-light.svg" alt="Arc" />
          <span>Snippets</span>
        </div>
        {NAV.map(([id, label]) => (
          <a href={'#/' + id} class={active === id ? 'active' : ''} aria-current={active === id ? 'page' : undefined}>
            <Icon name={id} />
            <span class="nav-label">{label}</span>
            {id === 'sharing' && broken > 0 && (
              <span class="badge bad" title="A shared library needs attention">
                !<span class="sr-only"> A shared library needs attention</span>
              </span>
            )}
            {id === 'sharing' && !broken && unread > 0 && (
              <span class="badge">
                {unread}
                <span class="sr-only"> new changes</span>
              </span>
            )}
          </a>
        ))}
        <div class="spacer" />
        {health && !health.ok && (
          <a class="nav-alert" href="#/help/start">
            <span class="nav-alert-dot" aria-hidden="true" />
            <span class="nav-label">Shortcuts are not working. Fix this</span>
          </a>
        )}
        <div class="nav-foot">
          <NavSwitch
            icon="power"
            label={on ? 'Shortcuts on' : 'Shortcuts paused'}
            checked={on}
            title={on ? 'Pause all shortcuts' : 'Turn shortcuts back on'}
            onChange={(v) => {
              update(
                (l) => {
                  l.settings = { ...l.settings, expansionEnabled: v };
                },
                { immediate: true },
              );
              toast(v ? 'Shortcuts on' : 'Shortcuts paused');
            }}
          />
          <NavSwitch
            icon="moon"
            label="Dark mode"
            checked={dark}
            title="Switch between light and dark. To follow your computer instead, choose Match my system in Settings."
            onChange={(v) =>
              update((l) => {
                l.settings = { ...l.settings, theme: v ? 'dark' : 'light' };
              })
            }
          />
        </div>
      </nav>
      <main class="main" id="main">
        {page === 'snippets' || !Page ? (
          <SnippetsPage lib={lib} update={update} route={page === 'snippets' ? route : ['snippets']} toast={toast} />
        ) : (
          <Page lib={lib} update={update} route={route} toast={toast} />
        )}
      </main>
      {/* Always present, so screen readers announce each new message */}
      <div class="toast-region" role="status" aria-live="polite">
        {toastMsg && (
          <div class="toast">
            <span>{toastMsg.text}</span>
            {toastMsg.action && (
              <button
                class="toast-action"
                onClick={() => {
                  hideToast();
                  toastMsg.action.run();
                }}
              >
                {toastMsg.action.label}
              </button>
            )}
          </div>
        )}
      </div>
      <DialogHost />
    </div>
  );
}
