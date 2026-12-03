import { useEffect } from 'preact/hooks';
import { useLibrary, useHashRoute, useToast, go } from './store.js';
import { Icon } from './ui.jsx';
import { SnippetsPage } from './Snippets.jsx';
import { TemplatesPage, AnalyticsPage, SharingPage, PrintPage, SettingsPage, HelpPage } from './Pages.jsx';
import { getPlatform } from '../platform.js';

const NAV = [
  ['snippets', 'Snippets'],
  ['templates', 'Templates'],
  ['sharing', 'Sharing'],
  ['analytics', 'Time saved'],
  ['settings', 'Settings'],
  ['help', 'Help'],
];

const PAGES = { templates: TemplatesPage, analytics: AnalyticsPage, sharing: SharingPage, print: PrintPage, settings: SettingsPage, help: HelpPage };

// Older addresses, from before Settings and Help had tabs.
const MOVED = { home: 'help/start', apps: 'help/apps', profile: 'settings/profile', packs: 'settings/packs' };

export function App() {
  const [lib, update] = useLibrary();
  const route = useHashRoute();
  const [toastMsg, toast] = useToast();
  const p = getPlatform();

  useEffect(() => {
    if (!lib) return;
    const t = lib.settings.theme;
    if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  }, [lib?.settings.theme]);

  useEffect(() => { if (lib && !lib.onboarded && !location.hash) go('help', 'start'); }, [!!lib]);
  useEffect(() => { if (MOVED[route[0]]) location.replace('#/' + MOVED[route[0]]); }, [route[0]]);
  useEffect(() => {
    if (lib && route[0] === 'sharing' && lib.notifications.some((n) => !n.read)) update((l) => { l.notifications = l.notifications.map((n) => ({ ...n, read: true })); });
  }, [route[0], lib?.notifications.length]);

  if (!lib) return <div class="loading" role="status">Loading your snippets</div>;

  const page = route[0] || 'snippets';
  const Page = PAGES[page];
  const unread = lib.notifications.filter((n) => !n.read).length;
  const active = page === 'print' ? 'sharing' : page;
  const on = lib.settings.expansionEnabled;

  return (
    <div class="app">
      <nav class="nav" aria-label="Main">
        <div class="brand" aria-label="Arc Snippets"><img src="logos/arc-logo-light.svg" alt="Arc" /><span>Snippets</span></div>
        {NAV.map(([id, label]) => (
          <a href={'#/' + id} class={active === id ? 'active' : ''} aria-current={active === id ? 'page' : undefined}>
            <Icon name={id} /><span>{label}</span>
            {id === 'sharing' && unread > 0 && <span class="badge">{unread}</span>}
          </a>
        ))}
        <div class="spacer" />
        <button class="status" style="background:none;border:0;cursor:pointer;text-align:left;font:inherit" title={on ? 'Pause all shortcuts' : 'Turn shortcuts back on'}
          onClick={() => { update((l) => { l.settings = { ...l.settings, expansionEnabled: !on }; }, { immediate: true }); toast(on ? 'Shortcuts paused' : 'Shortcuts on'); }}>
          <span class={'led' + (on ? '' : ' off')} /><span>{on ? 'Shortcuts on' : 'Shortcuts paused'}</span>
        </button>
        <div class="status small"><span>{p.kind === 'desktop' ? 'Desktop app' : p.kind === 'extension' ? 'Browser extension' : 'Web preview'} · free, no limits</span></div>
      </nav>
      <main class="main" id="main">
        {page === 'snippets' || !Page
          ? <SnippetsPage lib={lib} update={update} route={page === 'snippets' ? route : ['snippets']} toast={toast} />
          : <Page lib={lib} update={update} route={route} toast={toast} />}
      </main>
      {toastMsg && <div class="toast" role="status">{toastMsg}</div>}
    </div>
  );
}
