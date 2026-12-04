// Time saved, on Home: totals, a chart of snippets per day and the most used snippets.
import { useState, useEffect, useMemo, useRef } from 'preact/hooks';
import { usageSummary, resetUsage, unusedSnippets } from '../../../core/library.js';
import { getPlatform } from '../../platform.js';
import { fmtMoney, fmtInt } from './common.jsx';

function BarChart({ series, label }) {
  const [hover, setHover] = useState(null);
  // draw at the real width, so labels are never stretched
  const box = useRef(null);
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
  // Keyboard: Tab to the chart, then the arrow keys (and Home and End) move between days, read out below.
  const onKey = (e) => {
    const last = series.length - 1;
    const at = hover ?? last;
    const next = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setHover(Math.max(0, Math.min(last, next)));
  };
  const day = (d, weekday) =>
    new Date(d.date).toLocaleDateString('en-GB', { ...(weekday ? { weekday: 'long' } : {}), day: 'numeric', month: 'short' });
  const spoken =
    hover === null ? '' : `${day(series[hover], true)}: ${series[hover].count} inserted, ${fmtInt(series[hover].chars)} characters`;
  return (
    <div
      class="chart-wrap"
      ref={box}
      tabIndex={0}
      role="group"
      aria-label={`${label}. Use the left and right arrow keys to read each day.`}
      onKeyDown={onKey}
      onFocus={() => hover === null && setHover(series.length - 1)}
      onBlur={() => setHover(null)}
    >
      <svg class="chart" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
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
              <path class={hover === i ? 'bar on' : 'bar'} d={barPath(x, y(d.count), w, y(0))} />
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
        <div class="card chart-tip" style={{ left: `${Math.min(78, (hover / series.length) * 100)}%` }} aria-hidden="true">
          <strong>{new Date(series[hover].date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
          <span class="small">
            {series[hover].count} inserted · {fmtInt(series[hover].chars)} characters
          </span>
        </div>
      )}
      <p class="sr-only" aria-live="polite">
        {spoken}
      </p>
    </div>
  );
}

// Clears the figures. No "are you sure": the message offers Undo instead. Undo marks the old figures as
// newer than the reset, so they come back in the connected app too.
export function resetTimeSaved(lib, update, toast) {
  const kept = JSON.parse(JSON.stringify(lib.usage));
  update((l) => resetUsage(l));
  toast({
    text: 'Time saved reset',
    action: {
      label: 'Undo',
      run: () =>
        update((l) => {
          l.usage = { ...kept, resetAt: Date.now() };
        }),
    },
  });
}

// Snippets nobody has used in 90 days, to open and tidy away. Shown only when there are some.
function Unused({ lib }) {
  const [all, setAll] = useState(false);
  const list = useMemo(() => unusedSnippets(lib), [lib.snippets, lib.lastUsed, lib.usage]);
  if (!list.length) return null;
  const when = (t) =>
    t ? new Date(t).toLocaleDateString(lib.settings.locale, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never';
  return (
    <>
      <h3 class="gap-top-l">Not used in 90 days</h3>
      <table class="tbl">
        <thead>
          <tr>
            <th>Snippet</th>
            <th>Shortcut</th>
            <th class="num">Last used</th>
          </tr>
        </thead>
        <tbody>
          {(all ? list : list.slice(0, 5)).map(({ snippet, last }) => (
            <tr>
              <td>
                <a href={`#/snippets/${snippet.folderId}/${snippet.id}`}>{snippet.name || 'Untitled snippet'}</a>
              </td>
              <td class="mono">{snippet.shortcut}</td>
              <td class="num">{when(last)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {list.length > 5 && (
        <button class="ab-btn ghost small gap-top-s" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      )}
    </>
  );
}

export function TimeSaved({ lib, update, toast }) {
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
    <section aria-labelledby="time-saved">
      <h2 id="time-saved">Time saved</h2>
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
          {s.hours < 1 ? (
            <>
              <div class="v">{Math.round(s.hours * 60)}</div>
              <div class="l">{Math.round(s.hours * 60) === 1 ? 'Minute saved' : 'Minutes saved'}</div>
            </>
          ) : (
            <>
              <div class="v">{s.hours.toFixed(1)}</div>
              <div class="l">Hours saved</div>
            </>
          )}
        </div>
        <div class="tile">
          <div class="v">{fmtMoney(s.money, lib.settings.currency)}</div>
          <div class="l">Value of time saved</div>
        </div>
      </div>
      <p class="muted small gap-top">
        Worked out at {lib.settings.typingSpeed} characters a minute and {fmtMoney(lib.settings.hourlyRate, lib.settings.currency)} an hour.{' '}
        <a href="#/settings/general">Change these</a>. These figures stay on this device.
      </p>
      {s.count === 0 ? (
        <p class="empty-note gap-top">Use a shortcut in any app and the chart and your top snippets show up here.</p>
      ) : (
        <>
          <div class="row gap-top-l">
            <h3 class="spacer flush">Snippets inserted per day</h3>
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
            <table class="tbl gap-top">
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
          <h3 class="gap-top-l">Top snippets</h3>
          {s.top.length === 0 ? (
            <p class="empty-note">Use a few snippets and they will show up here.</p>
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
          <Unused lib={lib} />
          <div class="row gap-top-l">
            <button class="ab-btn ghost small" onClick={exportCsv}>
              Export usage as CSV
            </button>
            <button class="ab-btn ghost small" onClick={() => resetTimeSaved(lib, update, toast)}>
              Reset time saved
            </button>
          </div>
        </>
      )}
    </section>
  );
}
