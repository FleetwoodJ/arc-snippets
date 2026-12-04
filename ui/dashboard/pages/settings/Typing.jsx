// Settings, Typing: how the desktop app or the browser extension types snippets.
import { useState, useEffect } from 'preact/hooks';
import { getPlatform } from '../../../platform.js';
import { modKey } from '../common.jsx';
import { Group, Setting, Switch, LinesBox, named } from './rows.jsx';

export function DesktopSettings({ lib, set, toast }) {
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

export function ExtensionSettings({ lib, set, toast }) {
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
