// Command catalogue: drives the editor's insert menu, the insert dialogs and the reference in Help.
import { escapeSetting } from '../core/template.js';

export const COMMAND_GROUPS = [
  { id: 'forms', label: 'Form fields' },
  { id: 'dynamic', label: 'Dynamic content' },
  { id: 'rules', label: 'Rules and formulas' },
  { id: 'autopilot', label: 'Autopilot' },
  { id: 'data', label: 'Data from other places' },
  { id: 'layout', label: 'Links, images and notes' },
];

export const COMMANDS = [
  {
    id: 'formtext',
    group: 'forms',
    label: 'Text field',
    desc: 'A single-line field to fill in when the snippet is inserted.',
    example: '{formtext: name=first name; default=there}',
    fields: [
      { key: 'name', label: 'Name', help: 'Fields with the same name share a value. Use the name in formulas.' },
      { key: 'default', label: 'Default value' },
      { key: 'cols', label: 'Width in characters', type: 'number' },
      {
        key: 'validate',
        label: 'Validation',
        type: 'select',
        options: ['', 'required', 'number', 'email', 'url', 'phone'],
        help: 'Insertion is blocked until the value passes.',
      },
    ],
  },
  {
    id: 'formparagraph',
    group: 'forms',
    label: 'Paragraph field',
    desc: 'A multi-line field.',
    example: '{formparagraph: name=notes; rows=3; cols=40}',
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'default', label: 'Default value', type: 'textarea' },
      { key: 'rows', label: 'Rows', type: 'number', default: '3' },
      { key: 'cols', label: 'Width in characters', type: 'number' },
      { key: 'validate', label: 'Validation', type: 'select', options: ['', 'required', 'email', 'url'] },
    ],
  },
  {
    id: 'formmenu',
    group: 'forms',
    label: 'Drop-down menu',
    desc: 'Choose one option, or several with "Allow multiple".',
    example: '{formmenu: Red; Green; Blue; name=colour; default=Green}',
    fields: [
      {
        key: '_items',
        label: 'Options',
        type: 'list',
        positional: true,
        default: 'Option one\nOption two\nOption three',
        help: 'One option per line.',
      },
      { key: 'name', label: 'Name' },
      { key: 'default', label: 'Default option' },
      { key: 'multiple', label: 'Allow multiple', type: 'bool' },
      {
        key: 'formatter',
        label: 'Formatter',
        formula: true,
        placeholder: '(items) -> join(items, "ARC_AND")',
        help: 'Optional formula applied to the chosen value.',
      },
    ],
  },
  {
    id: 'formdate',
    group: 'forms',
    label: 'Date or time picker',
    desc: 'Pick a date, time or both. The format sets what is inserted.',
    example: '{formdate: D MMMM YYYY; name=start; default={time: YYYY-MM-DD; shift=+7D}}',
    fields: [
      {
        key: '_format',
        label: 'Format',
        positional: true,
        default: 'D MMMM YYYY',
        help: 'For example D MMMM YYYY, DD/MM/YYYY, HH:mm or dddd D MMM [at] HH:mm.',
      },
      { key: 'name', label: 'Name' },
      { key: 'default', label: 'Default', help: 'YYYY-MM-DD, HH:mm, or a {time} command.' },
      { key: 'start', label: 'Earliest allowed' },
      { key: 'end', label: 'Latest allowed' },
    ],
  },
  {
    id: 'formtoggle',
    group: 'forms',
    label: 'Toggle section',
    desc: 'Show or hide a block of text with a switch.',
    block: 'endformtoggle',
    example: '{formtoggle: name=Include discount; default=yes}Use code SAVE10 for 10% off.{endformtoggle}',
    fields: [
      { key: 'name', label: 'Label', default: 'Include this' },
      { key: 'default', label: 'On by default', type: 'bool', default: 'yes' },
    ],
  },
  {
    id: 'time',
    group: 'dynamic',
    label: 'Date and time',
    desc: 'Today, now, or a shifted date such as next Monday or in 30 days.',
    example: '{time: dddd D MMMM; shift=+3B}',
    fields: [
      { key: '_format', label: 'Format', positional: true, default: 'D MMMM YYYY' },
      {
        key: 'shift',
        label: 'Shift',
        placeholder: '+7D, +3B, -1M, >MON, <M',
        help: 'Units: s m h D W M Q Y, and B for working days. < goes to the start, > to the end or next weekday.',
      },
      { key: 'at', label: 'Date to use', placeholder: 'Leave blank for now' },
      { key: 'pattern', label: 'Pattern of "Date to use"', placeholder: 'DD/MM/YYYY' },
      { key: 'locale', label: 'Language', placeholder: 'en-GB, fr, de' },
    ],
  },
  { id: 'clipboard', group: 'dynamic', label: 'Clipboard', desc: 'Whatever you last copied.', example: '{clipboard}', fields: [] },
  {
    id: 'cursor',
    group: 'dynamic',
    label: 'Cursor position',
    desc: 'Where the cursor ends up after inserting. One per snippet.',
    example: 'Hi {cursor},',
    fields: [],
  },
  {
    id: 'import',
    group: 'dynamic',
    label: 'Insert another snippet',
    desc: 'Reuse a snippet inside this one, such as a signature.',
    example: '{import: /sig}',
    fields: [{ key: '_shortcut', label: 'Shortcut of the snippet', positional: true, default: '/sig' }],
  },
  {
    id: 'user',
    group: 'dynamic',
    label: 'User detail',
    desc: "Your name, email or a custom property from Profile, so shared snippets fill in each person's details.",
    example: '{user: name}',
    fields: [
      { key: '_prop', label: 'Property', positional: true, default: 'name', help: 'name, email, or any property you add in Profile.' },
    ],
  },
  {
    id: 'snippet',
    group: 'dynamic',
    label: 'Snippet details',
    desc: 'The shortcut you typed, the snippet name or its folder.',
    example: '{snippet: trigger}',
    fields: [
      {
        key: '_prop',
        label: 'Detail',
        positional: true,
        type: 'select',
        options: ['trigger', 'shortcut', 'name', 'folder', 'id'],
        default: 'trigger',
      },
    ],
  },
  {
    id: '=',
    group: 'rules',
    label: 'Formula',
    desc: 'Calculate a value: maths, text, dates and lists. Use field names as variables.',
    example: '{=price * 1.2; format=$,.2f}',
    fields: [
      { key: '_formula', label: 'Formula', positional: true, formula: true, default: 'price * 1.2' },
      {
        key: 'format',
        label: 'Number format',
        placeholder: '$,.2f  ,.0f  .1%',
        help: '$ adds the currency, a comma groups thousands, .2f gives two decimals.',
      },
    ],
  },
  {
    id: 'if',
    group: 'rules',
    label: 'If / else rule',
    desc: 'Show different text depending on a condition.',
    block: 'endif',
    example: '{if: total > 100}Free delivery{else}Delivery is £4.99{endif}',
    fields: [
      { key: '_cond', label: 'Condition', positional: true, formula: true, default: 'total > 100' },
      { key: '_else', label: 'Add an else part', type: 'bool', default: 'yes' },
    ],
  },
  {
    id: 'repeat',
    group: 'rules',
    label: 'Repeat',
    desc: 'Repeat a block a number of times or once per item in a list.',
    block: 'endrepeat',
    example: '{repeat: for item in ["Laptop", "Phone"]}→ {=item}\n{endrepeat}',
    fields: [{ key: '_formula', label: 'Times, or "for x in list"', positional: true, formula: true, default: '3' }],
  },
  {
    id: 'error',
    group: 'rules',
    label: 'Validation message',
    desc: 'Warn, or stop insertion until something is fixed. Usually inside an {if}.',
    example: '{if: name = ""}{error: Please enter a name; block=yes}{endif}',
    fields: [
      { key: '_msg', label: 'Message', positional: true, default: 'Please check this snippet' },
      { key: 'block', label: 'Block insertion', type: 'bool', default: 'yes' },
      { key: 'type', label: 'Type', type: 'select', options: ['error', 'warning', 'info', 'success'] },
    ],
  },
  {
    id: 'run',
    group: 'rules',
    label: 'Run code once',
    desc: 'Set up values when the form opens. Fields can then edit them.',
    example: '{run: count = 1}',
    fields: [{ key: '_code', label: 'Code', positional: true, formula: true, type: 'textarea', default: 'count = 1' }],
  },
  {
    id: 'button',
    group: 'rules',
    label: 'Button',
    desc: 'A button in the form that runs code when clicked.',
    example: '{button: count = count + 1; label=Add one}',
    fields: [
      { key: '_code', label: 'Code', positional: true, formula: true, type: 'textarea', default: 'count = count + 1' },
      { key: 'label', label: 'Label', default: 'Add one' },
    ],
  },
  {
    id: 'key',
    group: 'autopilot',
    label: 'Press a key',
    desc: 'Press Tab, Enter or a shortcut, for example to move to the next field.',
    example: 'Subject line{key: tab}Message body',
    fields: [
      {
        key: '_key',
        label: 'Key',
        positional: true,
        default: 'tab',
        help: 'tab, enter, space, backspace, leftarrow, rightarrow, uparrow, downarrow, or a combination such as ctrl-s.',
      },
      { key: 'mac', label: 'On macOS use', placeholder: 'cmd-s' },
      { key: 'times', label: 'Times', type: 'number' },
    ],
  },
  {
    id: 'wait',
    group: 'autopilot',
    label: 'Wait',
    desc: 'Pause before the next action, so a page can load.',
    example: '{wait: delay=1s}',
    fields: [{ key: 'delay', label: 'Delay', default: '1s', placeholder: '500ms, 1s, 2.5s' }],
  },
  {
    id: 'click',
    group: 'autopilot',
    label: 'Click an element',
    desc: 'Click a button or link on the page (browser extension only).',
    example: '{click: selector=button[type=submit]}',
    fields: [
      { key: 'selector', label: 'CSS selector', placeholder: '#send, .submit, button[aria-label="Send"]' },
      { key: 'maxdelay', label: 'Wait up to', placeholder: '1s' },
      { key: 'page', label: 'In another tab matching', placeholder: 'https://crm.example.com/*' },
    ],
  },
  {
    id: 'site',
    group: 'data',
    label: 'Read from website',
    desc: 'Pull text from the page you are on: the URL, title, selection or any element (browser extension).',
    example: '{site: text; selector=h1}',
    fields: [
      {
        key: '_type',
        label: 'What to read',
        positional: true,
        type: 'select',
        options: [
          'url',
          'domain',
          'path',
          'title',
          'selection',
          'text',
          'html',
          'fieldtext',
          'fieldleft',
          'fieldright',
          'query',
          'hash',
          'protocol',
        ],
        default: 'title',
      },
      { key: 'selector', label: 'CSS selector (for text or html)' },
      { key: 'multiple', label: 'All matches as a list', type: 'bool' },
      { key: 'page', label: 'From another tab matching', placeholder: 'https://crm.example.com/*' },
    ],
  },
  {
    id: 'urlload',
    group: 'data',
    label: 'Load from a URL',
    desc: 'Fetch data from an API or web address and use it in formulas.',
    example: '{urlload: https://api.example.com/item/{=id}; done=(res) -> ["title": fromjson(res).title]}',
    fields: [
      { key: '_url', label: 'URL', positional: true, default: 'https://' },
      {
        key: 'done',
        label: 'When loaded',
        formula: true,
        placeholder: '(res, status) -> ["value": fromjson(res).name]',
        help: 'Return a keyed list; each key becomes a variable.',
      },
      { key: 'method', label: 'Method', type: 'select', options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] },
      { key: 'headers', label: 'Headers', placeholder: 'Authorization=Bearer abc,Accept=application/json' },
      { key: 'body', label: 'Body' },
    ],
  },
  {
    id: 'urlsend',
    group: 'data',
    label: 'Send to a URL',
    desc: 'Send data to a web address when the snippet is inserted, such as logging to a webhook.',
    example: '{urlsend: https://hooks.example.com/log; method=POST; body={=name}}',
    fields: [
      { key: '_url', label: 'URL', positional: true, default: 'https://' },
      { key: 'method', label: 'Method', type: 'select', options: ['POST', 'PUT', 'GET'] },
      { key: 'body', label: 'Body' },
      { key: 'headers', label: 'Headers' },
    ],
  },
  {
    id: 'link',
    group: 'layout',
    label: 'Link',
    desc: 'A link whose address can include field values. Best in rich text snippets.',
    block: 'endlink',
    example: '{link: https://example.com/order/{=order}}View order{endlink}',
    fields: [
      { key: '_url', label: 'Address', positional: true, default: 'https://' },
      { key: '_text', label: 'Link text', default: 'Link text' },
    ],
  },
  {
    id: 'image',
    group: 'layout',
    label: 'Image',
    desc: 'An image from a web address, which can be dynamic. Rich text snippets only.',
    example: '{image: https://example.com/logo.png; width=120}',
    fields: [
      { key: '_src', label: 'Image address', positional: true, default: 'https://' },
      { key: 'width', label: 'Width', type: 'number' },
      { key: 'alt', label: 'Description' },
    ],
  },
  {
    id: 'note',
    group: 'layout',
    label: 'Note',
    desc: 'Instructions shown in the form but not inserted.',
    block: 'endnote',
    example: '{note}Check the order number first.{endnote}',
    fields: [
      { key: '_text', label: 'Note text', default: 'Check before sending' },
      { key: 'color', label: 'Colour', type: 'select', options: ['', 'red', 'yellow', 'green'] },
      { key: 'insert', label: 'Also insert it', type: 'bool' },
    ],
  },
];

