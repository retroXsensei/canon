import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { FranchiseHub } from '../models/index.js';
import { connectTestDb, clearDb, disconnectTestDb, addMedia } from './helpers/setup.js';
import { makeApp, registerAgent } from './helpers/http.js';

beforeAll(connectTestDb);
beforeEach(clearDb);
afterAll(disconnectTestDb);

const app = makeApp();

describe('franchise hubs', () => {
  it('lists hubs and shows a unified completion bar for the viewer', async () => {
    const [g1, g2, show, film] = await Promise.all([
      addMedia('GAME', 'TLOU Part I'),
      addMedia('GAME', 'TLOU Part II'),
      addMedia('TV', 'TLOU Show'),
      addMedia('MOVIE', 'Unrelated'),
    ]);
    await FranchiseHub.create({
      slug: 'the-last-of-us', name: 'The Last of Us', description: 'Joel and Ellie', heroImageUrl: null,
      items: [{ mediaId: g1._id, order: 1 }, { mediaId: g2._id, order: 2 }, { mediaId: show._id, order: 3 }],
    });
    const agent = await registerAgent(app, 'completionist');
    await agent.put(`/api/logs/${g1.mediaKey}`).send({ status: 'COMPLETED', rating: 10 });
    await agent.put(`/api/logs/${show.mediaKey}`).send({ status: 'IN_PROGRESS' });
    await agent.put(`/api/logs/${film.mediaKey}`).send({ status: 'COMPLETED' });

    const detail = await agent.get('/api/franchises/the-last-of-us').expect(200);
    expect(detail.body).toMatchObject({
      slug: 'the-last-of-us', name: 'The Last of Us', description: 'Joel and Ellie',
      typeCounts: { GAME: 2, MOVIE: 0, TV: 1 },
      items: [
        { order: 1, media: { mediaKey: g1.mediaKey }, viewerStatus: 'COMPLETED', ratingAvg: 10, ratingCount: 1 },
        { order: 2, media: { mediaKey: g2.mediaKey }, viewerStatus: null, ratingAvg: null, ratingCount: 0 },
        { order: 3, media: { mediaKey: show.mediaKey }, viewerStatus: 'IN_PROGRESS', ratingAvg: null, ratingCount: 0 },
      ],
      progress: { completed: 1, total: 3, percent: 33, byType: { GAME: { completed: 1, total: 2 }, MOVIE: { completed: 0, total: 0 }, TV: { completed: 0, total: 1 } } },
    });

    const anon = await request(app).get('/api/franchises/the-last-of-us').expect(200);
    expect(anon.body.progress).toBeNull();
    expect(anon.body.typeCounts).toEqual({ GAME: 2, MOVIE: 0, TV: 1 });

    const list = await agent.get('/api/franchises').expect(200);
    expect(list.body.data).toEqual([
      { slug: 'the-last-of-us', name: 'The Last of Us', heroImageUrl: null, itemCount: 3, typeCounts: { GAME: 2, MOVIE: 0, TV: 1 }, viewerProgress: { percent: 33 } },
    ]);
    expect((await request(app).get('/api/franchises')).body.data[0].viewerProgress).toBeNull();
    await request(app).get('/api/franchises/nope').expect(404);
  });

  it('excludes upcoming titles from completion math so 100% stays achievable and omits them from ranked leaderboards', async () => {
    const [released, show, upcoming] = await Promise.all([
      addMedia('GAME', 'Resident Evil Requiem', { year: 2026, releaseDate: new Date('2026-02-27T00:00:00Z') }),
      addMedia('TV', 'Resident Evil: Infinite Darkness', { year: 2021 }),
      addMedia('GAME', 'Resident Evil Veronica', { year: 2027, upcoming: true, releaseWindow: 'Fall 2027', releaseDate: null }),
    ]);
    await FranchiseHub.create({
      slug: 'resident-evil',
      name: 'Resident Evil',
      description: 'Umbrella saga',
      heroImageUrl: null,
      items: [
        { mediaId: show._id, order: 1 },
        { mediaId: released._id, order: 2 },
        { mediaId: upcoming._id, order: 3 },
      ],
    });
    const users = await Promise.all(['usr1', 'usr2', 'usr3'].map((u) => registerAgent(app, u)));
    for (const u of users) {
      await u.put(`/api/logs/${released.mediaKey}`).send({ status: 'COMPLETED', rating: 9 }).expect(201);
      await u.put(`/api/logs/${show.mediaKey}`).send({ status: 'COMPLETED', rating: 8 }).expect(201);
      await u.put(`/api/logs/${upcoming.mediaKey}`).send({ status: 'COMPLETED', rating: 10 }).expect(201);
    }

    const detail = await users[0].get('/api/franchises/resident-evil').expect(200);
    expect(detail.body.typeCounts).toEqual({ GAME: 2, MOVIE: 0, TV: 1 });
    expect(detail.body.progress).toMatchObject({
      completed: 2,
      total: 2,
      upcomingCount: 1,
      percent: 100,
      byType: { GAME: { completed: 1, total: 1 }, MOVIE: { completed: 0, total: 0 }, TV: { completed: 1, total: 1 } },
    });
    const upcItem = detail.body.items.find((i) => i.media.mediaKey === upcoming.mediaKey);
    expect(upcItem.media).toMatchObject({ upcoming: true, releaseWindow: 'Fall 2027', year: 2027 });

    const ranked = await request(app).get('/api/leaderboards').query({ mode: 'ranked', type: 'ALL' }).expect(200);
    expect(ranked.body.data.map((r) => r.media.mediaKey)).not.toContain(upcoming.mediaKey);
    expect(ranked.body.data.map((r) => r.media.mediaKey)).toContain(released.mediaKey);
  });
});

