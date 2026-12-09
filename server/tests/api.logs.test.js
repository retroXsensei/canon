import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { LogEntry } from '../models/index.js';
import { connectTestDb, clearDb, disconnectTestDb, addMedia } from './helpers/setup.js';
import { makeApp, registerAgent } from './helpers/http.js';

beforeAll(connectTestDb);
beforeEach(clearDb);
afterAll(disconnectTestDb);

const app = makeApp();

describe('PUT /api/logs/:mediaKey', () => {
  it('creates once (201) and then updates the same entry (200)', async () => {
    const game = await addMedia('GAME', 'Hades', { platforms: ['PC', 'Switch'] });
    const agent = await registerAgent(app, 'logger');
    const created = await agent.put(`/api/logs/${game.mediaKey}`).send({ status: 'IN_PROGRESS', progress: { platform: 'PC', hoursPlayed: 12.34 } }).expect(201);
    expect(created.body).toEqual({
      id: expect.any(String), mediaKey: game.mediaKey, type: 'GAME', status: 'IN_PROGRESS', rating: null, startedOn: null, finishedOn: null, notes: null,
      progress: { platform: 'PC', hoursPlayed: 12.3 }, createdAt: expect.any(String), updatedAt: expect.any(String),
    });
    const updated = await agent.put(`/api/logs/${game.mediaKey}`).send({ status: 'COMPLETED', rating: 10, finishedOn: '2026-01-05' }).expect(200);
    expect(updated.body).toMatchObject({ id: created.body.id, status: 'COMPLETED', rating: 10, finishedOn: '2026-01-05' });
    expect(await LogEntry.countDocuments()).toBe(1);
  });

  it('stays at one log under concurrent PUTs', async () => {
    const movie = await addMedia('MOVIE', 'Concurrent');
    const agent = await registerAgent(app, 'racer');
    await Promise.all(Array.from({ length: 5 }, () => agent.put(`/api/logs/${movie.mediaKey}`).send({ status: 'COMPLETED', rating: 8 })));
    expect(await LogEntry.countDocuments()).toBe(1);
  });

  it('computes TV progress from season data', async () => {
    const show = await addMedia('TV', 'Severance', { seasons: [{ number: 1, episodeCount: 9 }, { number: 2, episodeCount: 10 }], seasonCount: 2, episodeCount: 19 });
    const agent = await registerAgent(app, 'tvfan');
    const res = await agent.put(`/api/logs/${show.mediaKey}`).send({ status: 'IN_PROGRESS', progress: { currentSeason: 2, currentEpisode: 3 } }).expect(201);
    expect(res.body.progress).toEqual({ currentSeason: 2, currentEpisode: 3, episodesWatched: 12 });
  });

  it('requires a session', async () => {
    const res = await request(app).put('/api/logs/game-1').send({ status: 'PLANNED' }).expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('validates the body against the media type', async () => {
    const movie = await addMedia('MOVIE', 'Strict');
    const agent = await registerAgent(app, 'strict');
    const res = await agent.put(`/api/logs/${movie.mediaKey}`).send({ status: 'PAUSED', progress: { hoursPlayed: 3 } }).expect(422);
    expect(Object.keys(res.body.error.details.fields).sort()).toEqual(['progress.hoursPlayed', 'status']);
  });
});

describe('DELETE /api/logs/:mediaKey', () => {
  it('is idempotent', async () => {
    const game = await addMedia('GAME', 'Gone');
    const agent = await registerAgent(app, 'deleter');
    await agent.put(`/api/logs/${game.mediaKey}`).send({ status: 'PLANNED' }).expect(201);
    await agent.delete(`/api/logs/${game.mediaKey}`).expect(204);
    await agent.delete(`/api/logs/${game.mediaKey}`).expect(204);
    await agent.delete('/api/logs/game-987654').expect(204);
    expect(await LogEntry.countDocuments()).toBe(0);
  });
});

describe('GET /api/users/:username/logs', () => {
  it('lists logs with media summaries, filtered and paginated', async () => {
    const [g1, g2, m1] = await Promise.all([addMedia('GAME', 'A Game'), addMedia('GAME', 'B Game'), addMedia('MOVIE', 'C Movie')]);
    const agent = await registerAgent(app, 'lister');
    await agent.put(`/api/logs/${g1.mediaKey}`).send({ status: 'COMPLETED', rating: 6 });
    await agent.put(`/api/logs/${g2.mediaKey}`).send({ status: 'COMPLETED', rating: 9 });
    await agent.put(`/api/logs/${m1.mediaKey}`).send({ status: 'PLANNED' });

    const res = await request(app).get('/api/users/lister/logs').query({ type: 'GAME', status: 'COMPLETED', sort: 'rating', pageSize: 1 }).expect(200);
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 1, totalItems: 2, totalPages: 2 });
    expect(res.body.data[0]).toMatchObject({ rating: 9, media: { mediaKey: g2.mediaKey, title: 'B Game' } });
    const byTitle = await request(app).get('/api/users/lister/logs').query({ sort: 'title' }).expect(200);
    expect(byTitle.body.data.map((l) => l.media.title)).toEqual(['A Game', 'B Game', 'C Movie']);
    await request(app).get('/api/users/lister/logs').query({ status: 'WINNING' }).expect(400);
    await request(app).get('/api/users/nobody/logs').expect(404);
  });
});
