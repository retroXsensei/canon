import { Router } from 'express';
import { MEDIA_TYPES, validateReview } from '../../shared/validation.js';
import { ApiError, badRequest, notFound, unwrap } from '../lib/errors.js';
import { enumParam, intParam, paging, paginated } from '../lib/http.js';
import { toMediaDetail, toMediaSummary, toLogDto, toReviewDto, toSignalDto, toPlayableGame } from '../lib/dto.js';
import { MediaItem, FranchiseHub, LogEntry, Review, ScrapedSignal } from '../models/index.js';
import { resolveMedia, cachedExternalSearch } from '../services/mediaResolver.js';
import { communityStats } from '../services/queries.js';
import { requireAuth } from '../middleware/errorHandler.js';
import { franchiseSummaries } from './franchises.js';

/** Most-recent-first, deduped, capped list stored in the session (SPEC §6 session variables). */
function remember(session, key, value) {
  session[key] = [value, ...(session[key] ?? []).filter((v) => v.toLowerCase() !== value.toLowerCase())].slice(0, 5);
}

const idOf = (x) => String(x?._id ?? x);

/**
 * Review DTOs with each author's rating taken from their log of the same item.
 * @param reviews reviews with `userId` populated
 * @param {(r: object) => string} mediaKeyOf
 */
export async function toReviewDtos(reviews, viewerId, mediaKeyOf) {
  if (!reviews.length) return [];
  const logs = await LogEntry.find({ $or: reviews.map((r) => ({ userId: idOf(r.userId), mediaId: idOf(r.mediaId) })) }, 'userId mediaId rating').lean();
  const ratings = new Map(logs.map((l) => [`${l.userId}|${l.mediaId}`, l.rating]));
  return reviews.map((r) => toReviewDto(r, { author: r.userId, mediaKey: mediaKeyOf(r), viewerId, authorRating: ratings.get(`${idOf(r.userId)}|${idOf(r.mediaId)}`) }));
}

async function cachedMediaOr404(mediaKey) {
  const media = await MediaItem.findOne({ mediaKey }).lean();
  if (!media) throw notFound('Media');
  return media;
}

