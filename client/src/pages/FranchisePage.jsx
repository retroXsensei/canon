import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../lib/api.js';
import { useApi } from '../lib/useApi.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { STATUS_LABELS, TYPES, TYPE_FILTERS } from '../lib/format.js';
import { LogModal } from '../components/LogModal.jsx';
import { ErrorState, LoginPrompt, PageSkeleton } from '../components/States.jsx';
import { MediaTile, Pills, ProgressBar } from '../components/ui.jsx';

/** The unified completion bar plus one thin bar per medium (SPEC §7.9). */
function Completion({ hub }) {
  const p = hub.progress;
  return (
    <div className="card p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-4">
        <p className="font-medium">Your completion</p>
        <p className="font-mono text-2xl tabular-nums">{p.percent}%</p>
      </div>
      <div className="mt-3">
        <ProgressBar value={p.completed} max={p.total} label={`${hub.name} completion`} height="h-3" />
      </div>
      <p className="mt-2 text-sm text-muted">
        {p.completed} of {p.total} finished. Only titles marked {STATUS_LABELS.GAME.COMPLETED.toLowerCase()}, {STATUS_LABELS.MOVIE.COMPLETED.toLowerCase()} or {STATUS_LABELS.TV.COMPLETED.toLowerCase()} count.
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        {Object.entries(p.byType)
          .filter(([, t]) => t.total > 0)
          .map(([type, t]) => (
            <div key={type}>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="text-ink-2">{TYPES[type].plural}</span>
                <span className="font-mono">
                  {t.completed}/{t.total}
                </span>
              </div>
              <ProgressBar value={t.completed} max={t.total} label={`${TYPES[type].plural} completed`} color={TYPES[type].dot} height="h-1.5" />
            </div>
          ))}
      </div>
    </div>
  );
}

export default function FranchisePage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [type, setType] = useState('ALL');
  const [logging, setLogging] = useState(/** @type {object|null} */ (null));
  const [logOpen, setLogOpen] = useState(false);
  const [opening, setOpening] = useState(/** @type {string|null} */ (null));
  const [logError, setLogError] = useState(/** @type {string|null} */ (null));
  const hub = useApi(`/franchises/${encodeURIComponent(slug)}`);

  if (hub.error) {
    return (
      <div className="wrap py-16">
        <ErrorState error={hub.error} onRetry={hub.reload} />
      </div>
    );
  }
  if (!hub.data) return <PageSkeleton label="Loading franchise" />;
  const h = hub.data;
  const items = h.items.filter((i) => type === 'ALL' || i.media.type === type);

  // The modal needs the full detail (platforms, seasons) and the viewer's current log.
  async function openLog(mediaKey) {
    setOpening(mediaKey);
    setLogError(null);
    try {
      setLogging(await api(`/media/${mediaKey}`));
      setLogOpen(true);
    } catch (err) {
      setLogError(err.message);
    } finally {
      setOpening(null);
    }
  }

  return (
    <div className="wrap py-12 sm:py-16">
      <Link to="/franchises" className="link-underline inline-flex min-h-11 items-center text-sm text-ink-2">
        ← All franchises
      </Link>
      <div className="mt-4 grid gap-8 lg:grid-cols-[1fr_24rem] lg:items-end">
        <div>
          <h1 className="text-4xl sm:text-5xl">{h.name}</h1>
          {h.description && <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-2 sm:text-lg">{h.description}</p>}
        </div>
        {h.progress ? (
          <Completion hub={h} />
        ) : (
          <div className="card p-5">
            <LoginPrompt next={`/franchises/${slug}`}>to log these titles and track your completion.</LoginPrompt>
          </div>
        )}
      </div>

      <div className="mt-12 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl">
          In order <span className="ml-1 font-mono text-base tabular-nums text-muted">{items.length}</span>
        </h2>
        <Pills id="hub-type" label="Show titles of type" options={TYPE_FILTERS} value={type} onChange={setType} />
      </div>
      {logError && (
        <p role="alert" className="mt-4 text-sm text-danger">
          {logError}
        </p>
      )}
      <ol className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
        {items.map((item, idx) => (
          <li key={item.media.mediaKey} className="min-w-0">
            <p className="mb-1.5 font-mono text-xs tabular-nums text-muted">#{item.order}</p>
            <MediaTile media={item.media} eager={idx < 5}>
              {user && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {item.viewerStatus && <span className="text-xs text-ink-2">{STATUS_LABELS[item.media.type][item.viewerStatus]}</span>}
                  <button type="button" className="btn btn-ghost min-h-11 px-3 text-sm" disabled={opening === item.media.mediaKey} onClick={() => openLog(item.media.mediaKey)}>
                    {opening === item.media.mediaKey ? 'Opening…' : item.viewerStatus ? 'Edit log' : 'Log'}
                    <span className="sr-only"> {item.media.title}</span>
                  </button>
                </div>
              )}
            </MediaTile>
          </li>
        ))}
      </ol>
      <LogModal
        open={logOpen}
        onClose={() => setLogOpen(false)}
        media={logging}
        log={logging?.viewerLog ?? null}
        onSaved={() => hub.reload()} // the bar animates to the new value
      />
    </div>
  );
}
