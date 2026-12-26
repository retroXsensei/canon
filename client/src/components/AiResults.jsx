import { useState } from 'react';
import { Link } from 'react-router';
import { AI_COMPARE } from '@shared/validation.js';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { STATUS_LABELS } from '../lib/format.js';
import { sfx } from '../utils/soundEngine.js';
import { Poster } from './Poster.jsx';
import { PosterLink } from './PosterLink.jsx';
import { TypeTag } from './ui.jsx';
import { EmptyState, ErrorState } from './States.jsx';
import { HeadToHead } from './HeadToHead.jsx';
import { ThoughtTrace } from './ThoughtTrace.jsx';

const GRID = 'grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3';

function PickSkeleton() {
  return (
    <li aria-hidden="true" className="glass-panel flex gap-3 rounded-2xl p-3">
      <div className="skeleton aspect-[2/3] w-24 shrink-0 self-start rounded-md" />
      <div className="min-w-0 flex-1 space-y-2 pt-1">
        <div className="skeleton h-4 w-3/5 rounded" />
        <div className="skeleton h-3 w-2/5 rounded" />
        <div className="skeleton h-3 w-full rounded" />
        <div className="skeleton h-3 w-4/5 rounded" />
      </div>
    </li>
  );
}

const SAVE = {
  GAME: { add: 'Add to backlog', added: 'In your backlog' },
  MOVIE: { add: 'Add to watchlist', added: 'In your watchlist' },
  TV: { add: 'Plan to watch', added: 'Planned' },
};

/** One click to the backlog or watchlist. Looks first: saving is an upsert, and it must never reset a title already logged. */
function SaveButton({ pick }) {
  const [state, setState] = useState({ busy: false, text: null, failed: false });
  const { add, added } = SAVE[pick.type];
  const save = async () => {
    setState({ busy: true, text: null, failed: false });
    try {
      const { viewerLog } = await api(`/media/${pick.mediaKey}`);
      if (!viewerLog) {
        await api(`/logs/${pick.mediaKey}`, { method: 'PUT', body: { status: 'PLANNED' } });
        sfx('logSaved');
      }
      setState({ busy: false, text: viewerLog ? `Already in ${STATUS_LABELS[pick.type][viewerLog.status]}` : added, failed: false });
    } catch {
      setState({ busy: false, text: 'Couldn’t save. Try again', failed: true });
    }
  };
  return (
    <button type="button" onClick={save} disabled={state.busy || (state.text !== null && !state.failed)} aria-live="polite" className="btn btn-ghost px-3 text-sm" aria-label={`${state.text ?? add}: ${pick.title}`}>
      {state.busy ? 'Saving…' : (state.text ?? add)}
    </button>
  );
}

/** One grounded pick: poster, title, type/year, match tag, the one-line reason and its actions. */
function PickCard({ pick, chosen, full, onToggle, signedIn }) {
  const href = `/media/${pick.mediaKey}`;
  return (
    <li data-type={pick.type} className="pick-in media-tile glass-panel flex gap-3 rounded-2xl p-3">
      <PosterLink to={href} tabIndex={-1} aria-hidden="true" className="media-tile-frame w-24 shrink-0 self-start overflow-hidden rounded-lg border border-white/10">
        <span className="media-tile-img block">
          <Poster src={pick.posterUrl} title={pick.title} type={pick.type} decorative />
        </span>
      </PosterLink>
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="text-base font-medium leading-snug">
          <PosterLink to={href} className="link-underline">
            {pick.title}
          </PosterLink>
        </h3>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
          <TypeTag type={pick.type} />
          {pick.year && <span className="tabular-nums">{pick.year}</span>}
          <span className="rounded-full border border-line-strong px-2 py-0.5 text-ink-2">{pick.matchTag}</span>
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">{pick.reason}</p>
        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          {pick.playSlug && (
            <Link to={`/play/${pick.playSlug}`} className="btn btn-play px-3 text-sm" aria-label={`Play ${pick.title} now`}>
              Play now
            </Link>
          )}
          {signedIn && <SaveButton pick={pick} />}
          <button type="button" aria-pressed={chosen} disabled={!chosen && full} onClick={onToggle} className={`btn btn-ghost px-3 text-sm ${chosen ? 'border-ink text-ink' : ''}`} aria-label={`Compare ${pick.title}`}>
            {chosen ? '✓ Comparing' : 'Compare'}
          </button>
        </div>
      </div>
    </li>
  );
}

