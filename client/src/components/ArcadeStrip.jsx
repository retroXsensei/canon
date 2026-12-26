import { Link } from 'react-router';
import { useApi } from '../lib/useApi.js';
import { Poster } from './Poster.jsx';
import { Reveal } from './Reveal.jsx';

function PlayIcon({ className = '' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={className} fill="currentColor">
      <path d="M6 4.5v11a.75.75 0 0 0 1.14.64l9-5.5a.75.75 0 0 0 0-1.28l-9-5.5A.75.75 0 0 0 6 4.5Z" />
    </svg>
  );
}

/** One cabinet on the shelf: lifts and tilts on hover, glows game-green, badged games get the spotlight. */
function Cabinet({ game, index }) {
  const badge = game.playable.badge;
  return (
    <li className={`media-tile arcade-card min-w-0 ${badge ? 'arcade-spotlight' : ''}`} data-type="GAME" style={{ '--i': index }}>
      <Link to={`/play/${game.playable.slug}`} className="block rounded-[12px] focus-visible:outline-offset-4">
        <span className="media-tile-frame block overflow-hidden rounded-[12px] border border-white/10">
          <span className="media-tile-img block">
            <Poster src={game.posterUrl} title={game.title} type={game.type} />
          </span>
          {badge && <span className="absolute left-2 top-2 z-[3] rounded-full bg-canvas/85 px-2 py-0.5 text-[11px] font-medium text-game-hi backdrop-blur">{badge}</span>}
          <span
            aria-hidden="true"
            className="tile-badge absolute inset-x-2 bottom-2 z-[3] flex items-center justify-center gap-1.5 rounded-full bg-game-hi py-1.5 text-xs font-semibold text-canvas shadow-[0_6px_20px_-6px_rgb(181_224_79/0.8)]"
          >
            <PlayIcon className="size-3.5" />
            Play now
          </span>
        </span>
        <span className="mt-2.5 block truncate text-sm font-medium">{game.title}</span>
        <span className="block text-xs text-game-hi">Play now</span>
      </Link>
    </li>
  );
}

/** Home-page arcade shelf (SPEC F13). Secondary content: on error it steps aside rather than shout. */
export function ArcadeStrip() {
  const { data, error } = useApi('/media/playable');
  if (error || data?.data.length === 0) return null;
  const games = data?.data.slice(0, 5) ?? []; // a teaser shelf; /arcade lists them all

  return (
    <section aria-labelledby="arcade-strip-title" className="ambient ambient-raised py-14 sm:py-20" style={{ '--wc': 'var(--color-game-hi)', '--wx': '70%', '--wy': '55%' }}>
      <div className="wrap grid gap-10 lg:grid-cols-[minmax(0,20rem)_1fr] lg:items-center">
        <Reveal>
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2">
            <span aria-hidden="true" className="size-2 rounded-full bg-game shadow-[0_0_10px_var(--color-game-hi)]" />
            Canon Arcade
          </p>
          <h2 id="arcade-strip-title" className="mt-3 text-3xl sm:text-4xl">
            Playable in Canon
          </h2>
          <p className="mt-3 text-ink-2">Our own C++ roguelite STACKBREAKER plus open-source classics, hosted here and playable offline. Finish a session and the time goes onto your shelf.</p>
          <Link to="/arcade" className="btn btn-play mt-6 px-5">
            Launch Arcade <span aria-hidden="true">→</span>
          </Link>
        </Reveal>
        <Reveal as="ul" stagger className="grid grid-cols-3 gap-3 sm:grid-cols-5 sm:gap-4" aria-busy={!data || undefined}>
          {data ? games.map((g, i) => <Cabinet key={g.mediaKey} game={g} index={i} />) : Array.from({ length: 5 }, (_, i) => <li key={i} className="skeleton aspect-[2/3] rounded-[12px]" />)}
        </Reveal>
      </div>
    </section>
  );
}
