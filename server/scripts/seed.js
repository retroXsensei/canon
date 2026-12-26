// OFFLINE seed (CONSTRAINTS R4): wipes the Canon collections and loads the committed JSON in server/data/,
// plus deterministic demo activity. The network is disabled before anything runs.
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User, MediaItem, MEDIA_MODELS, LogEntry, LOG_MODELS, Review, CustomList, FranchiseHub, ScrapedSignal, ApiCache } from '../models/index.js';
import { isUpcomingMedia } from '../../shared/validation.js';

const DATA = new URL('../data/', import.meta.url);
const readJson = (path) => JSON.parse(readFileSync(new URL(path, DATA), 'utf8'));
const readOptionalJson = (path) => {
  const url = new URL(path, DATA);
  return existsSync(url) ? JSON.parse(readFileSync(url, 'utf8')) : [];
};
const DAY = 24 * 3600 * 1000;
export const DEFAULT_DEMO_PASSWORD = 'canon-demo-2026';

/** Any network call during seeding is a bug: fail loudly (R4.2). */
export function disableNetwork() {
  globalThis.fetch = () => Promise.reject(new Error('Network access is disabled: the seed runs offline'));
}

/** First user is the one you log in as; the second is set up to share plenty of ratings with them. */
const PEOPLE = [
  { username: 'demo', displayName: 'Demo Player', bio: 'Logging everything I play, watch and binge.', bias: 0.3, appetite: 0.7 },
  { username: 'mira', displayName: 'Mira Okafor', bio: 'Story-heavy games and slow-burn TV.', bias: 0.5, appetite: 0.75 },
  { username: 'theo', displayName: 'Theo Lindqvist', bio: 'Harsh but fair. Mostly films.', bias: -1.2, appetite: 0.6 },
  { username: 'june', displayName: 'June Park', bio: 'Survival horror apologist.', bias: 0, appetite: 0.55 },
  { username: 'kai', displayName: 'Kai Mensah', bio: 'Completionist. Will 100% your favourite game.', bias: 0.8, appetite: 0.5 },
  { username: 'ravi', displayName: 'Ravi Sharma', bio: 'Here for the sci-fi.', bias: -0.4, appetite: 0.45 },
];
export const DEMO_USERNAMES = PEOPLE.map((p) => p.username);

/** mulberry32: tiny deterministic PRNG so every seed run produces the same data. */
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clampRating = (x) => Math.min(10, Math.max(1, Math.round(x)));
const day = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Critic consensus from the captured signal (e.g. Metacritic 94/100 → 9.4), else a neutral 7.5. */
function baseQuality(signal) {
  return signal?.score ? (10 * signal.score.value) / signal.score.best : 7.5;
}

/** Type-specific progress that is consistent with the status (same rules as shared/validation.js). */
function progressFor(media, status, rand) {
  if (media.type === 'GAME') {
    const full = media.avgPlaytimeHours || 30;
    const hours = status === 'COMPLETED' ? full * (0.8 + rand() * 0.6) : status === 'PLANNED' ? 0 : full * rand() * 0.6;
    return { hoursPlayed: Math.round(hours * 10) / 10 };
  }
  if (media.type === 'MOVIE') return { rewatchCount: status === 'COMPLETED' && rand() < 0.2 ? 1 : 0 };
  const seasons = media.seasons ?? [];
  if (!seasons.length || status === 'PLANNED') return { currentSeason: 1, currentEpisode: 0, episodesWatched: 0 };
  const total = (upTo) => seasons.filter((s) => s.number < upTo).reduce((n, s) => n + s.episodeCount, 0);
  if (status === 'COMPLETED') {
    const last = seasons[seasons.length - 1];
    return { currentSeason: last.number, currentEpisode: last.episodeCount, episodesWatched: total(last.number) + last.episodeCount };
  }
  const season = seasons[Math.floor(rand() * seasons.length)];
  const episode = Math.max(1, Math.floor(rand() * season.episodeCount));
  return { currentSeason: season.number, currentEpisode: episode, episodesWatched: total(season.number) + episode };
}

function pickStatus(type, rand) {
  const r = rand();
  if (type === 'MOVIE') return r < 0.75 ? 'COMPLETED' : r < 0.9 ? 'PLANNED' : 'DROPPED';
  return r < 0.55 ? 'COMPLETED' : r < 0.75 ? 'IN_PROGRESS' : r < 0.87 ? 'PLANNED' : r < 0.94 ? 'PAUSED' : 'DROPPED';
}