const fmtBool = (v) => (v === true || v === 'yes' ? 'yes' : 'no');

export function buildCommand(def, values) {
  const v = (k) => values[k] ?? def.fields.find((f) => f.key === k)?.default ?? '';
  const parts = [];
  for (const f of def.fields.filter((x) => x.positional)) {
    const val = String(v(f.key));
    if (f.type === 'list')
      parts.push(
        ...val
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean)
          .map(escapeSetting),
      );
    else parts.push(f.formula ? val : escapeSetting(val));
  }
  for (const f of def.fields.filter((x) => !x.positional && !x.key.startsWith('_'))) {
    let val = values[f.key];
    if (val === undefined) val = f.default;
    if (val === undefined || val === '' || (f.type === 'bool' && fmtBool(val) === 'no' && f.default !== 'yes')) continue;
    if (f.type === 'bool') val = fmtBool(val);
    else if (f.key === 'validate') val = `["${val}"]`;
    else if (!f.formula && !/^\{.*\}$/.test(String(val))) val = escapeSetting(val);
    parts.push(`${f.key}=${val}`);
  }
  const name = def.id;
  let open = name === '=' ? `{=${parts.join('; ')}}` : parts.length ? `{${name}: ${parts.join('; ')}}` : `{${name}}`;
  if (!def.block) return open;
  const inner = String(
    values._text ??
      def.fields.find((f) => f.key === '_text')?.default ??
      (name === 'if' ? 'Shown when true' : name === 'repeat' ? 'Repeated text ' : 'Your text'),
  );
  if (name === 'if' && fmtBool(v('_else')) === 'yes') return `${open}${inner}{else}Shown otherwise{endif}`;
  return `${open}${inner}{${def.block}}`;
}

