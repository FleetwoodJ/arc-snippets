// Toolbar popup: search snippets and insert into the page, pause shortcuts, open the dashboard.
import './platform-extension.js';
import { render } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import { Assistant } from '../ui/components/FormView.jsx';
import { searchSnippets } from '../core/matcher.js';
import { loadLibrary, getPlatform } from '../ui/platform.js';
import { normaliseLibrary } from '../core/library.js';

function Action() {
  const [lib, setLib] = useState(null);
  const p = getPlatform();
  useEffect(() => {
    loadLibrary().then(setLib);
    return p.onChange((l) => setLib(normaliseLibrary(l)));
  }, []);
  useEffect(() => {
    const t = lib?.settings.theme;
    if (!t || t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  }, [lib?.settings.theme]);
  if (!lib) return null;
  const on = lib.settings.expansionEnabled;
  const toggle = async () => {
    const next = { ...lib, settings: { ...lib.settings, expansionEnabled: !on }, updatedAt: Date.now() };
    await p.save(next);
    setLib(next);
  };
  const dashboard = (route) => {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') + (route ? '#/' + route : '') });
    window.close();
  };
  const choose = async (s) => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: 'insert-snippet', snippetId: s.id }).catch(() => {});
    window.close();
  };
  return (
    <div class="popup action">
      <div class="action-head">
        <div class="lockup" aria-label="Arc Snippets">
          <img src="logos/arc-logo-light.svg" alt="Arc" />
          <span class="name">Snippets</span>
        </div>
        <span class="spacer" />
        <button class={'ab-btn small ' + (on ? 'accent' : 'ghost-dark')} onClick={toggle}>
          {on ? 'Shortcuts on' : 'Paused'}
        </button>
      </div>
      <Assistant
        library={lib}
        search={searchSnippets}
        onChoose={choose}
        onClose={() => window.close()}
        onOpenDashboard={() => dashboard('snippets')}
      />
    </div>
  );
}

render(<Action />, document.getElementById('root'));
