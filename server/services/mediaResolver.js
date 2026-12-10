// Cache policy for TMDB/RAWG (SPEC §7.5): MongoDB first, upstream when missing or older than 7 days, stale copy on failure.
import { ApiError, notFound } from '../lib/errors.js';
import { isMediaKey } from '../../shared/validation.js';
import { ApiCache, MediaItem, MEDIA_MODELS } from '../models/index.js';
import { fetchDetail, searchUpstream } from './upstream.js';

const STALE_MS = 7 * 86400000;
const CACHE_MS = 86400000;
const unavailable = () => new ApiError(503, 'UPSTREAM_UNAVAILABLE', 'The media service is unavailable right now. Please try again later.');

export async function upsertMedia(data) {
  const { type, ...fields } = data;
  return MEDIA_MODELS[type].findOneAndUpdate(
    { mediaKey: data.mediaKey },
    { $set: { ...fields, syncedAt: new Date() } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  );
}

/**
 * @param {string} mediaKey
 * @param {{ offlineMode: boolean }} config
 * @returns {Promise<{ media: object, isStale: boolean }>}
 */
export async function resolveMedia(mediaKey, config) {
  if (!isMediaKey(mediaKey)) throw notFound('Media');
  const existing = await MediaItem.findOne({ mediaKey });
  // Arcade games have no upstream record (SPEC §7.5), so they never go stale.
  const fresh = existing && (existing.source === 'CANON' || Date.now() - existing.syncedAt.getTime() < STALE_MS);
  if (fresh) return { media: existing, isStale: false };
  if (config.offlineMode) {
    if (existing) return { media: existing, isStale: true };
    throw unavailable();
  }
  try {
    return { media: await upsertMedia(await fetchDetail(mediaKey, config)), isStale: false };
  } catch (err) {
    if (err.status === 404) throw notFound('Media');
    if (existing) return { media: existing, isStale: true };
    throw unavailable();
  }
}

/** Upstream search for several types, each page cached 24 h in ApiCache (TTL index deletes it afterwards). */
export async function cachedExternalSearch(types, q, page, config) {
  const parts = await Promise.all(
    types.map(async (type) => {
      const key = `search:${type}:${q.toLowerCase()}:${page}`;
      const hit = await ApiCache.findOne({ key, createdAt: { $gt: new Date(Date.now() - CACHE_MS) } }).lean();
      if (hit) return hit.payload;
      const payload = await searchUpstream(type, q, page, config);
      await ApiCache.updateOne({ key }, { $set: { payload, createdAt: new Date() } }, { upsert: true });
      return payload;
    }),
  ).catch(() => {
    throw unavailable();
  });
  return { results: parts.flatMap((p) => p.results), total: parts.reduce((n, p) => n + p.total, 0) };
}
