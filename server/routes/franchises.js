import { Router } from 'express';
import { isUpcomingMedia } from '../../shared/validation.js';
import { notFound } from '../lib/errors.js';
import { intParam, paginated } from '../lib/http.js';
import { toMediaSummary } from '../lib/dto.js';
import { FranchiseHub, LogEntry } from '../models/index.js';

/** Viewer's log status per media id, or an empty map for anonymous viewers. */
async function statusesFor(userId, mediaIds) {
  if (!userId) return new Map();
  const logs = await LogEntry.find({ userId, mediaId: { $in: mediaIds } }, 'mediaId status').lean();
  return new Map(logs.map((l) => [String(l.mediaId), l.status]));
}

/** Community rating average (1-10, 1 dp) and count per media id, indexed by { mediaId, rating }. */
async function ratingsFor(mediaIds) {
  if (!mediaIds.length) return new Map();
  const rows = await LogEntry.aggregate([
    { $match: { mediaId: { $in: mediaIds }, rating: { $ne: null } } },
    { $group: { _id: '$mediaId', count: { $sum: 1 }, sum: { $sum: '$rating' } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), { avg: Math.round((r.sum / r.count) * 10) / 10, count: r.count }]));
}

/** Unified completion bar (SPEC §7.9): completed = viewer's log status is COMPLETED; upcoming titles stay out of the denominator. */
function progress(items, statuses) {
  const byType = { GAME: { completed: 0, total: 0 }, MOVIE: { completed: 0, total: 0 }, TV: { completed: 0, total: 0 } };
  const typeCounts = { GAME: 0, MOVIE: 0, TV: 0 };
  let released = 0;
  let upcomingCount = 0;
  for (const { mediaId } of items) {
    typeCounts[mediaId.type]++;
    if (isUpcomingMedia(mediaId)) {
      upcomingCount++;
      continue;
    }
    released++;
    byType[mediaId.type].total++;
    if (statuses.get(String(mediaId._id)) === 'COMPLETED') byType[mediaId.type].completed++;
  }
  const completed = Object.values(byType).reduce((n, t) => n + t.completed, 0);
  return { completed, total: released, upcomingCount, percent: released ? Math.round((100 * completed) / released) : 0, byType, typeCounts };
}

/** @param hubs hubs with items.mediaId populated (at least `type`, `upcoming`, `year`, `releaseDate`) */
export async function franchiseSummaries(hubs, userId) {
  const statuses = await statusesFor(userId, hubs.flatMap((h) => h.items.map((i) => i.mediaId._id)));
  return hubs.map((h) => {
    const items = h.items.filter((i) => i.mediaId);
    const p = progress(items, statuses);
    return {
      slug: h.slug,
      name: h.name,
      heroImageUrl: h.heroImageUrl ?? null,
      itemCount: items.length,
      typeCounts: p.typeCounts,
      viewerProgress: userId ? { percent: p.percent } : null,
    };
  });
}

export function franchisesRouter() {
  const router = Router();

  router.get('/', async (req, res) => {
    const page = intParam(req.query.page, 1, 1, 1000, 'page');
    const pageSize = intParam(req.query.pageSize, 50, 1, 100, 'pageSize');
    const pageInfo = { page, pageSize, skip: (page - 1) * pageSize };
    const [hubs, total] = await Promise.all([
      FranchiseHub.find().sort({ name: 1 }).skip(pageInfo.skip).limit(pageInfo.pageSize).populate('items.mediaId', 'type upcoming year releaseDate').lean(),
      FranchiseHub.countDocuments(),
    ]);
    res.json(paginated(await franchiseSummaries(hubs, req.session.userId), pageInfo, total));
  });

  router.get('/:slug', async (req, res) => {
    const hub = await FranchiseHub.findOne({ slug: String(req.params.slug) }).populate('items.mediaId').lean();
    if (!hub) throw notFound('Franchise');
    const items = hub.items.filter((i) => i.mediaId).sort((a, b) => a.order - b.order);
    const mediaIds = items.map((i) => i.mediaId._id);
    const userId = req.session.userId;
    const [statuses, ratings] = await Promise.all([statusesFor(userId, mediaIds), ratingsFor(mediaIds)]);
    const { typeCounts, ...prog } = progress(items, statuses);
    res.json({
      slug: hub.slug,
      name: hub.name,
      description: hub.description,
      heroImageUrl: hub.heroImageUrl ?? null,
      typeCounts,
      items: items.map((i) => {
        const id = String(i.mediaId._id);
        const r = ratings.get(id);
        return {
          order: i.order,
          media: toMediaSummary(i.mediaId),
          viewerStatus: statuses.get(id) ?? null,
          ratingAvg: r?.avg ?? null,
          ratingCount: r?.count ?? 0,
        };
      }),
      progress: userId ? prog : null,
    });
  });

  return router;
}
