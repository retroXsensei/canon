import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { AI_QUERY } from '@shared/validation.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { useVoiceSearch } from '../hooks/useVoiceSearch.js';
import { useAiStream } from '../lib/useAiStream.js';
import { useApi } from '../lib/useApi.js';
import { useFormValidation } from '../lib/useFormValidation.js';
import { Pills } from './ui.jsx';
import { AiResults } from './AiResults.jsx';
import { Sparkle, Stage, Starters } from './AskStage.jsx';

const HINTS = [
  'Mind-bending sci-fi like Arrival…',
  'Survival horror marathon across games & film…',
  'Fast 5-minute arcade break…',
  'A cosy series to binge this weekend…',
  'Epic fantasy worlds to get lost in…',
];
const HINT_MS = 3600;
const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'MOVIE', label: 'Movies' },
  { value: 'TV', label: 'TV' },
  { value: 'GAME', label: 'Games' },
  { value: 'PLAYABLE', label: 'Playable Arcade' },
];
const MODES = [
  { value: 'fast', label: 'Fast' },
  { value: 'deep', label: 'Deep Think' },
];
const LIMIT = 6;
const queryRule = (form) => (form.elements.ask.value.trim().length < AI_QUERY.min ? { ask: `Describe it in at least ${AI_QUERY.min} characters` } : null);
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Rotates the example hint while the box is idle; holds still under reduced motion or while focused. */
function useCyclingHint(active) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!active || reducedMotion()) return undefined;
    const t = window.setInterval(() => setI((n) => (n + 1) % HINTS.length), HINT_MS);
    return () => window.clearInterval(t);
  }, [active]);
  return i;
}

function MicButton({ voice }) {
  const label = voice.listening ? 'Stop listening' : 'Speak your prompt';
  return (
    <button
      type="button"
      onClick={voice.listening ? voice.stop : voice.start}
      data-listening={voice.listening}
      aria-label={label}
      title={label}
      className="mic-button pressable inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink-2 hover:text-ink"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="7.25" y="2" width="5.5" height="9.5" rx="2.75" fill={voice.listening ? 'currentColor' : 'none'} />
        <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v3" />
      </svg>
    </button>
  );
}

/**
 * The input capsule + glowing submit, shared by both variants (CONSTRAINTS R1 via useFormValidation).
 * The capsule has no padding of its own: everything left of the buttons is the input, so clicking or right-clicking anywhere in
 * what looks like the box can paste.
 */
