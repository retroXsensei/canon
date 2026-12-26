import { Link } from 'react-router';
import { motion } from 'motion/react';
import { TYPES, plural } from '../lib/format.js';
import { Poster } from './Poster.jsx';
import { PosterLink } from './PosterLink.jsx';
import { Stars, TypeTag } from './ui.jsx';

const chipColor = (n) => (n.kind === 'hub' ? 'var(--color-ink)' : n.playable ? 'var(--color-gold)' : `var(--color-${n.type.toLowerCase()}-hi)`);

function NeighbourChips({ nodes, onPick }) {
  return (
    <ul className="mt-2.5 flex flex-wrap gap-2">
      {nodes.map((n) => (
        <li key={n.id} className="max-w-full">
          <button type="button" onClick={() => onPick(n.id)} style={{ '--chip': chipColor(n) }} className="chip-glow inline-flex min-h-11 max-w-full cursor-pointer items-center gap-2 rounded-full px-3.5 text-sm">
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-(--chip)" />
            <span className="truncate">{n.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function StarCard({ node, headingRef, onPick }) {
  const { mediaKey, title, type, year, genres, rating, posterUrl, playSlug, upcoming } = node.data;
  return (
    <>
      <div className="flex gap-4 pr-10">
        <Poster src={posterUrl} title={title} type={type} eager className="w-24 shrink-0 self-start rounded-[8px]" />
        <div className="min-w-0">
          <h2 ref={headingRef} tabIndex={-1} className="text-xl leading-tight outline-none">
            {title}
          </h2>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-ink-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-canvas/60 px-2.5 py-1">
              <TypeTag type={type} />
              {year && <span>{year}</span>}
            </span>
            {upcoming && <span>Upcoming</span>}
            {node.logged && <span className="text-ink">In your log</span>}
          </p>
          <p className="mt-2.5 flex items-center gap-2 text-sm text-ink-2">
            {rating == null ? (
              'No ratings yet'
            ) : (
              <>
                <Stars rating={rating} />
                <span className="text-ink">{rating}/10</span>
              </>
            )}
          </p>
          <p className="mt-1.5 text-sm text-ink-2">{genres.join(', ')}</p>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2.5">
        <PosterLink to={`/media/${mediaKey}`} className="btn btn-primary flex-1 whitespace-nowrap">
          Open Details <span aria-hidden="true">→</span>
        </PosterLink>
        {playSlug && (
          <Link to={`/play/${playSlug}`} className="btn btn-play flex-1 whitespace-nowrap">
            Play Now <span aria-hidden="true">▶</span>
          </Link>
        )}
      </div>
      {node.hubs.length > 0 && (
        <p className="mt-5 text-sm text-ink-2">
          Part of{' '}
          {node.hubs.map((h, i) => (
            <span key={h.id}>
              {i > 0 && ', '}
              <Link to={`/franchises/${h.data.slug}`} className="link-underline tap-target font-medium text-ink">
                {h.label}
              </Link>
            </span>
          ))}
        </p>
      )}
      {node.hubs.length + node.kin.length > 0 && (
        <>
          <h3 className="mt-5 text-sm font-medium text-ink">Connected stars</h3>
          <NeighbourChips nodes={[...node.hubs, ...node.kin]} onPick={onPick} />
        </>
      )}
    </>
  );
}

function SunCard({ node, headingRef, onPick }) {
  const { slug, name, description } = node.data;
  const { GAME, MOVIE, TV } = node.counts;
  const breakdown = [
    [GAME, plural(GAME, 'Game'), TYPES.GAME.dot],
    [MOVIE, plural(MOVIE, 'Film'), TYPES.MOVIE.dot],
    [TV, `${TV} TV`, TYPES.TV.dot],
  ];
  // The best-known titles first: rated ones, then those with art.
  const strip = [...node.members].sort((a, b) => (b.data.rating ?? 0) - (a.data.rating ?? 0) || Boolean(b.data.posterUrl) - Boolean(a.data.posterUrl)).slice(0, 5);
  return (
    <>
      <h2 ref={headingRef} tabIndex={-1} className="pr-10 text-2xl leading-tight outline-none">
        {name}
      </h2>
      <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
        {breakdown.map(([n, label, dot]) => (
          <span key={dot} className={`inline-flex items-center gap-1.5 ${n ? '' : 'text-muted'}`}>
            <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />
            {label}
          </span>
        ))}
      </p>
      {description && <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-ink-2">{description}</p>}
      <ul className="mt-4 grid grid-cols-5 gap-2">
        {strip.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => onPick(n.id)} title={n.label} className="pressable block w-full cursor-pointer rounded-[6px]">
              <Poster src={n.data.posterUrl} title={n.label} type={n.type} eager className="rounded-[6px]" />
            </button>
          </li>
        ))}
      </ul>
      <Link to={`/franchises/${slug}`} className="btn btn-primary mt-5 w-full">
        Enter Franchise Hub <span aria-hidden="true">→</span>
      </Link>
    </>
  );
}

/**
 * Glass card for the selected star or sun: right side on desktop, bottom sheet up to 768 px.
 * @param {{ node: any, sheet: boolean, cardRef: any, headingRef: any, onPick: (id: string) => void, onClose: () => void }} props
 */
export function GalaxyInspector({ node, sheet, cardRef, headingRef, onPick, onClose }) {
  const away = sheet ? { y: 64, opacity: 0 } : { x: 48, opacity: 0 };
  const Card = node.kind === 'hub' ? SunCard : StarCard;
  return (
    <motion.aside
      ref={cardRef}
      aria-label={`${node.label} details`}
      initial={away}
      animate={{ x: 0, y: 0, opacity: 1 }}
      exit={{ ...away, transition: { duration: 0.16 } }}
      transition={{ duration: 0.32, ease: [0.23, 1, 0.32, 1] }}
      className="galaxy-card absolute z-20 overflow-y-auto overscroll-contain p-5"
    >
      <button type="button" aria-label="Close details" onClick={onClose} className="pressable absolute right-2 top-2 z-10 grid size-11 cursor-pointer place-items-center rounded-full text-ink-2 hover:bg-white/5 hover:text-ink">
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="m5 5 10 10M15 5 5 15" />
        </svg>
      </button>
      <Card key={node.id} node={node} headingRef={headingRef} onPick={onPick} />
    </motion.aside>
  );
}
