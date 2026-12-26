import { useEffect, useRef } from 'react';
import { useAiStream } from '../lib/useAiStream.js';
import { plural } from '../lib/format.js';
import { Poster } from './Poster.jsx';
import { PosterLink } from './PosterLink.jsx';
import { ThoughtTrace } from './ThoughtTrace.jsx';
import { ErrorState } from './States.jsx';
import { TypeTag } from './ui.jsx';

/** Real numbers from MongoDB; a missing one says so instead of being guessed. */
const rows = (f) => [
  ['Length', f.hours !== null ? `${f.hours} h` : f.episodes ? plural(f.episodes, 'episode') : 'Unknown'],
  ['Canon rating', f.rating ? `${f.rating.stars}★ from ${f.rating.count}` : 'Not rated yet'],
  ['Written about', f.reviews || f.critics ? `${plural(f.reviews, 'review')}, ${plural(f.critics, 'critic')}` : 'Not yet'],
  ['Shared with your favourites', f.sharedGenres.slice(0, 2).join(', ') || 'Nothing yet'],
];

function Contender({ facts, verdict, won, decided }) {
  const { media } = facts;
  return (
    <li data-type={media.type} data-won={won} data-decided={decided} className="contender flex flex-col rounded-2xl p-4">
      <div className="flex gap-4">
        <div className="w-20 shrink-0 overflow-hidden rounded-lg border border-white/10">
          <Poster src={media.posterUrl} title={media.title} type={media.type} decorative />
        </div>
        <div className="min-w-0">
          <h3 className="text-lg font-medium leading-snug">
            <PosterLink to={`/media/${media.mediaKey}`} className="link-underline">
              {media.title}
            </PosterLink>
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
            <TypeTag type={media.type} />
            {media.year && <span className="tabular-nums">{media.year}</span>}
          </p>
          {won && <p className="winner-mark mt-2 text-sm font-semibold">Canon’s pick</p>}
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
        {rows(facts).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="text-right tabular-nums text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 min-h-24 border-t border-line pt-3 text-sm leading-relaxed">
        {verdict ? (
          <>
            <p className="text-ink">
              <span className="text-muted">Best for </span>
              {verdict.bestFor}
            </p>
            <p className="mt-1.5 text-ink-2">
              <span className="text-muted">Watch out </span>
              {verdict.watchOut}
            </p>
          </>
        ) : (
          <div aria-hidden="true" className="space-y-2 pt-1">
            <div className="skeleton h-3 w-5/6 rounded" />
            <div className="skeleton h-3 w-2/3 rounded" />
          </div>
        )}
      </div>
    </li>
  );
}

/**
 * Head-to-Head (SPEC §7.13): facts appear at once from the database, then the local model commits to a winner.
 * @param {{ request: { keys: string[], occasion: string, mode: string }, onClose: () => void }} props
 */
export function HeadToHead({ request, onClose }) {
  const s = useAiStream('/ai/compare', request);
  const heading = useRef(/** @type {HTMLHeadingElement|null} */ (null));
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, []);
  const verdictOf = (key) => s.answer?.verdicts.find((v) => v.mediaKey === key);
  return (
    <section aria-labelledby="h2h-title" className="glass-panel mb-10 scroll-mt-24 rounded-[22px] p-5 sm:p-7">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h2 id="h2h-title" ref={heading} tabIndex={-1} className="scroll-mt-28 text-xl tracking-[-0.02em] outline-none sm:text-2xl">
            Head-to-Head
          </h2>
          <p aria-live="polite" className="mt-1.5 max-w-[60ch] text-base leading-relaxed text-ink-2">
            {s.answer ? s.answer.headline : s.error ? '' : 'Weighing the facts for your evening…'}
          </p>
          {s.answer && <p className="mt-1 text-xs text-muted">{s.answer.source === 'ollama' ? 'Judged by the local AI. Every number comes from Canon’s database.' : 'Smart Match verdict, worked out from ratings, mood and your taste.'}</p>}
        </div>
        <button type="button" onClick={onClose} className="btn btn-ghost shrink-0 px-3 text-sm">
          Close
        </button>
      </div>
      <ThoughtTrace trace={s.trace} thinking={s.running && s.meta?.mode === 'deep'} running={s.running} thoughtMs={s.thoughtMs} />
      {s.error && <ErrorState error={s.error} onRetry={s.retry} />}
      {s.facts && !s.error && (
        <ul className={`grid gap-3 ${s.facts.length === 3 ? 'lg:grid-cols-3' : 'md:grid-cols-2'}`}>
          {s.facts.map((f) => (
            <Contender key={f.media.mediaKey} facts={f} verdict={verdictOf(f.media.mediaKey)} won={s.answer?.winner === f.media.mediaKey} decided={Boolean(s.answer)} />
          ))}
        </ul>
      )}
    </section>
  );
}