const REVIEW_LINES = {
  high: [
    (t) => `${t} earns every bit of its reputation. The craft is obvious in every scene, and it stayed with me for days afterwards.`,
    (t) => `I went into ${t} with huge expectations and it still cleared them. The ending alone is worth the time.`,
    (t) => `${t} is the rare case where the hype undersells it. Confident, focused and genuinely moving.`,
  ],
  mid: [
    (t) => `${t} has real highs, but the middle stretch drags. Worth it for the strongest moments, even if it never quite comes together.`,
    (t) => `Solid and well made, but ${t} played it safer than I hoped. Good, not great.`,
  ],
  low: [
    (t) => `I wanted to like ${t} far more than I did. Some striking ideas, buried under pacing problems and flat characters.`,
    (t) => `${t} never found its footing for me. A few good moments do not make up for how long it takes to get anywhere.`,
  ],
};

/**
 * Wipes and reloads the database. Deterministic apart from dates, which are relative to `now`.
 * @param {{ password?: string, now?: Date, rounds?: number }} [options]
 * @returns {Promise<Record<string, number>>} document counts
 */
export async function seedDatabase({ password = DEFAULT_DEMO_PASSWORD, now = new Date(), rounds = process.env.NODE_ENV === 'test' ? 4 : 12 } = {}) {
  const media = readJson('seed/media.json');
  const expanded = readOptionalJson('catalog-expanded.json');
  const arcade = readJson('seed/arcade.json');
  const franchises = readJson('seed/franchises.json');
  const signals = readJson('signals.fallback.json');
  const rand = prng(2026);
  const at = (daysAgo) => new Date(now.getTime() - daysAgo * DAY);

  await Promise.all([User, LogEntry, Review, CustomList, FranchiseHub, ScrapedSignal, ApiCache].map((m) => m.deleteMany({})));
  await mongoose.connection.db.collection('sessions').deleteMany({}); // sessions point at users that no longer exist

  // Merge expanded + core + arcade by mediaKey (arcade > core > expanded) and upsert idempotently per discriminator.
  const syncedAt = now;
  const merged = new Map();
  for (const m of expanded) {
    const clean = { ...m };
    delete clean.playable;
    merged.set(clean.mediaKey, clean);
  }
  for (const m of media) merged.set(m.mediaKey, m);
  for (const m of arcade) merged.set(m.mediaKey, m);

  for (const [type, Model] of Object.entries(MEDIA_MODELS)) {
    const ops = [...merged.values()]
      .filter((m) => m.type === type)
      .map((m) => ({
        updateOne: { filter: { mediaKey: m.mediaKey }, update: { $set: { ...m, syncedAt } }, upsert: true },
      }));
    if (ops.length) await Model.bulkWrite(ops, { ordered: false });
  }
  const byKey = new Map((await MediaItem.find().lean()).map((m) => [m.mediaKey, m]));

  // Hubs, with the first backdrop among their items as hero image.
  await FranchiseHub.insertMany(
    franchises.map((h) => {
      const valid = h.items.filter((i) => byKey.has(i.mediaKey));
      const items = valid.map((i) => ({ mediaId: byKey.get(i.mediaKey)._id, order: i.order }));
      const hero = valid.map((i) => byKey.get(i.mediaKey).backdropUrl).find(Boolean) ?? null;
      return { slug: h.slug, name: h.name, description: h.description, heroImageUrl: hero, items };
    }),
  );

  await ScrapedSignal.insertMany(
    signals.map((s) => ({
      mediaId: byKey.get(s.mediaKey)._id,
      source: s.source,
      kind: s.kind,
      url: s.url,
      headline: s.headline,
      snippet: s.snippet,
      score: s.score,
      author: s.author,
      publishedAt: s.publishedAt,
      matchMethod: 'CURATED',
      status: 'FALLBACK',
      fetchedAt: now,
    })),
  );

  const passwordHash = await bcrypt.hash(password, rounds);
  const users = await User.insertMany(
    PEOPLE.map((p, i) => ({ username: p.username, email: `${p.username}@example.com`, displayName: p.displayName, bio: p.bio, passwordHash, createdAt: at(400 - i * 30) })),
  );

  // Logs: the demo user follows every hub part-way (so each completion bar is partial); everyone else logs at random.
  const quality = new Map(signals.map((s) => [s.mediaKey, baseQuality(s)]));
  const coreSet = new Set(media.map((m) => m.mediaKey));
  const coreHubSlugs = new Set(['the-last-of-us', 'the-witcher', 'resident-evil', 'cyberpunk']);
  const hubPlan = new Map();
  for (const h of franchises) {
    if (!coreHubSlugs.has(h.slug)) continue;
    const coreHub = h.items.filter((i) => coreSet.has(i.mediaKey));
    const maxDone = Math.min(coreHub.length, h.items.length - 1);
    const done = Math.max(1, Math.min(maxDone, Math.ceil(coreHub.length / 2)));
    coreHub.forEach((i, idx) => hubPlan.set(i.mediaKey, idx < done ? 'COMPLETED' : idx === done ? 'PLANNED' : null));
  }

  const logs = [];
  users.forEach((user, ui) => {
    const person = PEOPLE[ui];
    for (const m of media) {
      const planned = ui === 0 && hubPlan.has(m.mediaKey);
      if (planned ? hubPlan.get(m.mediaKey) === null : rand() > person.appetite) continue;
      const status = planned ? hubPlan.get(m.mediaKey) : pickStatus(m.type, rand);
      const rated = status !== 'PLANNED' && rand() < 0.9;
      const daysAgo = Math.floor(rand() ** 2 * 360); // skewed recent, so the trending window has activity
      const updatedAt = at(daysAgo);
      const startedOn = status === 'PLANNED' ? null : day(at(daysAgo + 3 + Math.floor(rand() * 40)));
      logs.push({
        type: m.type,
        userId: user._id,
        mediaId: byKey.get(m.mediaKey)._id,
        status,
        rating: rated ? clampRating((ui > 0 && rand() < 0.08 ? 11 - quality.get(m.mediaKey) : quality.get(m.mediaKey)) + person.bias + (rand() - 0.5) * 3) : null, // 8% hot takes feed the compare page's disagreements
        startedOn,
        finishedOn: status === 'COMPLETED' ? day(updatedAt) : null,
        notes: null,
        ...progressFor(m, status, rand),
        createdAt: startedOn ?? updatedAt,
        updatedAt,
      });
    }
  });
  for (const [type, Model] of Object.entries(LOG_MODELS)) {
    await Model.insertMany(logs.filter((l) => l.type === type), { timestamps: false });
  }

  // Reviews on a third of rated logs; likes only from other users.
  const reviews = [];
  for (const l of logs) {
    if (l.rating == null || rand() > 0.33) continue;
    const m = media.find((x) => byKey.get(x.mediaKey)._id.equals(l.mediaId));
    const lines = REVIEW_LINES[l.rating >= 8 ? 'high' : l.rating >= 5 ? 'mid' : 'low'];
    const likedBy = users.filter((u) => !u._id.equals(l.userId) && rand() < 0.35).map((u) => u._id);
    reviews.push({ userId: l.userId, mediaId: l.mediaId, body: lines[Math.floor(rand() * lines.length)](m.title), containsSpoilers: false, likedBy, likeCount: likedBy.length, createdAt: l.updatedAt, updatedAt: l.updatedAt });
  }
  await Review.insertMany(reviews, { timestamps: false });

  // Favorites: each user's top-rated items, at most 4 per type.
  for (const [ui, user] of users.entries()) {
    const favorites = [];
    for (const type of Object.keys(MEDIA_MODELS)) {
      logs
        .filter((l) => l.userId.equals(user._id) && l.type === type && l.rating >= 8)
        .sort((a, b) => b.rating - a.rating)
        .slice(0, ui === 0 ? 4 : 3)
        .forEach((l, position) => favorites.push({ mediaId: l.mediaId, type, position }));
    }
    await User.updateOne({ _id: user._id }, { $set: { favorites } });
  }

  // Ensure the demo user has partial progress on every added hub without altering the core PRNG logs or ratings.
  const demoId = users[0]._id;
  const demoLoggedIds = new Set(logs.filter((l) => l.userId.equals(demoId)).map((l) => String(l.mediaId)));
  const demoCompletedIds = new Set(logs.filter((l) => l.userId.equals(demoId) && l.status === 'COMPLETED').map((l) => String(l.mediaId)));
  const extraDemoLogs = [];
  for (const h of franchises) {
    const released = h.items.map((i) => byKey.get(i.mediaKey)).filter((m) => m && m.source !== 'CANON' && !isUpcomingMedia(m, now));
    if (released.length < 2) continue;
    if (released.some((m) => demoCompletedIds.has(String(m._id)))) continue;
    const pick = released.find((m) => !demoLoggedIds.has(String(m._id)));
    if (!pick) continue;
    demoLoggedIds.add(String(pick._id));
    demoCompletedIds.add(String(pick._id));
    const updatedAt = at(45);
    extraDemoLogs.push({
      type: pick.type,
      userId: demoId,
      mediaId: pick._id,
      status: 'COMPLETED',
      rating: null,
      startedOn: day(at(52)),
      finishedOn: day(updatedAt),
      notes: null,
      ...progressFor(pick, 'COMPLETED', () => 0.5),
      createdAt: day(at(52)),
      updatedAt,
    });
  }
  for (const [type, Model] of Object.entries(LOG_MODELS)) {
    const typed = extraDemoLogs.filter((l) => l.type === type);
    if (typed.length) await Model.insertMany(typed, { timestamps: false });
  }

  const key = (k) => byKey.get(k)._id;
  const hubKeys = (slug) => franchises.find((h) => h.slug === slug).items.map((i) => i.mediaKey);
  await CustomList.insertMany([
    { userId: users[0]._id, title: 'Weekend horror marathon', description: 'Games and films for a long, dark weekend.', isPublic: true, items: hubKeys('resident-evil').map((k) => ({ mediaId: key(k), note: '' })) },
    { userId: users[0]._id, title: 'To play next', description: 'Private backlog.', isPublic: false, items: ['game-3328', 'game-4200'].filter((k) => byKey.has(k)).map((k) => ({ mediaId: key(k), note: '' })) },
    { userId: users[1]._id, title: 'Best adaptations', description: 'Where the show or film does the source justice.', isPublic: true, items: ['tv-100088', 'tv-94605', 'tv-105248', 'tv-106379'].filter((k) => byKey.has(k)).map((k) => ({ mediaId: key(k), note: '' })) },
    { userId: users[5]._id, title: 'Sci-fi essentials', description: '', isPublic: true, items: ['movie-603', 'movie-335984', 'movie-329865', 'movie-438631', 'movie-157336'].filter((k) => byKey.has(k)).map((k) => ({ mediaId: key(k), note: '' })) },
  ]);

  const coreKeys = media.map((m) => m.mediaKey);
  const counts = {};
  for (const [name, Model] of Object.entries({ users: User, logs: LogEntry, reviews: Review, lists: CustomList, hubs: FranchiseHub, signals: ScrapedSignal })) {
    counts[name] = await Model.countDocuments();
  }
  counts.media = await MediaItem.countDocuments({ mediaKey: { $in: coreKeys } });
  counts.expanded = await MediaItem.countDocuments({ source: { $ne: 'CANON' }, mediaKey: { $nin: coreKeys } });
  counts.arcade = await MediaItem.countDocuments({ source: 'CANON' }); // reported apart from the catalogue
  return counts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  disableNetwork();
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI is missing: copy server/.env.example to server/.env');
    process.exit(1);
  }
  const password = process.env.DEMO_PASSWORD || DEFAULT_DEMO_PASSWORD;
  try {
    await mongoose.connect(uri);
    await Promise.all([User, MediaItem, LogEntry, Review, CustomList, FranchiseHub, ScrapedSignal, ApiCache].map((m) => m.syncIndexes()));
    const counts = await seedDatabase({ password });
    const [movies, tv, games, playable] = await Promise.all([
      MediaItem.countDocuments({ type: 'MOVIE' }),
      MediaItem.countDocuments({ type: 'TV' }),
      MediaItem.countDocuments({ type: 'GAME', source: { $ne: 'CANON' } }),
      MediaItem.countDocuments({ source: 'CANON' }),
    ]);
    console.log('Seeded (offline):', Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', '));
    console.log(`MediaItem totals: ${movies + tv + games + playable} (${movies} movie, ${tv} tv, ${games} game, ${playable} playable arcade)`);
    console.log(`Demo login: ${DEMO_USERNAMES[0]} / ${process.env.DEMO_PASSWORD ? '(DEMO_PASSWORD from .env)' : password}  ·  other users: ${DEMO_USERNAMES.slice(1).join(', ')}`);
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
