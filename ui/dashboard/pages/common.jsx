// Small pieces shared by the dashboard pages.
import { getPlatform } from '../../platform.js';

export const modKey = () => (getPlatform().os === 'mac' ? 'Cmd' : 'Ctrl');
export const fmtMoney = (n, currency) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency || 'GBP', maximumFractionDigits: 0 }).format(n || 0);
export const fmtInt = (n) => new Intl.NumberFormat('en-GB').format(Math.round(n || 0));

/**
 * Section links for Settings and Help. They change the page address, so they are a navigation list
 * with the current one marked, rather than ARIA tabs (which are for panels that switch in place).
 */
export function Tabs({ base, tabs, current }) {
  const label = base === 'settings' ? 'Settings sections' : 'Help sections';
  return (
    <nav class="subtabs" aria-label={label}>
      {tabs.map(([id, text]) => (
        <a href={`#/${base}/${id}`} aria-current={current === id ? 'page' : undefined} class={current === id ? 'active' : ''}>
          {text}
        </a>
      ))}
    </nav>
  );
}
