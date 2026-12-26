import { Router } from 'express';
import { MEDIA_TYPES, STATUSES, validateProfilePatch } from '../../shared/validation.js';
import { ApiError, notFound, unwrap } from '../lib/errors.js';
import { enumParam, paging, paginated } from '../lib/http.js';
import { toLogDto, toMediaSummary, toListDto } from '../lib/dto.js';
import { User, LogEntry, Review, CustomList, MediaItem } from '../models/index.js';
import { userStats, userCounts } from '../services/queries.js';
import { compareTaste } from '../services/compatibility.js';
import { requireAuth } from '../middleware/errorHandler.js';
import { publicUser } from './auth.js';
import { toReviewDtos } from './media.js';
import { populateList } from './lists.js';

async function userOr404(username) {
  const user = await User.findOne({ username: String(username).toLowerCase() });
  if (!user) throw notFound('User');
  return user;
}

const SORTERS = {
  updated: (a, b) => b.updatedAt - a.updatedAt,
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.updatedAt - a.updatedAt,
  title: (a, b) => a.mediaId.title.localeCompare(b.mediaId.title),
};

/** Shape used by compareTaste: string ids so set maths works. */
async function tasteProfile(user) {
  const logs = await LogEntry.find({ userId: user._id }, 'mediaId type rating').lean();
  return { logs: logs.map((l) => ({ mediaId: String(l.mediaId), type: l.type, rating: l.rating ?? null })), favorites: (user.favorites ?? []).map((f) => String(f.mediaId)) };
}

export function usersRouter() {
  const router = Router();

  router.patch('/me', requireAuth, async (req, res) => {
    const input = unwrap(validateProfilePatch(req.body));
    const user = await User.findById(req.session.userId);
    if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Please log in first');
    if (input.favorites) {
      const replaced = [];
      for (const [type, keys] of Object.entries(input.favorites)) {
        const found = new Map((await MediaItem.find({ mediaKey: { $in: keys }, type }, '_id mediaKey').lean()).map((m) => [m.mediaKey, m._id]));
        const missing = keys.find((k) => !found.has(k));
        if (missing) throw new ApiError(422, 'VALIDATION_ERROR', 'Some fields are invalid', { fields: { [`favorites.${type}`]: `Unknown media: ${missing}` } });
        keys.forEach((k, position) => replaced.push({ mediaId: found.get(k), type, position }));
      }
      user.favorites = [...user.favorites.filter((f) => !(f.type in input.favorites)), ...replaced];
      delete input.favorites;
    }
    user.set(input);
    await user.save();
    res.json(await publicUser(user));
  });

  router.get('/directory', async (_req, res) => {
    const [users, counts] = await Promise.all([
      User.find({}, 'username displayName avatarUrl').lean(),
      LogEntry.aggregate([{ $group: { _id: '$userId', count: { $sum: 1 } } }]),
    ]);
    const countById = new Map(counts.map((c) => [String(c._id), c.count]));
    const data = users
      .map((u) => ({
        username: u.username,
        displayName: u.displayName ?? u.username,
        avatarUrl: u.avatarUrl ?? null,
        logCount: countById.get(String(u._id)) ?? 0,
      }))
      .sort((a, b) => b.logCount - a.logCount || a.username.localeCompare(b.username));
    res.json({ data });
  });

  router.get('/:username', async (req, res) => {
    const user = await userOr404(req.params.username);
    res.json({ ...(await publicUser(user)), counts: await userCounts(user._id) });
  });

  router.get('/:username/logs', async (req, res) => {
    const user = await userOr404(req.params.username);
    const type = enumParam(req.query.type, MEDIA_TYPES, undefined, 'type');
    const status = enumParam(req.query.status, STATUSES, undefined, 'status');
    const sort = enumParam(req.query.sort, Object.keys(SORTERS), 'updated', 'sort');
    const pageInfo = paging(req.query);
    // shortcut: filters + sorts in memory (a profile has hundreds of logs); move to an aggregation with $lookup past ~5k logs per user.
    const logs = (await LogEntry.find({ userId: user._id, ...(type && { type }), ...(status && { status }) }).populate('mediaId').lean())
      .filter((l) => l.mediaId)
      .sort(SORTERS[sort]);
    const page = logs.slice(pageInfo.skip, pageInfo.skip + pageInfo.pageSize);
    res.json(paginated(page.map((l) => ({ ...toLogDto(l, l.mediaId.mediaKey), media: toMediaSummary(l.mediaId) })), pageInfo, logs.length));
  });

  router.get('/:username/reviews', async (req, res) => {
    const user = await userOr404(req.params.username);
    const pageInfo = paging(req.query);
    const [reviews, total] = await Promise.all([
      Review.find({ userId: user._id }).sort({ createdAt: -1 }).skip(pageInfo.skip).limit(pageInfo.pageSize).populate('userId', 'username displayName avatarUrl').populate('mediaId').lean(),
      Review.countDocuments({ userId: user._id }),
    ]);
    const dtos = await toReviewDtos(reviews, req.session.userId, (r) => r.mediaId.mediaKey);
    res.json(paginated(dtos.map((d, i) => ({ ...d, media: toMediaSummary(reviews[i].mediaId) })), pageInfo, total));
  });

  router.get('/:username/lists', async (req, res) => {
    const user = await userOr404(req.params.username);
    const pageInfo = paging(req.query);
    const filter = { userId: user._id, ...(String(user._id) !== req.session.userId && { isPublic: true }) };
    const [lists, total] = await Promise.all([
      populateList(CustomList.find(filter).sort({ updatedAt: -1 }).skip(pageInfo.skip).limit(pageInfo.pageSize)).lean(),
      CustomList.countDocuments(filter),
    ]);
    res.json(paginated(lists.map((l) => toListDto(l)), pageInfo, total));
  });

  router.get('/:username/stats', async (req, res) => {
    const user = await userOr404(req.params.username);
    res.json(await userStats(user._id));
  });

  router.get('/:username/compare', requireAuth, async (req, res) => {
    const target = await userOr404(req.params.username);
    if (String(target._id) === req.session.userId) throw new ApiError(422, 'VALIDATION_ERROR', 'You cannot compare taste with yourself');
    const viewer = await User.findById(req.session.userId).lean();
    const result = compareTaste(await tasteProfile(viewer), await tasteProfile(target));
    const ids = [...result.sharedFavorites, ...result.disagreements].map((x) => x.mediaId);
    const media = new Map((await MediaItem.find({ _id: { $in: ids } }).lean()).map((m) => [String(m._id), toMediaSummary(m)]));
    const withMedia = ({ mediaId, ...rest }) => ({ media: media.get(mediaId), ...rest });
    res.json({
      with: { username: target.username, displayName: target.displayName ?? target.username },
      ...result,
      sharedFavorites: result.sharedFavorites.filter((f) => media.has(f.mediaId)).map(withMedia),
      disagreements: result.disagreements.filter((d) => media.has(d.mediaId)).map(withMedia),
    });
  });

  return router;
}
