import { Link } from 'react-router';
import { useApi } from '../lib/useApi.js';
import { Poster } from './Poster.jsx';

/** Home-page teaser for the Canon Arcade (SPEC F13). Secondary content: on error it steps aside rather than shout. */
export function ArcadeStrip() {
  const { data, error } = useApi('/media/playable');
  if (error || data?.data.length === 0) return null;
  const games = data?.data.slice(0, 5) ?? []; // a teaser row; /arcade lists them all

  return (
    <section aria-labelledby="arcade-strip-title" className="border-b border-line">
      <div className="wrap grid gap-8 py-12 lg:grid-cols-[minmax(0,20rem)_1fr] lg:items-center">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2">
            <span aria-hidden="true" className="size-2 rounded-full bg-game" />
            Canon Arcade
          </p>
          <h2 id="arcade-strip-title" className="mt-3 text-3xl">
            Playable in Canon
          </h2>
          <p className="mt-3 text-ink-2">Open-source browser games, hosted here and playable offline. Finish a session and the time goes onto your shelf.</p>
          <Link to="/arcade" className="link-underline tap-target mt-4 inline-block text-sm font-medium text-ink">
            Open the arcade <span aria-hidden="true">→</span>
          </Link>
        </div>
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5" aria-busy={!data || undefined}>
          {data
            ? games.map((g) => (
                <li key={g.mediaKey} className="media-tile min-w-0">
                  <Link to={`/play/${g.playable.slug}`} className="block rounded-[10px] focus-visible:outline-offset-4">
                    <span className="media-tile-frame block overflow-hidden rounded-[10px] border border-line">
                      <span className="media-tile-img block">
                        <Poster src={g.posterUrl} title={g.title} type={g.type} />
                      </span>
                    </span>
                    <span className="mt-2 block truncate text-sm font-medium">{g.title}</span>
                    <span className="block text-xs text-game">Play now</span>
                  </Link>
                </li>
              ))
            : Array.from({ length: 5 }, (_, i) => <li key={i} className="skeleton aspect-[2/3] rounded-[10px]" />)}
        </ul>
      </div>
    </section>
  );
}
