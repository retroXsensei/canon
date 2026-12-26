// All 8 Canon collections (docs/SCHEMA.md). One file: each schema is short, and the shared validators live here once.
import mongoose from 'mongoose';
import { MAX_RELEASE_YEAR, MEDIA_TYPES, STATUSES } from '../../shared/validation.js';

const { Schema, model } = mongoose;
const { ObjectId } = Schema.Types;
const opts = { timestamps: true, strict: 'throw' };

const maxItems = (n) => ({ validator: (arr) => arr.length <= n, message: `At most ${n} items` });
const httpsOrNull = { validator: (v) => v == null || /^https:\/\/[^\s"'<>]+$/.test(v), message: '{PATH} must be an https:// URL' };
const uniqueBy = (field) => ({ validator: (arr) => new Set(arr.map((i) => String(i[field]))).size === arr.length, message: 'Duplicate items' });
const nullableString = (max) => ({ type: String, default: null, maxlength: max, trim: true });

// ── users ──────────────────────────────────────────────────────────────────
const userSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, immutable: true, match: /^[a-z0-9_]{3,20}$/ },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    displayName: { type: String, trim: true, minlength: 1, maxlength: 40 },
    bio: nullableString(280),
    avatarUrl: { type: String, default: null, maxlength: 500, validate: httpsOrNull },
    favorites: {
      type: [{ _id: false, mediaId: { type: ObjectId, ref: 'MediaItem', required: true }, type: { type: String, enum: MEDIA_TYPES, required: true }, position: { type: Number, min: 0, max: 3 } }],
      validate: [maxItems(12), { validator: (arr) => MEDIA_TYPES.every((t) => arr.filter((f) => f.type === t).length <= 4), message: 'At most 4 favorites per type' }],
    },
  },
  opts,
);
export const User = model('User', userSchema);

// ── mediaitems (discriminated by type) ──────────────────────────────────────
const ARCADE_COVER = /^\/assets\/arcade\/[a-z0-9-]+\.(webp|png|jpg)$/;
const posterUrl = { validator: (v) => httpsOrNull.validator(v) || ARCADE_COVER.test(v), message: '{PATH} must be an https:// URL or an /assets/arcade/ cover' };
// Canon Arcade: a vendored open-source game served from client/public/arcade/<slug>/ (SPEC §5).
const playableSchema = new Schema(
  {
    slug: { type: String, required: true, match: /^[a-z0-9-]{2,40}$/ },
    entryUrl: { type: String, required: true, validate: { validator: function (v) { return v === `/arcade/${this.slug}/index.html`; }, message: 'entryUrl must be /arcade/<slug>/index.html' } },
    controls: { type: [{ type: String, trim: true, maxlength: 80 }], validate: { validator: (arr) => arr.length >= 1 && arr.length <= 8, message: '1–8 control hints' } },
    license: { type: String, required: true, trim: true, maxlength: 40 },
    author: { type: String, required: true, trim: true, maxlength: 120 },
    repoUrl: { type: String, required: true, validate: httpsOrNull },
    badge: { type: String, default: null, trim: true, maxlength: 40 }, // set = featured first on /arcade
    byoRom: { type: Boolean, default: false }, // emulator slot that waits for a local ROM/disc (server/arcade-roms/)
    // Only for games with their own local backend: Canon's health route for this slug, never an arbitrary URL.
    healthUrl: { type: String, default: null, validate: { validator: function (v) { return v === null || v === `/api/arcade/${this.slug}/health`; }, message: 'healthUrl must be /api/arcade/<slug>/health' } },
  },
  { _id: false, strict: 'throw' },
);
const mediaSchema = new Schema(
  {
    mediaKey: { type: String, required: true, unique: true, match: /^(game|movie|tv)-[1-9]\d{0,9}$/ },
    source: { type: String, enum: ['RAWG', 'TMDB', 'CANON'], required: true },
    externalId: { type: Number, required: true },
    title: { type: String, required: true, maxlength: 300 },
    originalTitle: nullableString(300),
    releaseDate: { type: Date, default: null },
    year: { type: Number, default: null, min: 1888, max: MAX_RELEASE_YEAR },
    upcoming: { type: Boolean, default: false },
    releaseWindow: nullableString(40),
    overview: { type: String, default: '', maxlength: 2000 },
    posterUrl: { type: String, default: null, validate: posterUrl },
    backdropUrl: { type: String, default: null, validate: posterUrl },
    genres: { type: [String], validate: maxItems(10) },
    syncedAt: { type: Date, default: Date.now },
    playable: { type: playableSchema, default: undefined },
  },
  { ...opts, discriminatorKey: 'type' },
);
mediaSchema.index({ type: 1, releaseDate: -1 });
mediaSchema.index({ type: 1, year: -1 });
mediaSchema.index({ type: 1, genres: 1 });
mediaSchema.index({ 'playable.slug': 1 }, { unique: true, partialFilterExpression: { 'playable.slug': { $exists: true } } });
// MongoDB treats a field named `language` as a per-document text-index language override; point it at a field we never write.
mediaSchema.index(
  { title: 'text', originalTitle: 'text', genres: 'text', overview: 'text' },
  { name: 'media_text', weights: { title: 10, originalTitle: 5, genres: 2, overview: 1 }, default_language: 'english', language_override: 'textIndexLanguage' },
);
export const MediaItem = model('MediaItem', mediaSchema);
export const Game = MediaItem.discriminator(
  'Game',
  new Schema({ platforms: { type: [String], validate: maxItems(30) }, developers: { type: [String], validate: maxItems(10) }, avgPlaytimeHours: { type: Number, default: null, min: 0 } }),
  { value: 'GAME' },
);
export const Movie = MediaItem.discriminator(
  'Movie',
  new Schema({ runtimeMinutes: { type: Number, default: null, min: 0, max: 1000 }, directors: { type: [String], validate: maxItems(10) }, originalLanguage: nullableString(10) }),
  { value: 'MOVIE' },
);
export const Tv = MediaItem.discriminator(
  'Tv',
  new Schema({
    seasonCount: { type: Number, default: 0, min: 0 },
    episodeCount: { type: Number, default: 0, min: 0 },
    seasons: {
      type: [{ _id: false, number: { type: Number, required: true, min: 1 }, episodeCount: { type: Number, required: true, min: 0 }, airDate: { type: Date, default: null } }],
      validate: maxItems(100),
    },
    originalLanguage: nullableString(10),
  }),
  { value: 'TV' },
);
export const MEDIA_MODELS = { GAME: Game, MOVIE: Movie, TV: Tv };

