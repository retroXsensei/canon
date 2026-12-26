import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { motion } from 'motion/react';
import { useApi } from '../lib/useApi.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { STATUS_LABELS, TYPES, TYPE_FILTERS, formatDate, plural } from '../lib/format.js';
import { Avatar } from '../components/Avatar.jsx';
import { Poster } from '../components/Poster.jsx';
import { ComparePanel } from '../components/ComparePanel.jsx';
import { ProfileActions } from '../components/ProfileActions.jsx';
import ProfileStats from '../components/ProfileStats.jsx';
import { TasteDnaPanel } from '../components/TasteDnaPanel.jsx';
import { EmptyState, ErrorState, LoginPrompt, PageSkeleton, RowsSkeleton } from '../components/States.jsx';
import { MediaTile, Pills, Stars } from '../components/ui.jsx';

const SORTS = [
  { value: 'updated', label: 'Recent' },
  { value: 'rating', label: 'Rating' },
  { value: 'title', label: 'A–Z' },
];
const STATUS_FILTERS = ['ALL', 'PLANNED', 'IN_PROGRESS', 'COMPLETED', 'PAUSED', 'DROPPED'];
const statusLabel = (type, s) => (s === 'ALL' ? 'Any status' : type === 'ALL' ? STATUS_LABELS.TV[s] : (STATUS_LABELS[type][s] ?? STATUS_LABELS.TV[s]));

