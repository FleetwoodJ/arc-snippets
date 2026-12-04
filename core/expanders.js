// Other text expanders that may clash with Arc Snippets: if two expanders both know a shortcut, both
// replace it, and the snippet is typed twice or garbled. The desktop app looks for these by name in the
// apps that are running, the apps that are installed, and the extensions in Chrome and Edge.
// Only names are compared, on this device. Nothing is sent anywhere.

// [name shown, pattern matched against a program, app, folder or extension name]
/** @type {[string, RegExp][]} */
export const KNOWN_EXPANDERS = [
  ['Text Blaze', /text\s*blaze/i],
  ['TextExpander', /text\s*expander/i],
  ['aText', /^atext(\.exe|\.app)?$/i],
  ['espanso', /^espanso/i],
  ['PhraseExpress', /phrase\s*express/i],
  ['Breevy', /^breevy/i],
  ['Typinator', /^typinator/i],
  ['Beeftext', /^beeftext/i],
  ['FastKeys', /^fastkeys/i],
  ['Keyboard Maestro', /^keyboard\s*maestro(\.app)?$/i],
  ['AutoHotkey', /^autohotkey/i],
  ['Magical', /^magical\b/i],
];

// The expander a name belongs to, or null.
export function expanderFor(name) {
  const n = String(name || '').trim();
  if (!n) return null;
  const hit = KNOWN_EXPANDERS.find(([, re]) => re.test(n));
  return hit ? hit[0] : null;
}

// Turns [{ name, where }] sightings into one entry per expander, listing every place it was seen.
// where is 'running', 'installed', 'Chrome' or 'Edge'.
export function groupExpanders(sightings) {
  const found = new Map();
  for (const { name, where } of sightings) {
    const app = expanderFor(name);
    if (!app) continue;
    const places = found.get(app) || new Set();
    places.add(where);
    found.set(app, places);
  }
  return [...found].map(([name, places]) => ({ name, where: [...places] })).sort((a, b) => a.name.localeCompare(b.name));
}

// Plain words for where an expander was found: "running", "in Chrome", "installed".
export function describeWhere(where) {
  const parts = [];
  if (where.includes('running')) parts.push('running now');
  else if (where.includes('installed')) parts.push('installed');
  const browsers = where.filter((w) => w === 'Chrome' || w === 'Edge');
  if (browsers.length) parts.push('in ' + browsers.join(' and '));
  return parts.join(', ');
}
