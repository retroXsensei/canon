import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import { ApiError } from './lib/errors.js';
import { errorHandler, requireJson } from './middleware/errorHandler.js';
import { authRouter } from './routes/auth.js';
import { mediaRouter } from './routes/media.js';
import { logsRouter } from './routes/logs.js';
import { reviewsRouter } from './routes/reviews.js';
import { listsRouter } from './routes/lists.js';
import { usersRouter } from './routes/users.js';
import { franchisesRouter } from './routes/franchises.js';
import { leaderboardsRouter } from './routes/leaderboards.js';
import { pingStackbreaker, stackbreakerProxy } from './routes/stackbreaker.js';
import { arcadeRomsRouter } from './routes/arcadeRoms.js';
import { aiRouter } from './routes/ai.js';
import { eventsRouter } from './routes/events.js';
import { galaxyRouter } from './routes/galaxy.js';
import { systemRouter } from './routes/system.js';

const SESSION_TTL_S = 7 * 24 * 3600;
const MINUTE = 60 * 1000;
const ROM_DIR = fileURLToPath(new URL('./arcade-roms/', import.meta.url));

/** The session store must wait for mongoose to connect (asPromise() resolves early if connect() has not been called yet). */
const mongoClient = () =>
  mongoose.connection.readyState === 1
    ? Promise.resolve(mongoose.connection.getClient())
    : new Promise((resolve) => mongoose.connection.once('connected', () => resolve(mongoose.connection.getClient())));

/**
 * Builds the Express app without listening, so tests can drive it with supertest.
 * @param {ReturnType<import('./config.js').loadConfig>} config
 * @param {{ limits?: { auth?: number, search?: number, ai?: number, api?: number }, romDir?: string, stackbreaker?: { ensureRunning: () => Promise<boolean> } | null }} [options]
 *   request caps per window; local ROM folder; the STACKBREAKER backend manager (null: never start it, as in tests)
 */
export function createApp(config, { limits = {}, romDir = ROM_DIR, stackbreaker = null } = {}) {
  const max = { auth: 10, search: 30, ai: 20, api: 300, ...limits };
  const limiter = (windowMs, limit) =>
    rateLimit({
      windowMs,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) => next(new ApiError(429, 'RATE_LIMITED', 'Too many requests. Please wait and try again.')),
    });
  // Secure cookies only in production: the V1 demo runs over plain http on localhost (SPEC §6).
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: config.isProduction, path: '/' };

  const app = express();
  app.locals.config = config;
  // Cross-origin isolation (SharedArrayBuffer) for the threaded PSP core; credentialless keeps TMDB/RAWG posters loading (SPEC §7.12).
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { 'img-src': ["'self'", 'data:', 'https://image.tmdb.org', 'https://media.rawg.io'] } },
      crossOriginOpenerPolicy: { policy: 'same-origin' },
      crossOriginEmbedderPolicy: { policy: 'credentialless' },
      crossOriginResourcePolicy: { policy: 'same-origin' },
    }),
  );
  app.use(cors({ origin: (origin, cb) => cb(null, origin === config.clientUrl), credentials: true }));
  app.use('/api', limiter(15 * MINUTE, max.api));
  // Before requireJson/json/session: raw bodies, no Canon cookies upstream (SPEC §7.11).
  app.use('/stackbreaker-api', stackbreakerProxy(config.stackbreakerPort, { ensureRunning: stackbreaker?.ensureRunning }));
  app.use(requireJson);
  app.use(express.json({ limit: '100kb' }));
  app.use(
    session({
      name: 'canon.sid',
      secret: config.sessionSecret,
      resave: false,
      saveUninitialized: false,
      store: MongoStore.create({ clientPromise: mongoClient(), ttl: SESSION_TTL_S, collectionName: 'sessions' }),
      cookie: { ...cookieOptions, maxAge: SESSION_TTL_S * 1000 },
    }),
  );

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', db: mongoose.connection.readyState === 1 ? 'up' : 'down', offlineMode: config.offlineMode }));
  app.use('/api/events', eventsRouter());
  app.use('/api/system', systemRouter());
  app.use('/api/arcade', arcadeRomsRouter(romDir));
  // Bare check: side-effect free. ?ensure=1 (the /play page) may start the backend first (SPEC §7.11).
  app.get('/api/arcade/stackbreaker/health', async (req, res) => {
    const ok = req.query.ensure === '1' && stackbreaker ? await stackbreaker.ensureRunning() : await pingStackbreaker(config.stackbreakerPort);
    res.json({ ok });
  });
  app.use('/api/auth', authRouter({ authLimiter: limiter(15 * MINUTE, max.auth), cookieOptions }));
  app.use('/api/media', mediaRouter({ searchLimiter: limiter(MINUTE, max.search) }));
  app.use('/api/logs', logsRouter());
  app.use('/api/reviews', reviewsRouter());
  app.use('/api/lists', listsRouter());
  app.use('/api/users', usersRouter());
  app.use('/api/franchises', franchisesRouter());
  app.use('/api/leaderboards', leaderboardsRouter());
  app.use('/api/galaxy', galaxyRouter());
  app.use('/api/ai', aiRouter({ aiLimiter: limiter(MINUTE, max.ai) }));
  app.use('/api', (_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Route not found')));
  app.use(errorHandler);
  return app;
}
