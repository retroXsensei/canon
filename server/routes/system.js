// Live system status (SPEC §7.14): fast, bounded, read-only probes. Never errors and never exposes config secrets.
import { Router } from 'express';
import mongoose from 'mongoose';
import { ApiCache, FranchiseHub, getCacheStats, LogEntry, MediaItem, User } from '../models/index.js';
import { checkOllamaHealth } from '../services/ollamaClient.js';
import { getClientCount } from '../services/eventBus.js';
import { pingStackbreaker } from './stackbreaker.js';

const COUNT_MS = 1500;

/** Collection counts, or null when MongoDB is not connected (mongoose would otherwise buffer the queries for 10 s). */
async function dbCounts() {
  if (mongoose.connection.readyState !== 1) return null;
  const count = (Model, filter) => Model.countDocuments(filter).maxTimeMS(COUNT_MS);
  const total = (Model) => Model.estimatedDocumentCount().maxTimeMS(COUNT_MS);
  const [mediaTotal, movies, tv, games, playableArcade, logs, franchises, users, cacheEntries] = await Promise.all([
    total(MediaItem),
    count(MediaItem, { type: 'MOVIE' }),
    count(MediaItem, { type: 'TV' }),
    count(MediaItem, { type: 'GAME' }),
    count(MediaItem, { 'playable.slug': { $exists: true } }),
    total(LogEntry),
    total(FranchiseHub),
    total(User),
    total(ApiCache),
  ]);
  return { mediaTotal, movies, tv, games, playableArcade, logs, franchises, users, cacheEntries };
}

export function systemRouter() {
  const router = Router();

  router.get('/status', async (req, res) => {
    const { ollama, stackbreakerPort } = req.app.locals.config;
    const [counts, ai, online] = await Promise.all([
      dbCounts().catch(() => null),
      checkOllamaHealth(ollama),
      pingStackbreaker(stackbreakerPort), // a bare ping: the status page must never start the C++ process
    ]);
    res.json({
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      database: { connected: counts !== null, counts },
      cache: getCacheStats(),
      ai: { available: ai.available, provider: ai.available ? 'ollama' : 'fallback', model: ai.model },
      stackbreaker: { online },
      realtime: { sseClients: getClientCount() },
    });
  });

  return router;
}
