// Display labels. The API speaks enums (SPEC §7); people read these.

export const TYPES = {
  GAME: { label: 'Game', plural: 'Games', dot: 'bg-game', border: 'border-game', fill: '#83ab30' },
  MOVIE: { label: 'Movie', plural: 'Movies', dot: 'bg-movie', border: 'border-movie', fill: '#c84b2a' },
  TV: { label: 'TV', plural: 'TV', dot: 'bg-tv', border: 'border-tv', fill: '#2a93c4' },
};

/** SPEC F5: each medium names its statuses the way its fans do. */
export const STATUS_LABELS = {
  GAME: { PLANNED: 'Backlog', IN_PROGRESS: 'Playing', COMPLETED: 'Beaten', PAUSED: 'Shelved', DROPPED: 'Abandoned' },
  MOVIE: { PLANNED: 'Watchlist', COMPLETED: 'Watched', DROPPED: 'Walked out' },
  TV: { PLANNED: 'Plan to watch', IN_PROGRESS: 'Watching', COMPLETED: 'Completed', PAUSED: 'On hold', DROPPED: 'Dropped' },
};

export const TYPE_FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'GAME', label: 'Games' },
  { value: 'MOVIE', label: 'Movies' },
  { value: 'TV', label: 'TV' },
];

/** API ratings are whole numbers 1–10; the UI shows them as half stars out of 5. */
export const toStars = (rating) => (rating == null ? null : rating / 2);
export const starsLabel = (rating) => (rating == null ? 'Not rated' : `${toStars(rating)} out of 5 stars`);

export const plural = (n, word, many = `${word}s`) => `${n.toLocaleString()} ${n === 1 ? word : many}`;

export function formatDate(iso, opts = { year: 'numeric', month: 'short', day: 'numeric' }) {
  return iso ? new Date(iso).toLocaleDateString('en-GB', opts) : '';
}

/** "2 h 49 min" from minutes. */
export function runtime(minutes) {
  if (!minutes) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

export const today = () => new Date().toISOString().slice(0, 10);
