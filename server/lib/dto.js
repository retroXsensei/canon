// Response mappers: Mongoose documents never leave the server raw (no _id for media, no passwordHash, no __v).
import { isUpcomingMedia } from '../../shared/validation.js';

const iso = (d) => (d ? new Date(d).toISOString() : null);
const isoDay = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
const EMPTY_BY_TYPE = () => ({ GAME: [], MOVIE: [], TV: [] });

export const toMediaSummary = (m) => {
  const upcoming = isUpcomingMedia(m);
  return {
    mediaKey: m.mediaKey,
    type: m.type,
    title: m.title,
    year: m.year ?? null,
    posterUrl: m.posterUrl ?? null,
    genres: (m.genres ?? []).slice(0, 3),
    ...(upcoming ? { upcoming: true, releaseWindow: m.releaseWindow ?? (m.year ? String(m.year) : null) } : {}),
  };
};

const DETAILS = {
  GAME: (m) => ({ platforms: [...(m.platforms ?? [])], developers: [...(m.developers ?? [])], avgPlaytimeHours: m.avgPlaytimeHours ?? null }),
  MOVIE: (m) => ({ runtimeMinutes: m.runtimeMinutes ?? null, directors: [...(m.directors ?? [])] }),
  TV: (m) => ({ seasonCount: m.seasonCount ?? 0, episodeCount: m.episodeCount ?? 0, seasons: (m.seasons ?? []).map((s) => ({ number: s.number, episodeCount: s.episodeCount })) }),
};

const toPlayable = (p) => (p ? { slug: p.slug, entryUrl: p.entryUrl, controls: [...p.controls], license: p.license, author: p.author, repoUrl: p.repoUrl, badge: p.badge ?? null, healthUrl: p.healthUrl ?? null, byoRom: p.byoRom ?? false } : null);

export const toMediaDetail = (m, extra) => ({
  ...toMediaSummary(m),
  overview: m.overview ?? '',
  releaseDate: isoDay(m.releaseDate),
  backdropUrl: m.backdropUrl ?? null,
  details: DETAILS[m.type](m),
  playable: toPlayable(m.playable),
  ...extra,
});

/** SPEC §7.2 PlayableGame */
export const toPlayableGame = (m) => ({ ...toMediaSummary(m), overview: m.overview ?? '', playable: toPlayable(m.playable) });

const PROGRESS = {
  GAME: (l) => ({ platform: l.platform ?? null, hoursPlayed: l.hoursPlayed ?? 0 }),
  MOVIE: (l) => ({ rewatchCount: l.rewatchCount ?? 0, lastWatchedOn: isoDay(l.lastWatchedOn) }),
  TV: (l) => ({ currentSeason: l.currentSeason, currentEpisode: l.currentEpisode, episodesWatched: l.episodesWatched }),
};

/** Public live-activity item (SPEC §7.14): an allowlist, never notes, email or session data. */
export const toActivity = (log, user, media) => ({
  id: String(log._id),
  username: user.username,
  displayName: user.displayName ?? user.username,
  mediaSlug: media.mediaKey,
  mediaTitle: media.title,
  medium: media.type,
  posterUrl: media.posterUrl ?? null,
  status: log.status,
  rating: log.rating ?? null,
  updatedAt: iso(log.updatedAt),
});

export const toLogDto = (l, mediaKey) => ({
  id: String(l._id),
  mediaKey,
  type: l.type,
  status: l.status,
  rating: l.rating ?? null,
  startedOn: isoDay(l.startedOn),
  finishedOn: isoDay(l.finishedOn),
  notes: l.notes ?? null,
  progress: PROGRESS[l.type](l),
  createdAt: iso(l.createdAt),
  updatedAt: iso(l.updatedAt),
});

/** @param {object[]} favoriteMedia media docs referenced by user.favorites */
export function toPublicUser(u, favoriteMedia = []) {
  const favorites = EMPTY_BY_TYPE();
  const byId = new Map(favoriteMedia.map((m) => [String(m._id), m]));
  for (const f of [...(u.favorites ?? [])].sort((a, b) => a.position - b.position)) {
    const m = byId.get(String(f.mediaId));
    if (m) favorites[f.type].push(toMediaSummary(m));
  }
  return { username: u.username, displayName: u.displayName ?? u.username, bio: u.bio ?? null, avatarUrl: u.avatarUrl ?? null, joinedAt: iso(u.createdAt), favorites };
}

export const toAuthor = (u) => ({ username: u.username, displayName: u.displayName ?? u.username, avatarUrl: u.avatarUrl ?? null });

export const toReviewDto = (r, { author, mediaKey, viewerId, authorRating }) => ({
  id: String(r._id),
  mediaKey,
  author: toAuthor(author),
  body: r.body,
  containsSpoilers: r.containsSpoilers,
  authorRating: authorRating ?? null,
  likeCount: r.likeCount,
  viewerHasLiked: Boolean(viewerId) && r.likedBy.some((id) => String(id) === String(viewerId)),
  createdAt: iso(r.createdAt),
  updatedAt: iso(r.updatedAt),
});

export const toSignalDto = (s) => ({
  source: s.source,
  kind: s.kind,
  headline: s.headline,
  snippet: s.snippet,
  score: s.score ? { value: s.score.value, best: s.score.best, label: s.score.label } : null,
  author: s.author ?? null,
  url: s.url,
  publishedAt: iso(s.publishedAt),
  status: s.status,
  matchMethod: s.matchMethod,
});

/** @param list CustomList with `userId` populated (username) and `items.mediaId` populated */
export function toListDto(list, { detail = false } = {}) {
  const items = list.items.filter((i) => i.mediaId?.mediaKey);
  const typeCounts = { GAME: 0, MOVIE: 0, TV: 0 };
  for (const i of items) typeCounts[i.mediaId.type]++;
  const summary = {
    id: String(list._id),
    title: list.title,
    owner: { username: list.userId.username },
    isPublic: list.isPublic,
    itemCount: items.length,
    previewPosters: items.map((i) => i.mediaId.posterUrl).filter(Boolean).slice(0, 4),
    typeCounts,
    updatedAt: iso(list.updatedAt),
  };
  if (!detail) return summary;
  return { ...summary, description: list.description, items: items.map((i, idx) => ({ position: idx + 1, note: i.note, media: toMediaSummary(i.mediaId) })) };
}
