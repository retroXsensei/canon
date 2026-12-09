import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { STATUS_LABELS, TYPES, plural, runtime } from '../lib/format.js';

const AXIS = { stroke: '#2a303b', tick: { fill: '#8d94a0', fontSize: 12 }, tickLine: false };
const SURFACE = '#161a21'; // --color-surface: the 2px gap between stacked segments (dataviz spacer)

const STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'PAUSED', 'DROPPED'];
const STATUS_NAME = { PLANNED: 'Planned', IN_PROGRESS: 'In progress', COMPLETED: 'Finished', PAUSED: 'Paused', DROPPED: 'Dropped' };
// Order checked with dataviz validate_palette.js on the dark surface: adjacent CVD ΔE ≥ 7.8 across all five
// (legal with the gaps, legend and table), ≥ 20.8 for the movie stack, which skips In progress and Paused.
const STATUS_FILL = { PLANNED: '#d28e05', IN_PROGRESS: '#e24d8b', COMPLETED: '#9887ef', PAUSED: '#00a888', DROPPED: '#eb6263' };

/** Dark tooltip; text stays in ink, the swatch carries identity (dataviz). */
function ChartTip({ active, payload, label, format }) {
  if (!active || !payload?.length) return null;
  const rows = payload.length > 1 ? payload.filter((p) => p.value) : payload; // multi-series: skip empty series
  return (
    <div className="rounded-lg border border-line-strong bg-raised px-3 py-2 text-sm shadow-lg">
      <p className="text-ink-2">{format.label(label, payload[0].payload)}</p>
      {rows.map((p) => (
        <p key={p.dataKey} className="mt-0.5 flex items-center gap-2 font-mono text-ink">
          <span aria-hidden="true" className="size-2 rounded-full" style={{ background: p.payload.fill ?? p.color }} />
          {format.value(p.value, p)}
        </p>
      ))}
    </div>
  );
}

/** Chart / table switch: every chart has a table view (dataviz, CONSTRAINTS a11y). */
function ChartCard({ title, summary, table, children }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure className="card min-w-0 p-5">
      <div className="flex items-start justify-between gap-3">
        <figcaption>
          <span className="block font-medium">{title}</span>
          <span className="mt-0.5 block text-sm text-muted">{summary}</span>
        </figcaption>
        <button
          type="button"
          onClick={() => setAsTable((t) => !t)}
          aria-pressed={asTable}
          className="pressable min-h-11 shrink-0 cursor-pointer rounded-[8px] border border-line px-3 text-sm text-ink-2 hover:border-line-strong hover:bg-raised hover:text-ink"
        >
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      </div>
      <div className="mt-4">{asTable ? table : <div aria-hidden="true">{children}</div>}</div>
    </figure>
  );
}

