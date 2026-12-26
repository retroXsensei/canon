import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { STATUS_LABELS, TYPES, toStars } from '../lib/format.js';
import { FranchiseGuide } from '../components/FranchiseGuide.jsx';
import { LogModal } from '../components/LogModal.jsx';
import { ErrorState, LoginPrompt, PageSkeleton } from '../components/States.jsx';
import { MediaTile, Pills, ProgressBar } from '../components/ui.jsx';
import { Poster } from '../components/Poster.jsx';
import { Reveal } from '../components/Reveal.jsx';

const MEDIUM_ORDER = ['GAME', 'MOVIE', 'TV'];
const MEDIUM_RANK = { GAME: 0, MOVIE: 1, TV: 2 };
const SUMMARY_LABELS = {
  GAME: ['Game', 'Games'],
  MOVIE: ['Film', 'Films'],
  TV: ['TV', 'TV'],
};
const SORT_OPTIONS = [
  { value: 'chronological', label: 'Chronological' },
  { value: 'rating', label: 'Highest Rated' },
  { value: 'medium', label: 'By Medium' },
];

function sortItems(items, sort) {
  if (sort === 'rating') {
    return [...items].sort((a, b) => (b.ratingAvg ?? -1) - (a.ratingAvg ?? -1) || (b.ratingCount ?? 0) - (a.ratingCount ?? 0) || a.order - b.order);
  }
  if (sort === 'medium') {
    return [...items].sort((a, b) => (MEDIUM_RANK[a.media.type] ?? 9) - (MEDIUM_RANK[b.media.type] ?? 9) || a.order - b.order);
  }
  return items;
}

/** The unified completion bar plus one thin bar per medium (SPEC §7.9). */
function Completion({ hub }) {
  const p = hub.progress;
  return (
    <div className="glass-panel rounded-2xl p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-medium">Your completion</p>
        <p className="font-mono text-2xl tabular-nums">{p.percent}%</p>
      </div>
      <div className="mt-3">
        <ProgressBar value={p.completed} max={p.total} label={`${hub.name} completion`} height="h-3" />
      </div>
      <p className="mt-2 text-sm text-muted">
        {p.completed} / {p.total} released completed
        {p.upcomingCount > 0 ? ` · ${p.upcomingCount} upcoming` : ''}. Only titles marked {STATUS_LABELS.GAME.COMPLETED.toLowerCase()}, {STATUS_LABELS.MOVIE.COMPLETED.toLowerCase()} or{' '}
        {STATUS_LABELS.TV.COMPLETED.toLowerCase()} count.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        {Object.entries(p.byType)
          .filter(([, t]) => t.total > 0)
          .map(([type, t]) => (
            <div key={type}>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="text-ink-2">{TYPES[type].plural}</span>
                <span className="font-mono">
                  {t.completed}/{t.total}
                </span>
              </div>
              <ProgressBar value={t.completed} max={t.total} label={`${TYPES[type].plural} completed`} color={TYPES[type].dot} height="h-1.5" />
            </div>
          ))}
      </div>
    </div>
  );
}

