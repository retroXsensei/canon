import { createPortal } from 'react-dom';
import { STATUS_LABELS, TYPES } from '../lib/format.js';
import { LiveDot } from './LiveDot.jsx';
import { Poster } from './Poster.jsx';
import { Stars } from './ui.jsx';

// Pop-out bodies (SPEC §5.3). CSS animation only: `motion` runs on the main tab's frames, which stop while that tab is hidden.

/** The floating arcade timer. */
export function TimerPip({ root, title, time, running, onFinish, canFinish }) {
  if (!root) return null;
  return createPortal(
    <main className="flex h-dvh flex-col justify-between gap-1 overflow-hidden bg-[radial-gradient(18rem_10rem_at_80%_0%,rgb(181_224_79/0.16),transparent_70%)] bg-canvas px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 truncate text-sm font-medium tracking-normal">{title}</h1>
        <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs text-ink-2">
          <span aria-hidden="true" className="relative flex size-2">
            {running && <span className="absolute inline-flex size-full rounded-full bg-danger opacity-70 motion-safe:animate-ping" />}
            <span className={`relative inline-flex size-2 rounded-full ${running ? 'bg-danger' : 'bg-muted'}`} />
          </span>
          {running ? 'REC' : 'Paused'}
        </span>
      </div>
      <p role="timer" className="text-center font-mono text-[2.75rem] font-medium leading-none tabular-nums tracking-tight">
        <span className="sr-only">Session time </span>
        {time}
      </p>
      <button type="button" data-sfx="logSaved" className="btn btn-play w-full" onClick={onFinish} disabled={!canFinish}>
        Finish &amp; Log
      </button>
    </main>,
    root,
  );
}

/** The floating community ticker: same items as Home's strip, newest first. */
export function LiveFeedPip({ root, items, status }) {
  if (!root) return null;
  return createPortal(
    <main className="flex h-dvh flex-col bg-canvas">
      <header className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2.5">
        <h1 className="text-sm font-medium tracking-normal">Live activity</h1>
        <LiveDot status={status} />
      </header>
      {items.length === 0 ? (
        <p className="p-4 text-sm text-ink-2">Nothing logged yet. New logs show up here as they happen.</p>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-white/5 overflow-y-auto">
          {items.map((it) => (
            <li key={`${it.id}-${it.updatedAt}`} className={`flex items-center gap-3 px-4 py-2 text-sm ${it.fresh ? 'live-fresh' : ''}`}>
              <span className="w-8 shrink-0 overflow-hidden rounded border border-white/10">
                <Poster src={it.posterUrl} title={it.mediaTitle} type={it.medium} decorative eager />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{it.mediaTitle}</span>
                <span className="flex items-center gap-2 text-xs text-ink-2">
                  <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${TYPES[it.medium]?.dot ?? 'bg-muted'}`} />
                  <span className="truncate">
                    {it.displayName} · {STATUS_LABELS[it.medium]?.[it.status] ?? it.status}
                  </span>
                </span>
              </span>
              {it.rating != null && <Stars rating={it.rating} size="text-xs" />}
            </li>
          ))}
        </ul>
      )}
    </main>,
    root,
  );
}
