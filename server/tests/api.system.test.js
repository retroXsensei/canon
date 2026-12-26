import http from 'node:http';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import { ApiCache, getCacheStats } from '../models/index.js';
import { connectTestDb, disconnectTestDb, addMedia, testConfig } from './helpers/setup.js';
import { makeApp, registerAgent } from './helpers/http.js';

let stub;
beforeAll(async () => {
  await connectTestDb();
  stub = http.createServer((_req, res) => res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}'));
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
});
afterAll(async () => {
  await new Promise((r) => stub.close(r));
  await disconnectTestDb();
});

/** A port nothing listens on. */
async function closedPort() {
  const s = http.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}

describe('GET /api/system/status', () => {
  it('reports counts, cache telemetry, AI, STACKBREAKER and SSE state', async () => {
    const app = makeApp({ STACKBREAKER_PORT: String(stub.address().port) });
    await addMedia('MOVIE', 'Status Film');
    await addMedia('TV', 'Status Show');
    await addMedia('GAME', 'Status Game');
    await registerAgent(app, 'statususer');
    await ApiCache.lookup('status:miss', 60_000);
    const before = getCacheStats();

    const { body } = await request(app).get('/api/system/status').expect(200);
    expect(body).toEqual({
      uptimeSeconds: expect.any(Number),
      nodeVersion: process.version,
      database: {
        connected: true,
        counts: { mediaTotal: 3, movies: 1, tv: 1, games: 1, playableArcade: 0, logs: 0, franchises: 0, users: 1, cacheEntries: 0 },
      },
      cache: { hits: before.hits, misses: before.misses, hitRate: expect.any(Number) },
      ai: { available: false, provider: 'fallback', model: null }, // Ollama is off under NODE_ENV=test
      stackbreaker: { online: true },
      realtime: { sseClients: 0 },
    });
    expect(before.misses).toBeGreaterThanOrEqual(1);
  });

  it('counts an ApiCache hit', async () => {
    await ApiCache.create({ key: 'status:hit', payload: { x: 1 } });
    const { hits } = getCacheStats();
    expect(await ApiCache.lookup('status:hit', 60_000)).toMatchObject({ key: 'status:hit' });
    expect(getCacheStats().hits).toBe(hits + 1);
  });

  it('never leaks config secrets', async () => {
    const res = await request(makeApp()).get('/api/system/status').expect(200);
    const text = JSON.stringify(res.body);
    for (const secret of ['s'.repeat(40), 'tmdb-test', 'rawg-test', 'mongodb://', 'canon_test', 'sessionSecret', 'password']) expect(text).not.toContain(secret);
  });

  it('is side-effect free: a down STACKBREAKER is reported, never started', async () => {
    let starts = 0;
    const manager = { ensureRunning: async () => (starts++, true) };
    const app = createApp(testConfig({ STACKBREAKER_PORT: String(await closedPort()) }), { stackbreaker: manager });
    const { body } = await request(app).get('/api/system/status').expect(200);
    expect(body.stackbreaker).toEqual({ online: false });
    expect(starts).toBe(0);
  });
});