/** Fixed to the bottom while titles are being chosen, so the decision is always one click away. */
function CompareTray({ picks, onDecide, onClear }) {
  if (!picks.length) return null;
  const ready = picks.length >= AI_COMPARE.min;
  return (
    <div role="region" aria-label="Titles to compare" className="compare-tray fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-2xl flex-wrap items-center gap-3 rounded-2xl p-3">
      <p className="min-w-0 flex-1 basis-48 truncate text-sm">
        <span className="font-medium text-ink">{picks.map((p) => p.title).join(' or ')}</span>
        {!ready && <span className="text-muted"> or… pick one more</span>}
      </p>
      <button type="button" onClick={onClear} className="btn btn-ghost px-3 text-sm">
        Clear
      </button>
      <button type="button" onClick={onDecide} disabled={!ready} className="btn btn-aura rounded-xl px-4">
        Decide for me
      </button>
    </div>
  );
}

function FollowUps({ items, onPick }) {
  if (!items?.length) return null;
  return (
    <div className="mt-8">
      <h3 className="text-sm font-medium text-ink-2">Take it somewhere else</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {items.map((f) => (
          <button key={f} type="button" onClick={() => onPick(f)} className="chip-glow inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 text-sm">
            {f}
          </button>
        ))}
      </div>
    </div>
  );
}

const byline = (a) => {
  if (a.source !== 'ollama') return 'Matched on mood, genre, ratings and taste, without the local AI';
  return `${a.mode === 'deep' ? 'Reasoned and ranked' : 'Ranked'} by the local AI from Canon’s catalog${a.cached ? ', saved from earlier' : ''}`;
};

/**
 * Everything under the ask box: the live reasoning, picks as they land, Head-to-Head and follow-ups.
 * Mount with a `key` per question so choices never leak into the next answer.
 * @param {{ query: string, mode: string, limit: number, stream: ReturnType<typeof import('../lib/useAiStream.js').useAiStream>, onFollowUp: (text: string, keys: string[]) => void }} props
 */
export function AiResults({ query, mode, limit, stream, onFollowUp }) {
  const { user } = useAuth();
  const [chosen, setChosen] = useState(/** @type {string[]} */ ([]));
  const [duel, setDuel] = useState(/** @type {{ keys: string[], occasion: string, mode: string }|null} */ (null));
  const { answer, picks, running, error, trace } = stream;
  if (error) return <ErrorState error={error} onRetry={stream.retry} />;
  if (answer && !picks.length) return <EmptyState title="No picks for that one">{answer.summary}</EmptyState>;
  const thinking = running && stream.meta?.mode === 'deep' && !trace.some((t) => t.tool === 'rank');
  const toggle = (key) => setChosen((c) => (c.includes(key) ? c.filter((k) => k !== key) : [...c, key]));
  return (
    <section aria-labelledby="ai-results-title" aria-busy={running} className={`[overflow-anchor:none] ${chosen.length ? 'pb-24' : ''}`}>
      <ThoughtTrace trace={trace} thinking={thinking} running={running} thoughtMs={stream.thoughtMs} cached={answer?.cached} />
      {duel && <HeadToHead key={duel.keys.join()} request={duel} onClose={() => setDuel(null)} />}
      <div className="mb-4">
        <h2 id="ai-results-title" className="text-xl tracking-[-0.02em] sm:text-2xl">
          Picks for “{query}”
        </h2>
        {answer && (
          <>
            <p className="mt-1 text-sm text-ink-2">{answer.summary}</p>
            <p className="mt-1 text-xs text-muted">{byline(answer)}</p>
          </>
        )}
        {stream.notice && (
          <p role="status" className="mt-2 text-sm text-gold">
            {stream.notice}
          </p>
        )}
      </div>
      <ul className={GRID}>
        {picks.map((p) => (
          <PickCard key={p.mediaKey} pick={p} signedIn={Boolean(user)} chosen={chosen.includes(p.mediaKey)} full={chosen.length >= AI_COMPARE.max} onToggle={() => toggle(p.mediaKey)} />
        ))}
        {running && Array.from({ length: Math.max(0, limit - picks.length) }, (_, i) => <PickSkeleton key={`s${i}`} />)}
      </ul>
      {answer && <FollowUps items={answer.followUps} onPick={(f) => onFollowUp(f, picks.map((p) => p.mediaKey))} />}
      <CompareTray
        picks={chosen.map((k) => picks.find((p) => p.mediaKey === k)).filter(Boolean)}
        onClear={() => setChosen([])}
        onDecide={() => {
          setDuel({ keys: chosen, occasion: query, mode });
          setChosen([]);
        }}
      />
    </section>
  );
}
