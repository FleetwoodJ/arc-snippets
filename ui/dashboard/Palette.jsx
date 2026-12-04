// Search from anywhere in the dashboard: Cmd+K or Ctrl+K, or the Search button in the sidebar.
// Finds snippets, pages and a few actions, and works fully from the keyboard.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { searchSnippets } from '../../core/matcher.js';
import { uid, saveSnippet } from '../../core/library.js';
import { go } from './store.js';
import { getPlatform } from '../platform.js';
import { importFromFile } from './importer.js';
import { COMMANDS } from '../commandDefs.js';

function pages(kind) {
  return [
    ['Snippets', 'snippets'],
    ['Sharing', 'sharing'],
    ['Home: try a shortcut and time saved', 'home'],
    ['Settings: General', 'settings/general'],
    ...(kind === 'desktop' || kind === 'extension' ? [['Settings: Typing', 'settings/typing']] : []),
    ['Settings: Profile', 'settings/profile'],
    [kind === 'desktop' ? 'Settings: Commands and AI' : 'Settings: Commands', 'settings/commands'],
    ['Settings: Your data', 'settings/data'],
    ['Help: Get started', 'help/start'],
    ['Help: Guide', 'help/guide'],
    ['Help: Get the apps', 'help/apps'],
  ];
}

// Individual settings, so typing "typing speed" or "backup" goes straight to the right tab.
// [label, page, extra words people may type, where it exists]
const SETTINGS = [
  ['Date and number language', 'settings/general', 'locale region format'],
  ['Appearance', 'settings/general', 'theme dark light system'],
  ['Start when I sign in', 'settings/general', 'login startup launch', 'desktop'],
  ['Notifications', 'settings/general', 'alerts', 'apps'],
  ['Updates', 'settings/general', 'version check', 'desktop'],
  ['Typing speed', 'settings/general', 'characters minute time saved'],
  ['Value of an hour', 'settings/general', 'money rate currency'],
  ['Reset time saved', 'settings/general', 'clear statistics zero figures'],
  ['Copy diagnostics', 'settings/general', 'support problem report bug version'],
  ['Search snippets hotkey', 'settings/typing', 'keyboard shortcut', 'apps'],
  ['Keyboard layout', 'settings/typing', 'uk us', 'desktop'],
  ['Put my clipboard back after inserting', 'settings/typing', 'clipboard', 'desktop'],
  ['Apps where shortcuts are off', 'settings/typing', 'exclude ignore', 'desktop'],
  ['Websites where shortcuts are off', 'settings/typing', 'exclude ignore block sites', 'extension'],
  ['Browser extension connection code', 'settings/typing', 'pair extension chrome edge', 'desktop'],
  ['Connect to the desktop app', 'settings/typing', 'pair extension', 'extension'],
  ['Your details', 'settings/profile', 'name email user'],
  ['Custom properties', 'settings/profile', 'job title phone team'],
  ['Command packs', 'settings/commands', 'gmail linkedin'],
  ['AI drafting', 'settings/commands', 'claude key', 'desktop'],
  ['Web addresses snippets can use', 'settings/commands', 'hosts urls allowed'],
  ['Backups', 'settings/data', 'export restore save'],
  ['Automatic copies', 'settings/data', 'put back daily copy'],
  ['Start again', 'settings/data', 'reset delete everything'],
];
const settingAvailable = (where, kind) => !where || where === kind || (where === 'apps' && kind !== 'web');

