import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { loadConfig } from '../config.js';
import { ApiCache, MediaItem, Movie, Tv, User, CustomList, FranchiseHub, Review, ScrapedSignal } from '../models/index.js';
import { connectTestDb, clearDb, disconnectTestDb, addMedia } from './helpers/setup.js';

describe('loadConfig', () => {
  const env = { MONGO_URI: 'mongodb://127.0.0.1/x', SESSION_SECRET: 'a'.repeat(32), TMDB_API_KEY: 't', RAWG_API_KEY: 'r' };

  it('reads the documented variables with defaults', () => {
    expect(loadConfig(env)).toEqual({
      port: 5000, isProduction: false, clientUrl: 'http://localhost:5173', mongoUri: env.MONGO_URI,
      sessionSecret: env.SESSION_SECRET, tmdbApiKey: 't', rawgApiKey: 'r', offlineMode: false, stackbreakerPort: 8080, stackbreakerAutostart: true,
      ollama: { url: 'http://127.0.0.1:11434', model: 'qwen3:8b', ecoModel: 'qwen3:1.7b', profile: 'auto', timeoutMs: 25000 },
    });
    expect(loadConfig({ ...env, PORT: '6000', NODE_ENV: 'production', CLIENT_URL: 'http://localhost:3000' })).toMatchObject({ port: 6000, isProduction: true, clientUrl: 'http://localhost:3000' });
  });

  it('switches to offline mode when asked or when a key is missing', () => {
    expect(loadConfig({ ...env, OFFLINE_MODE: 'true' }).offlineMode).toBe(true);
    expect(loadConfig({ ...env, RAWG_API_KEY: '' }).offlineMode).toBe(true);
  });

  it('refuses to start with a short secret or no database', () => {
    expect(() => loadConfig({ ...env, SESSION_SECRET: 'short' })).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ ...env, MONGO_URI: '' })).toThrow(/MONGO_URI/);
  });

  it('never auto-starts STACKBREAKER in tests or when STACKBREAKER_AUTOSTART=0', () => {
    expect(loadConfig({ ...env, NODE_ENV: 'test' }).stackbreakerAutostart).toBe(false);
    expect(loadConfig({ ...env, STACKBREAKER_AUTOSTART: '0' }).stackbreakerAutostart).toBe(false);
    expect(loadConfig({ ...env, NODE_ENV: 'development' }).stackbreakerAutostart).toBe(true);
  });

  it('reads STACKBREAKER_PORT and rejects anything that is not a port', () => {
    expect(loadConfig({ ...env, STACKBREAKER_PORT: '5050' }).stackbreakerPort).toBe(5050);
    for (const bad of ['abc', '0', '70000', '80.5', '127.0.0.1:80']) expect(() => loadConfig({ ...env, STACKBREAKER_PORT: bad })).toThrow(/STACKBREAKER_PORT/);
  });
});

describe('models', () => {
  beforeAll(connectTestDb);
  beforeEach(clearDb);
  afterAll(disconnectTestDb);

  it('ApiCache has a 24-hour TTL index', async () => {
    const ttl = (await ApiCache.collection.indexes()).find((i) => i.key.createdAt === 1);
    expect(ttl.expireAfterSeconds).toBe(86400);
  });

  it('MediaItem text index ignores a stray `language` field via language_override', async () => {
    const idx = (await MediaItem.collection.indexes()).find((i) => i.name === 'media_text');
    expect(idx.weights).toEqual({ title: 10, originalTitle: 5, genres: 2, overview: 1 });
    expect(idx.language_override).not.toBe('language');
    // a doc with originalLanguage (and even a raw `language` field) must not break the text index
    await Movie.create({ mediaKey: 'movie-1', source: 'TMDB', externalId: 1, title: 'Amélie', originalLanguage: 'fr' });
    await MediaItem.collection.insertOne({ mediaKey: 'movie-2', type: 'MOVIE', title: 'Raw insert', language: 'klingon' });
    const hits = await MediaItem.find({ $text: { $search: 'amélie' } });
    expect(hits.map((h) => h.mediaKey)).toEqual(['movie-1']);
  });

  it('discriminators store type-specific fields and reject unknown ones', async () => {
    const show = await addMedia('TV', 'Arcane', { seasons: [{ number: 1, episodeCount: 9 }], seasonCount: 1, episodeCount: 9 });
    expect(show.type).toBe('TV');
    await expect(Tv.create({ mediaKey: 'tv-5', source: 'TMDB', externalId: 5, title: 'X', hacker: true })).rejects.toThrow(/hacker/);
    await expect(Movie.create({ mediaKey: 'bad key', source: 'TMDB', externalId: 6, title: 'X' })).rejects.toThrow(/mediaKey/);
    await expect(Movie.create({ mediaKey: 'movie-7', source: 'TMDB', externalId: 7, title: 'X', posterUrl: 'javascript:alert(1)' })).rejects.toThrow(/posterUrl/);
  });

  it('caps embedded arrays', async () => {
    const user = await User.create({ username: 'cap', email: 'cap@x.io', passwordHash: 'h' });
    const ids = Array.from({ length: 101 }, () => new mongoose.Types.ObjectId());
    await expect(CustomList.create({ userId: user._id, title: 'Too many', items: ids.map((mediaId) => ({ mediaId })) })).rejects.toThrow(/100/);
    await expect(CustomList.create({ userId: user._id, title: 'Dupes', items: [{ mediaId: ids[0] }, { mediaId: ids[0] }] })).rejects.toThrow(/Duplicate/);
    const fav = ids.slice(0, 5).map((mediaId, position) => ({ mediaId, type: 'GAME', position: position % 4 }));
    await expect(User.updateOne({ _id: user._id }, { favorites: fav }, { runValidators: true })).rejects.toThrow(/4/);
    await expect(FranchiseHub.create({ slug: 'solo', name: 'Solo', items: [{ mediaId: ids[0], order: 1 }] })).rejects.toThrow(/2/);
  });

  it('likes are atomic and idempotent', async () => {
    const [author, fan] = await User.create([
      { username: 'author', email: 'a@x.io', passwordHash: 'h' },
      { username: 'fan', email: 'f@x.io', passwordHash: 'h' },
    ]);
    const media = await addMedia('MOVIE', 'Liked');
    const review = await Review.create({ userId: author._id, mediaId: media._id, body: 'Great film' });
    await Promise.all(Array.from({ length: 10 }, () => Review.addLike(review._id, fan._id)));
    expect((await Review.findById(review._id)).likeCount).toBe(1);
    expect(await Review.addLike(review._id, author._id)).toBe(false); // own review
    await Promise.all(Array.from({ length: 5 }, () => Review.removeLike(review._id, fan._id)));
    const after = await Review.findById(review._id);
    expect(after.likeCount).toBe(0);
    expect(after.likedBy).toHaveLength(0);
  });

  it('ScrapedSignal keeps one document per URL', async () => {
    const media = await addMedia('GAME', 'Signal Game');
    const sig = { mediaId: media._id, source: 'IGN', kind: 'CRITIC', url: 'https://x.io/r', headline: 'H', snippet: 'S', matchMethod: 'EXACT', status: 'FRESH', fetchedAt: new Date() };
    await ScrapedSignal.create(sig);
    await expect(ScrapedSignal.create(sig)).rejects.toThrow(/duplicate key/);
  });
});