function DataTable({ head, rows }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-line text-left text-muted">
          {head.map((h, i) => (
            <th key={h} scope="col" className={`py-2 font-normal ${i ? 'text-right' : ''}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r[0]} className="border-b border-line/60">
            {r.map((c, i) => (i ? <td key={i} className="py-2 text-right font-mono tabular-nums">{c}</td> : <th key={i} scope="row" className="py-2 text-left font-normal">{c}</th>))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RatingChart({ histogram }) {
  const data = histogram.map((h) => ({ ...h, stars: h.rating / 2 }));
  const total = data.reduce((n, d) => n + d.count, 0);
  const top = data.reduce((a, b) => (b.count > a.count ? b : a), data[0]);
  return (
    <ChartCard
      title="Rating distribution"
      summary={total ? `${plural(total, 'rating')}; most often ${top.stars} stars` : 'No ratings yet'}
      table={<DataTable head={['Stars', 'Titles']} rows={data.map((d) => [d.stars, d.count])} />}
    >
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} accessibilityLayer={false} margin={{ top: 8, right: 4, bottom: 0, left: -24 }} barCategoryGap={4}>
          <CartesianGrid vertical={false} stroke="#2a303b" strokeDasharray="0" />
          <XAxis dataKey="stars" {...AXIS} />
          <YAxis allowDecimals={false} {...AXIS} axisLine={false} />
          <Tooltip cursor={{ fill: '#1d222b' }} content={<ChartTip format={{ label: (s) => `${s} stars`, value: (v) => plural(v, 'title') }} />} />
          <Bar dataKey="count" fill="#e9b949" radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function Legend({ items }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      {items.map(([key, name, color]) => (
        <li key={key} className="flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ background: color }} />
          {name}
        </li>
      ))}
    </ul>
  );
}

/** SPEC F7: status breakdown per type, one stacked bar per medium. */
function StatusChart({ breakdown }) {
  const data = Object.keys(TYPES).map((type) => ({
    type,
    label: TYPES[type].plural,
    ...Object.fromEntries(STATUSES.map((s) => [s, breakdown.find((b) => b.type === type && b.status === s)?.count ?? 0])),
  }));
  const total = breakdown.reduce((n, b) => n + b.count, 0);
  const finished = data.reduce((n, d) => n + d.COMPLETED, 0);
  const cell = (d, s) => (STATUS_LABELS[d.type][s] ? d[s] : '–'); // films have no In progress or Paused
  return (
    <ChartCard
      title="Status breakdown"
      summary={total ? `${finished} of ${plural(total, 'title')} finished` : 'Nothing logged yet'}
      table={<DataTable head={['Medium', ...STATUSES.map((s) => STATUS_NAME[s])]} rows={data.map((d) => [d.label, ...STATUSES.map((s) => cell(d, s))])} />}
    >
      <Legend items={STATUSES.map((s) => [s, STATUS_NAME[s], STATUS_FILL[s]])} />
      <ResponsiveContainer width="100%" height={196}>
        <BarChart data={data} accessibilityLayer={false} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }} barCategoryGap={14}>
          <CartesianGrid horizontal={false} stroke="#2a303b" />
          <XAxis type="number" allowDecimals={false} {...AXIS} />
          <YAxis type="category" dataKey="label" width={64} {...AXIS} axisLine={false} tick={{ fill: '#eef0f3', fontSize: 13 }} />
          <Tooltip cursor={{ fill: '#1d222b' }} content={<ChartTip format={{ label: (l) => l, value: (v, p) => `${STATUS_LABELS[p.payload.type][p.dataKey]}: ${v}` }} />} />
          {STATUSES.map((s) => (
            <Bar key={s} dataKey={s} stackId="status" fill={STATUS_FILL[s]} stroke={SURFACE} strokeWidth={2} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

const monthName = (ym, month = 'short') => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month, year: month === 'long' ? 'numeric' : undefined, timeZone: 'UTC' });

/** SPEC F7: titles logged or updated per month, last 12 months, one line per medium. */
function ActivityChart({ months }) {
  const [narrow, setNarrow] = useState(false); // under 480 px, 12 month labels collide: label every other month
  const data = months.map((m) => ({ ...m, label: monthName(m.month) }));
  const sumOf = (m) => m.GAME + m.MOVIE + m.TV;
  const total = months.reduce((n, m) => n + sumOf(m), 0);
  const busiest = months.reduce((a, b) => (sumOf(b) > sumOf(a) ? b : a), months[0]);
  return (
    <ChartCard
      title="Monthly activity"
      summary={total ? `${plural(total, 'title')} logged or updated in 12 months; busiest in ${monthName(busiest.month, 'long')}` : 'No activity in the last 12 months'}
      table={<DataTable head={['Month', ...Object.values(TYPES).map((t) => t.plural)]} rows={months.map((m) => [monthName(m.month, 'long'), m.GAME, m.MOVIE, m.TV])} />}
    >
      <Legend items={Object.entries(TYPES).map(([k, t]) => [k, t.plural, t.fill])} />
      <ResponsiveContainer width="100%" height={220} onResize={(w) => setNarrow(w < 480)}>
        <LineChart data={data} accessibilityLayer={false} margin={{ top: 8, right: 16, bottom: 0, left: -24 }}>
          <CartesianGrid vertical={false} stroke="#2a303b" />
          <XAxis dataKey="label" interval={narrow ? 1 : 0} {...AXIS} />
          <YAxis allowDecimals={false} {...AXIS} axisLine={false} />
          <Tooltip cursor={{ stroke: '#3b4351' }} content={<ChartTip format={{ label: (l, p) => monthName(p.month, 'long'), value: (v, p) => `${p.name}: ${v}` }} />} />
          {Object.entries(TYPES).map(([k, t]) => (
            <Line key={k} dataKey={k} name={t.plural} stroke={t.fill} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: SURFACE, strokeWidth: 2 }} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function Tile({ label, value, type }) {
  return (
    <div className="card p-4">
      <p className="flex items-center gap-2 text-sm text-ink-2">
        <span aria-hidden="true" className={`size-2 rounded-full ${TYPES[type].dot}`} />
        {label}
      </p>
      <p className="mt-2 font-mono text-2xl tabular-nums">{value}</p>
    </div>
  );
}

/** SPEC F7 stats panel. @param {{ stats: any }} props */
export default function ProfileStats({ stats }) {
  const t = stats.totals;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Tile type="GAME" label="Hours played" value={Math.round(t.GAME.hoursPlayed).toLocaleString()} />
        <Tile type="MOVIE" label="Time watching films" value={runtime(t.MOVIE.minutesWatched) ?? '0 min'} />
        <Tile type="TV" label="Episodes watched" value={t.TV.episodesWatched.toLocaleString()} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <StatusChart breakdown={stats.statusBreakdown} />
        <RatingChart histogram={stats.ratingHistogram} />
        <div className="min-w-0 lg:col-span-2">
          <ActivityChart months={stats.activityByMonth} />
        </div>
      </div>
    </div>
  );
}