export function Palette({ lib, update, toast, dark, setDark, onClose }) {
  const ref = useRef(null);
  const input = useRef(null);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const kind = getPlatform().kind;

  useEffect(() => {
    const d = ref.current;
    d.showModal();
    input.current.focus();
    return () => d.open && d.close();
  }, []);

  /** @type {{ group: string, label: string, meta?: string, run: () => void }[]} */
  const items = useMemo(() => {
    const term = q.trim().toLowerCase();
    const folders = new Map(lib.folders.map((f) => [f.id, f.name]));
    const asItem = (group) => (s) => ({
      group,
      label: s.name || 'Untitled snippet',
      meta: [s.shortcut, folders.get(s.folderId)].filter(Boolean).join(' · '),
      run: () => go('snippets', s.folderId, s.id),
    });
    const found = term
      ? searchSnippets(lib, q, 8).map(({ snippet: s }) => asItem('Snippets')(s))
      : [...lib.snippets]
          .sort((a, b) => (b.updated || 0) - (a.updated || 0))
          .slice(0, 5)
          .map(asItem('Recently changed'));
    const settings = term
      ? SETTINGS.filter(([label, , words, where]) => settingAvailable(where, kind) && `${label} ${words}`.toLowerCase().includes(term))
          .slice(0, 6)
          .map(([label, path]) => ({ group: 'Settings', label, run: () => (location.hash = '#/' + path) }))
      : [];
    const commands = term
      ? COMMANDS.filter((c) => [c.label, c.id, c.desc].some((t) => (t || '').toLowerCase().includes(term)))
          .slice(0, 5)
          .map((c) => ({
            group: 'Commands',
            label: c.label,
            meta: c.id === '=' ? '{=...}' : `{${c.id}}`,
            run: () => {
              // The Guide picks this up and filters its commands table to it.
              sessionStorage.setItem('arc-guide-query', c.label);
              location.hash = '#/help/guide';
            },
          }))
      : [];
    const on = lib.settings.expansionEnabled;
    const actions = [
      {
        label: 'New snippet',
        run: () => {
          const target = [...lib.folders].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).find((f) => !f.readOnly);
          if (!target) return toast('Create a folder first');
          const id = uid('s_');
          update((l) => saveSnippet(l, { id, folderId: target.id, name: 'New snippet', shortcut: '', content: '', rich: false }), {
            immediate: true,
          });
          go('snippets', target.id, id);
        },
      },
      { label: 'Import snippets from a file', run: () => importFromFile(update, toast) },
      {
        label: on ? 'Pause shortcuts' : 'Turn shortcuts back on',
        run: () => {
          update(
            (l) => {
              l.settings = { ...l.settings, expansionEnabled: !on };
            },
            { immediate: true },
          );
          toast(on ? 'Shortcuts paused' : 'Shortcuts on');
        },
      },
      { label: dark ? 'Switch to light mode' : 'Switch to dark mode', run: () => setDark(!dark) },
    ]
      .filter((a) => !term || a.label.toLowerCase().includes(term))
      .map((a) => ({ ...a, group: 'Actions' }));
    const goTo = pages(kind)
      .filter(([label]) => !term || label.toLowerCase().includes(term))
      .map(([label, path]) => ({ group: 'Go to', label, run: () => (location.hash = '#/' + path) }));
    return term ? [...found, ...settings, ...goTo, ...commands, ...actions] : [...found, ...actions, ...goTo];
  }, [q, lib, dark]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    ref.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }, [active, items]);

  const choose = (i) => {
    const item = items[i];
    if (!item) return;
    onClose();
    item.run();
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(active);
    }
  };

  let last = '';
  return (
    <dialog class="palette" ref={ref} aria-label="Search" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <input
        ref={input}
        class="palette-input"
        type="text"
        role="combobox"
        aria-label="Search snippets, pages and actions"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={items.length ? `palette-${active}` : undefined}
        placeholder="Search snippets, pages and actions"
        autocomplete="off"
        spellcheck={false}
        value={q}
        onInput={(e) => setQ(e.currentTarget.value)}
        onKeyDown={onKey}
      />
      <ul class="palette-list" id="palette-list" role="listbox" aria-label="Results">
        {items.length === 0 && <li class="palette-empty">Nothing found.</li>}
        {items.map((it, i) => {
          const head =
            it.group !== last ? (
              <li class="palette-group" role="presentation">
                {it.group}
              </li>
            ) : null;
          last = it.group;
          return (
            <>
              {head}
              <li
                id={`palette-${i}`}
                role="option"
                aria-selected={i === active}
                class={i === active ? 'active' : ''}
                onMouseMove={() => i !== active && setActive(i)}
                onClick={() => choose(i)}
              >
                <span class="p-label">{it.label}</span>
                {it.meta && <span class="p-meta">{it.meta}</span>}
              </li>
            </>
          );
        })}
      </ul>
      <div class="palette-foot" aria-hidden="true">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> to move
        </span>
        <span>
          <kbd>Enter</kbd> to choose
        </span>
        <span>
          <kbd>Esc</kbd> to close
        </span>
      </div>
    </dialog>
  );
}