export function mediaRouter({ searchLimiter }) {
  const router = Router();

  router.get('/search', searchLimiter, async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 100) throw badRequest('q must be 2–100 characters');
    const type = enumParam(req.query.type, ['ALL', ...MEDIA_TYPES], 'ALL', 'type');
    const source = enumParam(req.query.source, ['auto', 'local', 'external'], 'auto', 'source');
    const types = type === 'ALL' ? MEDIA_TYPES : [type];
    const { config } = req.app.locals;
    remember(req.session, 'recentSearches', q);

    if (source === 'external') {
      const page = intParam(req.query.page, 1, 1, 5, 'page');
      if (config.offlineMode) throw new ApiError(503, 'UPSTREAM_UNAVAILABLE', 'External search is unavailable offline');
      const ext = await cachedExternalSearch(types, q, page, config);
      return res.json({
        data: { media: ext.results, franchises: [] },
        pagination: paginated([], { page, pageSize: 20 }, ext.total).pagination,
        meta: { source: 'external', externalCount: ext.results.length, externalSkipped: false },
      });
    }

    const pageInfo = paging(req.query);
    const filter = { $text: { $search: q }, ...(type !== 'ALL' && { type }) };
    const score = { score: { $meta: 'textScore' } };
    const [docs, totalItems] = await Promise.all([
      MediaItem.find(filter, score).sort(score).skip(pageInfo.skip).limit(pageInfo.pageSize).lean(),
      MediaItem.countDocuments(filter),
    ]);
    let media = docs.map(toMediaSummary);
    let franchises = [];
    if (pageInfo.page === 1) {
      const hubs = await FranchiseHub.find({ $text: { $search: q } }, score).sort(score).limit(5).populate('items.mediaId', 'type upcoming year releaseDate').lean();
      franchises = await franchiseSummaries(hubs, req.session.userId);
    }

    const meta = { source: 'local', externalCount: 0, externalSkipped: false };
    if (source === 'auto' && pageInfo.page === 1 && totalItems < 5) {
      if (config.offlineMode) meta.externalSkipped = true;
      else {
        try {
          const ext = await cachedExternalSearch(types, q, 1, config);
          const seen = new Set(media.map((m) => m.mediaKey));
          const extra = ext.results.filter((r) => !seen.has(r.mediaKey)).slice(0, 20);
          media = [...media, ...extra];
          meta.externalCount = extra.length;
          if (extra.length) meta.source = 'local+external';
        } catch {
          meta.externalSkipped = true; // local results are still useful when TMDB/RAWG are down
        }
      }
    }
    res.json({ data: { media, franchises }, pagination: paginated([], pageInfo, totalItems).pagination, meta });
  });

  // Before /:mediaKey. "playable" can never be a mediaKey, but route order keeps that obvious.
  router.get('/playable', async (_req, res) => {
    const games = await MediaItem.find({ 'playable.slug': { $exists: true } }).sort({ title: 1 }).lean();
    games.sort((a, b) => Boolean(b.playable.badge) - Boolean(a.playable.badge)); // stable: featured first, title order kept
    res.json({ data: games.map(toPlayableGame) });
  });

  router.get('/playable/:slug', async (req, res) => {
    const { slug } = req.params;
    const game = /^[a-z0-9-]{2,40}$/.test(slug) ? await MediaItem.findOne({ 'playable.slug': slug }).lean() : null;
    if (!game) throw notFound('Game');
    res.json(toPlayableGame(game));
  });

  router.get('/:mediaKey', async (req, res) => {
    const { media, isStale } = await resolveMedia(req.params.mediaKey, req.app.locals.config);
    remember(req.session, 'lastViewed', media.mediaKey);
    const userId = req.session.userId;
    const [community, hubs, viewerLog] = await Promise.all([
      communityStats(media._id),
      FranchiseHub.find({ 'items.mediaId': media._id }, 'slug name').lean(),
      userId ? LogEntry.findOne({ userId, mediaId: media._id }).lean() : null,
    ]);
    res.json(
      toMediaDetail(media, {
        isStale,
        community,
        franchises: hubs.map((h) => ({ slug: h.slug, name: h.name })),
        viewerLog: viewerLog ? toLogDto(viewerLog, media.mediaKey) : null,
      }),
    );
  });

  router.get('/:mediaKey/reviews', async (req, res) => {
    const media = await cachedMediaOr404(req.params.mediaKey);
    const sort = enumParam(req.query.sort, ['popular', 'recent'], 'popular', 'sort');
    const pageInfo = paging(req.query);
    const order = sort === 'popular' ? { likeCount: -1, createdAt: -1 } : { createdAt: -1 };
    const [reviews, total] = await Promise.all([
      Review.find({ mediaId: media._id }).sort(order).skip(pageInfo.skip).limit(pageInfo.pageSize).populate('userId', 'username displayName avatarUrl').lean(),
      Review.countDocuments({ mediaId: media._id }),
    ]);
    res.json(paginated(await toReviewDtos(reviews, req.session.userId, () => media.mediaKey), pageInfo, total));
  });

  router.post('/:mediaKey/reviews', requireAuth, async (req, res) => {
    const input = unwrap(validateReview(req.body));
    const { media } = await resolveMedia(req.params.mediaKey, req.app.locals.config);
    const userId = req.session.userId;
    try {
      await Review.create({ userId, mediaId: media._id, ...input });
    } catch (err) {
      if (err.code !== 11000) throw err;
      const existing = await Review.findOne({ userId, mediaId: media._id }, '_id').lean();
      throw new ApiError(409, 'CONFLICT', 'You have already reviewed this', { reviewId: String(existing._id) });
    }
    const review = await Review.findOne({ userId, mediaId: media._id }).populate('userId', 'username displayName avatarUrl').lean();
    const [dto] = await toReviewDtos([review], userId, () => media.mediaKey);
    res.status(201).json(dto);
  });

  router.get('/:mediaKey/signals', async (req, res) => {
    const media = await cachedMediaOr404(req.params.mediaKey);
    const signals = await ScrapedSignal.find({ mediaId: media._id }).sort({ publishedAt: -1, fetchedAt: -1 }).limit(5).lean();
    res.json({ data: signals.map(toSignalDto) });
  });

  return router;
}
