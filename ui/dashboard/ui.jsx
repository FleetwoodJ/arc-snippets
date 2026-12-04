import { useEffect, useMemo, useRef, useState } from 'preact/hooks';

let modalCount = 0;
/** @param {{ title: any, children?: any, foot?: any, onClose: () => void, wide?: boolean }} props */
export function Modal({ title, children, foot, onClose, wide }) {
  const ref = useRef(null);
  const headId = useMemo(() => 'modal-title-' + ++modalCount, []);
  useEffect(() => {
    const prev = /** @type {HTMLElement | null} */ (document.activeElement);
    const el = /** @type {HTMLElement | null} */ (ref.current?.querySelector('input, textarea, select, button:not(.x)'));
    el && el.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose && onClose();
      }
      // Keep Tab inside the dialog
      if (e.key === 'Tab' && ref.current) {
        const items = [...ref.current.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
          (x) => !x.disabled && x.offsetParent !== null,
        );
        if (!items.length) return;
        const first = items[0],
          last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        } else if (!ref.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev && prev.focus && prev.focus();
    };
  }, []);
  return (
    <div
      class="backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div class={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-labelledby={headId} ref={ref}>
        <div class="modal-head">
          <h2 id={headId}>{title}</h2>
          {onClose && (
            <button class="x" aria-label="Close" onClick={onClose}>
              ×
            </button>
          )}
        </div>
        <div class="modal-body">{children}</div>
        {foot && <div class="modal-foot">{foot}</div>}
      </div>
    </div>
  );
}

export const H1 = ({ children }) => (
  <h1>
    {children}
    <span class="dot">.</span>
  </h1>
);

const ICONS = {
  snippets: 'M4 6h16M4 12h10M4 18h7',
  templates: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  packs: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  analytics: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  sharing: 'M8 12a3 3 0 1 1 0-.01M18 6a3 3 0 1 1 0-.01M18 18a3 3 0 1 1 0-.01M10.6 10.7l4.8-3M10.6 13.3l4.8 3',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
  apps: 'M3 5h18v11H3zM8 21h8M12 16v5',
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  power: 'M12 3v8M6.4 6.6a8 8 0 1 0 11.2 0',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
  pointer: 'M5 3l6 16 2.2-6.8L20 10z',
  window: 'M3 4h18v16H3zM3 9h18M7 6.5h.01',
  laptop: 'M5 5h14v10H5zM2 19h20',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
};
export const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

// A size remembered on this computer only (layout is per screen, so it is not synced with the library).
export function useStoredNumber(key, fallback) {
  const read = () => {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  const [value, setValue] = useState(read);
  const save = (v) => {
    setValue(v);
    try {
      if (v === fallback) localStorage.removeItem(key);
      else localStorage.setItem(key, String(Math.round(v * 10) / 10));
    } catch {
      // a full browser store only means the size is not remembered
    }
  };
  return [value, save];
}

/**
 * A drag handle on the line between two columns. Arrow keys move it, Home and End go to the limits,
 * and double-clicking puts it back to the starting size.
 * @param {{ label: string, value: number, min: number, max: number, step: number, unit: string,
 *   fromPointer: (clientX: number) => number, onChange: (v: number) => void, onReset: () => void }} props
 */
export function Resizer({ label, value, min, max, step, unit, fromPointer, onChange, onReset }) {
  const clamp = (v) => Math.min(max, Math.max(min, v));
  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing');
    const move = (ev) => onChange(clamp(fromPointer(ev.clientX)));
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing');
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const onKeyDown = (e) => {
    const next = { ArrowLeft: value - step, ArrowRight: value + step, Home: min, End: max }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onChange(clamp(next));
  };
  return (
    <div
      class="resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={Math.round(min)}
      aria-valuemax={Math.round(max)}
      aria-valuetext={`${Math.round(value)}${unit}`}
      tabIndex={0}
      title="Drag to resize. Double-click to reset."
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDblClick={onReset}
    />
  );
}
