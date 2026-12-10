import { Link } from 'react-router';
import { useApi } from '../lib/useApi.js';
import { Poster } from '../components/Poster.jsx';
import { EmptyState, ErrorState, RowsSkeleton } from '../components/States.jsx';

/** One game: art and copy on the left, the play action given the accent (SPEC F13). */
function GameRow({ game }) {
  const { playable: p } = game;
  return (
    <li className="card flex gap-4 p-4 sm:gap-6 sm:p-5">
      <Link to={`/media/${game.mediaKey}`} className="w-24 shrink-0 self-start overflow-hidden rounded-[8px] border border-line sm:w-36" tabIndex={-1} aria-hidden="true">
        <Poster src={game.posterUrl} title={game.title} type={game.type} decorative />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-xs text-muted">{[...game.genres, game.year].filter(Boolean).join(' · ')}</p>
        <h2 className="mt-1 text-2xl leading-tight">{game.title}</h2>
        <p className="mt-2 line-clamp-3 max-w-[60ch] text-sm leading-relaxed text-ink-2">{game.overview}</p>
        <p className="mt-3 text-xs text-muted">
          By {p.author} · {p.license}
        </p>
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          <Link to={`/play/${p.slug}`} className="btn btn-play">
            Play <span className="sr-only">{game.title}</span>
          </Link>
          <Link to={`/media/${game.mediaKey}`} className="btn btn-ghost">
            Details <span className="sr-only">for {game.title}</span>
          </Link>
        </div>
      </div>
    </li>
  );
}

export default function ArcadePage() {
  const { data, error, reload } = useApi('/media/playable');
  return (
    <div className="wrap py-12 sm:py-16">
      <header className="max-w-2xl">
        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2">
          <span aria-hidden="true" className="size-2 rounded-full bg-game" />
          Canon Arcade
        </p>
        <h1 className="mt-3 text-4xl leading-[1.05] sm:text-5xl">Play it here, then log it</h1>
        <p className="mt-4 text-ink-2 sm:text-lg">
          Open-source browser games, hosted by Canon with their original licences. Nothing loads from outside this site, so they work offline. Your play time can go straight onto your shelf.
        </p>
      </header>
      <div className="mt-10">
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : !data ? (
          <RowsSkeleton rows={3} label="Loading games" />
        ) : data.data.length === 0 ? (
          <EmptyState title="The arcade is empty">Run npm run seed to add the bundled games.</EmptyState>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {data.data.map((g) => (
              <GameRow key={g.mediaKey} game={g} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