function FranchiseGrid({ items, user, opening, onOpenLog, eagerLimit = 5 }) {
  return (
    <Reveal as="ol" stagger className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((item, idx) => (
        <li key={item.media.mediaKey} className="min-w-0" style={{ '--i': idx }}>
          <div className="mb-1.5 flex items-center justify-between gap-2 font-mono text-xs tabular-nums text-muted">
            <span>#{item.order}</span>
            {item.media.upcoming ? (
              <span className="inline-flex max-w-full items-center truncate rounded-full border border-star/35 bg-star/12 px-2 py-0.5 text-[11px] font-medium text-star backdrop-blur">
                Upcoming{item.media.releaseWindow ? ` · ${item.media.releaseWindow}` : item.media.year ? ` · ${item.media.year}` : ''}
              </span>
            ) : (
              item.ratingAvg != null && (
                <span className="text-star" title={`Community average ${toStars(item.ratingAvg).toFixed(1)} out of 5 (${item.ratingCount} ${item.ratingCount === 1 ? 'rating' : 'ratings'})`}>
                  ★ {toStars(item.ratingAvg).toFixed(1)}
                </span>
              )
            )}
          </div>
          <MediaTile
            media={item.media}
            eager={idx < eagerLimit}
            badge={item.media.upcoming ? `Upcoming${item.media.releaseWindow ? ` · ${item.media.releaseWindow}` : ''}` : item.ratingAvg != null ? `★ ${toStars(item.ratingAvg).toFixed(1)}` : null}
          >
            {user && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {item.viewerStatus && <span className="text-xs text-ink-2">{STATUS_LABELS[item.media.type][item.viewerStatus]}</span>}
                <button type="button" className="btn btn-ghost min-h-11 px-3 text-sm" disabled={opening === item.media.mediaKey} onClick={() => onOpenLog(item.media.mediaKey)}>
                  {opening === item.media.mediaKey ? 'Opening…' : item.viewerStatus ? 'Edit log' : 'Log'}
                  <span className="sr-only"> {item.media.title}</span>
                </button>
              </div>
            )}
          </MediaTile>
        </li>
      ))}
    </Reveal>
  );
}

/** Full-bleed atmosphere behind the hub header, built from the hub's own posters (decorative, blurred, masked). */
function HubBackdrop({ items }) {
  const art = items.filter((i) => i.media.posterUrl).slice(0, 6);
  if (art.length === 0) return null;
  return (
    <div aria-hidden="true" className="art-backdrop pointer-events-none absolute inset-x-0 top-0 -z-10 h-[34rem] overflow-hidden opacity-55">
      <div className="art-backdrop-row grid h-full" style={{ gridTemplateColumns: `repeat(${art.length}, minmax(0, 1fr))` }}>
        {art.map((i) => (
          <Poster key={i.media.mediaKey} src={i.media.posterUrl} title={i.media.title} type={i.media.type} decorative className="aspect-auto! h-full" />
        ))}
      </div>
      <div className="absolute inset-0 bg-gradient-to-b from-canvas/40 via-canvas/70 to-canvas" />
    </div>
  );
}