// ── logentries (discriminated by type) ──────────────────────────────────────
const logSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    mediaId: { type: ObjectId, ref: 'MediaItem', required: true },
    status: { type: String, enum: STATUSES, required: true },
    rating: { type: Number, default: null, min: 1, max: 10, validate: { validator: (v) => v == null || Number.isInteger(v), message: 'Rating must be a whole number' } },
    startedOn: { type: Date, default: null },
    finishedOn: { type: Date, default: null },
    notes: nullableString(500),
  },
  { ...opts, discriminatorKey: 'type' },
);
logSchema.index({ userId: 1, mediaId: 1 }, { unique: true });
logSchema.index({ userId: 1, type: 1, status: 1, updatedAt: -1 });
logSchema.index({ mediaId: 1, rating: 1 });
logSchema.index({ updatedAt: -1 });
export const LogEntry = model('LogEntry', logSchema);
export const LOG_MODELS = {
  GAME: LogEntry.discriminator('GameLog', new Schema({ platform: nullableString(60), hoursPlayed: { type: Number, default: 0, min: 0, max: 10000 } }), { value: 'GAME' }),
  MOVIE: LogEntry.discriminator('MovieLog', new Schema({ rewatchCount: { type: Number, default: 0, min: 0, max: 999 }, lastWatchedOn: { type: Date, default: null } }), { value: 'MOVIE' }),
  TV: LogEntry.discriminator(
    'TvLog',
    new Schema({ currentSeason: { type: Number, default: 1, min: 1 }, currentEpisode: { type: Number, default: 0, min: 0 }, episodesWatched: { type: Number, default: 0, min: 0 } }),
    { value: 'TV' },
  ),
};

// ── reviews ─────────────────────────────────────────────────────────────────
const reviewSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    mediaId: { type: ObjectId, ref: 'MediaItem', required: true },
    body: { type: String, required: true, trim: true, minlength: 3, maxlength: 5000 },
    containsSpoilers: { type: Boolean, default: false },
    likedBy: { type: [{ type: ObjectId, ref: 'User' }], default: [] },
    likeCount: { type: Number, default: 0, min: 0 },
  },
  opts,
);
reviewSchema.index({ mediaId: 1, userId: 1 }, { unique: true });
reviewSchema.index({ mediaId: 1, likeCount: -1 });
reviewSchema.index({ mediaId: 1, createdAt: -1 });
reviewSchema.index({ userId: 1, createdAt: -1 });
reviewSchema.index({ createdAt: -1 });
/** One atomic update: the filter makes repeats and self-likes no-ops. Resolves true if a like was added. */
reviewSchema.statics.addLike = async function (reviewId, userId) {
  const r = await this.updateOne({ _id: reviewId, likedBy: { $ne: userId }, userId: { $ne: userId } }, { $push: { likedBy: userId }, $inc: { likeCount: 1 } });
  return r.modifiedCount === 1;
};
reviewSchema.statics.removeLike = async function (reviewId, userId) {
  const r = await this.updateOne({ _id: reviewId, likedBy: userId }, { $pull: { likedBy: userId }, $inc: { likeCount: -1 } });
  return r.modifiedCount === 1;
};
export const Review = model('Review', reviewSchema);

