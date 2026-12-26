// On-demand catalog hydration: checks MongoDB first, then optionally queries TMDB/RAWG (via ApiCache TTL)
// and upserts the normalized MediaItem. Fails closed (returns null) offline, unconfigured, or under NODE_ENV=test.
import { ApiCache, MediaItem } from '../models/index.js';
import { upsertMedia } from './mediaResolver.js';
import { fetchDetail, searchUpstream } from './upstream.js';
import { normalizeTitle } from './scraper/matcher.js';

const CACHE_MS = 86400000;
const MEDIUM_MAP = { game: 'GAME', movie: 'MOVIE', film: 'MOVIE', tv: 'TV', show: 'TV', series: 'TV' };

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const bareTitle = (t) => normalizeTitle(String(t ?? '').replace(/\s*\(\d{4}\)$/, ''));

function toMedium(medium) {
  if (typeof medium !== 'string') return null;
  return MEDIUM_MAP[medium.trim().toLowerCase()] ?? null;
}

function toYear(year) {
  if (year == null || year === '') return null;
  const n = Number(year);
  return Number.isInteger(n) && n >= 1888 && n <= 2100 ? n : null;
}

function resolveConfig(options) {
  if (options.config) return options.config;
  const env = options.env ?? process.env;
  const tmdbApiKey = env.TMDB_API_KEY || null;
  const rawgApiKey = env.RAWG_API_KEY || null;
  return {
    tmdbApiKey,
    rawgApiKey,
    offlineMode: env.OFFLINE_MODE === 'true',
  };
}

function pickBestCandidate(results, title, year) {
  if (!Array.isArray(results) || !results.length) return null;
  const target = bareTitle(title);
  if (!target) return null;
  const exact = results.filter((r) => bareTitle(r.title) === target);
  if (exact.length) {
    if (year != null) {
      const byYear = exact.find((r) => r.year != null && Math.abs(r.year - year) <= 1);
      if (byYear) return byYear;
    }
    return exact[0];
  }
  if (year != null) {
    return results.find((r) => r.year != null && Math.abs(r.year - year) <= 1 && bareTitle(r.title).includes(target)) ?? null;
  }
  return null;
}

async function findLocal(title, type, year) {
  const rx = new RegExp(`^${escapeRegex(title)}$`, 'i');
  const hits = await MediaItem.find({ type, $or: [{ title: rx }, { originalTitle: rx }] });
  if (!hits.length) return null;
  if (year != null) {
    const near = hits.find((h) => h.year != null && Math.abs(h.year - year) <= 1);
    if (near) return near;
  }
  return hits[0];
}

async function searchCached(type, title, config, fetchFn) {
  const key = `hydrate:search:${type}:${title.toLowerCase()}`;
  const hit = await ApiCache.lookup(key, CACHE_MS);
  if (hit) return hit.payload;
  const payload = await searchUpstream(type, title, 1, config, fetchFn);
  await ApiCache.updateOne({ key }, { $set: { payload, createdAt: new Date() } }, { upsert: true });
  return payload;
}

/**
 * Resolves a title to a local MediaItem, optionally hydrating from TMDB/RAWG on miss.
 * Never throws; returns null when offline, unconfigured, in test mode, or unmatched.
 * @param {{ title?: string, medium?: string, year?: number|null }} query
 * @param {{ config?: { tmdbApiKey?: string|null, rawgApiKey?: string|null, offlineMode?: boolean }, env?: Record<string, string|undefined>, fetchFn?: typeof fetch, allowInTest?: boolean }} [options]
 */
export async function hydrateByTitle(query, options = {}) {
  try {
    const title = typeof query?.title === 'string' ? query.title.trim().slice(0, 200) : '';
    const type = toMedium(query?.medium);
    const year = toYear(query?.year);
    if (!title || !type) return null;

    const existing = await findLocal(title, type, year);
    if (existing) return existing;

    const env = options.env ?? process.env;
    if (env.NODE_ENV === 'test' && !options.allowInTest) return null;

    const config = resolveConfig(options);
    if (config.offlineMode) return null;
    if (type === 'GAME' && !config.rawgApiKey) return null;
    if ((type === 'MOVIE' || type === 'TV') && !config.tmdbApiKey) return null;

    const fetchFn = options.fetchFn ?? globalThis.fetch;
    const { results } = await searchCached(type, title, config, fetchFn);
    const hit = pickBestCandidate(results, title, year);
    if (!hit) return null;

    const byKey = await MediaItem.findOne({ mediaKey: hit.mediaKey });
    if (byKey) return byKey;

    const detail = await fetchDetail(hit.mediaKey, config, fetchFn);
    return await upsertMedia(detail);
  } catch {
    return null;
  }
}
