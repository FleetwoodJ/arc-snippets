// "Copy diagnostics" in Settings: a short plain-text summary to paste when reporting a problem.
// It is only copied to the clipboard; nothing is sent anywhere. It holds counts and on/off states,
// never snippet text, names, email addresses or file paths.
import { getPlatform } from '../platform.js';
import { PRODUCT_NAME } from '../../core/library.js';

const recent = [];
const remember = (message) => {
  recent.push({ at: Date.now(), message: String(message || 'Unknown problem').slice(0, 300) });
  if (recent.length > 10) recent.shift();
};
if (typeof window !== 'undefined') {
  window.addEventListener('error', (e) => remember(e.message));
  window.addEventListener('unhandledrejection', (e) => remember(e.reason?.message || e.reason));
}

// Takes out anything that could identify the person: home folders in paths, and email addresses.
export function scrub(text) {
  return String(text)
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/(\/(?:Users|home)\/)[^/\s'"]+/g, '$1[name]')
    .replace(/([A-Z]:\\(?:Users|Documents and Settings)\\)[^\\\s'"]+/gi, '$1[name]');
}

const yesNo = (v) => (v === undefined || v === null ? 'unknown' : v ? 'yes' : 'no');
const time = (ms) => new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

export async function buildDiagnostics(lib) {
  const p = getPlatform();
  const where = { desktop: 'Desktop app', extension: 'Browser extension', web: 'Web preview' }[p.kind] || p.kind;
  const d = p.diagnostics ? await p.diagnostics().catch(() => null) : null;
  const s = lib.settings || {};
  const shared = lib.subscriptions || [];
  const lines = [
    `${PRODUCT_NAME} ${p.version || 'development'}`,
    `Where: ${where}`,
    d
      ? `System: ${d.os} ${d.osVersion} ${d.arch}, Electron ${d.electron}`
      : `Browser: ${navigator.userAgent.match(/(Edg|Chrome)\/[\d.]+/g)?.join(', ') || navigator.userAgent.slice(0, 120)}`,
    `Library: ${lib.snippets.length} snippets in ${lib.folders.length} folders, ${shared.length} shared libraries${
      shared.some((x) => x.error) ? ` (${shared.filter((x) => x.error).length} with a problem)` : ''
    }`,
    `Settings: shortcuts ${s.expansionEnabled === false ? 'paused' : 'on'}, appearance ${s.theme || 'system'}, language ${s.locale || 'default'}`,
  ];
  if (d) {
    lines.push(
      `Desktop: keyboard listener running ${yesNo(d.hookRunning)}, ${d.os === 'mac' ? `Accessibility allowed ${yesNo(d.accessibility)}, ` : ''}extension connected ${yesNo(d.extensionConnected)}`,
      `Saving: ${d.saveError ? `failing (${d.saveError})` : 'working'}`,
      `Updates: ${d.update?.status || 'unknown'}${d.update?.latest ? `, latest ${d.update.latest}` : ''}`,
    );
  }
  const problems = [...(d?.problems || []), ...recent].sort((a, b) => a.at - b.at).slice(-10);
  lines.push('', problems.length ? 'Recent problems:' : 'Recent problems: none');
  for (const x of problems) lines.push(`→ ${time(x.at)}  ${x.message}`);
  return scrub(lines.join('\n'));
}