describe('GET /api/leaderboards', () => {
  it('ranks by Bayesian rating and trending score, echoing the parameters', async () => {
    const [hit, niche, film] = await Promise.all([addMedia('GAME', 'Crowd Pleaser'), addMedia('GAME', 'Niche Gem'), addMedia('MOVIE', 'Film')]);
    const users = await Promise.all(['rater1', 'rater2', 'rater3', 'rater4'].map((u) => registerAgent(app, u)));
    for (const u of users) {
      await u.put(`/api/logs/${hit.mediaKey}`).send({ status: 'COMPLETED', rating: 9 });
      await u.put(`/api/logs/${film.mediaKey}`).send({ status: 'COMPLETED', rating: 6 });
    }
    await users[0].put(`/api/logs/${niche.mediaKey}`).send({ status: 'COMPLETED', rating: 10 });
    await users[0].post(`/api/media/${hit.mediaKey}/reviews`).send({ body: 'Everyone should play this' }).expect(201);

    const ranked = await request(app).get('/api/leaderboards').query({ mode: 'ranked', type: 'ALL' }).expect(200);
    expect(ranked.body.params).toMatchObject({ m: 5, halfLifeDays: 14, windowDays: 30, weights: { bayesian: 0.5, engagement: 0.3, recency: 0.2 }, priors: { GAME: expect.any(Number) } });
    expect(ranked.body.data.map((r) => r.media.mediaKey)).toEqual([hit.mediaKey, film.mediaKey]); // niche has 1 vote < 3
    expect(ranked.body.data[0]).toMatchObject({ rank: 1, score: expect.any(Number), components: { bayesian: expect.any(Number) } });

    const trending = await request(app).get('/api/leaderboards').query({ mode: 'trending', type: 'GAME', limit: 10 }).expect(200);
    expect(trending.body.data.map((r) => r.media.mediaKey)).toEqual([hit.mediaKey, niche.mediaKey]);
    expect(trending.body).toMatchObject({ mode: 'trending', type: 'GAME', generatedAt: expect.any(String) });

    await request(app).get('/api/leaderboards').query({ mode: 'hot' }).expect(400);
    await request(app).get('/api/leaderboards').query({ limit: 1000 }).expect(400);
  });
});
