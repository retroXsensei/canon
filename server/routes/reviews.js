import { Router } from 'express';
import { validateReview } from '../../shared/validation.js';
import { forbidden, notFound, unwrap } from '../lib/errors.js';
import { objectId } from '../lib/http.js';
import { LogEntry, Review } from '../models/index.js';
import { publish } from '../services/eventBus.js';
import { requireAuth } from '../middleware/errorHandler.js';
import { toReviewDtos } from './media.js';

/** Loads a review the current user owns: 404 if missing, 403 if someone else's. */
async function ownedReview(req) {
  const review = await Review.findById(objectId(req.params.id, 'Review'));
  if (!review) throw notFound('Review');
  if (String(review.userId) !== req.session.userId) throw forbidden();
  return review;
}

/** Live like count (SPEC §7.14), keyed by the review and by its author's log of the same item. */
async function publishLike(reviewId) {
  const review = await Review.findById(reviewId, 'userId mediaId likeCount').lean();
  if (!review) return;
  const log = await LogEntry.findOne({ userId: review.userId, mediaId: review.mediaId }, '_id').lean();
  publish('log:liked', { logId: log ? String(log._id) : null, reviewId: String(review._id), likesCount: review.likeCount });
}

export function reviewsRouter() {
  const router = Router();
  router.use(requireAuth);

  router.patch('/:id', async (req, res) => {
    const review = await ownedReview(req);
    review.set(unwrap(validateReview(req.body, { partial: true })));
    await review.save();
    const populated = await Review.findById(review._id).populate('userId', 'username displayName avatarUrl').populate('mediaId', 'mediaKey').lean();
    const [dto] = await toReviewDtos([populated], req.session.userId, (r) => r.mediaId.mediaKey);
    res.json(dto);
  });

  router.delete('/:id', async (req, res) => {
    const review = await ownedReview(req);
    await review.deleteOne();
    res.status(204).end();
  });

  router.put('/:id/like', async (req, res) => {
    const id = objectId(req.params.id, 'Review');
    if (await Review.addLike(id, req.session.userId)) await publishLike(id);
    else {
      const review = await Review.findById(id, 'userId').lean();
      if (!review) throw notFound('Review');
      if (String(review.userId) === req.session.userId) throw forbidden();
    }
    res.status(204).end();
  });

  router.delete('/:id/like', async (req, res) => {
    const id = objectId(req.params.id, 'Review');
    if (await Review.removeLike(id, req.session.userId)) await publishLike(id);
    else if (!(await Review.exists({ _id: id }))) throw notFound('Review');
    res.status(204).end();
  });

  return router;
}
