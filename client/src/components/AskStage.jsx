// Ask Canon's stage chrome (SPEC §7.13): the aura frame, living AI core, status pill and quick-vibe chips.

export const STARTERS = [
  {
    label: 'Mind-bending sci-fi',
    ask: 'Mind-bending sci-fi like Arrival',
    chip: 'var(--color-tv-hi)',
  },
  {
    label: 'Survival horror marathon',
    ask: 'Survival horror marathon across games and film',
    chip: 'var(--color-movie-hi)',
  },
  {
    label: '5-minute arcade break',
    ask: 'Fast 5-minute arcade break',
    filter: 'PLAYABLE',
    chip: 'var(--color-game-hi)',
  },
  {
    label: 'Critically acclaimed hidden gems',
    ask: 'Critically acclaimed hidden gems',
    chip: 'var(--color-gold)',
  },
];

export function Sparkle({ className = '' }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className={`size-4 ${className}`} fill="currentColor">
      <path d="M10 1.5 11.8 8.2 18.5 10l-6.7 1.8L10 18.5l-1.8-6.7L1.5 10l6.7-1.8z" />
    </svg>
  );
}

/** Layered orb: idle it breathes; while the local model thinks it pulses fast and warm. */
export function AiCore({ thinking }) {
  return (
    <span aria-hidden="true" className="ai-core" data-thinking={thinking}>
      <span className="core-ring" />
      <span className="core-ring" />
      <span className="core-nucleus" />
    </span>
  );
}

/** Saver mode is a feature, so it says so: which model is on duty, and why the small one was chosen. */
function StatusBadge({ status, source, thinking }) {
  if (!status && !source) return null;
  const live = source ? source === 'ollama' : status?.available;
  const model = status?.model?.split('/').pop();
  const text = thinking ? 'Thinking…' : live ? `Local AI ready: ${model}` : 'Smart Match (local AI is off)';
  return (
    <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/10 bg-raised/70 px-3 py-1 text-xs text-ink-2">
      <span aria-hidden="true" className="relative flex size-2 shrink-0">
        {live && <span className="absolute inline-flex size-full rounded-full bg-ok opacity-60 motion-safe:animate-ping" />}
        <span className={`relative inline-flex size-2 rounded-full ${live ? 'bg-ok' : 'bg-muted'}`} />
      </span>
      <span className="truncate">{text}</span>
      {live && status?.profile === 'eco' && (
        <span title={`Saver mode: ${status.profileReason}. Uses a smaller model and shorter prompts.`} className="shrink-0 border-l border-white/15 pl-2 text-gold">
          Saver mode
        </span>
      )}
    </span>
  );
}

/** Quick-vibe chips: one click asks Canon. */
export function Starters({ onPick }) {
  return (
    <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Starter questions">
      {STARTERS.map((s) => (
        <button
          key={s.label}
          type="button"
          onClick={() => onPick(s)}
          style={{ '--chip': s.chip }}
          className="chip-glow inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-3.5 text-sm"
        >
          <Sparkle className="size-3 text-[var(--chip)]" />
          {s.label}
        </button>
      ))}
    </div>
  );
}

/** The signature stage: rotating tri-colour aura rim, breathing glow, dark glass, AI core header. */
export function Stage({ title, thinking, source, status, children }) {
  return (
    <div className="aura-wrap relative">
      <div className="aura-glow" />
      <div className="aura">
        <div className="aura-stage p-5 sm:p-8">
          <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3">
            <AiCore thinking={thinking} />
            <div className="min-w-0 flex-1">
              {title}
              <p className="mt-1 text-sm text-ink-2">Describe a mood, a twist or a free evening. Picks come from Canon’s own catalog.</p>
            </div>
            <StatusBadge status={status} source={source} thinking={thinking} />
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
