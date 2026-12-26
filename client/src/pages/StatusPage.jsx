import { useEffect, useState } from 'react';
import { useApi } from '../lib/useApi.js';
import { useLiveEvents } from '../lib/useLiveEvents.js';
import { LiveDot } from '../components/LiveActivity.jsx';
import { ErrorState } from '../components/States.jsx';

/** Probed once: creating a context is cheap, and it is released straight away. */
function hasWebGL2() {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(gl);
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

const yesNo = (v) => (v ? 'Yes' : 'No');
const num = (n) => (n == null ? '—' : n.toLocaleString());

/** One service tile: the state is spelled out in text, the dot only repeats it. */
function Tile({ title, ok, state, rows }) {
  return (
    <article className="card flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg leading-snug">{title}</h2>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-ink-2">
          <span aria-hidden="true" className={`size-2 rounded-full ${ok == null ? 'bg-muted' : ok ? 'bg-ok' : 'bg-danger'}`} />
          {state}
        </span>
      </div>
      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-2">{label}</dt>
            <dd className="text-right font-mono tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

function serverTiles(s, stream) {
  const c = s.database.counts;
  const rate = s.cache.hitRate == null ? '—' : `${Math.round(s.cache.hitRate * 100)}%`;
  return [
    {
      title: 'MongoDB',
      ok: s.database.connected,
      state: s.database.connected ? 'Connected' : 'Disconnected',
      rows: [
        ['Media items', num(c?.mediaTotal)],
        ['Movies · TV · Games', c ? `${num(c.movies)} · ${num(c.tv)} · ${num(c.games)}` : '—'],
        ['Playable arcade', num(c?.playableArcade)],
        ['Logs', num(c?.logs)],
        ['Franchises', num(c?.franchises)],
        ['Users', num(c?.users)],
      ],
    },
    { title: 'ApiCache', ok: null, state: 'Since restart', rows: [['Hits', num(s.cache.hits)], ['Misses', num(s.cache.misses)], ['Hit rate', rate], ['Cached entries', num(c?.cacheEntries)]] },
    {
      title: 'Local Ollama AI',
      ok: s.ai.available,
      state: s.ai.available ? 'Available' : 'Fallback ranking',
      rows: [['Provider', s.ai.provider], ['Model', s.ai.model ?? '—']],
    },
    { title: 'STACKBREAKER C++ proxy', ok: s.stackbreaker.online, state: s.stackbreaker.online ? 'Online' : 'Offline', rows: [['Health check', 'Read-only ping'], ['Starts on', '/play/stackbreaker']] },
    { title: 'SSE live stream', ok: stream === 'live', state: <LiveDot status={stream} />, rows: [['Open streams (server)', num(s.realtime.sseClients)], ['This tab', stream]] },
  ];
}

export default function StatusPage() {
  const status = useApi('/system/status');
  // Refresh once this tab's own stream is up, so the client count includes it.
  const stream = useLiveEvents({ connected: () => status.reload() });
  const online = useOnline();
  const [webgl2] = useState(hasWebGL2);
  const s = status.data;

  const browserTile = {
    title: 'Browser runtime',
    ok: window.crossOriginIsolated && webgl2,
    state: online ? 'Online' : 'Offline',
    rows: [['crossOriginIsolated', yesNo(window.crossOriginIsolated)], ['WebGL2', yesNo(webgl2)], ['navigator.onLine', yesNo(online)]],
  };

  return (
    <div className="wrap py-10 sm:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-ink-2">Engineering</p>
          <h1 className="mt-3 text-[2rem] leading-[1.06] tracking-[-0.03em] sm:text-5xl">System status</h1>
          <p className="mt-3 text-ink-2">The services behind Canon on this machine, checked live.</p>
        </div>
        <div className="flex items-center gap-3">
          {s && <p className="font-mono text-xs tabular-nums text-muted">Up {Math.floor(s.uptimeSeconds / 60)} min · Node {s.nodeVersion}</p>}
          <button type="button" className="btn btn-ghost" onClick={status.reload} disabled={status.loading}>
            {status.loading ? 'Checking…' : 'Refresh'}
          </button>
        </div>
      </div>
      {status.error && (
        <div className="mt-8">
          <ErrorState error={status.error} onRetry={status.reload} />
        </div>
      )}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy={status.loading || undefined}>
        {(s ? serverTiles(s, stream) : []).map((t) => (
          <Tile key={t.title} {...t} />
        ))}
        <Tile {...browserTile} />
      </div>
    </div>
  );
}
