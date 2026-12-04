// The building blocks of every Settings tab: a headed group, and a row with its name, hint and control.
import { useState } from 'preact/hooks';

/** @param {{ title: any, note?: any, children?: any, listClass?: string }} props */
export function Group({ title, note, children, listClass = '' }) {
  return (
    <section class="set-group">
      <h2 class="set-group-title">{title}</h2>
      {note && <p class="set-note">{note}</p>}
      <div class={'set-list ' + listClass}>{children}</div>
    </section>
  );
}

// stack puts the control under the text, for wide controls such as a list of apps.
/** @param {{ id: string, title: any, hint?: any, children?: any, stack?: boolean, below?: any }} props */
export function Setting({ id, title, hint, children, stack, below }) {
  return (
    <div class={'set-row' + (stack ? ' stack' : '')}>
      <div class="set-text">
        <span class="set-title" id={id}>
          {title}
        </span>
        {hint && (
          <span class="set-hint" id={id + '-hint'}>
            {hint}
          </span>
        )}
      </div>
      {children && <div class="set-control">{children}</div>}
      {below && <div class="set-below">{below}</div>}
    </div>
  );
}

// Names a control after its row, and points to the row's hint when there is one.
export const named = (id, hint = true) => ({ 'aria-labelledby': id, ...(hint ? { 'aria-describedby': id + '-hint' } : {}) });

/** @param {{ on: boolean, onChange: (on: boolean) => void, [aria: string]: any }} props */
export function Switch({ on, onChange, ...aria }) {
  return (
    <label class={'ab-toggle' + (on ? ' on' : '')}>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.currentTarget.checked)} {...aria} />
      <span class="ab-switch" aria-hidden="true" />
      {on ? 'On' : 'Off'}
    </label>
  );
}

// A list typed one item per line, saved when the box is left.
/** @param {{ value: string[], onSave: (lines: string[]) => void, placeholder?: string, [aria: string]: any }} props */
export function LinesBox({ value, onSave, placeholder, ...aria }) {
  const [text, setText] = useState(value.join('\n'));
  return (
    <textarea
      class="input mono set-lines"
      rows={3}
      value={text}
      placeholder={placeholder}
      onInput={(e) => setText(e.currentTarget.value)}
      onBlur={() =>
        onSave(
          text
            .split('\n')
            .map((x) => x.trim())
            .filter(Boolean),
        )
      }
      {...aria}
    />
  );
}
