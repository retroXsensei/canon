const LABELS = { live: 'Live', connecting: 'Connecting…', offline: 'Offline' };

/** Connection pill: a pulsing dot only while the stream is up (the pulse is skipped under reduced motion). */
export function LiveDot({ status }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2">
      <span aria-hidden="true" className="relative flex size-2">
        {status === 'live' && <span className="absolute inline-flex size-full rounded-full bg-ok opacity-60 motion-safe:animate-ping" />}
        <span className={`relative inline-flex size-2 rounded-full ${status === 'live' ? 'bg-ok' : 'bg-muted'}`} />
      </span>
      {LABELS[status]}
    </span>
  );
}
