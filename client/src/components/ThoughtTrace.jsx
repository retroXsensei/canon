import { useEffect, useRef, useState } from 'react';

const STEP_TEXT = {
  catalog: (s) => `Canon found ${s.count} candidates for ${s.label}`,
  search_catalog: (s) => `The model searched for ${s.label}: ${s.count} found`,
  similar_to: (s) => `The model looked for titles like ${s.label}: ${s.count} found`,
  rank: (s) => `Comparing ${s.count} finalists`,
};
const stepText = (s) => (STEP_TEXT[s.tool] ?? ((x) => `The model tried ${x.tool}`))(s);

/** Seconds since the question was asked, ticking only while the answer is being written. */
function useSeconds(running) {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!running) return undefined;
    const t0 = Date.now();
    const t = window.setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 250);
    return () => {
      window.clearInterval(t);
      setS(0);
    };
  }, [running]);
  return s;
}

function Chevron({ open }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="trace-chevron size-4 shrink-0" data-open={open} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m7 5 5 5-5 5" />
    </svg>
  );
}

/**
 * The local model's reasoning, live: text as it is written, with each catalog lookup in place. Open while it thinks,
 * folds itself away once the first answer lands, and from the first click on it stays however the reader left it.
 * @param {{ trace: any[], thinking: boolean, running: boolean, thoughtMs: number, cached?: boolean }} props
 */
export function ThoughtTrace({ trace, thinking, running, thoughtMs, cached = false }) {
  const [choice, setChoice] = useState(/** @type {boolean|null} */ (null));
  const seconds = useSeconds(running);
  const box = useRef(/** @type {HTMLDivElement|null} */ (null));
  const stick = useRef(true);
  const open = choice ?? thinking;
  const lookups = trace.filter((t) => t.kind === 'step' && t.by === 'model').length;

  // Follow the text like a terminal, unless the reader has scrolled up to read something.
  useEffect(() => {
    if (box.current && stick.current) box.current.scrollTop = box.current.scrollHeight;
  }, [trace]);

  if (!trace.some((t) => t.kind === 'text')) return null;
  const took = Math.max(0.1, thoughtMs / 1000).toFixed(1);
  const checked = lookups ? `, checked the catalog ${lookups === 1 ? 'once' : `${lookups} times`}` : '';
  const label = thinking ? 'Thinking…' : cached ? `Saved reasoning${checked}` : `Thought for ${took} s${checked}`;

  return (
    <section aria-label="How the local model reasoned" className="trace mb-6 rounded-2xl">
      <button type="button" aria-expanded={open} aria-controls="trace-body" onClick={() => setChoice(!open)} className="pressable flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl px-4 text-left text-sm font-medium">
        <Chevron open={open} />
        <span className={thinking ? 'trace-live' : 'text-ink-2'}>{label}</span>
        {running && <span className="ml-auto font-mono text-xs tabular-nums text-muted">{seconds} s</span>}
      </button>
      <div id="trace-body" className="trace-fold" data-open={open} inert={!open}>
        <div className="min-h-0 overflow-hidden">
          <div
            ref={box}
            tabIndex={0}
            role="log"
            aria-live="off"
            aria-label="Reasoning text"
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
            }}
            className="max-h-64 space-y-3 overflow-y-auto px-4 pb-4 pl-11 text-sm leading-relaxed text-ink-2"
          >
            {trace.map((t, i) =>
              t.kind === 'step' ? (
                <p key={i} className="trace-step text-ink" data-by={t.by}>
                  {stepText(t)}
                </p>
              ) : (
                t.text.trim() && (
                  <p key={i} className="max-w-[70ch] whitespace-pre-line">
                    {t.text.trim()}
                    {thinking && i === trace.length - 1 && <span aria-hidden="true" className="trace-caret" />}
                  </p>
                )
              ),
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
