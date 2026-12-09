import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { motion } from 'motion/react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/AuthContext.jsx';
import { formatDate } from '../lib/format.js';
import { Avatar } from './Avatar.jsx';
import { Stars } from './ui.jsx';

const SOURCE_NAMES = { IGN: 'IGN', EUROGAMER: 'Eurogamer', GAMESRADAR: 'GamesRadar+', WIKIPEDIA: 'Wikipedia' };

/** CONSTRAINTS R7/R8: a short excerpt, its source named, the full piece one click away. */
export function SignalCard({ signal }) {
  const source = SOURCE_NAMES[signal.source] ?? signal.source;
  return (
    <article className="card flex h-full flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-muted">Excerpt from {source}</p>
        {signal.score && <span className="shrink-0 rounded-[6px] border border-line-strong bg-raised px-2 py-0.5 font-mono text-xs tabular-nums text-ink">{signal.score.label}</span>}
      </div>
      <h3 className="mt-3 text-lg leading-snug">{signal.headline}</h3>
      <p className="mt-2 flex-1 text-[15px] leading-relaxed text-ink-2">{signal.snippet}</p>
      <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
        {signal.author && <span>{signal.author}</span>}
        {signal.publishedAt && <span>{formatDate(signal.publishedAt)}</span>}
        {signal.source === 'WIKIPEDIA' && <span>Text CC BY-SA 4.0</span>}
        <a href={signal.url} target="_blank" rel="noopener noreferrer" className="link-underline inline-flex min-h-11 items-center font-medium text-ink">
          Read the full review ↗
        </a>
      </p>
    </article>
  );
}

/** Atomic like toggle: optimistic, rolled back if the server says no. */
function LikeButton({ review, onChange }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const own = user?.username === review.author.username;

  async function toggle() {
    if (!user) return navigate(`/login?next=${encodeURIComponent(location.pathname)}`);
    const liked = !review.viewerHasLiked;
    const optimistic = { ...review, viewerHasLiked: liked, likeCount: review.likeCount + (liked ? 1 : -1) };
    onChange(optimistic);
    setBusy(true);
    try {
      await api(`/reviews/${review.id}/like`, { method: liked ? 'PUT' : 'DELETE' });
    } catch {
      onChange(review);
    } finally {
      setBusy(false);
    }
  }

  if (own) return <span className="text-sm text-muted">{review.likeCount} likes on your review</span>;
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.96 }}
      transition={{ duration: 0.12 }}
      onClick={toggle}
      disabled={busy}
      aria-pressed={review.viewerHasLiked}
      className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[8px] border px-3.5 text-sm transition-colors duration-150 ${review.viewerHasLiked ? 'border-ink bg-ink text-canvas' : 'border-line-strong text-ink-2 hover:border-ink-2 hover:bg-raised hover:text-ink'}`}
    >
      <span aria-hidden="true">{review.viewerHasLiked ? '♥' : '♡'}</span>
      <span className="font-mono tabular-nums">
        {review.likeCount} <span className="sr-only">likes, </span>
        <span className="sr-only">{review.viewerHasLiked ? 'unlike' : 'like'} review by {review.author.displayName}</span>
      </span>
    </motion.button>
  );
}

function ReviewItem({ review, onChange }) {
  const [revealed, setRevealed] = useState(false);
  const hidden = review.containsSpoilers && !revealed;
  return (
    <li className="card p-5">
      <div className="flex items-center gap-3">
        <Avatar user={review.author} size={36} />
        <div className="min-w-0 flex-1">
          <Link to={`/profile/${review.author.username}`} className="link-underline tap-target inline-block max-w-full truncate text-sm font-medium">
            {review.author.displayName}
          </Link>
          <span className="block text-xs text-muted">{formatDate(review.createdAt)}</span>
        </div>
        {review.authorRating != null && <Stars rating={review.authorRating} />}
      </div>
      {hidden ? (
        <div className="mt-4 rounded-lg border border-dashed border-line-strong p-4 text-sm text-ink-2">
          This review contains spoilers.{' '}
          <button type="button" className="link-underline min-h-11 font-medium text-ink" onClick={() => setRevealed(true)}>
            Show it anyway
          </button>
        </div>
      ) : (
        <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-ink-2">{review.body}</p>
      )}
      <div className="mt-4">
        <LikeButton review={review} onChange={onChange} />
      </div>
    </li>
  );
}

/** @param {{ reviews: object[], onChange: (r: object) => void }} props */
export function ReviewList({ reviews, onChange }) {
  return (
    <ul className="space-y-3">
      {reviews.map((r) => (
        <ReviewItem key={r.id} review={r} onChange={onChange} />
      ))}
    </ul>
  );
}
