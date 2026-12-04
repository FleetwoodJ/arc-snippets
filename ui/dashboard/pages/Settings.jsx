// Settings: five tabs of short lists. Each setting is one row: its name and a short hint on the left,
// its control on the right. Groups are headed, and a group's note says what the whole group is for.
// Each tab is in its own file under settings/.
import { H1 } from '../ui.jsx';
import { getPlatform } from '../../platform.js';
import { Tabs } from './common.jsx';
import { GeneralSettings } from './settings/General.jsx';
import { DesktopSettings, ExtensionSettings } from './settings/Typing.jsx';
import { ProfileSettings } from './settings/Profile.jsx';
import { PacksSettings, AiSettings, AllowedHosts } from './settings/Commands.jsx';
import { DataSettings } from './settings/Data.jsx';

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
