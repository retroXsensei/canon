import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { ApiCache, MediaItem, FranchiseHub, ScrapedSignal } from '../models/index.js';
import { connectTestDb, clearDb, disconnectTestDb, addMedia } from './helpers/setup.js';
import { makeApp, registerAgent } from './helpers/http.js';

beforeAll(connectTestDb);
beforeEach(clearDb);
afterEach(() => vi.unstubAllGlobals());
afterAll(disconnectTestDb);

const app = makeApp();
const offlineApp = makeApp({ OFFLINE_MODE: 'true' });

/** Stubs global fetch (the TMDB/RAWG boundary). Returns the list of called URLs. */
function stubUpstream(routes) {
  const calls = [];
  vi.stubGlobal('fetch', async (url) => {
    calls.push(url);
    const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
    if (!hit) throw new Error('network down');
    return new Response(JSON.stringify(hit[1].body ?? {}), { status: hit[1].status ?? 200 });
  });
  return calls;
}

describe('GET /api/media/:mediaKey', () => {
  it('serves a cached item with community stats, franchises and session lastViewed', async () => {
    const game = await addMedia('GAME', 'The Witcher 3: Wild Hunt', { platforms: ['PC'], developers: ['CDPR'], avgPlaytimeHours: 46, posterUrl: 'https://media.rawg.io/a.jpg' });
    const show = await addMedia('TV', 'The Witcher');
    await FranchiseHub.create({ slug: 'the-witcher', name: 'The Witcher', items: [{ mediaId: game._id, order: 1 }, { mediaId: show._id, order: 2 }] });
    const agent = await registerAgent(app, 'viewer');
    await agent.put(`/api/logs/${game.mediaKey}`).send({ status: 'COMPLETED', rating: 9 }).expect(201);

    const res = await agent.get(`/api/media/${game.mediaKey}`).expect(200);
    expect(res.body).toMatchObject({
      mediaKey: game.mediaKey, type: 'GAME', title: 'The Witcher 3: Wild Hunt', year: 2020, posterUrl: 'https://media.rawg.io/a.jpg', isStale: false,
      details: { platforms: ['PC'], developers: ['CDPR'], avgPlaytimeHours: 46 },
      community: { ratingAvg: 9, ratingCount: 1, logCount: 1, reviewCount: 0 },
      franchises: [{ slug: 'the-witcher', name: 'The Witcher' }],
      viewerLog: { status: 'COMPLETED', rating: 9 },
    });
    expect((await agent.get('/api/auth/me')).body.session.lastViewed).toEqual([game.mediaKey]);
  });

  it('404s on a malformed key', async () => {
    const res = await request(app).get('/api/media/book-1').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('fetches, normalises and caches an unknown item', async () => {
    const calls = stubUpstream({ 'https://api.themoviedb.org/3/movie/603': { body: { id: 603, title: 'The Matrix', release_date: '1999-03-30', runtime: 136 } } });
    const res = await request(app).get('/api/media/movie-603').expect(200);
    expect(res.body).toMatchObject({ mediaKey: 'movie-603', title: 'The Matrix', details: { runtimeMinutes: 136, directors: [] }, viewerLog: null });
    await request(app).get('/api/media/movie-603').expect(200);
    expect(calls).toHaveLength(1); // second hit served from MongoDB
    expect(await MediaItem.countDocuments({ mediaKey: 'movie-603' })).toBe(1);
  });

  it('maps upstream 404 to 404', async () => {
    stubUpstream({ 'https://api.themoviedb.org': { status: 404 } });
    await request(app).get('/api/media/movie-999').expect(404);
  });

  it('serves a stale copy when the upstream is down, and 503 when nothing is cached', async () => {
    stubUpstream({});
    await addMedia('TV', 'Old Show', { mediaKey: 'tv-77', syncedAt: new Date('2020-01-01') });
    const stale = await request(app).get('/api/media/tv-77').expect(200);
    expect(stale.body.isStale).toBe(true);
    const res = await request(app).get('/api/media/tv-78').expect(503);
    expect(res.body.error.code).toBe('UPSTREAM_UNAVAILABLE');
  });

  it('never calls upstream in offline mode', async () => {
    const calls = stubUpstream({});
    await request(offlineApp).get('/api/media/game-5').expect(503);
    expect(calls).toHaveLength(0);
  });
});

describe('GET /api/media/search', () => {
  beforeEach(async () => {
    const a = await addMedia('GAME', 'Elden Ring', { genres: ['RPG'] });
    const b = await addMedia('MOVIE', 'The Elder Scrolls Movie');
    await addMedia('TV', 'Arcane', { overview: 'League of Legends animated series' });
    await FranchiseHub.create({ slug: 'elden', name: 'Elden Universe', items: [{ mediaId: a._id, order: 1 }, { mediaId: b._id, order: 2 }] });
  });

  it('searches the local text index first and records recentSearches', async () => {
    const calls = stubUpstream({});
    const agent = request.agent(app);
    const res = await agent.get('/api/media/search').query({ q: 'elden ring', source: 'local' }).expect(200);
    expect(res.body.data.media[0]).toMatchObject({ title: 'Elden Ring', type: 'GAME', genres: ['RPG'] });
    expect(res.body.data.franchises).toEqual([expect.objectContaining({ slug: 'elden', itemCount: 2, typeCounts: { GAME: 1, MOVIE: 1, TV: 0 } })]);
    expect(res.body.pagination).toMatchObject({ page: 1, pageSize: 20 });
    expect(res.body.meta.source).toBe('local');
    expect(calls).toHaveLength(0);
    expect((await agent.get('/api/auth/me')).body.session.recentSearches).toEqual(['elden ring']);
  });

  it('filters by type', async () => {
    const res = await request(app).get('/api/media/search').query({ q: 'league', type: 'TV', source: 'local' }).expect(200);
    expect(res.body.data.media.map((m) => m.title)).toEqual(['Arcane']);
  });

  it('auto mode appends external results (cached in ApiCache) when local hits are few', async () => {
    const calls = stubUpstream({
      'https://api.rawg.io/api/games': { body: { count: 1, results: [{ id: 99, name: 'Elden Ring Nightreign', released: '2025-05-30', genres: [] }] } },
      'https://api.themoviedb.org/3/search/movie': { body: { total_results: 0, results: [] } },
      'https://api.themoviedb.org/3/search/tv': { body: { total_results: 0, results: [] } },
    });
    const res = await request(app).get('/api/media/search').query({ q: 'elden' }).expect(200);
    expect(res.body.meta).toEqual({ source: 'local+external', externalCount: 1, externalSkipped: false });
    expect(res.body.data.media.map((m) => m.mediaKey)).toContain('game-99');
    expect(await ApiCache.countDocuments()).toBe(3);
    await request(app).get('/api/media/search').query({ q: 'elden' }).expect(200);
    expect(calls).toHaveLength(3); // second search served from ApiCache
  });

  it('skips external search offline', async () => {
    const res = await request(offlineApp).get('/api/media/search').query({ q: 'elden' }).expect(200);
    expect(res.body.meta).toMatchObject({ source: 'local', externalSkipped: true });
  });

  it('external mode degrades to 503 when the upstream fails', async () => {
    stubUpstream({});
    const res = await request(app).get('/api/media/search').query({ q: 'zzz', source: 'external', type: 'GAME' }).expect(503);
    expect(res.body.error.code).toBe('UPSTREAM_UNAVAILABLE');
  });

  it('validates the query', async () => {
    await request(app).get('/api/media/search').query({ q: 'a' }).expect(400);
    await request(app).get('/api/media/search').query({ q: 'abc', type: 'BOOK' }).expect(400);
    await request(app).get('/api/media/search').query({ q: 'abc', pageSize: 500 }).expect(400);
    await request(app).get('/api/media/search?q=abc&q=def').expect(400);
  });
});

describe('GET /api/media/:mediaKey/signals', () => {
  it('returns up to 5 signals, newest first', async () => {
    const game = await addMedia('GAME', 'Signals');
    await ScrapedSignal.insertMany(
      Array.from({ length: 6 }, (_, i) => ({
        mediaId: game._id, source: 'IGN', url: `https://x.io/${i}`, headline: `H${i}`, snippet: `S${i}`,
        publishedAt: new Date(2026, 0, i + 1), matchMethod: 'EXACT', status: 'FRESH', fetchedAt: new Date(),
      })),
    );
    const res = await request(app).get(`/api/media/${game.mediaKey}/signals`).expect(200);
    expect(res.body.data).toHaveLength(5);
    expect(res.body.data[0]).toEqual({
      source: 'IGN', kind: 'CRITIC', headline: 'H5', snippet: 'S5', score: null, author: null, url: 'https://x.io/5',
      publishedAt: expect.any(String), status: 'FRESH', matchMethod: 'EXACT',
    });
    await request(app).get('/api/media/game-424242/signals').expect(404);
  });
});
