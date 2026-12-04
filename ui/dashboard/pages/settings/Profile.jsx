// Settings, Profile: the name, email and other details snippets can fill in.
import { useState } from 'preact/hooks';
import { Group, Setting, named } from './rows.jsx';

export function ProfileSettings({ lib, update }) {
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