function AskForm({ defaultValue = '', onAsk, inputRef }) {
  const v = useFormValidation(queryRule);
  const [empty, setEmpty] = useState(!defaultValue);
  const [full, setFull] = useState(false);
  const [focused, setFocused] = useState(false);
  const hint = HINTS[useCyclingHint(empty && !focused)];
  const ownRef = useRef(/** @type {HTMLInputElement|null} */ (null));
  const box = inputRef ?? ownRef;
  const read = (el) => {
    setEmpty(!el.value);
    setFull(el.value.length >= AI_QUERY.max);
  };
  const voice = useVoiceSearch({
    onTranscript: (text) => {
      box.current.value = text.slice(0, AI_QUERY.max);
      read(box.current);
    },
    onFinal: () => box.current.form.requestSubmit(),
  });
  const note = voice.listening ? 'Listening… your browser turns the speech into text.' : (voice.message ?? (full ? `That’s the ${AI_QUERY.max}-character limit. Anything past it was left out.` : null));
  return (
    <form
      role="search"
      aria-label="Ask Canon"
      noValidate
      onBlur={v.onBlur}
      onInput={v.onInput}
      onSubmit={(e) => {
        e.preventDefault();
        voice.cancel();
        if (v.validateAll(e.currentTarget)) onAsk(e.currentTarget.elements.ask.value.trim());
      }}
    >
      <label htmlFor="ask" className="mb-2 block text-sm font-medium text-ink-2">
        What are you in the mood for?
      </label>
      <div className="ask-capsule flex items-center rounded-2xl pr-1.5" data-invalid={Boolean(v.errors.ask)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
        <div className="relative min-w-0 flex-1">
          <input
            ref={box}
            type="search"
            required
            minLength={AI_QUERY.min}
            maxLength={AI_QUERY.max}
            autoComplete="off"
            enterKeyHint="search"
            placeholder={hint}
            defaultValue={defaultValue}
            onInput={(e) => {
              if (voice.listening) voice.cancel(); // typing over the transcript wins
              read(e.currentTarget);
            }}
            className="ask-input block min-h-15 w-full rounded-l-2xl bg-transparent pl-4 pr-1 text-base text-ink outline-none [&::-webkit-search-cancel-button]:hidden"
            {...v.fieldProps('ask')}
          />
          {empty && (
            <span key={hint} aria-hidden="true" className="ask-hint pointer-events-none absolute inset-y-0 left-4 right-1 flex items-center truncate text-base text-muted">
              <span className="truncate">{hint}</span>
            </span>
          )}
        </div>
        {voice.supported && <MicButton voice={voice} />}
        <button type="submit" className="btn btn-aura ml-1.5 min-h-12 shrink-0 rounded-xl px-4 sm:px-5">
          <Sparkle className="aura-spark" />
          <span>Ask</span>
          <svg aria-hidden="true" viewBox="0 0 20 20" className="aura-arrow hidden size-4 sm:block" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 10h11m-4-5 5 5-5 5" />
          </svg>
        </button>
      </div>
      {v.errors.ask && (
        <p id="ask-error" className="mt-1.5 text-sm text-danger">
          {v.errors.ask}
        </p>
      )}
      <p role="status" className={note ? 'mt-1.5 text-sm text-ink-2' : 'sr-only'}>
        {note}
      </p>
    </form>
  );
}

const exploreUrl = (ask, filter) => `/explore?ask=${encodeURIComponent(ask)}${filter === 'PLAYABLE' ? '&playable=1' : ''}`;

/** Compact Home entry: submits straight into /explore?ask=… so Home stays light. */
function CompactBar() {
  const navigate = useNavigate();
  const status = useApi('/ai/status').data;
  return (
    <Stage
      status={status}
      title={
        <h2 id="ask-title" className="text-2xl tracking-[-0.03em] sm:text-3xl">
          Ask Canon
        </h2>
      }
    >
      <AskForm onAsk={(ask) => navigate(exploreUrl(ask))} />
      <Starters onPick={(s) => navigate(exploreUrl(s.ask, s.filter))} />
    </Stage>
  );
}

function FullBar() {
  const { ready, user } = useAuth();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const status = useApi('/ai/status').data;
  const inputRef = useRef(/** @type {HTMLInputElement|null} */ (null));
  const ask = (params.get('ask') ?? '').trim().slice(0, AI_QUERY.max);
  const filter = params.get('playable') === '1' ? 'PLAYABLE' : (FILTERS.find((f) => f.value === params.get('medium'))?.value ?? 'ALL');
  const taste = Boolean(user) && params.get('taste') === '1';
  const mode = params.get('think') === '1' ? 'deep' : 'fast';
  // A follow-up chip carries what was asked and shown before it; typing a new question starts fresh.
  const previous = location.state?.previous;
  const valid = ask.length >= AI_QUERY.min;
  // Wait for the session so a taste deep link asks once, with taste applied.
  const request =
    valid && ready
      ? {
          query: ask,
          medium: filter === 'PLAYABLE' ? 'ALL' : filter,
          playableOnly: filter === 'PLAYABLE',
          matchTaste: taste,
          limit: LIMIT,
          mode,
          ...(previous && { previous }),
        }
      : null;
  const stream = useAiStream('/ai/ask', request);
  const { answer } = stream;

  const go = (next, state) => {
    const merged = { ask, filter, taste, mode, ...next };
    const p = new URLSearchParams();
    if (merged.ask) p.set('ask', merged.ask);
    if (merged.filter === 'PLAYABLE') p.set('playable', '1');
    else if (merged.filter !== 'ALL') p.set('medium', merged.filter);
    if (merged.taste) p.set('taste', '1');
    if (merged.mode === 'deep') p.set('think', '1');
    setParams(p, { state });
  };
  // A pill or toggle re-runs whatever is in the box, if it is long enough.
  const draft = () => {
    const d = inputRef.current?.value.trim() ?? '';
    return d.length >= AI_QUERY.min ? { ask: d } : {};
  };

  return (
    <div>
      <Stage title={<p className="text-xl font-medium tracking-[-0.02em]">Canon is listening</p>} thinking={stream.running} source={answer?.source} status={status}>
        <AskForm key={ask} defaultValue={ask} inputRef={inputRef} onAsk={(a) => go({ ask: a })} />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Pills id="ai-mode" label="How long the AI may think" options={MODES} value={mode} onChange={(m) => go({ ...draft(), mode: m })} />
          <Pills id="ai-filter" label="Limit picks to" options={FILTERS} value={filter} onChange={(f) => go({ ...draft(), filter: f })} />
          {user ? (
            <button
              type="button"
              aria-pressed={taste}
              aria-describedby="taste-hint"
              title="Uses your 4★+ logs as anchors and skips titles you’ve finished"
              onClick={() => go({ ...draft(), taste: !taste })}
              className={`pressable inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border px-3.5 text-sm font-medium ${taste ? 'pill-active border-transparent text-canvas' : 'chip-glow'}`}
            >
              <span aria-hidden="true">{taste ? '✓' : '+'}</span> Match my taste
            </button>
          ) : (
            <Link to={`/login?next=${encodeURIComponent(`/explore${ask ? `?ask=${encodeURIComponent(ask)}` : ''}`)}`} className="link-underline tap-target text-sm text-muted">
              Log in to match your taste
            </Link>
          )}
        </div>
        {user && (
          <p id="taste-hint" className={`mt-2 text-xs text-muted ${taste ? '' : 'sr-only'}`}>
            Taste mode anchors on titles you rated 4★ or higher and skips ones you’ve finished.
          </p>
        )}
        <p className="mt-2 text-xs text-muted">
          {status && !status.canThink && mode === 'deep'
            ? status.available
              ? 'The installed model can’t show its reasoning, so answers use Fast mode.'
              : 'The local AI is off, so Smart Match answers from the catalog instead.'
            : mode === 'deep'
              ? 'Deep Think reasons out loud, looks things up in the catalog, then answers.'
              : 'Fast answers straight away. Deep Think shows its reasoning first.'}
        </p>
        <Starters onPick={(s) => go({ ask: s.ask, filter: s.filter ?? 'ALL' })} />
      </Stage>
      <p className="sr-only" aria-live="polite">
        {stream.running ? 'Asking Canon…' : answer ? `${stream.picks.length} picks ready` : ''}
      </p>
      <div className="mt-10">{request && <AiResults key={JSON.stringify(request)} query={ask} mode={mode} limit={LIMIT} stream={stream} onFollowUp={(text, keys) => go({ ask: text }, { previous: { query: ask, keys } })} />}</div>
    </div>
  );
}

/** Ask Canon (SPEC §7.13): natural-language discovery. `compact` is the Home entry bar. */
export function AiDiscoverBar({ compact = false }) {
  return compact ? <CompactBar /> : <FullBar />;
}
