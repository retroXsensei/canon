import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useApi } from '../lib/useApi.js';
import { useLiveEvents } from '../lib/useLiveEvents.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { MORPH_NAME, useTransitionNavigate } from '../utils/viewTransition.js';
import { STATUS_LABELS, TYPES, formatDate, plural, runtime } from '../lib/format.js';
import { Poster } from '../components/Poster.jsx';
import { LogModal } from '../components/LogModal.jsx';
import { ReviewList, SignalCard } from '../components/Reviews.jsx';
import { EmptyState, ErrorState, PageSkeleton, RowsSkeleton } from '../components/States.jsx';
import { Pills, Stars, TypeTag } from '../components/ui.jsx';

const SORTS = [
  { value: 'popular', label: 'Most liked' },
  { value: 'recent', label: 'Newest' },
];

/** The type-specific facts row (SPEC §7.4 details). */
function facts(m) {
  const d = m.details;
  const rows = [m.upcoming ? ['Release window', m.releaseWindow || m.year || 'TBA'] : ['Released', formatDate(m.releaseDate) || m.year]];
  if (m.type === 'GAME') {
    rows.push(['Developer', d.developers?.join(', ')], ['Platforms', d.platforms?.join(', ')], ['Average playtime', d.avgPlaytimeHours ? `${d.avgPlaytimeHours} h` : null]);
  } else if (m.type === 'MOVIE') {
    rows.push(['Director', d.directors?.join(', ')], ['Runtime', runtime(d.runtimeMinutes)]);
  } else {
    rows.push(['Seasons', d.seasonCount], ['Episodes', d.episodeCount]);
  }
  return rows.filter(([, v]) => v);
}