function Shelf({ username }) {
  const [type, setType] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [sort, setSort] = useState('updated');
  const [page, setPage] = useState(1);
  const q = new URLSearchParams({ sort, page: String(page), pageSize: '20', ...(type !== 'ALL' && { type }), ...(status !== 'ALL' && { status }) });
  const { data, error, reload } = useApi(`/users/${encodeURIComponent(username)}/logs?${q}`);
  const statuses = type === 'MOVIE' ? STATUS_FILTERS.filter((s) => s === 'ALL' || STATUS_LABELS.MOVIE[s]) : STATUS_FILTERS;
  const reset = (fn) => (v) => {
    fn(v);
    setPage(1);
  };

  return (
    <div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Pills id="shelf-type" label="Filter shelf by type" options={TYPE_FILTERS} value={type} onChange={reset((v) => (setType(v), v === 'MOVIE' && ['IN_PROGRESS', 'PAUSED'].includes(status) && setStatus('ALL')))} />
        <div className="flex flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="shelf-status">
            Filter by status
          </label>
          <select id="shelf-status" className="input w-auto min-w-40" value={status} onChange={(e) => reset(setStatus)(e.target.value)}>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {statusLabel(type, s)}
              </option>
            ))}
          </select>
          <Pills id="shelf-sort" label="Sort shelf" options={SORTS} value={sort} onChange={reset(setSort)} />
        </div>
      </div>
      <div className="mt-6">
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : !data ? (
          <RowsSkeleton rows={4} label="Loading shelf" />
        ) : data.data.length === 0 ? (
          <EmptyState title="Nothing on this shelf">Try another filter.</EmptyState>
        ) : (
          <>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
              {data.data.map((log) => (
                <li key={log.id} className="min-w-0">
                  <MediaTile media={log.media}>
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
                      {STATUS_LABELS[log.type][log.status]}
                      {log.rating != null && <Stars rating={log.rating} size="text-xs" />}
                    </span>
                  </MediaTile>
                </li>
              ))}
            </ul>
            {data.pagination.totalPages > 1 && (
              <nav aria-label="Shelf pages" className="mt-8 flex items-center justify-center gap-3 text-sm">
                <button type="button" className="btn btn-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </button>
                <span className="font-mono tabular-nums text-muted">
                  {page} / {data.pagination.totalPages}
                </span>
                <button type="button" className="btn btn-ghost" disabled={page >= data.pagination.totalPages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Lists({ username }) {
  const { data, error, reload } = useApi(`/users/${encodeURIComponent(username)}/lists`);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <RowsSkeleton rows={2} label="Loading lists" />;
  if (!data.data.length) return <EmptyState title="No lists yet" />;
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {data.data.map((list) => (
        <li key={list.id} className="card p-5">
          <div className="flex gap-2" aria-hidden="true">
            {list.previewPosters.slice(0, 4).map((url, i) => (
              <span key={i} className="w-14 overflow-hidden rounded">
                <Poster src={url} title={list.title} type="MOVIE" decorative />
              </span>
            ))}
          </div>
          <p className="mt-4 text-lg font-medium">{list.title}</p>
          <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-ink-2">
            <span>{plural(list.itemCount, 'title')}</span>
            {Object.entries(list.typeCounts ?? {})
              .filter(([, n]) => n)
              .map(([t, n]) => (
                <span key={t}>
                  {n} {n === 1 ? TYPES[t].label : TYPES[t].plural}
                </span>
              ))}
            {!list.isPublic && <span>Private</span>}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** SPEC F7: up to 4 pinned favourites per type. Hidden when nothing is pinned. */
function Favorites({ favorites }) {
  const types = Object.keys(TYPES).filter((t) => favorites?.[t]?.length);
  if (!types.length) return null;
  return (
    <section aria-labelledby="favorites-title" className="mt-12">
      <h2 id="favorites-title" className="mb-4 text-2xl">
        Pinned favourites
      </h2>
      <div className="grid gap-8 lg:grid-cols-3">
        {types.map((t) => (
          <div key={t} className="min-w-0">
            <h3 className="mb-3 flex items-center gap-2 text-sm text-ink-2">
              <span aria-hidden="true" className={`size-2 rounded-full ${TYPES[t].dot}`} />
              {TYPES[t].plural}
            </h3>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {favorites[t].map((media) => (
                <li key={media.mediaKey} className="min-w-0">
                  <MediaTile media={media} showType={false} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

const TABS = [
  { id: 'stats', label: 'Stats' },
  { id: 'shelf', label: 'Shelf' },
  { id: 'lists', label: 'Lists' },
];

export default function ProfilePage() {
  const { username } = useParams();
  const { user } = useAuth();
  const [tab, setTab] = useState('stats');
  const [dnaByUser, setDnaByUser] = useState({});
  const profile = useApi(`/users/${encodeURIComponent(username)}`);
  const stats = useApi(`/users/${encodeURIComponent(username)}/stats`);

  if (profile.error) {
    return (
      <div className="wrap py-16">
        <ErrorState error={profile.error} onRetry={profile.reload} />
      </div>
    );
  }
  if (!profile.data) return <PageSkeleton label="Loading profile" />;
  const p = profile.data;
  const isMe = user?.username === p.username;
  const totalLogged = Object.values(p.counts ?? {}).reduce((n, c) => n + (c.logged ?? 0), 0);
  const tasteDna = dnaByUser[p.username] ?? null;

  return (
    <div className="wrap py-12 sm:py-16">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <Avatar user={p} size={72} />
        <div className="min-w-0">
          <h1 className="text-4xl">{p.displayName}</h1>
          <p className="mt-1 text-ink-2">
            @{p.username} · joined {formatDate(p.joinedAt, { month: 'long', year: 'numeric' })}
          </p>
          {p.bio && <p className="mt-3 max-w-prose text-ink-2">{p.bio}</p>}
          <p className="mt-3 flex flex-wrap gap-x-4 text-sm text-muted">
            {Object.entries(p.counts).map(([type, c]) => (
              <span key={type} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className={`size-2 rounded-full ${TYPES[type].dot}`} />
                {TYPES[type].plural}: {c.logged} logged, {c.completed} finished
              </span>
            ))}
          </p>
          <ProfileActions profile={p} stats={stats.data} isMe={isMe} archetype={tasteDna?.archetype ?? null} />
        </div>
      </header>

      <Favorites favorites={p.favorites} />

      {totalLogged >= 1 && (
        <TasteDnaPanel
          username={p.username}
          displayName={p.displayName}
          dna={tasteDna}
          onDecoded={(data) => setDnaByUser((prev) => ({ ...prev, [p.username]: data }))}
        />
      )}

      {!isMe && (
        <section aria-labelledby="compare-title" className="mt-12">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="compare-title" className="text-2xl">
              Compare taste
            </h2>
            <Link to={`/coop?partner=${encodeURIComponent(p.username)}`} className="btn btn-aura min-h-11 text-sm">
              <span className="aura-spark" aria-hidden="true">✦</span>
              Co-Op Match
            </Link>
          </div>
          {user ? <ComparePanel username={p.username} /> : <LoginPrompt next={`/profile/${p.username}`}>to see how your taste matches {p.displayName}’s.</LoginPrompt>}
        </section>
      )}

      <div role="tablist" aria-label="Profile sections" className="mt-12 flex gap-1 border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              const i = TABS.findIndex((x) => x.id === tab);
              let nextIndex = -1;
              if (e.key === 'ArrowRight') nextIndex = (i + 1) % TABS.length;
              else if (e.key === 'ArrowLeft') nextIndex = (i - 1 + TABS.length) % TABS.length;
              else if (e.key === 'Home') nextIndex = 0;
              else if (e.key === 'End') nextIndex = TABS.length - 1;
              if (nextIndex < 0) return;
              e.preventDefault();
              const next = TABS[nextIndex].id;
              setTab(next);
              document.getElementById(`tab-${next}`)?.focus();
            }}
            className={`relative min-h-12 cursor-pointer px-4 text-[15px] transition-colors duration-150 ${tab === t.id ? 'font-medium text-ink' : 'text-ink-2 hover:text-ink'}`}
          >
            {t.label}
            {tab === t.id && <motion.span layoutId="profile-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-ink" transition={{ type: 'spring', duration: 0.26, bounce: 0 }} />}
          </button>
        ))}
      </div>
      <motion.div
        key={tab}
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
        className="pt-8"
      >
        {tab === 'stats' && (stats.error ? <ErrorState error={stats.error} onRetry={stats.reload} /> : stats.data ? <ProfileStats stats={stats.data} /> : <RowsSkeleton rows={3} label="Loading stats" />)}
        {tab === 'shelf' && <Shelf username={p.username} />}
        {tab === 'lists' && <Lists username={p.username} />}
      </motion.div>
    </div>
  );
}
