import { useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { useLiveEvents } from '../lib/useLiveEvents.js';
import { useApi } from '../lib/useApi.js';
import { useDocumentPiP } from '../hooks/useDocumentPiP.js';
import { LiveDot } from './LiveDot.jsx';
import { LiveFeedPip } from './PipWidgets.jsx';
import { Poster } from './Poster.jsx';
import { PosterLink } from './PosterLink.jsx';
import { Reveal } from './Reveal.jsx';
import { RowsSkeleton } from './States.jsx';
import { STATUS_LABELS, TYPES } from '../lib/format.js';
import { Stars } from './ui.jsx';

const MAX_ITEMS = 8;

/** Today: the time; earlier: the day (preloaded items can be days old). */
function when(iso) {
  const d = new Date(iso);
  const today = d.toDateString() === new Date().toDateString();
  return today ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function Row({ it, likes }) {
  const href = `/media/${it.mediaSlug}`;
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: -8 }}
      animate={{
        opacity: 1,
        y: 0,
        transition: { duration: 0.3, ease: [0.23, 1, 0.32, 1] },
      }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      className={`flex items-center gap-3 px-3 py-2.5 text-sm sm:px-4 ${it.fresh ? 'live-fresh' : ''}`}
    >
      <PosterLink to={href} tabIndex={-1} aria-hidden="true" data-type={it.medium} className="w-10 shrink-0 overflow-hidden rounded-md border border-white/10">
        <Poster src={it.posterUrl} title={it.mediaTitle} type={it.medium} decorative />
      </PosterLink>
      <span className="min-w-0 flex-1">
        <span className="block [overflow-wrap:anywhere]">
          <Link to={`/profile/${it.username}`} className="link-underline font-medium">
            {it.displayName}
          </Link>{' '}
          <span className="text-ink-2">marked</span>{' '}
          <PosterLink to={href} className="link-underline font-medium">
            {it.mediaTitle}
          </PosterLink>{' '}
          <span className="text-ink-2">as {STATUS_LABELS[it.medium]?.[it.status] ?? it.status}</span>
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${TYPES[it.medium]?.dot ?? 'bg-muted'}`} />
          {it.rating != null && <Stars rating={it.rating} />}
          {likes != null && (
            <span className="font-mono text-xs tabular-nums text-ink-2">
              <span aria-hidden="true">♥ </span>
              {likes}
              <span className="sr-only"> review likes</span>
            </span>
          )}
        </span>
      </span>
      <time dateTime={it.updatedAt} className="shrink-0 self-start pt-0.5 font-mono text-xs tabular-nums text-muted">
        {when(it.updatedAt)}
      </time>
    </motion.li>
  );
}

/** Home's live strip (SPEC §7.14): opens with the newest saved logs, then logs saved anywhere on Canon slide in live. */
export function LiveActivity() {
  const recent = useApi('/events/recent');
  const [live, setLive] = useState(/** @type {object[]} */ ([]));
  const [likes, setLikes] = useState(/** @type {Record<string, number>} */ ({}));
  const status = useLiveEvents({
    'log:saved': (e) =>
      setLive((list) => {
        if (list.some((x) => x.id === e.id && x.updatedAt === e.updatedAt)) return list; // same save delivered twice
        return [{ ...e, fresh: true }, ...list.filter((x) => x.id !== e.id)].slice(0, MAX_ITEMS);
      }),
    'log:liked': ({ logId, likesCount }) => logId && setLikes((m) => ({ ...m, [logId]: likesCount })),
  });
  const items = [...live, ...(recent.data?.data ?? []).filter((r) => !live.some((x) => x.id === r.id))].slice(0, MAX_ITEMS);
  const latest = live[0];
  const pip = useDocumentPiP();

  return (
    <section aria-labelledby="live-title" className="ambient py-12 sm:py-16" style={{ '--wc': 'var(--color-ok)', '--wx': '85%', '--wy': '40%' }}>
      <Reveal className="wrap">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <div>
            <h2 id="live-title" className="text-2xl sm:text-3xl">
              Live activity
            </h2>
            <p className="mt-1 text-sm text-ink-2">What the community is logging right now.</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <LiveDot status={status} />
            {pip.supported && (
              <button type="button" data-sfx="self" className="btn btn-ghost px-3 text-sm" onClick={() => (pip.win ? pip.closePiP() : pip.openPiP({ width: 360, height: 300, title: 'Canon live activity' }))}>
                {pip.win ? 'Dock Live Feed' : 'Pop Out Live Feed'}
              </button>
            )}
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {latest ? `${latest.displayName} logged ${latest.mediaTitle}` : ''}
        </p>
        {items.length === 0 ? (
          recent.loading ? (
            <div className="mt-5">
              <RowsSkeleton rows={3} label="Loading recent activity" />
            </div>
          ) : (
            <p className="glass-panel mt-5 rounded-2xl p-5 text-sm text-ink-2">Nothing logged yet. Log a game, film or show in any tab and it shows up here instantly.</p>
          )
        ) : (
          <ul className="glass-panel mt-5 divide-y divide-white/5 overflow-hidden rounded-2xl">
            <AnimatePresence initial={false}>
              {items.map((it) => (
                <Row key={it.id} it={it} likes={likes[it.id] ?? null} />
              ))}
            </AnimatePresence>
          </ul>
        )}
      </Reveal>
      <LiveFeedPip root={pip.root} items={items} status={status} />
    </section>
  );
}
