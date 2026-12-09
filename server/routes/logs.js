import { Router } from 'express';
import { isMediaKey, validateLogInput } from '../../shared/validation.js';
import { unwrap } from '../lib/errors.js';
import { toLogDto } from '../lib/dto.js';
import { LogEntry, MediaItem, LOG_MODELS } from '../models/index.js';
import { resolveMedia } from '../services/mediaResolver.js';
import { requireAuth } from '../middleware/errorHandler.js';

const toDate = (day) => (day ? new Date(`${day}T00:00:00Z`) : null);

export function logsRouter() {
  const router = Router();
  router.use(requireAuth);

  /** Idempotent upsert: exactly one log per user per media item (unique index on { userId, mediaId }). */
  router.put('/:mediaKey', async (req, res) => {
    const { media } = await resolveMedia(req.params.mediaKey, req.app.locals.config);
    const input = unwrap(validateLogInput(req.body, media));
    const progress = { ...input.progress };
    if ('lastWatchedOn' in progress) progress.lastWatchedOn = toDate(progress.lastWatchedOn);
    const fields = { status: input.status, rating: input.rating, startedOn: toDate(input.startedOn), finishedOn: toDate(input.finishedOn), notes: input.notes, ...progress };

    const upsert = () =>
      LOG_MODELS[media.type].findOneAndUpdate(
        { userId: req.session.userId, mediaId: media._id },
        { $set: fields },
        { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true, includeResultMetadata: true },
      );
    let result;
    try {
      result = await upsert();
    } catch (err) {
      if (err.code !== 11000) throw err;
      result = await upsert(); // lost a concurrent insert race: the document exists now, so this is an update
    }
    res.status(result.lastErrorObject?.updatedExisting ? 200 : 201).json(toLogDto(result.value, media.mediaKey));
  });

  router.delete('/:mediaKey', async (req, res) => {
    const media = isMediaKey(req.params.mediaKey) ? await MediaItem.findOne({ mediaKey: req.params.mediaKey }, '_id').lean() : null;
    if (media) await LogEntry.deleteOne({ userId: req.session.userId, mediaId: media._id });
    res.status(204).end();
  });

  return router;
}