// ── customlists ─────────────────────────────────────────────────────────────
const listSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    description: { type: String, default: '', trim: true, maxlength: 500 },
    isPublic: { type: Boolean, default: true },
    items: {
      type: [{ _id: false, mediaId: { type: ObjectId, ref: 'MediaItem', required: true }, note: { type: String, default: '', trim: true, maxlength: 200 } }],
      validate: [maxItems(100), uniqueBy('mediaId')],
    },
  },
  opts,
);
listSchema.index({ userId: 1, updatedAt: -1 });
listSchema.index({ isPublic: 1, updatedAt: -1 });
export const CustomList = model('CustomList', listSchema);

// ── franchisehubs ───────────────────────────────────────────────────────────
const hubSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, match: /^[a-z0-9-]{2,60}$/ },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, default: '', maxlength: 1000 },
    heroImageUrl: { type: String, default: null, validate: httpsOrNull },
    items: {
      type: [{ _id: false, mediaId: { type: ObjectId, ref: 'MediaItem', required: true }, order: { type: Number, required: true } }],
      validate: [{ validator: (arr) => arr.length >= 2 && arr.length <= 60, message: 'A hub needs 2–60 items' }, uniqueBy('mediaId')],
    },
  },
  opts,
);
hubSchema.index({ 'items.mediaId': 1 });
hubSchema.index({ name: 'text', description: 'text' }, { name: 'franchise_text', weights: { name: 10, description: 1 }, language_override: 'textIndexLanguage' });
export const FranchiseHub = model('FranchiseHub', hubSchema);

// ── scrapedsignals ──────────────────────────────────────────────────────────
const signalSchema = new Schema(
  {
    mediaId: { type: ObjectId, ref: 'MediaItem', required: true },
    source: { type: String, enum: ['IGN', 'EUROGAMER', 'GAMESRADAR', 'WIKIPEDIA'], required: true },
    kind: { type: String, enum: ['CRITIC', 'COMMUNITY'], default: 'CRITIC' },
    url: { type: String, required: true, unique: true, validate: httpsOrNull },
    headline: { type: String, required: true, maxlength: 200 },
    snippet: { type: String, required: true, minlength: 1, maxlength: 300 },
    score: { type: new Schema({ value: Number, best: Number, label: { type: String, maxlength: 30 } }, { _id: false }), default: null },
    author: nullableString(80),
    publishedAt: { type: Date, default: null },
    matchMethod: { type: String, enum: ['EXACT', 'TEXT', 'CURATED'], required: true },
    status: { type: String, enum: ['FRESH', 'FALLBACK'], required: true },
    fetchedAt: { type: Date, default: Date.now },
  },
  { strict: 'throw' },
);
signalSchema.index({ mediaId: 1, publishedAt: -1 });
signalSchema.index({ source: 1, fetchedAt: -1 });
export const ScrapedSignal = model('ScrapedSignal', signalSchema);

// ── apicaches (TTL) ─────────────────────────────────────────────────────────
const cacheSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, maxlength: 300 },
    payload: { type: Schema.Types.Mixed, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { strict: 'throw' },
);
cacheSchema.index({ createdAt: 1 }, { expireAfterSeconds: 86400 }); // 24 h: protects TMDB/RAWG free-tier quotas
// In-process telemetry for /api/system/status (SPEC §7.14): reset on restart, never stored.
const cacheStats = { hits: 0, misses: 0 };
/** The fresh entry for `key` (younger than maxAgeMs), or null. Every caller goes through here so hits and misses are counted. */
cacheSchema.statics.lookup = async function (key, maxAgeMs) {
  const hit = await this.findOne({ key, createdAt: { $gt: new Date(Date.now() - maxAgeMs) } }).lean();
  cacheStats[hit ? 'hits' : 'misses'] += 1;
  return hit;
};
export const ApiCache = model('ApiCache', cacheSchema);
export function getCacheStats() {
  const total = cacheStats.hits + cacheStats.misses;
  return { hits: cacheStats.hits, misses: cacheStats.misses, hitRate: total ? Math.round((cacheStats.hits / total) * 1000) / 1000 : null };
}
