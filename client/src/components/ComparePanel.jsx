import { motion } from 'motion/react';
import { useApi } from '../lib/useApi.js';
import { TYPES } from '../lib/format.js';
import { Poster } from './Poster.jsx';
import { PosterLink } from './PosterLink.jsx';
import { ErrorState, RowsSkeleton } from './States.jsx';
import { ProgressBar, Stars } from './ui.jsx';

function MiniMedia({ media, children }) {
  return (
    <li className="flex min-w-0 items-center gap-3">
      <PosterLink to={`/media/${media.mediaKey}`} className="w-11 shrink-0 overflow-hidden rounded" tabIndex={-1} aria-hidden="true">
        <Poster src={media.posterUrl} title={media.title} type={media.type} decorative />
      </PosterLink>
      <div className="min-w-0 flex-1">
        <PosterLink to={`/media/${media.mediaKey}`} className="link-underline tap-target inline-block max-w-full truncate text-sm font-medium">
          {media.title}
        </PosterLink>
        {children}
      </div>
    </li>
  );
}

/** SPEC F10, as a panel on someone else's profile. ratingA = you, ratingB = them. */
export function ComparePanel({ username }) {
  const { data, error, reload } = useApi(`/users/${encodeURIComponent(username)}/compare`);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <RowsSkeleton rows={3} label="Comparing taste" />;
  const them = data.with.displayName;

  if (!data.isConclusive) {
    return (
      <div className="card p-6">
        <p className="text-xs font-medium text-muted">Taste match</p>
        <p className="mt-2 text-2xl">Not enough overlap yet</p>
        <p className="mt-2 max-w-prose text-ink-2">
          You and {them} have rated {data.sharedRatedCount} of the same {data.sharedRatedCount === 1 ? 'title' : 'titles'}. Canon needs at least 3 before a percentage means anything. Rate a few things {them} has rated to unlock it.
        </p>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-raised" aria-hidden="true">
          <motion.div className="h-full origin-left rounded-full bg-ink-2" initial={{ scaleX: 0 }} animate={{ scaleX: Math.min(data.sharedRatedCount, 3) / 3 }} />
        </div>
        <p className="mt-2 text-sm text-muted">{data.sharedRatedCount} of 3 shared ratings</p>
      </div>
    );
  }

  return (
    <div className="card grid gap-8 p-5 sm:p-6 lg:grid-cols-[16rem_1fr]">
      <div>
        <p className="text-xs font-medium text-muted">Taste match with {them}</p>
        <p className="mt-2 font-mono text-6xl tabular-nums tracking-tight">{data.compatibility}%</p>
        <p className="mt-2 text-sm text-muted">Across {data.sharedRatedCount} titles you’ve both rated.</p>
        <div className="mt-6 space-y-3">
          {Object.entries(data.byType).map(([type, t]) => (
            <div key={type}>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-ink-2">{TYPES[type].plural}</span>
                <span className="font-mono">{t.score == null ? `${t.shared} shared` : `${t.score}%`}</span>
              </div>
              <ProgressBar value={t.score ?? 0} max={100} label={`${TYPES[type].plural} match`} color={TYPES[type].dot} height="h-1.5" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid min-w-0 gap-8 md:grid-cols-2">
        <section aria-labelledby="shared-favs">
          <h3 id="shared-favs" className="text-lg">
            Shared favourites
          </h3>
          {data.sharedFavorites.length ? (
            <ul className="mt-3 space-y-3">
              {data.sharedFavorites.slice(0, 5).map((f) => (
                <MiniMedia key={f.media.mediaKey} media={f.media}>
                  <span className="text-xs text-muted">{f.isPinnedByBoth ? 'Pinned by you both' : 'You both rated it 4 stars or more'}</span>
                </MiniMedia>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-2">No title you both love yet.</p>
          )}
        </section>
        <section aria-labelledby="disagree">
          <h3 id="disagree" className="text-lg">
            Biggest disagreements
          </h3>
          {data.disagreements.length ? (
            <ul className="mt-3 space-y-3">
              {data.disagreements.map((d) => (
                <MiniMedia key={d.media.mediaKey} media={d.media}>
                  <span className="mt-1 grid grid-cols-[3.5rem_auto] items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <span>You</span>
                    <Stars rating={d.ratingA} size="text-xs" />
                    <span className="truncate">{them}</span>
                    <Stars rating={d.ratingB} size="text-xs" />
                  </span>
                </MiniMedia>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-2">You two never split by 2 stars or more.</p>
          )}
        </section>
      </div>
    </div>
  );
}
