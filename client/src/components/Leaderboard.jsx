import { useId, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { useApi } from '../lib/useApi.js';
import { TYPES, TYPE_FILTERS } from '../lib/format.js';
import { Pills, ProgressBar, TypeTag } from './ui.jsx';
import { Poster } from './Poster.jsx';
import { PosterLink } from './PosterLink.jsx';
import { ErrorState, RowsSkeleton } from './States.jsx';
import { Reveal } from './Reveal.jsx';

const MODES = [
  { value: 'ranked', label: 'Ranked' },
  { value: 'trending', label: 'Trending' },
];

/** Why a title scores what it scores (SPEC §8.1), from the components the API returns. */
function Breakdown({ row, mode, params }) {
  const { bayesian, engagement, recency } = row.components;
  const prior = params.priors[row.media.type];
  const w = params.weights;
  const parts = [
    {
      label: 'Weighted rating',
      value: bayesian,
      max: 10,
      text: `${bayesian.toFixed(2)} / 10`,
      points: 100 * w.bayesian * (bayesian / 10),
    },
    {
      label: 'Engagement, last 30 days',
      value: engagement,
      max: 1,
      text: `${Math.round(engagement * 100)}%`,
      points: 100 * w.engagement * engagement,
    },
    {
      label: `Recency (half-life ${params.halfLifeDays} days)`,
      value: recency,
      max: 1,
      text: `${Math.round(recency * 100)}%`,
      points: 100 * w.recency * recency,
    },
  ];
  return (
    <div className="grid gap-5 border-t border-line px-4 py-5 sm:grid-cols-[1fr_1.2fr] sm:px-5">
      <div className="space-y-3">
        {parts.map((p) => (
          <div key={p.label}>
            <div className="mb-1 flex justify-between gap-3 text-xs">
              <span className="text-ink-2">{p.label}</span>
              <span className="font-mono text-ink">
                {p.text}
                {mode === 'trending' && <span className="text-muted"> · {p.points.toFixed(1)} pts</span>}
              </span>
            </div>
            <ProgressBar value={Math.round(p.value * 1000)} max={p.max * 1000} label={p.label} color={TYPES[row.media.type].dot} height="h-1.5" />
          </div>
        ))}
      </div>
      <p className="text-sm leading-relaxed text-ink-2">
        {mode === 'ranked' ? (
          <>
            Score = weighted rating. It blends this title’s average rating with the {TYPES[row.media.type].plural.toLowerCase()} average of{' '}
            <span className="font-mono text-ink">{prior.toFixed(2)}</span>, weighting the title’s own average more as ratings pass <span className="font-mono text-ink">m = {params.m}</span>. Three
            ratings never outrank three hundred.
          </>
        ) : (
          <>
            Score = 100 × ({w.bayesian} × rating / 10 + {w.engagement} × engagement + {w.recency} × recency). Engagement counts logs, reviews (×2) and likes in the last {params.windowDays} days;
            recency halves every {params.halfLifeDays} days.
          </>
        )}
      </p>
    </div>
  );
}

function Row({ row, mode, params, index }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { media } = row;
  const medal = row.rank <= 3;
  return (
    <li
      style={{ '--i': index }}
      className={`card overflow-hidden transition-[border-color,box-shadow] duration-200 hover:border-line-strong hover:shadow-[0_12px_32px_-18px_rgb(0_0_0/0.9)] ${medal ? `medal-row rank-${row.rank}` : ''}`}
    >
      <div className="flex items-center gap-3 p-3 sm:gap-4 sm:px-4">
        {medal ? (
          <span className="medal grid size-7 shrink-0 place-items-center rounded-full font-mono text-xs font-semibold tabular-nums">{row.rank}</span>
        ) : (
          <span className="w-7 shrink-0 text-center font-mono text-sm tabular-nums text-muted">{row.rank}</span>
        )}
        <PosterLink to={`/media/${media.mediaKey}`} className="group flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-[8px] sm:gap-4">
          <span className="w-10 shrink-0 overflow-hidden rounded-lg border border-white/10 sm:w-14">
            <span className="block transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-110">
              <Poster src={media.posterUrl} title={media.title} type={media.type} eager={row.rank <= 5} decorative />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium leading-snug [overflow-wrap:anywhere]">
              <span className="link-underline group-hover:bg-[length:100%_1px]">{media.title}</span>
            </span>
            <span className="mt-1 flex items-center gap-2 text-xs text-muted">
              <TypeTag type={media.type} />
              {media.year && <span className="tabular-nums">{media.year}</span>}
            </span>
          </span>
        </PosterLink>
        <span className="score-badge shrink-0 rounded-full px-2 py-1 font-mono text-sm tabular-nums sm:px-3 sm:text-base">{mode === 'ranked' ? row.score.toFixed(2) : row.score.toFixed(1)}</span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="pressable grid size-11 shrink-0 cursor-pointer place-items-center rounded-[8px] text-ink-2 hover:bg-raised hover:text-ink"
        >
          <span className="sr-only">
            {open ? 'Hide' : 'Show'} score breakdown for {media.title}
          </span>
          <motion.span aria-hidden="true" animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }} className="text-sm">
            ▾
          </motion.span>
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            key="panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{
              height: 'auto',
              opacity: 1,
              transition: { duration: 0.24, ease: [0.23, 1, 0.32, 1] },
            }}
            exit={{
              height: 0,
              opacity: 0,
              transition: { duration: 0.16, ease: [0.23, 1, 0.32, 1] },
            }}
            className="overflow-hidden"
          >
            <Breakdown row={row} mode={mode} params={params} />
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

