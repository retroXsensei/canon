import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { LogEntry } from '../models/index.js';
import { csvCell } from '../routes/logs.js';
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

describe('GET /api/logs/export', () => {
  it('requires authentication and rejects unsupported formats', async () => {
    const anon = await request(app).get('/api/logs/export').expect(401);
    expect(anon.body.error.code).toBe('UNAUTHENTICATED');
    const agent = await registerAgent(app, 'exporter_bad');
    await agent.get('/api/logs/export?format=xml').expect(400);
  });

  it('exports only the signed-in user logs as a JSON attachment', async () => {
    const [game, movie] = await Promise.all([addMedia('GAME', 'Hades II', { platforms: ['PC'] }), addMedia('MOVIE', 'Arrival')]);
    const alice = await registerAgent(app, 'alice_exp');
    const bob = await registerAgent(app, 'bob_exp');
    await alice.put(`/api/logs/${game.mediaKey}`).send({ status: 'COMPLETED', rating: 9, notes: 'Sharp combat', progress: { platform: 'PC', hoursPlayed: 42.5 } }).expect(201);
    await bob.put(`/api/logs/${movie.mediaKey}`).send({ status: 'COMPLETED', rating: 10 }).expect(201);

    const res = await alice.get('/api/logs/export?format=json').expect(200);
    expect(res.headers['content-type']).toMatch(/application\/json/i);
    expect(res.headers['content-disposition']).toBe('attachment; filename="canon-logs.json"');
    const payload = JSON.parse(res.text);
    expect(payload).toMatchObject({ username: 'alice_exp', count: 1, exportedAt: expect.any(String) });
    expect(payload.logs).toHaveLength(1);
    expect(payload.logs[0]).toMatchObject({
      mediaKey: game.mediaKey,
      status: 'COMPLETED',
      rating: 9,
      notes: 'Sharp combat',
      progress: { platform: 'PC', hoursPlayed: 42.5 },
      media: { mediaKey: game.mediaKey, title: 'Hades II' },
    });
  });

  it('exports RFC-4180 CSV with strict quoting and spreadsheet formula neutralization', async () => {
    const [m1, m2, m3, m4, m5, m6] = await Promise.all([
      addMedia('MOVIE', 'Se7en, "Uncut"'),
      addMedia('GAME', '=CMD("calc")', { platforms: ['PC'] }),
      addMedia('TV', '+1+2', { seasons: [{ number: 1, episodeCount: 8 }], seasonCount: 1, episodeCount: 8 }),
      addMedia('MOVIE', '-2+3'),
      addMedia('MOVIE', '@SUM(A1:A2)'),
      addMedia('MOVIE', 'Control Char'),
    ]);
    const agent = await registerAgent(app, 'csv_user');
    await agent.put(`/api/logs/${m1.mediaKey}`).send({ status: 'COMPLETED', rating: 9, notes: 'Line 1\nLine "2", ok' }).expect(201);
    await agent.put(`/api/logs/${m2.mediaKey}`).send({ status: 'IN_PROGRESS', notes: '=HYPERLINK("http://evil","x")', progress: { platform: 'PC', hoursPlayed: 5 } }).expect(201);
    await agent.put(`/api/logs/${m3.mediaKey}`).send({ status: 'IN_PROGRESS', notes: '+cmd', progress: { currentSeason: 1, currentEpisode: 3 } }).expect(201);
    await agent.put(`/api/logs/${m4.mediaKey}`).send({ status: 'COMPLETED', rating: 7, notes: '-10' }).expect(201);
    await agent.put(`/api/logs/${m5.mediaKey}`).send({ status: 'COMPLETED', rating: 6, notes: '@alert' }).expect(201);
    await agent.put(`/api/logs/${m6.mediaKey}`).send({ status: 'COMPLETED', rating: 8, notes: '=tab' }).expect(201);
    // Test raw tab / carriage-return prefixes directly in MongoDB (bypassing Mongoose trim)
    await LogEntry.collection.updateOne({ mediaId: m6._id }, { $set: { notes: '\t=tab' } });

    const res = await agent.get('/api/logs/export?format=csv').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/csv;\s*charset=utf-8/i);
    expect(res.headers['content-disposition']).toBe('attachment; filename="canon-logs.csv"');
    expect(res.text).toContain('mediaKey,type,title,year,genres,status,rating');
    expect(res.text).toContain('"Se7en, ""Uncut"""');
    expect(res.text).toContain('"Line 1\nLine ""2"", ok"');
    expect(res.text).toContain(`"'=CMD(""calc"")"`);
    expect(res.text).toContain(`"'=HYPERLINK(""http://evil"",""x"")"`);
    expect(res.text).toContain("'+1+2");
    expect(res.text).toContain("'+cmd");
    expect(res.text).toContain("'-2+3");
    expect(res.text).toContain("'-10");
    expect(res.text).toContain("'@SUM(A1:A2)");
    expect(res.text).toContain("'@alert");
    expect(res.text).toContain("'\t=tab");
    expect(csvCell('\r=cr')).toBe('"\'\r=cr"');
    expect(csvCell(null)).toBe('');
  });
});
