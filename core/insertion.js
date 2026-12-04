// Turns rendered segments into what is actually typed or pasted: plain text, HTML and
// the ordered steps (insert, key presses, waits) that make up one insertion.

export const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function stripHtml(html) {
  return String(html)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<\/t[dh]>/gi, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

// Text used for nested commands inside formulas and settings.
export function segmentsToText(segs) {
  let out = '';
  let noteDepth = 0;
  for (const s of segs) {
    if (s.t === 'notestart') {
      if (!s.insert) noteDepth++;
      continue;
    }
    if (s.t === 'noteend') {
      if (noteDepth) noteDepth--;
      continue;
    }
    if (noteDepth) continue;
    if (s.t === 'text') out += s.html ? stripHtml(s.v) : s.v;
    else if (s.t === 'field') out += s.display ?? '';
  }
  return out;
}

// Build the insertion plan: a list of steps. Each insert step has text and html and an optional cursor.
export function buildInsertion(result) {
  const rich = result.rich;
  const steps = [];
  let text = '',
    html = '',
    cursorText = -1,
    cursorHtml = -1;
  let noteDepth = 0;
  let linkUrl = null;
  const flush = () => {
    if (text !== '' || html !== '') {
      steps.push({
        type: 'insert',
        text,
        html: rich ? html : null,
        cursorBack: cursorText >= 0 ? text.length - cursorText : 0,
        hasCursor: cursorText >= 0,
        cursorHtmlIndex: cursorHtml,
      });
    }
    text = '';
    html = '';
    cursorText = -1;
    cursorHtml = -1;
  };
  for (const s of result.segments) {
    if (s.t === 'notestart') {
      if (!s.insert) noteDepth++;
      continue;
    }
    if (s.t === 'noteend') {
      if (noteDepth) noteDepth--;
      continue;
    }
    if (noteDepth) continue;
    switch (s.t) {
      case 'text':
        if (s.html) {
          html += s.v;
          text += stripHtml(s.v);
        } else {
          html += escapeHtml(s.v).replace(/\n/g, '<br>');
          text += s.v;
        }
        break;
      case 'field':
        if (s.kind === 'toggle' && s.closed) break;
        html += escapeHtml(s.display ?? '').replace(/\n/g, '<br>');
        text += s.display ?? '';
        break;
      case 'error':
        if (s.user && !s.block) {
          const m = `[Error - ${s.msg}]`;
          text += m;
          html += escapeHtml(m);
        }
        break;
      case 'cursor':
        cursorText = text.length;
        cursorHtml = html.length;
        break;
      case 'linkstart':
        linkUrl = s.url;
        html += `<a href="${escapeHtml(s.url)}"${s.newWindow ? ' target="_blank"' : ''}>`;
        break;
      case 'linkend':
        if (linkUrl !== null) html += '</a>';
        linkUrl = null;
        break;
      case 'image':
        html += `<img src="${escapeHtml(s.src)}"${s.width ? ` width="${escapeHtml(s.width)}"` : ''}${s.height ? ` height="${escapeHtml(s.height)}"` : ''} alt="${escapeHtml(s.alt || '')}">`;
        if (!rich) text += s.src;
        break;
      case 'action':
        flush();
        steps.push({ type: s.action, ...s });
        break;
    }
  }
  flush();
  // If any step has html but snippet is plain, html is null; when a plain snippet contains links or images, upgrade to rich.
  return steps;
}

// How many characters Backspace has to take out to remove an insertion again, or 0 when that is not safe:
// the caret was moved inside it, keys were pressed, or it has paragraphs, lists, tables or pictures,
// which editors do not count one character at a time.
export function undoLength(steps) {
  let n = 0;
  for (const s of steps) {
    if (s.type !== 'insert') return 0;
    if (s.hasCursor && s.cursorBack > 0) return 0;
    if (s.html && /<(p|div|h[1-6]|blockquote|pre|ul|ol|li|table|img|hr)\b/i.test(s.html)) return 0;
    n += (s.text || '').length;
  }
  return n;
}

// For the preview: everything is fine to insert?
export function canInsert(result) {
  if (result.pending) return false;
  if (result.segments.some((s) => s.t === 'error' && (!s.user || s.block))) return false;
  if (result.fields.some((f) => f.error)) return false;
  return true;
}
