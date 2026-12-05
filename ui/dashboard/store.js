import { useState, useEffect, useRef, useCallback } from 'preact/hooks';
import { getPlatform, loadLibrary } from '../platform.js';
import { normaliseLibrary } from '../../core/library.js';

// Holds the library, saves it (debounced) and picks up changes made elsewhere
// (the desktop popup recording usage, shared libraries, the extension syncing).
// Changes often add to the library's lists in place (an import pushes folders and snippets). Pages keep
// lists worked out from lib.folders, lib.snippets and the like until those change, so after every change
// each top-level list and record is a fresh copy, and every page sees it straight away.
export function freshen(lib) {
  for (const [key, value] of Object.entries(lib)) {
    if (Array.isArray(value)) lib[key] = value.slice();
    else if (value && typeof value === 'object') lib[key] = { ...value };
  }
  return lib;
}

export function useLibrary() {
  const [lib, setLib] = useState(null);
  const [saveError, setSaveError] = useState('');
  const libRef = useRef(null);
  const timer = useRef(null);
  const dirty = useRef(false);
  const platform = getPlatform();

  useEffect(() => {
    let off;
    loadLibrary().then((l) => {
      libRef.current = l;
      setLib({ ...l });
    });
    const offStatus = platform.onSaveStatus?.(setSaveError);
    off = platform.onChange((incoming) => {
      if (dirty.current) return; // our own pending save wins; the host merges
      const l = normaliseLibrary(incoming);
      libRef.current = l;
      setLib({ ...l });
    });
    const flush = () => {
      if (dirty.current && libRef.current) {
        save(libRef.current);
        dirty.current = false;
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      off && off();
      offStatus && offStatus();
      window.removeEventListener('beforeunload', flush);
    };
  }, []);

  const update = useCallback((mutate, { immediate = false } = {}) => {
    const l = libRef.current;
    if (!l) return;
    mutate(l);
    freshen(l);
    l.updatedAt = Date.now();
    setLib({ ...l });
    dirty.current = true;
    clearTimeout(timer.current);
    const later = () => {
      save(libRef.current);
      dirty.current = false;
    };
    if (immediate) later();
    else timer.current = setTimeout(later, 400);
  }, []);

  // A failed save is shown until a later one works. The desktop app reports its own file errors.
  function save(l) {
    Promise.resolve(platform.save(l)).then(
      () => platform.onSaveStatus || setSaveError(''),
      (e) => setSaveError((e && e.message) || 'Something stopped the save.'),
    );
  }

  return [lib, update, saveError];
}

export function useHashRoute() {
  const parse = () => (location.hash.replace(/^#\/?/, '') || 'home').split('/').map(decodeURIComponent);
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => setRoute(parse());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const go = (...parts) => {
  location.hash =
    '#/' +
    parts
      .filter((p) => p !== undefined && p !== null && p !== '')
      .map(encodeURIComponent)
      .join('/');
};

export function useToast() {
  const [msg, setMsg] = useState(null);
  const t = useRef(null);
  // toast('Saved') or toast({ text: 'Snippet deleted', action: { label: 'Undo', run } })
  const show = useCallback((m) => {
    const next = typeof m === 'string' ? { text: m } : m;
    setMsg(next);
    clearTimeout(t.current);
    t.current = setTimeout(() => setMsg(null), next.action ? 8000 : 3200);
  }, []);
  const hide = useCallback(() => {
    clearTimeout(t.current);
    setMsg(null);
  }, []);
  return [msg, show, hide];
}