/** SPEC F11: Ranked / Trending with a type filter; every row explains its score. */
export function Leaderboard() {
  const [mode, setMode] = useState('ranked');
  const [type, setType] = useState('ALL');
  const { data, error, loading, reload } = useApi(`/leaderboards?mode=${mode}&type=${type}&limit=20`);

  return (
    <section
      aria-labelledby="board-title"
      className="ambient pt-14 sm:pt-20"
      style={{
        '--wc': 'var(--color-gold)',
        '--wx': '10%',
        '--wy': '10%',
        '--wc2': 'var(--color-movie-hi)',
        '--wx2': '90%',
        '--wy2': '70%',
      }}
    >
      <div className="wrap">
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl">
            <h2 id="board-title" className="text-3xl sm:text-4xl">
              {mode === 'ranked' ? 'Top rated across every medium' : 'Trending on Canon this month'}
            </h2>
            <p className="mt-2.5 text-ink-2">
              {mode === 'ranked'
                ? 'Bayesian weighted rating across games, films and TV (minimum 3 ratings). Expand any row for the formula.'
                : 'Blends Bayesian rating with last-30-day activity and recency decay. Expand any row for the formula.'}
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center md:flex-col md:items-end">
            <Pills id="board-mode" label="Leaderboard mode" options={MODES} value={mode} onChange={setMode} />
            <Pills id="board-type" label="Leaderboard type" options={TYPE_FILTERS} value={type} onChange={setType} />
          </div>
        </div>

        <div className="mt-8">
          {error ? (
            <ErrorState error={error} onRetry={reload} />
          ) : !data || loading ? (
            <RowsSkeleton rows={8} label="Loading leaderboard" />
          ) : data.data.length === 0 ? (
            <p className="card p-6 text-ink-2">No titles qualify yet. Rate a few more to fill this chart.</p>
          ) : (
            <Reveal as="ol" stagger className="space-y-2">
              {data.data.map((row, i) => (
                <Row key={`${mode}-${row.media.mediaKey}`} row={row} mode={mode} params={data.params} index={i} />
              ))}
            </Reveal>
          )}
          <Reveal className="glass-panel mt-14 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 sm:p-6">
            <p className="text-ink-2">
              <span className="font-medium text-ink">Want the whole story?</span> Franchise hubs put every game, film and series in order.
            </p>
            <Link to="/franchises" className="btn btn-ghost px-5">
              Browse franchise hubs <span aria-hidden="true">→</span>
            </Link>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