export default function FranchisePage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [type, setType] = useState('ALL');
  const [sort, setSort] = useState('chronological');
  const [logging, setLogging] = useState(/** @type {object|null} */ (null));
  const [logOpen, setLogOpen] = useState(false);
  const [opening, setOpening] = useState(/** @type {string|null} */ (null));
  const [logError, setLogError] = useState(/** @type {string|null} */ (null));
  const hub = useApi(`/franchises/${encodeURIComponent(slug)}`);

  const counts = useMemo(() => {
    const raw = hub.data?.items ?? [];
    if (hub.data?.typeCounts) return hub.data.typeCounts;
    const c = { GAME: 0, MOVIE: 0, TV: 0 };
    for (const i of raw) if (c[i.media.type] != null) c[i.media.type]++;
    return c;
  }, [hub.data]);

  const items = useMemo(() => {
    const raw = hub.data?.items ?? [];
    const filtered = type === 'ALL' ? raw : raw.filter((i) => i.media.type === type);
    return sortItems(filtered, sort);
  }, [hub.data, type, sort]);

  if (hub.error) {
    return (
      <div className="wrap py-16">
        <ErrorState error={hub.error} onRetry={hub.reload} />
      </div>
    );
  }
  if (!hub.data) return <PageSkeleton label="Loading franchise" />;
  const h = hub.data;

  const filterOptions = [
    { value: 'ALL', label: `All (${h.items.length})` },
    { value: 'GAME', label: `Games (${counts.GAME})` },
    { value: 'MOVIE', label: `Movies (${counts.MOVIE})` },
    { value: 'TV', label: `TV (${counts.TV})` },
  ];

  const breakdownParts = MEDIUM_ORDER.filter((m) => counts[m] > 0).map((m) => ({
    type: m,
    text: `${counts[m]} ${counts[m] === 1 ? SUMMARY_LABELS[m][0] : SUMMARY_LABELS[m][1]}`,
  }));

  // The modal needs the full detail (platforms, seasons) and the viewer's current log.
  async function openLog(mediaKey) {
    setOpening(mediaKey);
    setLogError(null);
    try {
      setLogging(await api(`/media/${mediaKey}`));
      setLogOpen(true);
    } catch (err) {
      setLogError(err.message);
    } finally {
      setOpening(null);
    }
  }

  const headingLabel = sort === 'rating' ? 'Highest rated' : sort === 'medium' ? 'By medium' : 'In release order';

  return (
    <div className="relative isolate">
      <HubBackdrop items={h.items} />
      <div className="wrap py-12 sm:py-16">
        <Link to="/franchises" className="link-underline inline-flex min-h-11 items-center text-sm text-ink-2">
          ← All franchises
        </Link>
        <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_24rem] lg:items-end">
          <div>
            <h1 className="text-4xl sm:text-5xl">{h.name}</h1>
            {h.description && <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-2 sm:text-lg">{h.description}</p>}
            {breakdownParts.length > 0 && (
              <p className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-ink-2">
                {breakdownParts.map((part, idx) => (
                  <span key={part.type} className="inline-flex items-center gap-1.5 tabular-nums">
                    {idx > 0 && (
                      <span aria-hidden="true" className="mr-1 text-muted">
                        ·
                      </span>
                    )}
                    <span aria-hidden="true" className={`size-2 rounded-full ${TYPES[part.type].dot}`} />
                    {part.text}
                  </span>
                ))}
              </p>
            )}
          </div>
          {h.progress ? (
            <Completion hub={h} />
          ) : (
            <div className="glass-panel rounded-2xl p-5">
              <LoginPrompt next={`/franchises/${slug}`}>to log these titles and track your completion.</LoginPrompt>
            </div>
          )}
        </div>

        <FranchiseGuide key={slug} slug={slug} name={h.name} items={h.items} />

        <div className="mt-12 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <h2 className="text-2xl">
            {headingLabel} <span className="ml-1 font-mono text-base tabular-nums text-muted">{items.length}</span>
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <Pills id="hub-type" label="Filter titles by medium" options={filterOptions} value={type} onChange={setType} />
            <Pills id="hub-sort" label="Sort franchise entries" options={SORT_OPTIONS} value={sort} onChange={setSort} />
          </div>
        </div>
        {logError && (
          <p role="alert" className="mt-4 text-sm text-danger">
            {logError}
          </p>
        )}
        {items.length === 0 ? (
          <p className="mt-8 text-sm text-muted">No {TYPES[type]?.plural.toLowerCase() ?? 'titles'} in this franchise hub yet.</p>
        ) : sort === 'medium' && type === 'ALL' ? (
          <div className="mt-8 space-y-10">
            {MEDIUM_ORDER.map((m) => {
              const group = items.filter((i) => i.media.type === m);
              if (!group.length) return null;
              return (
                <section key={m} aria-labelledby={`hub-group-${m}`}>
                  <h3 id={`hub-group-${m}`} className="flex items-center gap-2 text-lg font-medium">
                    <span aria-hidden="true" className={`size-2.5 rounded-full ${TYPES[m].dot}`} />
                    {TYPES[m].plural}
                    <span className="font-mono text-sm tabular-nums text-muted">{group.length}</span>
                  </h3>
                  <FranchiseGrid items={group} user={user} opening={opening} onOpenLog={openLog} eagerLimit={m === 'GAME' ? 5 : 0} />
                </section>
              );
            })}
          </div>
        ) : (
          <FranchiseGrid items={items} user={user} opening={opening} onOpenLog={openLog} />
        )}
        <LogModal
          open={logOpen}
          onClose={() => setLogOpen(false)}
          media={logging}
          log={logging?.viewerLog ?? null}
          onSaved={() => hub.reload()} // the bar animates to the new value
        />
      </div>
    </div>
  );
}
