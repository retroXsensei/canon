// Taste compatibility (SPEC §8.2). Pure: callers pass both users' logs and pinned favorites.

const MIN_SHARED = 3;
const FAVORITE_RATING = 8;
const DISAGREEMENT_GAP = 4;

/**
 * @typedef {{ mediaId: string, type: 'GAME'|'MOVIE'|'TV', rating: number|null }} LogLite
 * @typedef {{ logs: LogLite[], favorites: string[] }} TasteProfile
 */

/** Score for one slice of the data, or null when nothing is shared. */
function score(pairs, loggedA, loggedB) {
  if (!pairs.length) return null;
  const agreement = pairs.reduce((s, p) => s + (1 - Math.abs(p.ratingA - p.ratingB) / 9), 0) / pairs.length;
  const confidence = Math.min(1, pairs.length / 10);
  const adjusted = confidence * agreement + (1 - confidence) * 0.5;
  const union = new Set([...loggedA, ...loggedB]).size;
  const overlap = [...loggedA].filter((id) => loggedB.has(id)).length / union;
  return Math.round(100 * (0.85 * adjusted + 0.15 * Math.min(1, 5 * overlap)));
}

/**
 * @param {TasteProfile} a viewer
 * @param {TasteProfile} b other user
 */
export function compareTaste(a, b) {
  const mapB = new Map(b.logs.map((l) => [l.mediaId, l]));
  const pairs = a.logs
    .filter((l) => l.rating != null && mapB.get(l.mediaId)?.rating != null)
    .map((l) => ({ mediaId: l.mediaId, type: l.type, ratingA: l.rating, ratingB: mapB.get(l.mediaId).rating }));

  const ids = (logs, type) => new Set(logs.filter((l) => !type || l.type === type).map((l) => l.mediaId));
  const byType = {};
  for (const type of ['GAME', 'MOVIE', 'TV']) {
    const slice = pairs.filter((p) => p.type === type);
    byType[type] = { score: score(slice, ids(a.logs, type), ids(b.logs, type)), shared: slice.length };
  }

  const isConclusive = pairs.length >= MIN_SHARED;
  const ratingOf = (logs, id) => logs.find((l) => l.mediaId === id)?.rating ?? null;
  const pinnedBoth = a.favorites.filter((id) => b.favorites.includes(id));
  const loved = pairs.filter((p) => p.ratingA >= FAVORITE_RATING && p.ratingB >= FAVORITE_RATING && !pinnedBoth.includes(p.mediaId));
  const mean = (f) => (f.ratingA != null && f.ratingB != null ? (f.ratingA + f.ratingB) / 2 : -1);
  const sharedFavorites = [
    ...pinnedBoth.map((id) => ({ mediaId: id, ratingA: ratingOf(a.logs, id), ratingB: ratingOf(b.logs, id), isPinnedByBoth: true })),
    ...loved.map((p) => ({ mediaId: p.mediaId, ratingA: p.ratingA, ratingB: p.ratingB, isPinnedByBoth: false })),
  ]
    .sort((x, y) => Number(y.isPinnedByBoth) - Number(x.isPinnedByBoth) || mean(y) - mean(x))
    .slice(0, 12);

  const disagreements = pairs
    .filter((p) => Math.abs(p.ratingA - p.ratingB) >= DISAGREEMENT_GAP)
    .sort((x, y) => Math.abs(y.ratingA - y.ratingB) - Math.abs(x.ratingA - x.ratingB))
    .slice(0, 3)
    .map(({ mediaId, ratingA, ratingB }) => ({ mediaId, ratingA, ratingB }));

  return {
    compatibility: isConclusive ? score(pairs, ids(a.logs), ids(b.logs)) : null,
    isConclusive,
    sharedRatedCount: pairs.length,
    byType,
    sharedFavorites,
    disagreements,
  };
}
