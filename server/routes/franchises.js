import { Router } from 'express';
import { notFound } from '../lib/errors.js';
import { paging, paginated } from '../lib/http.js';
import { toMediaSummary } from '../lib/dto.js';
import { FranchiseHub, LogEntry } from '../models/index.js';

/** Viewer's log status per media id, or an empty map for anonymous viewers. */
async function statusesFor(userId, mediaIds) {
  if (!userId) return new Map();
  const logs = await LogEntry.find({ userId, mediaId: { $in: mediaIds } }, 'mediaId status').lean();
  return new Map(logs.map((l) => [String(l.mediaId), l.status]));
}

/** Unified completion bar (SPEC §7.9): completed = viewer's log status is COMPLETED. */
function progress(items, statuses) {
  const byType = { GAME: { completed: 0, total: 0 }, MOVIE: { completed: 0, total: 0 }, TV: { completed: 0, total: 0 } };
  for (const { mediaId } of items) {
    byType[mediaId.type].total++;
    if (statuses.get(String(mediaId._id)) === 'COMPLETED') byType[mediaId.type].completed++;
  }
  const completed = Object.values(byType).reduce((n, t) => n + t.completed, 0);
  return { completed, total: items.length, percent: items.length ? Math.round((100 * completed) / items.length) : 0, byType };
}

/** @param hubs hubs with items.mediaId populated (at least `type`) */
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
      typeCounts: { GAME: p.byType.GAME.total, MOVIE: p.byType.MOVIE.total, TV: p.byType.TV.total },
      viewerProgress: userId ? { percent: p.percent } : null,
    };
  });
}

export function franchisesRouter() {
  const router = Router();

  router.get('/', async (req, res) => {
    const pageInfo = paging(req.query);
    const [hubs, total] = await Promise.all([
      FranchiseHub.find().sort({ name: 1 }).skip(pageInfo.skip).limit(pageInfo.pageSize).populate('items.mediaId', 'type').lean(),
      FranchiseHub.countDocuments(),
    ]);
    res.json(paginated(await franchiseSummaries(hubs, req.session.userId), pageInfo, total));
  });

  router.get('/:slug', async (req, res) => {
    const hub = await FranchiseHub.findOne({ slug: String(req.params.slug) }).populate('items.mediaId').lean();
    if (!hub) throw notFound('Franchise');
    const items = hub.items.filter((i) => i.mediaId).sort((a, b) => a.order - b.order);
    const userId = req.session.userId;
    const statuses = await statusesFor(userId, items.map((i) => i.mediaId._id));
    res.json({
      slug: hub.slug,
      name: hub.name,
      description: hub.description,
      heroImageUrl: hub.heroImageUrl ?? null,
      items: items.map((i) => ({ order: i.order, media: toMediaSummary(i.mediaId), viewerStatus: statuses.get(String(i.mediaId._id)) ?? null })),
      progress: userId ? progress(items, statuses) : null,
    });
  });

  return router;
}
