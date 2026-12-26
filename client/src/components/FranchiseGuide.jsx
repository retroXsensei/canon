import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { sfx } from '../utils/soundEngine.js';
import { AiCore, Sparkle } from './AskStage.jsx';
import { ErrorState } from './States.jsx';
import { Poster } from './Poster.jsx';
import { PosterLink } from './PosterLink.jsx';
import { Pills, TypeTag } from './ui.jsx';

const FOCUS = [
  { value: 'all', label: 'All' },
  { value: 'game', label: 'Games', type: 'GAME' },
  { value: 'movie', label: 'Movies', type: 'MOVIE' },
  { value: 'tv', label: 'TV', type: 'TV' },
];

function StepCard({ step, index }) {
  const { media } = step;
  const href = `/media/${media.mediaKey}`;
  return (
    <li data-type={media.type} style={{ transitionDelay: `${index * 90}ms` }} className="guide-step pick-in media-tile glass-panel relative flex flex-col rounded-2xl p-4">
      <h3 className="flex items-center gap-2.5 text-sm font-medium text-ink-2">
        <span aria-hidden="true" className="inline-flex size-7 items-center justify-center rounded-full border border-white/20 bg-canvas font-mono text-xs tabular-nums text-ink">
          {index + 1}
        </span>
        <span className="sr-only">Step {index + 1}: </span>
        {step.stage}
      </h3>
      <div className="mt-4 flex gap-4">
        <PosterLink to={href} tabIndex={-1} aria-hidden="true" className="media-tile-frame w-24 shrink-0 self-start overflow-hidden rounded-lg border border-white/10">
          <span className="media-tile-img block">
            <Poster src={media.posterUrl} title={media.title} type={media.type} decorative eager />
          </span>
        </PosterLink>
        <div className="min-w-0 flex-1">
          <p className="text-base font-medium leading-snug text-ink [overflow-wrap:anywhere]">
            <PosterLink to={href} className="link-underline tap-target">
              {media.title}
            </PosterLink>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <TypeTag type={media.type} />
            {media.year && <span className="tabular-nums">{media.year}</span>}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">{step.why}</p>
        </div>
      </div>
      <p className="mt-4 border-t border-white/10 pt-3 text-sm leading-relaxed text-ink-2">
        <span className="font-medium text-ink">Tip: </span>
        {step.tip}
      </p>
    </li>
  );
}

function StepSkeleton() {
  return (
    <li aria-hidden="true" className="glass-panel rounded-2xl p-4">
      <div className="skeleton h-7 w-32 rounded-full" />
      <div className="mt-4 flex gap-4">
        <div className="skeleton aspect-[2/3] w-24 shrink-0 rounded-lg" />
        <div className="flex-1 space-y-2 pt-1">
          <div className="skeleton h-4 w-4/5 rounded" />
          <div className="skeleton h-3 w-full rounded" />
          <div className="skeleton h-3 w-3/5 rounded" />
        </div>
      </div>
      <div className="skeleton mt-4 h-8 rounded" />
    </li>
  );
}

function SourceBadge({ guide }) {
  const local = guide.source === 'ollama';
  return (
    <span
      title={local ? `Written by ${guide.model} on this computer` : 'The local AI is off, so ratings and release order chose the path'}
      className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-raised/70 px-3 py-1 text-xs text-ink-2"
    >
      <span aria-hidden="true" className={`size-2 rounded-full ${local ? 'bg-ok' : 'bg-muted'}`} />
      {local ? 'Local AI' : 'Offline Guide'}
      {guide.cached && <span className="text-muted"> saved</span>}
    </span>
  );
}

/** The open panel: focus pills, then the three steps. Asks once per focus and keeps the answers while the page is open. */
function GuidePanel({ slug, name, options, focus, setFocus, answers, setAnswers }) {
  const { guide, error } = answers[focus] ?? {};
  const wanted = !guide && !error;

  useEffect(() => {
    if (!wanted) return undefined;
    const ctrl = new AbortController();
    const save = (answer) => {
      if (ctrl.signal.aborted) return;
      setAnswers((all) => ({ ...all, [focus]: answer }));
      sfx(answer.guide ? 'aiComplete' : 'error');
    };
    sfx('aiStart');
    api(`/ai/franchise-guide/${encodeURIComponent(slug)}`, { method: 'POST', body: { focus }, signal: ctrl.signal }).then(
      (data) => save({ guide: data }),
      (err) => save({ error: err }),
    );
    return () => ctrl.abort();
  }, [wanted, focus, slug, setAnswers]);

  return (
    <div className="aura-wrap relative mt-5">
      <div className="aura-glow" />
      <div className="aura">
        <div className="aura-stage p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <AiCore thinking={wanted} />
            <div className="min-w-0 flex-1 basis-56">
              <h2 className="text-xl sm:text-2xl">Your way into {name}</h2>
              <p role="status" className="mt-1 text-sm text-ink-2">
                {wanted ? 'Reading the whole franchise…' : guide?.tagline}
              </p>
            </div>
            {guide && <SourceBadge guide={guide} />}
          </div>
          {options.length > 2 && (
            <div className="mt-5">
              <Pills id="guide-focus" label="Keep the path to" options={options} value={focus} onChange={setFocus} />
            </div>
          )}
          {error ? (
            <div className="mt-6">
              <ErrorState error={error} onRetry={() => setAnswers((all) => ({ ...all, [focus]: undefined }))} />
            </div>
          ) : (
            <ol aria-busy={wanted} className="mt-6 grid gap-4 lg:grid-cols-3">
              {guide ? guide.steps.map((s, i) => <StepCard key={`${focus}-${s.mediaKey}`} step={s} index={i} />) : FOCUS.slice(1).map((f) => <StepSkeleton key={f.value} />)}
            </ol>
          )}
          {guide?.comingNext && (
            <p className="mt-5 text-sm text-muted">
              Coming next:{' '}
              <PosterLink to={`/media/${guide.comingNext.mediaKey}`} className="link-underline tap-target text-ink-2">
                {guide.comingNext.title}
              </PosterLink>
              {guide.comingNext.releaseWindow && ` (${guide.comingNext.releaseWindow})`}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * "Where should I start?" (SPEC §7.13.2): a three-step way into the hub. Nothing is asked of the AI until the button is pressed.
 * Mount with a `key` per hub.
 * @param {{ slug: string, name: string, items: { media: { type: string, upcoming?: boolean } }[] }} props
 */
export function FranchiseGuide({ slug, name, items }) {
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState('all');
  const [answers, setAnswers] = useState(/** @type {Record<string, { guide?: any, error?: any }|undefined>} */ ({}));
  const released = new Set(items.filter((i) => !i.media.upcoming).map((i) => i.media.type));
  if (!released.size) return null;
  const options = FOCUS.filter((f) => !f.type || released.has(f.type));
  return (
    <section aria-label={`Where to start with ${name}`} className="mt-10">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" aria-expanded={open} aria-controls="franchise-guide" onClick={() => setOpen((o) => !o)} className="btn btn-aura guide-cta min-h-12 rounded-xl px-5">
          <Sparkle className="aura-spark" />
          Where should I start?
        </button>
        {!open && <p className="text-sm text-ink-2">Three steps into {name}, picked by the local AI.</p>}
      </div>
      <div id="franchise-guide">{open && <GuidePanel slug={slug} name={name} options={options} focus={focus} setFocus={setFocus} answers={answers} setAnswers={setAnswers} />}</div>
    </section>
  );
}
