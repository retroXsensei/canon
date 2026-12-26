// Read-side aggregations. Computed on request (no denormalised counters to drift, SCHEMA principle 3).
import { isUpcomingMedia } from '../../shared/validation.js';
import { LogEntry, Review, MediaItem } from '../models/index.js';

const DAY_MS = 86400000;

/** ratingAvg / ratingCount / logCount / reviewCount for one media item. */
export async function communityStats(mediaId) {
  const [agg] = await LogEntry.aggregate([
    { $match: { mediaId } },
    { $group: { _id: null, logCount: { $sum: 1 }, ratingCount: { $sum: { $cond: [{ $ne: ['$rating', null] }, 1, 0] } }, ratingSum: { $sum: { $ifNull: ['$rating', 0] } } } },
  ]);
  const reviewCount = await Review.countDocuments({ mediaId });
  return {
    ratingAvg: agg?.ratingCount ? Math.round((agg.ratingSum / agg.ratingCount) * 10) / 10 : null,
    ratingCount: agg?.ratingCount ?? 0,
    logCount: agg?.logCount ?? 0,
    reviewCount,
  };
}

/** Per-item inputs for rankingEngine.rankItems (SPEC §8.1). */
export async function leaderboardInputs(now) {
  const since = new Date(now.getTime() - 30 * DAY_MS);
  const recent = (field, value) => ({ $cond: [{ $gte: [field, since] }, value, 0] });
  const [logs, reviews] = await Promise.all([
    LogEntry.aggregate([
      {
        $group: {
          _id: '$mediaId',
          v: { $sum: { $cond: [{ $ne: ['$rating', null] }, 1, 0] } },
          ratingSum: { $sum: { $ifNull: ['$rating', 0] } },
          logs30: { $sum: recent('$updatedAt', 1) },
          last: { $max: '$updatedAt' },
        },
      },
    ]),
    Review.aggregate([{ $group: { _id: '$mediaId', reviews30: { $sum: recent('$createdAt', 1) }, likes30: { $sum: recent('$createdAt', '$likeCount') }, last: { $max: '$createdAt' } } }]),
  ]);
  const byId = new Map();
  for (const l of logs) byId.set(String(l._id), { v: l.v, R: l.v ? l.ratingSum / l.v : 0, logs30: l.logs30, reviews30: 0, likes30: 0, lastActivityAt: l.last });
  for (const r of reviews) {
    const it = byId.get(String(r._id)) ?? { v: 0, R: 0, logs30: 0, lastActivityAt: null };
    byId.set(String(r._id), { ...it, reviews30: r.reviews30, likes30: r.likes30, lastActivityAt: it.lastActivityAt > r.last ? it.lastActivityAt : r.last });
  }
  const media = await MediaItem.find({ _id: { $in: [...byId.keys()] } }, 'title type upcoming year releaseDate').lean();
  return media
    .filter((m) => !isUpcomingMedia(m, now))
    .map((m) => ({ id: String(m._id), type: m.type, title: m.title, ...byId.get(String(m._id)) }));
}

/** Chart-ready profile stats (SPEC §7.4). A user has hundreds of logs at most, so this folds them in JS. */
export async function userStats(userId, now = new Date()) {
  const logs = await LogEntry.find({ userId }).populate('mediaId', 'runtimeMinutes').lean();
  const of = (type) => logs.filter((l) => l.type === type);
  const done = (arr) => arr.filter((l) => l.status === 'COMPLETED');
  const sum = (arr, f) => arr.reduce((n, l) => n + f(l), 0);
  const movies = of('MOVIE');

  const breakdown = new Map();
  for (const l of logs) breakdown.set(`${l.type}|${l.status}`, (breakdown.get(`${l.type}|${l.status}`) ?? 0) + 1);

  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + i, 1));
    return { month: d.toISOString().slice(0, 7), GAME: 0, MOVIE: 0, TV: 0 };
  });
  const byMonth = new Map(months.map((m) => [m.month, m]));
  for (const l of logs) {
    const bucket = byMonth.get(l.updatedAt.toISOString().slice(0, 7));
    if (bucket) bucket[l.type]++;
  }

  return {
    totals: {
      GAME: { logged: of('GAME').length, completed: done(of('GAME')).length, hoursPlayed: Math.round(sum(of('GAME'), (l) => l.hoursPlayed ?? 0) * 10) / 10 },
      MOVIE: {
        logged: movies.length,
        completed: done(movies).length,
        minutesWatched: sum(done(movies), (l) => (l.mediaId?.runtimeMinutes ?? 0) * (1 + (l.rewatchCount ?? 0))),
        rewatches: sum(movies, (l) => l.rewatchCount ?? 0),
      },
      TV: { logged: of('TV').length, completed: done(of('TV')).length, episodesWatched: sum(of('TV'), (l) => l.episodesWatched ?? 0) },
    },
    statusBreakdown: [...breakdown].map(([k, count]) => ({ type: k.split('|')[0], status: k.split('|')[1], count })),
    ratingHistogram: Array.from({ length: 10 }, (_, i) => ({ rating: i + 1, count: logs.filter((l) => l.rating === i + 1).length })),
    activityByMonth: months,
  };
}

/** { GAME: { logged, completed }, … } for a profile header. */
export async function userCounts(userId) {
  const rows = await LogEntry.aggregate([{ $match: { userId } }, { $group: { _id: '$type', logged: { $sum: 1 }, completed: { $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] } } } }]);
  const counts = { GAME: { logged: 0, completed: 0 }, MOVIE: { logged: 0, completed: 0 }, TV: { logged: 0, completed: 0 } };
  for (const r of rows) counts[r._id] = { logged: r.logged, completed: r.completed };
  return counts;
}