export const FORMULA_FUNCTIONS = [
  [
    'Maths',
    'round(x, digits) floor(x) ceil(x) abs(x) sqrt(x) log(x) ln(x) exp(x) remainder(x, y) max(...) min(...) iseven(x) isodd(x) random() base(x, base, padding) sin cos tan asin acos atan',
  ],
  [
    'Statistics',
    'sum(list) average(list) median(list) stddevpop stddevsamp variancepop variancesamp normdist norminv ztest tdist tinv ttest',
  ],
  [
    'Text',
    'concat(...) lower(x) upper(x) proper(x) trim(x) left(x, n) right(x, n) substring(x, start, length) replace(x, find, with) len(x) contains(x, v) startswith endswith search(x, v) split(x, delimiter) reverse(x) levenshtein(a, b) comparestrings(a, b)',
  ],
  ['Regular expressions', 'testregex(x, re, flags) extractregex(x, re, flags) extractregexall replaceregex(x, re, with, flags) splitregex'],
  [
    'Dates',
    'today() now() datetimeformat(date, format) datetimeparse(text, format) datetimeadd(date, amount, "D") datetimediff(a, b, "D")',
  ],
  [
    'Lists',
    'count(list) includes(list, v) location(list, v) join(list, ", ") sort(list, fn) filter(list, fn) map(list, fn) reduce(list, start, fn) find(list, fn) any every seq(start, end, step) slice(list, start, end) unique(list) merge(...) keys(list) randomitem(list)',
  ],
  ['Information and errors', 'isnumber(x) isboolean(x) islist(x) iserror(x) catch(x, fallback) error(message)'],
  ['Data', 'fromjson(text) tojson(value) fromcsv(text) tocsv(list) urlencode(x) urldecode(x) base64encode(x) base64decode(x)'],
];
