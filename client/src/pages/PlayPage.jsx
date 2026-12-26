import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useApi } from '../lib/useApi.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { useDocumentPiP } from '../hooks/useDocumentPiP.js';
import { LogModal } from '../components/LogModal.jsx';
import { TimerPip } from '../components/PipWidgets.jsx';
import { ErrorState, PageSkeleton } from '../components/States.jsx';
import { FRAME_QUIRKS, fitFrame, isScrollKey, prepareFrame } from '../lib/arcadeFrame.js';

const MAX_SESSION_S = 24 * 3600;
const pad = (n) => String(n).padStart(2, '0');
const clock = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}:` : '') + `${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;

/**
 * Seconds of active play: ticks only while `running` and the tab is visible. A popped-out timer keeps counting while Canon's tab
 * is hidden, on the floating window's own clock, because Chrome slows timers in hidden tabs.
 */
function useSessionTimer(initial, running, pipWin) {
  const [seconds, setSeconds] = useState(initial);
  useEffect(() => {
    if (!running) return undefined;
    const host = pipWin ?? window;
    const id = host.setInterval(() => {
      if (pipWin || document.visibilityState === 'visible') setSeconds((s) => Math.min(s + 1, MAX_SESSION_S));
    }, 1000);
    return () => host.clearInterval(id);
  }, [running, pipWin]);
  return [seconds, setSeconds];
}

const ICONS = {
  controls: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8',
  fullscreen: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  popout: 'M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9',
  restart: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4',
};
/** Toolbar button: icon-only below 640 px (1024 px with `wide`), icon + label above; the label is always the accessible name. */
function BarButton({ icon, label, wide = false, ...rest }) {
  return (
    <button type="button" className="pressable inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-[8px] px-2.5 text-sm text-ink-2 hover:bg-raised hover:text-ink" {...rest}>
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={ICONS[icon]} />
      </svg>
      <span className={wide ? 'sr-only lg:not-sr-only' : 'sr-only sm:not-sr-only'}>{label}</span>
    </button>
  );
}

/** Puts keyboard focus inside the game document. */
function focusFrame(iframe) {
  iframe?.focus();
  iframe?.contentWindow?.focus();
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
  const pip = useDocumentPiP();
  const running = started && !logOpen;
  // ?t= carries a guest's time through the login redirect.
  const [seconds, setSeconds] = useSessionTimer(Math.min(MAX_SESSION_S, Math.max(0, Number.parseInt(params.get('t') ?? '', 10) || 0)), running, pip.win);
  const quirk = FRAME_QUIRKS[slug];
  const [frameStyle, setFrameStyle] = useState(() => fitFrame(quirk, ...(quirk?.box ?? [0, 0])));
  const unguard = useRef(() => {});

  const focusGame = () => {
    setStarted(true);
    focusFrame(frame.current);
  };

  useEffect(() => {
    // Focus moving into the iframe blurs this window; check where it went once the event settles.
    const sync = () => setTimeout(() => setFocused(document.activeElement === frame.current), 0);
    const onFull = () => {
      const full = (document.fullscreenElement ?? document.webkitFullscreenElement) === stage.current;
      setFull(full);
      // Let WebGL/canvas games re-measure in both directions: now, next frame, and once layout has settled.
      const kick = () => {
        const win = frame.current?.contentWindow;
        win?.dispatchEvent(new win.Event('resize'));
      };
      kick();
      requestAnimationFrame(kick);
      setTimeout(kick, 120);
      if (!full) return;
      setStarted(true);
      focusFrame(frame.current);
    };
    window.addEventListener('blur', sync);
    window.addEventListener('focus', sync);
    document.addEventListener('fullscreenchange', onFull);
    document.addEventListener('webkitfullscreenchange', onFull);
    return () => {
      window.removeEventListener('blur', sync);
      window.removeEventListener('focus', sync);
      document.removeEventListener('fullscreenchange', onFull);
      document.removeEventListener('webkitfullscreenchange', onFull);
      unguard.current();
    };
  }, []);

  // Fixed-ratio games: keep the iframe fitted to the stage (windowed and fullscreen).
  useEffect(() => {
    if (!quirk?.aspect && !quirk?.box) return undefined;
    const ro = new window.ResizeObserver(([entry]) => setFrameStyle(fitFrame(quirk, entry.contentRect.width, entry.contentRect.height)));
    ro.observe(stage.current);
    return () => ro.disconnect();
  }, [quirk]);

  // Safety net on Canon's own window: while the game is engaged, scroll keys never scroll the page behind it.
  useEffect(() => {
    if (!focused || logOpen || showControls) return undefined;
    const onKey = (e) => {
      const el = document.activeElement;
      if (isScrollKey(e) && (!el || el === document.body || el === stage.current || el === frame.current)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focused, logOpen, showControls]);

  const onFrameLoad = () => {
    unguard.current();
    const win = frame.current?.contentWindow;
    if (!win?.document?.body) return;
    unguard.current = prepareFrame(win, quirk, () => setStarted(true));
    focusFrame(frame.current);
  };
  // Toolbar actions drop focus first, so Space/Enter mid-game can't press the same button again.
  const toggleFull = (e) => {
    e.currentTarget.blur();
    if (document.fullscreenElement) return document.exitFullscreen().catch(() => setFull(false));
    const el = stage.current;
    const req = el.requestFullscreen ?? el.webkitRequestFullscreen;
    Promise.resolve(req.call(el)).catch(() => setFull(false));
  };
  const restart = (e) => {
    e.currentTarget.blur();
    setRun((n) => n + 1);
    setFocused(false); // the reloaded frame takes focus again in onFrameLoad
  };
  const finish = () => {
    if (user) return setLogOpen(true);
    navigate(`/login?next=${encodeURIComponent(`/play/${slug}?t=${seconds}`)}`);
  };
  const finishFromPip = () => {
    window.focus(); // allowed because the click in the floating window counts as a user gesture
    finish();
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
            <span aria-hidden="true" className={`size-2 rounded-full ${running ? 'bg-game' : 'bg-muted'}`} />
            <span className="sr-only">Session time </span>
            {clock(seconds)}
          </p>
          {pip.supported && (
            <BarButton
              icon="popout"
              label={pip.win ? 'Dock Timer' : 'Pop Out Timer'}
              wide
              data-sfx="self"
              onClick={() => (pip.win ? pip.closePiP() : pip.openPiP({ width: 320, height: 210, title: `${game.title} session` }))}
            />
          )}
          <div className="ml-auto flex items-center gap-1">
            <BarButton icon="controls" label="Controls" aria-expanded={showControls} aria-controls="game-controls" onClick={() => setShowControls((v) => !v)} />
            {document.fullscreenEnabled && <BarButton icon="fullscreen" label={isFull ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFull} />}
            <BarButton icon="restart" label="Restart" onClick={restart} />
            <button type="button" data-sfx="logSaved" className="btn btn-play ml-1 px-3 text-sm" onClick={finish} disabled={!ready || !media}>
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

      {/* The stage fills the viewport below the toolbar, so the whole game is visible without scrolling. Clicking the
          black letterbox around a fixed-ratio game hands focus back to it. Fullscreen styles: .arcade-stage in index.css. */}
      <div ref={stage} onPointerDown={focusGame} className="arcade-stage relative flex h-[calc(100dvh-7.75rem)] min-h-[30rem] w-full items-center justify-center overflow-hidden overscroll-contain bg-black">
        <iframe
          key={run}
          ref={frame}
          src={entryUrl}
          title={`${game.title} (game)`}
          onLoad={onFrameLoad}
          style={frameStyle}
          className={frameStyle ? 'shrink-0 border-0' : 'size-full border-0'}
          sandbox={`allow-scripts allow-same-origin allow-pointer-lock${quirk?.forms ? ' allow-forms' : ''}`}
          allow="fullscreen; autoplay"
        />
        {!focused && (
          <button type="button" data-sfx={started ? undefined : 'arcadeLaunch'} onClick={focusGame} className="absolute inset-0 grid cursor-pointer place-items-center bg-black/55">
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

      <TimerPip root={pip.root} title={game.title} time={clock(seconds)} running={running} onFinish={finishFromPip} canFinish={ready && Boolean(media)} />
      <LogModal open={logOpen} onClose={() => setLogOpen(false)} media={media} log={media?.viewerLog ?? null} addHours={seconds / 3600} onSaved={onSaved} />
    </>
  );
}

/** While Canon boots the game's local backend (health?ensure=1, SPEC F13): usually under a second, longer right after a sync. */
function BackendStarting({ game }) {
  return (
    <div className="wrap py-16" role="status" aria-busy="true">
      <div className="skeleton aspect-video w-full max-w-4xl rounded-[10px]" />
      <p className="mt-4 text-sm text-ink-2">Starting {game.title} engine…</p>
    </div>
  );
}

/** Shown instead of a broken game when its local backend could not be started (SPEC F13). */
function BackendOffline({ game, checking, onRetry }) {
  return (
    <div className="wrap py-16">
      <div role="alert" className="card max-w-xl px-5 py-6">
        <h1 className="text-2xl">{game.title} backend is offline</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">
          {game.title} runs its game rules on a local C++ server, and Canon couldn’t start it. Run <code className="font-mono text-ink">npm run sync:stackbreaker</code> and check the API log, then try again.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className="btn btn-play" onClick={onRetry} disabled={checking}>
            {checking ? 'Starting…' : 'Try again'}
          </button>
          <Link to="/arcade" className="btn btn-ghost">
            Back to the arcade
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function PlayPage() {
  const { slug } = useParams();
  const game = useApi(`/media/playable/${encodeURIComponent(slug)}`);
  // The full MediaDetail (platforms, viewerLog) feeds the LogModal.
  const media = useApi(game.data ? `/media/${game.data.mediaKey}` : null);
  // healthUrl is the full /api/... path; the api() base already ends in /api. ensure=1: Canon starts the backend if it is down (SPEC §7.11).
  const healthPath = game.data?.playable.healthUrl?.replace(/^\/api/, '');
  const health = useApi(healthPath ? `${healthPath}?ensure=1` : null);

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
  if (game.data.playable.healthUrl) {
    if (!health.data && !health.error) return <BackendStarting game={game.data} />;
    if (!health.data?.ok) return <BackendOffline game={game.data} checking={health.loading} onRetry={health.reload} />;
  }
  return <Theater key={slug} game={game.data} media={media.data} onLogged={(log) => media.setData((d) => ({ ...d, viewerLog: log }))} />;
}
