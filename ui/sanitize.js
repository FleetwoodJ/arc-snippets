// Cleans rich snippet HTML before it is shown or inserted anywhere. Snippets can come from shared
// libraries and imported files, so their HTML is untrusted: only formatting survives, never script.
const KEEP = new Set([
  'a',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'sub',
  'sup',
  'small',
  'mark',
  'font',
  'span',
  'div',
  'p',
  'br',
  'hr',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'pre',
  'code',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'img',
]);
// Removed together with everything inside them.
const DROP = new Set([
  'script',
  'style',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'svg',
  'math',
  'form',
  'input',
  'textarea',
  'button',
  'select',
  'option',
  'link',
  'meta',
  'base',
  'noscript',
  'template',
  'audio',
  'video',
  'source',
  'track',
  'canvas',
  'portal',
  'title',
  'head',
]);
const ATTRS = new Set([
  'href',
  'src',
  'alt',
  'title',
  'width',
  'height',
  'colspan',
  'rowspan',
  'style',
  'color',
  'face',
  'size',
  'align',
  'target',
  'class',
]);
const SAFE_URL = /^(https?:|mailto:|tel:|#|\/(?!\/))/i;
const SAFE_IMAGE = /^data:image\/(png|gif|jpe?g|webp);base64,[a-z0-9+/=\s]+$/i;

// Exported for the unit tests.
export function cleanUrl(name, value) {
  // Control characters are removed on purpose: browsers ignore them, so they could hide javascript: and the like.
  // eslint-disable-next-line no-control-regex
  const v = value.trim().replace(/[\u0000-\u001F\u007F\s]+/g, '');
  // Browsers read a backslash as a slash, so "/\host/x" would reach another computer: in the desktop app
  // that is a Windows network path (file://host/x), which can hand over the person's Windows sign-in.
  if (v.includes('\\')) return null;
  if (SAFE_URL.test(v)) return value.trim();
  if (name === 'src' && SAFE_IMAGE.test(value.trim())) return value.trim();
  return null;
}

function walk(node) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType === 8) {
      child.remove();
      continue;
    } // comments
    if (child.nodeType !== 1) continue;
    const tag = child.localName;
    if (DROP.has(tag)) {
      child.remove();
      continue;
    }
    walk(child);
    if (!KEEP.has(tag)) {
      child.replaceWith(...child.childNodes);
      continue;
    }
    for (const attr of [...child.attributes]) {
      const name = attr.name.toLowerCase();
      if (!ATTRS.has(name)) {
        child.removeAttribute(attr.name);
        continue;
      }
      if (name === 'href' || name === 'src') {
        const url = cleanUrl(name, attr.value);
        if (url === null) child.removeAttribute(attr.name);
        else child.setAttribute(name, url);
      } else if (name === 'style' && /expression\s*\(|url\s*\(|javascript:|@import|behavior\s*:/i.test(attr.value)) {
        child.removeAttribute(attr.name);
      } else if (name === 'target' && attr.value !== '_blank') {
        child.removeAttribute(attr.name);
      }
    }
    if (tag === 'a' && child.getAttribute('target') === '_blank') child.setAttribute('rel', 'noopener noreferrer');
  }
}

export function sanitizeHtml(html) {
  if (!html) return '';
  const tpl = document.createElement('template'); // template content is inert: nothing loads or runs while we clean it
  tpl.innerHTML = String(html);
  walk(tpl.content);
  return tpl.innerHTML;
}

/** Same, for the insertion steps built by the engine. */
export const sanitizeSteps = (steps) => steps.map((s) => (s.type === 'insert' && s.html ? { ...s, html: sanitizeHtml(s.html) } : s));

/**
 * For imported rich snippets: the safe HTML from sanitizeHtml, minus editor leftovers that only add noise,
 * such as Office (mso-) styles, "!important" and plain black text colour, which would hide text in dark mode.
 */
export function cleanImportedHtml(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = sanitizeHtml(html);
  for (const el of tpl.content.querySelectorAll('[style]')) {
    const kept = el
      .getAttribute('style')
      .split(';')
      .map((d) => d.replace(/!important/gi, '').trim())
      .filter((d) => {
        if (!d.includes(':')) return false;
        const [prop, ...rest] = d.split(':');
        const name = prop.trim().toLowerCase();
        const value = rest.join(':').trim().toLowerCase().replace(/\s+/g, '');
        if (name.startsWith('mso-')) return false;
        if (name === 'color' && /^(black|#000|#000000|rgb\(0,0,0\))$/.test(value)) return false;
        return true;
      });
    if (kept.length) el.setAttribute('style', kept.join('; '));
    else el.removeAttribute('style');
  }
  for (const span of tpl.content.querySelectorAll('span:not([style]):not([class])')) span.replaceWith(...span.childNodes);
  return tpl.innerHTML;
}

/**
 * Selected text copied from an app or page, for a new snippet: the cleaned HTML when it has formatting worth
 * keeping (bold, links, lists, tables, pictures), otherwise null, so the snippet is plain text.
 * @param {string} html
 */
export function keptFormatting(html) {
  if (!html) return null;
  const m = /<!--StartFragment-->([\s\S]*)<!--EndFragment-->/.exec(html);
  const clean = cleanImportedHtml(m ? m[1] : html).trim();
  return /<(b|strong|i|em|u|a|ul|ol|table|img|h[1-6])\b/i.test(clean) ? clean : null;
}
