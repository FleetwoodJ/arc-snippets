// Time saved: totals, a chart of snippets per day and the most used snippets.
import { useState, useEffect, useMemo, useRef } from 'preact/hooks';
import { H1 } from '../ui.jsx';
import { usageSummary } from '../../../core/library.js';
import { getPlatform } from '../../platform.js';
import { fmtMoney, fmtInt } from './common.jsx';
import { ask } from '../dialogs.jsx';

function BarChart({ series, label }) {
  const [hover, setHover] = useState(null);
  // draw at the real width, so labels are never stretched
  const box = useRef();
  const [W, setW] = useState(720);
  useEffect(() => {
    if (!box.current) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(320, Math.round(e.contentRect.width))));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const H = 220,
    P = { l: 34, r: 8, t: 12, b: 26 };
  const max = Math.max(4, ...series.map((d) => d.count));
  const nice = Math.ceil(max / 4) * 4;
  const bw = (W - P.l - P.r) / series.length;
  const y = (v) => P.t + (H - P.t - P.b) * (1 - v / nice);
  const ticks = [0, nice / 2, nice];
  const barPath = (x, top, w, base) => {
    const h = base - top;
    if (h <= 0) return '';
    const r = Math.min(4, h, w / 2);
    return `M${x},${base}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${base}Z`;
  };
  return (
    <div style="position:relative" ref={box}>
      <svg class="chart" viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g>
            <line class="axis" x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke-dasharray={t ? '2 4' : ''} />
            <text x={P.l - 6} y={y(t) + 4} text-anchor="end">
              {t}
            </text>
          </g>
        ))}
        {series.map((d, i) => {
          const w = Math.max(2, Math.min(28, bw - 4)),
            x = P.l + i * bw + (bw - w) / 2;
          return (
            <g onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={P.l + i * bw} y={P.t} width={bw} height={H - P.t - P.b} fill="transparent" />
              <path class="bar" d={barPath(x, y(d.count), w, y(0))} style={hover === i ? 'fill:var(--ink)' : ''} />
              {((i % 7 === 0 && series.length - 1 - i >= 4) || i === series.length - 1) && (
                <text x={x + w / 2} y={H - 8} text-anchor="middle">
                  {new Date(d.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div
          class="card"
          style={`position:absolute;top:0;left:${Math.min(78, (hover / series.length) * 100)}%;padding:8px 12px;pointer-events:none;box-shadow:0 8px 20px rgba(48,42,50,.15);gap:2px`}
        >
          <strong>{new Date(series[hover].date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
          <span class="small">
            {series[hover].count} inserted · {fmtInt(series[hover].chars)} characters
          </span>
        </div>
      )}
    </div>
  );
}

export function AnalyticsPage({ lib, update }) {
  const [days, setDays] = useState(30);
  const [asTable, setAsTable] = useState(false);
  const s = useMemo(() => usageSummary(lib, days), [lib.usage, days, lib.settings]);
  const exportCsv = () => {
    const rows = [
      ['Date', 'Snippets inserted', 'Characters'],
      ...Object.entries(lib.usage.daily)
        .sort()
        .map(([d, v]) => [d, v.count, v.chars]),
    ];
    getPlatform().saveFile('arc-snippets-usage.csv', rows.map((r) => r.join(',')).join('\n'), 'text/csv');
  };
  return (
    <div class="page">
      <H1>Time saved</H1>
      <p class="lede">How much typing your snippets have done for you.</p>
      <div class="grid cols-4">
        <div class="tile">
          <div class="v">{fmtInt(s.count)}</div>
          <div class="l">Snippets inserted, all time</div>
        </div>
        <div class="tile">
          <div class="v">{fmtInt(s.chars)}</div>
          <div class="l">Characters typed for you</div>
        </div>
        <div class="tile">
          <div class="v">{s.hours.toFixed(1)}</div>
          <div class="l">Hours saved</div>
        </div>
        <div class="tile">
          <div class="v">{fmtMoney(s.money, lib.settings.currency)}</div>
          <div class="l">Value of time saved</div>
        </div>
      </div>
      <p class="muted small" style="margin-top:10px">
        Worked out at {lib.settings.typingSpeed} characters a minute and {fmtMoney(lib.settings.hourlyRate, lib.settings.currency)} an hour.{' '}
        <a href="#/settings/general">Change these</a>. These figures stay on this device.
      </p>
      <div class="row" style="margin-top:24px">
        <h2 style="margin:0;flex:1">Snippets inserted per day</h2>
        {[30, 90].map((d) => (
          <button class={'chip-btn' + (days === d ? ' on' : '')} onClick={() => setDays(d)}>
            Last {d} days
          </button>
        ))}
        <button class="ab-btn small ghost" onClick={() => setAsTable(!asTable)}>
          {asTable ? 'Show chart' : 'Show as table'}
        </button>
      </div>
      {asTable ? (
        <table class="tbl" style="margin-top:10px">
          <thead>
            <tr>
              <th>Date</th>
              <th class="num">Inserted</th>
              <th class="num">Characters</th>
            </tr>
          </thead>
          <tbody>
            {[...s.series]
              .reverse()
              .filter((d) => d.count)
              .map((d) => (
                <tr>
                  <td>{d.date}</td>
                  <td class="num">{d.count}</td>
                  <td class="num">{fmtInt(d.chars)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      ) : (
        <BarChart series={s.series} label={`Snippets inserted per day over the last ${days} days`} />
      )}
      <h2>Top snippets</h2>
      {s.top.length === 0 ? (
        <p class="muted">Use a few snippets and they will show up here.</p>
      ) : (
        <table class="tbl">
          <thead>
            <tr>
              <th>Snippet</th>
              <th>Shortcut</th>
              <th class="num">Uses</th>
              <th class="num">Characters</th>
              <th class="num">Time saved</th>
            </tr>
          </thead>
          <tbody>
            {s.top.map((t) => (
              <tr>
                <td>
                  <a href={`#/snippets/${t.snippet.folderId}/${t.snippet.id}`}>{t.snippet.name}</a>
                </td>
                <td class="mono">{t.snippet.shortcut}</td>
                <td class="num">{t.count}</td>
                <td class="num">{fmtInt(t.chars)}</td>
                <td class="num">{(t.chars / lib.settings.typingSpeed).toFixed(0)} min</td>
              </tr>
            ))}
            <tr class="total">
              <td>Total</td>
              <td />
              <td class="num">{fmtInt(s.top.reduce((a, t) => a + t.count, 0))}</td>
              <td class="num">{fmtInt(s.top.reduce((a, t) => a + t.chars, 0))}</td>
              <td class="num">{(s.top.reduce((a, t) => a + t.chars, 0) / lib.settings.typingSpeed).toFixed(0)} min</td>
            </tr>
          </tbody>
        </table>
      )}
      <div class="row" style="margin-top:18px">
        <button class="ab-btn ghost small" onClick={exportCsv}>
          Export usage as CSV
        </button>
        <button
          class="ab-btn ghost small"
          onClick={async () => {
            const ok = await ask({
              title: 'Clear usage statistics?',
              message: 'Every count on this page goes back to zero. Your snippets are not changed. This cannot be undone.',
              confirmLabel: 'Clear statistics',
              danger: true,
            });
            if (ok)
              update((l) => {
                l.usage = { daily: {}, perSnippet: {} };
              });
          }}
        >
          Clear statistics
        </button>
      </div>
    </div>
  );
}
