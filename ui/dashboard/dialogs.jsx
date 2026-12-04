// The app's own dialogs, in place of the browser's confirm, prompt and alert boxes: they follow the
// theme, keep keyboard focus inside, and read properly with a screen reader.
//   await ask({ title, message, confirmLabel, danger })   -> true or false
//   await askText({ title, label, value, placeholder })   -> the text, or null if cancelled
//   await tell({ title, message })                         -> after the person closes it
import { useState, useEffect } from 'preact/hooks';
import { Modal } from './ui.jsx';

let push = null;

function open(d) {
  return new Promise((resolve) => {
    if (push) push({ ...d, resolve });
    // Before the dashboard has drawn, fall back to the browser's own boxes.
    else if (d.kind === 'confirm') resolve(window.confirm(d.message || d.title));
    else if (d.kind === 'text') resolve(window.prompt(d.label || d.title, d.value || ''));
    else resolve(window.alert(d.message || d.title));
  });
}

export const ask = (opts) => open({ kind: 'confirm', ...opts });
export const askText = (opts) => open({ kind: 'text', ...opts });
export const tell = (opts) =>
  open({ kind: 'tell', ...(typeof opts === 'string' ? { title: 'Something went wrong', message: opts } : opts) });

function TextDialog({ d, close }) {
  const [value, setValue] = useState(d.value || '');
  const error = d.validate ? d.validate(value) : '';
  const submit = (e) => {
    e.preventDefault();
    if (d.required !== false && !value.trim()) return;
    if (!error) close(value.trim());
  };
  return (
    <Modal
      title={d.title}
      onClose={() => close(null)}
      foot={
        <>
          <span class="spacer" />
          <button class="ab-btn ghost" type="button" onClick={() => close(null)}>
            Cancel
          </button>
          <button class="ab-btn" type="submit" form="ask-text" disabled={!!error || (d.required !== false && !value.trim())}>
            {d.confirmLabel || 'OK'}
          </button>
        </>
      }
    >
      <form id="ask-text" onSubmit={submit}>
        {d.message && <p class="muted">{d.message}</p>}
        <label class="lbl">
          {d.label}
          <input
            class="input"
            value={value}
            placeholder={d.placeholder}
            type={d.type || 'text'}
            aria-invalid={!!error}
            aria-describedby={error ? 'ask-text-error' : undefined}
            onInput={(e) => setValue(e.currentTarget.value)}
          />
        </label>
        {error && value && (
          <p id="ask-text-error" class="small warn">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

export function DialogHost() {
  const [queue, setQueue] = useState([]);
  useEffect(() => {
    push = (d) => setQueue((q) => [...q, d]);
    return () => {
      push = null;
    };
  }, []);
  const d = queue[0];
  if (!d) return null;
  const close = (v) => {
    d.resolve(v);
    setQueue((q) => q.slice(1));
  };
  if (d.kind === 'text') return <TextDialog key={queue.length} d={d} close={close} />;
  if (d.kind === 'tell')
    return (
      <Modal
        title={d.title || 'Arc Snippets'}
        onClose={() => close()}
        foot={
          <>
            <span class="spacer" />
            <button class="ab-btn" onClick={() => close()}>
              OK
            </button>
          </>
        }
      >
        <p>{d.message}</p>
      </Modal>
    );
  return (
    <Modal
      title={d.title}
      onClose={() => close(false)}
      foot={
        <>
          <span class="spacer" />
          <button class="ab-btn ghost" onClick={() => close(false)}>
            Cancel
          </button>
          <button class={'ab-btn' + (d.danger ? ' danger' : '')} onClick={() => close(true)}>
            {d.confirmLabel || 'OK'}
          </button>
        </>
      }
    >
      {d.message && <p>{d.message}</p>}
    </Modal>
  );
}
