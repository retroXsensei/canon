// Lightweight graph feed for the Galaxy visualization (strictly public catalog fields + viewer's own logged keys).
import { Router } from 'express';
import { isUpcomingMedia } from '../../shared/validation.js';
import { FranchiseHub, LogEntry, MediaItem } from '../models/index.js';

const CACHE_TTL_MS = 10 * 1000;
let catalogCache = null;

async function loadCatalogGraph() {
  const now = Date.now();
  if (process.env.NODE_ENV !== 'test' && catalogCache && now - catalogCache.at < CACHE_TTL_MS) {
    return catalogCache.value;
  }
  const [hubs, mediaDocs, ratingRows] = await Promise.all([
    FranchiseHub.find({}, 'slug name description items.mediaId').lean(),
    MediaItem.find({}, 'mediaKey title type year genres posterUrl playable.slug upcoming releaseDate').lean(),
    LogEntry.aggregate([{ $match: { rating: { $ne: null } } }, { $group: { _id: '$mediaId', avg: { $avg: '$rating' } } }]),
  ]);

  const ratingById = new Map(ratingRows.map((r) => [String(r._id), Math.round(r.avg * 10) / 10]));
  const idToKey = new Map();
  const items = mediaDocs.map((m) => {
    const id = String(m._id);
    idToKey.set(id, m.mediaKey);
    return {
      mediaKey: m.mediaKey,
      title: m.title,
      type: m.type,
      year: m.year ?? null,
      genres: (m.genres ?? []).slice(0, 3),
      rating: ratingById.get(id) ?? null,
      posterUrl: m.posterUrl ?? null,
      playSlug: m.playable?.slug ?? null,
      upcoming: isUpcomingMedia(m),
    };
  });

  const franchises = hubs.map((h) => {
    const mediaKeys = (h.items ?? []).map((i) => idToKey.get(String(i.mediaId))).filter(Boolean);
    return {
      slug: h.slug,
      name: h.name,
      description: h.description ?? '',
      entryCount: mediaKeys.length,
      mediaKeys,
    };
  });

  const value = { franchises, items, idToKey };
  if (process.env.NODE_ENV !== 'test') catalogCache = { at: now, value };
  return value;
}

export function galaxyRouter() {
  const router = Router();

  router.get('/', async (req, res) => {
    const [graph, userLogs] = await Promise.all([
      loadCatalogGraph(),
      req.session?.userId ? LogEntry.find({ userId: req.session.userId }, 'mediaId').lean() : Promise.resolve([]),
    ]);
    const userLoggedKeys = userLogs.map((l) => graph.idToKey.get(String(l.mediaId))).filter(Boolean);
    res.json({
      franchises: graph.franchises,
      items: graph.items,
      userLoggedKeys,
    });
  });

  return router;
}
