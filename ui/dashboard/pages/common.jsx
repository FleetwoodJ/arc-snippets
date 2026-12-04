// Small pieces shared by the dashboard pages.
import { getPlatform } from '../../platform.js';

export const modKey = () => (getPlatform().os === 'mac' ? 'Cmd' : 'Ctrl');
export const fmtMoney = (n, currency) =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency || 'GBP', maximumFractionDigits: 0 }).format(n || 0);
export const fmtInt = (n) => new Intl.NumberFormat('en-GB').format(Math.round(n || 0));

/** Section links for Settings and Help. */
export function Tabs({ base, tabs, current }) {
  return (
    <div class="subtabs" role="tablist" aria-label={base}>
      {tabs.map(([id, label]) => (
        <a href={`#/${base}/${id}`} role="tab" aria-selected={current === id} class={current === id ? 'active' : ''}>
          {label}
        </a>
      ))}
    </div>
  );
}