function Hero({ media, routeKey, onLog, viewerLog }) {
  const { user } = useAuth();
  const go = useTransitionNavigate();
  const c = media.community;
  return (
    <section className="relative isolate overflow-hidden" data-type={media.type}>
      {/* Atmosphere: the poster blurred into colour, the backdrop masked over it, a scrim for text contrast. */}
      <div aria-hidden="true" className="art-backdrop absolute inset-0 -z-10 overflow-hidden opacity-60">
        <div className="art-backdrop-row h-full">
          <Poster src={media.posterUrl} title={media.title} type={media.type} variant="backdrop" decorative className="aspect-auto! h-full w-full" />
        </div>
      </div>
      <div aria-hidden="true" className="art-backdrop absolute inset-0 -z-10 opacity-35">
        <Poster src={media.backdropUrl ?? media.posterUrl} title={media.title} type={media.type} variant="backdrop" eager className="aspect-auto! h-full w-full" />
      </div>
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-canvas via-canvas/80 to-canvas/30" />
      <div className="wrap pt-4">
        {/* React Router keeps the entry's index in history.state: 0 is a deep link, with nothing in Canon to go back to. */}
        <button type="button" className="link-underline inline-flex min-h-11 cursor-pointer items-center text-sm text-ink-2" onClick={() => go(window.history.state?.idx > 0 ? -1 : '/')}>
          ← Back
        </button>
      </div>
      <div className="wrap grid gap-8 pb-10 pt-4 sm:grid-cols-[minmax(0,13rem)_1fr] sm:pb-16 sm:pt-6 md:grid-cols-[minmax(0,16rem)_1fr]">
        <div
          data-media-hero={routeKey}
          style={{ viewTransitionName: MORPH_NAME }}
          className="mx-auto w-40 overflow-hidden rounded-[12px] border border-white/10 shadow-[0_24px_60px_-20px_color-mix(in_srgb,var(--tint)_55%,transparent)] sm:mx-0 sm:w-full"
        >
          <Poster src={media.posterUrl} title={media.title} type={media.type} eager />
        </div>
        <div className="min-w-0 self-end">
          <div className="flex flex-wrap items-center gap-2.5">
            <TypeTag type={media.type} />
            {media.upcoming && (
              <span className="inline-flex items-center rounded-full border border-star/35 bg-star/12 px-2.5 py-0.5 font-mono text-xs font-medium text-star backdrop-blur">
                Upcoming{media.releaseWindow ? ` · ${media.releaseWindow}` : media.year ? ` · ${media.year}` : ''}
              </span>
            )}
          </div>
          <h1 className="mt-3 text-4xl leading-[1.05] sm:text-5xl">{media.title}</h1>
          {media.genres.length > 0 && <p className="mt-3 text-ink-2">{media.genres.join(' · ')}</p>}
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
            <div>
              <p className="text-xs font-medium text-muted">Community</p>
              <p className="mt-1 flex items-center gap-2">
                {c.ratingAvg != null ? (
                  <>
                    <Stars rating={Math.round(c.ratingAvg)} />
                    <span className="font-mono text-sm tabular-nums">{(c.ratingAvg / 2).toFixed(1)}</span>
                    <span className="text-sm text-muted">from {plural(c.ratingCount, 'rating')}</span>
                  </>
                ) : (
                  <span className="text-sm text-muted">No ratings yet</span>
                )}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted">On shelves</p>
              <p className="mt-1 text-sm tabular-nums">{plural(c.logCount, 'log')}</p>
            </div>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            {media.playable && (
              <Link to={`/play/${media.playable.slug}`} className="btn btn-play">
                Play in Canon
              </Link>
            )}
            <button type="button" className={`btn ${media.playable ? 'btn-ghost' : 'btn-primary'}`} onClick={onLog}>
              {!user ? 'Log in to track this' : viewerLog ? 'Edit your log' : `Add to your ${TYPES[media.type].label.toLowerCase()} shelf`}
            </button>
            {viewerLog && (
              <span className="inline-flex items-center gap-2 text-sm text-ink-2">
                {STATUS_LABELS[media.type][viewerLog.status]}
                {viewerLog.rating != null && <Stars rating={viewerLog.rating} />}
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function MediaPage() {
  const { key } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sort, setSort] = useState('popular');
  const [logOpen, setLogOpen] = useState(false);
  const media = useApi(`/media/${encodeURIComponent(key)}`);
  // Reviews and signals 404 until the item is cached, and GET /media/:key is what caches it (SPEC §7.5).
  const ready = Boolean(media.data);
  const reviews = useApi(ready ? `/media/${encodeURIComponent(key)}/reviews?sort=${sort}&pageSize=20` : null);
  const signals = useApi(ready ? `/media/${encodeURIComponent(key)}/signals` : null);
  // Likes from other tabs and members land in place (SPEC §7.14); the viewer's own heart state is kept.
  useLiveEvents({
    'log:liked': ({ reviewId, likesCount }) =>
      reviews.setData((d) =>
        d
          ? {
              ...d,
              data: d.data.map((x) => (x.id === reviewId ? { ...x, likeCount: likesCount } : x)),
            }
          : d,
      ),
  });

  if (media.error) {
    return (
      <div className="wrap py-16">
        <ErrorState error={media.error} onRetry={media.reload} />
      </div>
    );
  }
  if (!media.data) return <PageSkeleton label="Loading title" />;
  const m = media.data;
  const ownReview = user ? reviews.data?.data.find((r) => r.author.username === user.username) : null;

  const openLog = () => (user ? setLogOpen(true) : navigate(`/login?next=${encodeURIComponent(location.pathname)}`));
  const onSaved = (log) => {
    media.setData((d) => ({ ...d, viewerLog: log }));
    media.reload(); // community numbers move too
    reviews.reload();
  };
  const updateReview = (r) =>
    reviews.setData((d) => ({
      ...d,
      data: d.data.map((x) => (x.id === r.id ? r : x)),
    }));

  return (
    <>
      <Hero media={m} routeKey={key} viewerLog={m.viewerLog} onLog={openLog} />
      <div className="wrap grid gap-12 pt-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-14">
          {m.overview && (
            <section aria-labelledby="about">
              <h2 id="about" className="text-2xl">
                About {m.title}
              </h2>
              <p className="mt-4 max-w-[68ch] text-[17px] leading-relaxed text-ink-2">{m.overview}</p>
            </section>
          )}

          <section aria-labelledby="critics">
            <h2 id="critics" className="text-2xl">
              What critics said
            </h2>
            <div className="mt-5">
              {signals.error ? (
                <ErrorState error={signals.error} onRetry={signals.reload} />
              ) : !signals.data ? (
                <RowsSkeleton rows={2} label="Loading critic excerpts" />
              ) : signals.data.data.length === 0 ? (
                <EmptyState title="No critic excerpts yet">Canon gathers these from review feeds and Wikipedia.</EmptyState>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {signals.data.data.map((s) => (
                    <SignalCard key={s.url} signal={s} />
                  ))}
                </div>
              )}
            </div>
          </section>

          <section aria-labelledby="reviews">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 id="reviews" className="text-2xl">
                Reviews from Canon members
                {reviews.data ? (
                  <>
                    {' '}
                    <span className="ml-1 font-mono text-base text-muted">{reviews.data.pagination.totalItems}</span>
                  </>
                ) : null}
              </h2>
              <Pills id="review-sort" label="Sort reviews" options={SORTS} value={sort} onChange={setSort} />
            </div>
            <div className="mt-5">
              {reviews.error ? (
                <ErrorState error={reviews.error} onRetry={reviews.reload} />
              ) : !reviews.data ? (
                <RowsSkeleton rows={3} label="Loading reviews" />
              ) : reviews.data.data.length === 0 ? (
                <EmptyState title="No reviews yet">
                  <button type="button" className="link-underline min-h-11 font-medium text-ink" onClick={openLog}>
                    Write the first one
                  </button>
                </EmptyState>
              ) : (
                <ReviewList reviews={reviews.data.data} onChange={updateReview} />
              )}
            </div>
          </section>
        </div>

        <aside className="space-y-8 lg:pt-1">
          <dl className="card divide-y divide-line">
            {facts(m).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 px-5 py-3.5 text-sm">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right">{v}</dd>
              </div>
            ))}
          </dl>
          {m.franchises.length > 0 && (
            <div>
              <p className="text-xs font-medium text-muted">Part of</p>
              <ul className="mt-3 space-y-2">
                {m.franchises.map((f) => (
                  <li key={f.slug}>
                    <Link to={`/franchises/${f.slug}`} className="card pressable flex min-h-12 items-center justify-between px-4 text-sm hover:border-line-strong hover:bg-raised">
                      {f.name} <span aria-hidden="true">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
      <LogModal open={logOpen} onClose={() => setLogOpen(false)} media={m} log={m.viewerLog} review={ownReview} onSaved={onSaved} />
    </>
  );
}
