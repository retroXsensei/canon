import { Poster } from './Poster.jsx';
import { PosterLink } from './PosterLink.jsx';

const ORDER = ['MOVIE', 'GAME', 'TV'];

/** Round-robins the leaderboard by medium so every column and the strip mix films, games and TV. */
export function mixPosters(rows = []) {
  const media = rows.map((r) => r.media).filter((m) => m.posterUrl);
  const byType = ORDER.map((t) => media.filter((m) => m.type === t));
  const mixed = [];
  for (let i = 0; mixed.length < media.length; i++) byType.forEach((list) => list[i] && mixed.push(list[i]));
  return mixed;
}

/** One poster; decorative (the wall is aria-hidden) but clickable with a pointer. */
function WallPoster({ media, className = '' }) {
  return (
    <PosterLink to={`/media/${media.mediaKey}`} tabIndex={-1} data-type={media.type} className={`wall-poster block overflow-hidden rounded-xl border border-white/10 ${className}`}>
      <Poster src={media.posterUrl} title={media.title} type={media.type} decorative />
    </PosterLink>
  );
}

/** A looping track: the list twice, translated by -50% so the seam never shows (trailing padding = gap keeps the halves equal). */
function Track({ items, className, drift, delay }) {
  return (
    <div className={className} style={{ '--drift': drift, animationDelay: delay }}>
      {[...items, ...items].map((m, i) => (
        <WallPoster key={`${m.mediaKey}-${i}`} media={m} />
      ))}
    </div>
  );
}

const COLUMNS = [
  { cls: 'drift-up', drift: '70s', delay: '0s', offset: '' },
  { cls: 'drift-down', drift: '86s', delay: '-30s', offset: 'mt-16' },
  { cls: 'drift-up', drift: '78s', delay: '-50s', offset: '-mt-8' },
];

/** Desktop hero art (columns take every third item, offset per row so each mixes media): three angled columns drifting up / down / up, paused on hover, masked into the page. */
export function PosterWall({ items }) {
  if (items.length < 6) return null;
  return (
    <div aria-hidden="true" className="poster-wall relative hidden h-[36rem] overflow-hidden lg:block">
      <div className="grid h-[130%] -translate-y-[12%] rotate-[-7deg] scale-110 grid-cols-3 gap-4">
        {COLUMNS.map((c, col) => (
          <div key={col} className={`min-w-0 ${c.offset}`}>
            <Track items={items.filter((_, i) => (i + Math.floor(i / 3)) % 3 === col)} className={`${c.cls} flex flex-col gap-4 pb-4`} drift={c.drift} delay={c.delay} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Below 1024 px: one horizontal drifting strip, clipped by the hero so it never overflows. */
export function PosterStrip({ items }) {
  if (items.length < 6) return null;
  return (
    <div aria-hidden="true" className="poster-strip mt-2 overflow-hidden pb-10 lg:hidden">
      <Track items={items.slice(0, 12)} className="drift-x flex w-max gap-3 pr-3 [&>a]:w-24 sm:[&>a]:w-28" drift="55s" delay="0s" />
    </div>
  );
}
