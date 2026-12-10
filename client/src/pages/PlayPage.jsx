import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useApi } from '../lib/useApi.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { LogModal } from '../components/LogModal.jsx';
import { ErrorState, PageSkeleton } from '../components/States.jsx';

const MAX_SESSION_S = 24 * 3600;
const pad = (n) => String(n).padStart(2, '0');
const clock = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:` : '') + `${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;

/** Seconds of active play: ticks only while `running` and the tab is visible. */
function useSessionTimer(initial, running) {
  const [seconds, setSeconds] = useState(initial);
  useEffect(() => {
    if (!running) return undefined;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') setSeconds((s) => Math.min(s + 1, MAX_SESSION_S));
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);
  return [seconds, setSeconds];
}

const ICONS = {
  controls: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8',
  fullscreen: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  restart: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4',
};
/** Toolbar button: icon-only below 640 px, icon + label above; the label is always the accessible name. */
function BarButton({ icon, label, ...rest }) {
  return (
    <button type="button" className="pressable inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-[8px] px-2.5 text-sm text-ink-2 hover:bg-raised hover:text-ink" {...rest}>
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={ICONS[icon]} />
      </svg>
      <span className="sr-only sm:not-sr-only">{label}</span>
    </button>
  );
}

function Theater({ game, media, onLogged }) {
  const { slug, entryUrl, controls, license, author, repoUrl } = game.playable;
  const { ready, user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const frame = useRef(/** @type {HTMLIFrameElement|null} */ (null));
  const stage = useRef(/** @type {HTMLDivElement|null} */ (null));
  const [run, setRun] = useState(0); // bumping the iframe key reloads the game
  const [started, setStarted] = useState(false);
  const [focused, setFocused] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [isFull, setFull] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  // ?t= carries a guest's time through the login redirect.
  const [seconds, setSeconds] = useSessionTimer(Math.min(MAX_SESSION_S, Math.max(0, Number.parseInt(params.get('t') ?? '', 10) || 0)), started && !logOpen);

  useEffect(() => {
    // Focus moving into the iframe blurs this window; check where it went once the event settles.
    const sync = () => setTimeout(() => setFocused(document.activeElement === frame.current), 0);
    const onFull = () => setFull(document.fullscreenElement === stage.current);
    window.addEventListener('blur', sync);
    window.addEventListener('focus', sync);
    document.addEventListener('fullscreenchange', onFull);
    return () => {
      window.removeEventListener('blur', sync);
      window.removeEventListener('focus', sync);
      document.removeEventListener('fullscreenchange', onFull);
    };
  }, []);

  const focusGame = () => {
    setStarted(true);
    frame.current?.focus();
    frame.current?.contentWindow?.focus();
  };
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : stage.current.requestFullscreen().then(focusGame)).catch(() => setFull(false));
  const restart = () => {
    setRun((n) => n + 1);
    setFocused(false);
  };
  const finish = () => {
    if (user) return setLogOpen(true);
    navigate(`/login?next=${encodeURIComponent(`/play/${slug}?t=${seconds}`)}`);
  };
  const onSaved = (log) => {
    onLogged(log);
    if (!log) return; // "Remove from shelf" also lands here
    setSeconds(0);
    setSaved(true);
    if (params.has('t')) setParams({}, { replace: true });
  };

  return (
    <>
      <div className="border-b border-line bg-surface">
        <div className="wrap flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
          <Link to={`/media/${game.mediaKey}`} className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-[8px] text-sm text-ink-2 hover:text-ink" aria-label={`Back to ${game.title} details`}>
            <span aria-hidden="true">←</span>
            <span aria-hidden="true" className="hidden sm:inline">Details</span>
          </Link>
          <h1 className="min-w-0 flex-1 truncate text-base font-medium sm:flex-none">{game.title}</h1>
          <p role="timer" className="inline-flex items-center gap-2 rounded-[8px] bg-raised px-2.5 py-1 font-mono text-sm tabular-nums">
            <span aria-hidden="true" className={`size-2 rounded-full ${started && !logOpen ? 'bg-game' : 'bg-muted'}`} />
            <span className="sr-only">Session time </span>
            {clock(seconds)}
          </p>
          <div className="ml-auto flex items-center gap-1">
            <BarButton icon="controls" label="Controls" aria-expanded={showControls} aria-controls="game-controls" onClick={() => setShowControls((v) => !v)} />
            {document.fullscreenEnabled && <BarButton icon="fullscreen" label={isFull ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFull} />}
            <BarButton icon="restart" label="Restart" onClick={restart} />
            <button type="button" className="btn btn-play ml-1 px-3 text-sm" onClick={finish} disabled={!ready || !media}>
              <span>Finish &amp; log<span className="hidden sm:inline"> session</span></span>
            </button>
          </div>
        </div>
        <div id="game-controls" hidden={!showControls} className="wrap pb-4">
          <h2 className="text-xs font-medium text-muted">Controls</h2>
          <ul className="mt-2 grid gap-x-8 gap-y-1 text-sm text-ink-2 sm:grid-cols-2">
            {controls.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      </div>

      <div ref={stage} className="relative h-[calc(100dvh-7.75rem)] min-h-80 w-full bg-black">
        <iframe
          key={run}
          ref={frame}
          src={entryUrl}
          title={`${game.title} (game)`}
          className="absolute inset-0 size-full border-0"
          sandbox="allow-scripts allow-same-origin allow-pointer-lock"
          allow="fullscreen; autoplay"
        />
        {!focused && (
          <button type="button" onClick={focusGame} className="absolute inset-0 grid cursor-pointer place-items-center bg-black/55">
            <span className="btn btn-play pointer-events-none">{started ? 'Click to resume' : `Click to play ${game.title}`}</span>
          </button>
        )}
      </div>

      <div className="wrap mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm text-muted">
        <p>
          {game.title} by {author} · {license} licence ·{' '}
          <a href={repoUrl} target="_blank" rel="noopener noreferrer" className="link-underline tap-target text-ink-2">
            Source on GitHub<span className="sr-only"> (opens in a new tab)</span>
            <span aria-hidden="true"> ↗</span>
          </a>{' '}
          ·{' '}
          <a href={`/arcade/${slug}/SOURCE.txt`} target="_blank" rel="noopener noreferrer" className="link-underline tap-target text-ink-2">
            Credits and changes<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </p>
        {saved && (
          <p role="status" className="text-ok">
            Session logged to your shelf.
          </p>
        )}
      </div>

      <LogModal open={logOpen} onClose={() => setLogOpen(false)} media={media} log={media?.viewerLog ?? null} addHours={seconds / 3600} onSaved={onSaved} />
    </>
  );
}

export default function PlayPage() {
  const { slug } = useParams();
  const game = useApi(`/media/playable/${encodeURIComponent(slug)}`);
  // The full MediaDetail (platforms, viewerLog) feeds the LogModal.
  const media = useApi(game.data ? `/media/${game.data.mediaKey}` : null);

  if (game.error) {
    return (
      <div className="wrap py-16">
        <ErrorState error={game.error} onRetry={game.reload} />
        <Link to="/arcade" className="btn btn-ghost mt-6">
          Back to the arcade
        </Link>
      </div>
    );
  }
  if (!game.data) return <PageSkeleton label="Loading game" />;
  return <Theater key={slug} game={game.data} media={media.data} onLogged={(log) => media.setData((d) => ({ ...d, viewerLog: log }))} />;
}
