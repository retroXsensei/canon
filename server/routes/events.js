// Live activity stream (SPEC §7.14): native SSE over Express, no dependency.
import { Router } from 'express';
import { ApiError } from '../lib/errors.js';
import { intParam } from '../lib/http.js';
import { toActivity } from '../lib/dto.js';
import { LogEntry } from '../models/index.js';
import { addClient, getClientCount, MAX_CLIENTS, removeClient, sendTo } from '../services/eventBus.js';

export function eventsRouter() {
  const router = Router();

  router.get('/stream', (req, res, next) => {
    if (getClientCount() >= MAX_CLIENTS) return next(new ApiError(503, 'STREAM_LIMIT', 'Too many live connections. Try again shortly.'));
    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    addClient(res);
    req.on('close', () => removeClient(res));
    // retry: how long the browser waits before reconnecting after a dropped connection.
    res.write('retry: 5000\n\n');
    sendTo(res, 'connected', { clients: getClientCount() });
  });

  // Seeds Home's live strip so it never opens empty; same public shape as log:saved.
  router.get('/recent', async (req, res) => {
    const limit = intParam(req.query.limit, 5, 1, 10, 'limit');
    const logs = await LogEntry.find({}, 'userId mediaId status rating updatedAt')
      .sort({ updatedAt: -1, _id: -1 })
      .limit(limit)
      .populate('userId', 'username displayName')
      .populate('mediaId', 'mediaKey title type posterUrl')
      .lean();
    res.json({ data: logs.filter((l) => l.userId && l.mediaId).map((l) => toActivity(l, l.userId, l.mediaId)) });
  });

  return router;
}
