// Home: where the dashboard opens. A box to try shortcuts, the library at a glance, and Time saved.
import { H1 } from '../ui.jsx';
import { go } from '../store.js';
import { uid, saveSnippet } from '../../../core/library.js';
import { getPlatform } from '../../platform.js';
import { importFromFile } from '../importer.js';
import { AccessibilityCard, TryIt } from './GetStarted.jsx';
import { TimeSaved } from './TimeSaved.jsx';
import { fmtInt } from './common.jsx';

function greeting(name) {
  const h = new Date().getHours();
  const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const first = (name || '').trim().split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}

export function HomePage({ lib, update, toast }) {
  const p = getPlatform();
  const count = lib.snippets.length;
  const recent = [...lib.snippets].sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 3);
  const newSnippet = () => {
    const folder = lib.folders.find((f) => !f.readOnly) || lib.folders[0];
    const id = uid('s_');
    update((l) => saveSnippet(l, { id, folderId: folder.id, name: 'New snippet', shortcut: '', content: '', rich: false }), {
      immediate: true,
    });
    go('snippets', folder.id, id);
  };
  return (
    <div class="page home">
      <H1>{greeting(lib.profile?.name)}</H1>
      {p.kind === 'desktop' && p.desktop && <AccessibilityCard />}
      <div class="home-top">
        <section class="card" aria-labelledby="try-it">
          <h2 id="try-it" class="flush">
            Try a shortcut
          </h2>
          <p class="muted small">Type a shortcut here to see what it does in any other app.</p>
          <TryIt lib={lib} />
        </section>
        <section class="card home-library" aria-labelledby="your-snippets">
          <h2 id="your-snippets" class="flush">
            Your snippets
          </h2>
          {count ? (
            <>
              <p class="home-count">
                <span class="v">{fmtInt(count)}</span>
                <span class="muted small">
                  {count === 1 ? 'snippet' : 'snippets'} in {lib.folders.length} {lib.folders.length === 1 ? 'folder' : 'folders'}
                </span>
              </p>
              <div class="home-recent">
                <h3 class="muted small">Recently changed</h3>
                <ul>
                  {recent.map((s) => (
                    <li>
                      <a href={`#/snippets/${s.folderId}/${s.id}`}>{s.name || 'Untitled snippet'}</a>
                      {s.shortcut && <span class="mono small muted">{s.shortcut}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <p class="muted small">
              No snippets yet. Make one, or see the three steps in <a href="#/help/start">Get started</a>.
            </p>
          )}
          <div class="row">
            <button class={'ab-btn small' + (count ? ' ghost' : '')} onClick={newSnippet}>
              {count ? 'New snippet' : 'Make your first snippet'}
            </button>
            <button class="ab-btn small ghost" onClick={() => importFromFile(update, toast).then((ids) => ids && go('snippets', ids[0]))}>
              Import
            </button>
          </div>
        </section>
      </div>
      <TimeSaved lib={lib} update={update} toast={toast} />
    </div>
  );
}
