// Settings, Commands (and AI in the desktop app): command packs, AI drafting and allowed websites.
import { useState } from 'preact/hooks';
import { PACKS } from '../../../../core/packs.js';
import { getPlatform } from '../../../platform.js';
import { tell } from '../../dialogs.jsx';
import { Group, Setting, Switch, named } from './rows.jsx';

export function AiSettings({ lib, set, toast }) {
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
      <Setting
        id="set-model"
        title="Model"
        hint="Haiku is quick and uses the least of your Anthropic usage. Sonnet and Opus write more carefully but use more."
      >
        <select
          class="select"
          value={ai.model}
          onChange={(e) => set({ ai: { ...ai, model: e.currentTarget.value } })}
          {...named('set-model')}
        >
          <option value="claude-haiku-5-5">Claude Haiku 5.5 (recommended)</option>
          <option value="claude-sonnet-5-5">Claude Sonnet 5.5</option>
          <option value="claude-opus-5-5">Claude Opus 5.5</option>
        </select>
      </Setting>
    </Group>
  );
}

export function AllowedHosts({ lib, set }) {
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

export function PacksSettings({ lib, update }) {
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
