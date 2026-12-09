import { Router } from 'express';
import { validateList } from '../../shared/validation.js';
import { ApiError, forbidden, notFound, unwrap } from '../lib/errors.js';
import { objectId, paging, paginated } from '../lib/http.js';
import { toListDto } from '../lib/dto.js';
import { CustomList } from '../models/index.js';
import { resolveMedia } from '../services/mediaResolver.js';
import { requireAuth } from '../middleware/errorHandler.js';

export const populateList = (query) => query.populate('userId', 'username').populate('items.mediaId', 'mediaKey type title year posterUrl genres');

/** Turns validated { mediaKey, note } items into stored { mediaId, note }, caching unknown media on the way. */
async function resolveItems(items, config) {
  const out = [];
  for (const [i, item] of items.entries()) {
    try {
      const { media } = await resolveMedia(item.mediaKey, config);
      out.push({ mediaId: media._id, note: item.note });
    } catch (err) {
      if (err.status !== 404) throw err;
      throw new ApiError(422, 'VALIDATION_ERROR', 'Some fields are invalid', { fields: { [`items.${i}.mediaKey`]: 'Unknown media' } });
    }
  }
  return out;
}

/** Private lists are invisible (404) to everyone but the owner; public ones are read-only (403) to others. */
async function listFor(req, { mustOwn }) {
  const list = await populateList(CustomList.findById(objectId(req.params.id, 'List')));
  const isOwner = list && String(list.userId._id) === req.session.userId;
  if (!list || (!list.isPublic && !isOwner)) throw notFound('List');
  if (mustOwn && !isOwner) throw forbidden();
  return list;
}

export function listsRouter() {
  const router = Router();

  router.get('/', async (req, res) => {
    const pageInfo = paging(req.query);
    const [lists, total] = await Promise.all([
      populateList(CustomList.find({ isPublic: true }).sort({ updatedAt: -1 }).skip(pageInfo.skip).limit(pageInfo.pageSize)).lean(),
      CustomList.countDocuments({ isPublic: true }),
    ]);
    res.json(paginated(lists.map((l) => toListDto(l)), pageInfo, total));
  });

  router.get('/:id', async (req, res) => {
    res.json(toListDto(await listFor(req, { mustOwn: false }), { detail: true }));
  });

  router.post('/', requireAuth, async (req, res) => {
    const input = unwrap(validateList(req.body));
    const list = await CustomList.create({ ...input, userId: req.session.userId, items: await resolveItems(input.items, req.app.locals.config) });
    res.status(201).json(toListDto(await populateList(CustomList.findById(list._id)).lean(), { detail: true }));
  });

  router.patch('/:id', requireAuth, async (req, res) => {
    const list = await listFor(req, { mustOwn: true });
    const input = unwrap(validateList(req.body, { partial: true }));
    if (input.items) input.items = await resolveItems(input.items, req.app.locals.config);
    list.set(input);
    await list.save();
    res.json(toListDto(await populateList(CustomList.findById(list._id)).lean(), { detail: true }));
  });

  router.delete('/:id', requireAuth, async (req, res) => {
    const list = await listFor(req, { mustOwn: true });
    await list.deleteOne();
    res.status(204).end();
  });

  return router;
}
