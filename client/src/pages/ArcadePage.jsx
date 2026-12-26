import { Link } from 'react-router';
import { useApi } from '../lib/useApi.js';
import { Poster } from '../components/Poster.jsx';
import { PosterLink } from '../components/PosterLink.jsx';
import { EmptyState, ErrorState, RowsSkeleton } from '../components/States.jsx';
import { Reveal } from '../components/Reveal.jsx';

/**
 * One game: art and copy on the left, the play action given the accent (SPEC F13).
 * @param {{ game: object, romReady?: boolean }} props romReady: a BYO-ROM slot's local file is on disk (undefined = unknown yet)
 */
function GameRow({ game, romReady, index }) {
  const { playable: p } = game;
  return (
    <li style={{ '--i': index }} data-type="GAME" className={`media-tile glass-panel flex gap-4 rounded-2xl p-4 sm:gap-6 sm:p-5 ${p.badge ? 'arcade-spotlight lg:col-span-2' : ''}`}>
      <PosterLink to={`/media/${game.mediaKey}`} className="media-tile-frame w-24 shrink-0 self-start overflow-hidden rounded-[10px] border border-white/10 sm:w-36" tabIndex={-1} aria-hidden="true">
        <span className="media-tile-img block">
          <Poster src={game.posterUrl} title={game.title} type={game.type} decorative />
        </span>
      </PosterLink>
      <div className="flex min-w-0 flex-1 flex-col">
        {p.badge && <p className="mb-2 self-start rounded-full border border-game px-2.5 py-0.5 text-xs font-medium text-game">{p.badge}</p>}
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          {[...game.genres, game.year].filter(Boolean).join(' · ')}
          {p.byoRom && romReady !== undefined && (
            <span className={`rounded-full border px-2 py-px font-mono ${romReady ? 'border-game text-game' : 'border-line-strong text-ink-2'}`}>{romReady ? 'Ready' : 'BYO ROM'}</span>
          )}
        </p>
        <h2 className="mt-1 text-2xl leading-tight">{game.title}</h2>
        <p className="mt-2 line-clamp-3 max-w-[60ch] text-sm leading-relaxed text-ink-2">{game.overview}</p>
        <p className="mt-3 text-xs text-muted">
          By {p.author} · {p.license}
        </p>
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          <Link to={`/play/${p.slug}`} className="btn btn-play">
            Play <span className="sr-only">{game.title}</span>
          </Link>
          <PosterLink to={`/media/${game.mediaKey}`} className="btn btn-ghost">
            Details <span className="sr-only">for {game.title}</span>
          </PosterLink>
        </div>
      </div>
    </li>
  );
}

/** A BYO-ROM slot is ready when its file is on disk (Metal Slug also needs the Neo Geo BIOS). */
const isRomReady = (status, slug) => Boolean(status.slots[slug]) && (slug !== 'metal-slug' || status.bios.neogeo);

export default function ArcadePage() {
  const { data, error, reload } = useApi('/media/playable');
  const roms = useApi('/arcade/roms/status');
  return (
    <div
      className="ambient"
      style={{
        '--wc': 'var(--color-game-hi)',
        '--wx': '15%',
        '--wy': '10%',
        '--wc2': 'var(--color-tv-hi)',
        '--wx2': '85%',
        '--wy2': '35%',
      }}
    >
      <div className="wrap py-12 sm:py-16">
        <header className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2">
            <span aria-hidden="true" className="size-2 rounded-full bg-game" />
            Canon Arcade
          </p>
          <h1 className="mt-3 text-4xl leading-[1.05] sm:text-5xl">Play it here, then log it</h1>
          <p className="mt-4 text-ink-2 sm:text-lg">
            Our own C++ roguelite, open-source browser games, and classic slots on a self-hosted EmulatorJS player that loads your own ROMs. Everything is hosted by Canon with its original licence and
            nothing loads from outside this site, so it all works offline. Your play time can go straight onto your shelf.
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
            <Reveal as="ul" stagger className="grid gap-4 lg:grid-cols-2">
              {data.data.map((g, i) => (
                <GameRow key={g.mediaKey} index={i} game={g} romReady={roms.data ? isRomReady(roms.data, g.playable.slug) : undefined} />
              ))}
            </Reveal>
          )}
        </div>
      </div>
    </div>
  );
}
