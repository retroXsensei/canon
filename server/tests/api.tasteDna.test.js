import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import { makeApp, registerAgent } from './helpers/http.js';
import { connectTestDb, disconnectTestDb, clearDb, addMedia } from './helpers/setup.js';
import { ApiCache } from '../models/index.js';

let reply;
let chats = [];
const stub = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'dna:latest' }] }));
    if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [] }));
    chats.push(JSON.parse(raw));
    const out = reply();
    if (out === 'hang') return undefined;
    if (out === 500) return void res.writeHead(500).end();
    res.end(JSON.stringify({ message: { role: 'assistant', content: typeof out === 'string' ? out : JSON.stringify(out) } }));
  });
});

let app;
let agent;
let media;

beforeAll(async () => {
  await connectTestDb();
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  app = makeApp({ OLLAMA_URL: `http://127.0.0.1:${stub.address().port}`, OLLAMA_MODEL: 'dna', OLLAMA_TIMEOUT_MS: '300' });
});
afterAll(async () => {
  stub.closeAllConnections();
  await new Promise((r) => stub.close(r));
  await disconnectTestDb();
});

const goodPersona = () => ({
  archetype: 'The Midnight Survivalist',
  subtitle: 'Draws comfort from tense survival horror and dark speculative worlds.',
  signatureTraits: ['Horror Devotee', 'Late-Night Strategist', 'High-Bar Critic'],
  hiddenPattern: 'Your top-rated picks pair atmospheric dread with relentless survival mechanics.',
  backlogRoast: 'Two titles sitting in your backlog while you replay survival classics.',
});

beforeEach(async () => {
  await clearDb();
  chats = [];
  reply = goodPersona;
  media = {
    re2: await addMedia('GAME', 'Resident Evil 2', { genres: ['Horror', 'Survival', 'Action'] }),
    alien: await addMedia('MOVIE', 'Alien', { genres: ['Horror', 'Sci-Fi'] }),
    sever: await addMedia('TV', 'Severance', { genres: ['Sci-Fi', 'Drama', 'Thriller'] }),
    extra: await addMedia('MOVIE', 'Dune', { genres: ['Sci-Fi', 'Adventure'] }),
  };
  agent = await registerAgent(app, 'ripley');
  await agent.put(`/api/logs/${media.re2.mediaKey}`).send({ status: 'COMPLETED', rating: 10 }).expect(201);
  await agent.put(`/api/logs/${media.alien.mediaKey}`).send({ status: 'COMPLETED', rating: 9 }).expect(201);
  await agent.put(`/api/logs/${media.sever.mediaKey}`).send({ status: 'PLANNED' }).expect(201);
});

describe('POST /api/ai/taste-dna/:username', () => {
  it('computes 6-axis 0-100 radar scores and returns grounded stubbed Ollama persona', async () => {
    const res = await request(app).post('/api/ai/taste-dna/ripley').send({}).expect(200);
    expect(res.body).toMatchObject({
      username: 'ripley',
      source: 'ollama',
      model: 'dna',
      cached: false,
      archetype: 'The Midnight Survivalist',
      signatureTraits: ['Horror Devotee', 'Late-Night Strategist', 'High-Bar Critic'],
    });
    expect(res.body.radar).toHaveLength(6);
    for (const axis of res.body.radar) {
      expect(axis.score).toBeGreaterThanOrEqual(0);
      expect(axis.score).toBeLessThanOrEqual(100);
      expect(Number.isInteger(axis.score)).toBe(true);
    }
    const horrorAxis = res.body.radar.find((a) => a.key === 'horrorDark');
    expect(horrorAxis.score).toBeGreaterThanOrEqual(80);
    expect(res.body.stats).toMatchObject({ totalLogged: 3, completedCount: 2, backlogCount: 1, avgRating: 9.5 });
  });

  it('caches under ai:dna:v1: and invalidates automatically when new logs arrive', async () => {
    await request(app).post('/api/ai/taste-dna/ripley').send({}).expect(200);
    const cached = await request(app).post('/api/ai/taste-dna/ripley').send({}).expect(200);
    expect(cached.body).toMatchObject({ source: 'ollama', cached: true });
    expect(chats).toHaveLength(1);
    expect((await ApiCache.find().lean()).map((c) => c.key)).toEqual([expect.stringMatching(/^ai:dna:v1:/)]);

    // Logging a new title changes count/timestamp, busting the cache key.
    await agent.put(`/api/logs/${media.extra.mediaKey}`).send({ status: 'COMPLETED', rating: 8 }).expect(201);
    const refreshed = await request(app).post('/api/ai/taste-dna/ripley').send({}).expect(200);
    expect(refreshed.body).toMatchObject({ source: 'ollama', cached: false });
    expect(chats).toHaveLength(2);
  });

  it('returns 404 on unknown user', async () => {
    const res = await request(app).post('/api/ai/taste-dna/nobody_here').send({}).expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it.each([
    ['incomplete traits', () => ({ ...goodPersona(), signatureTraits: ['Only One'] })],
    ['returns invalid JSON', () => 'broken {'],
    ['answers 500', () => 500],
    ['times out', () => 'hang'],
  ])('falls back deterministically without caching when Ollama %s', async (_label, bad) => {
    reply = bad;
    const res = await request(app).post('/api/ai/taste-dna/ripley').send({}).expect(200);
    expect(res.body).toMatchObject({ source: 'fallback', model: null, cached: false });
    expect(res.body.archetype.length).toBeGreaterThan(3);
    expect(res.body.signatureTraits).toHaveLength(3);
    expect(res.body.radar).toHaveLength(6);
    expect(await ApiCache.countDocuments()).toBe(0);
  });

  it('works cleanly when Ollama is off and handles zero-log users gracefully', async () => {
    const off = makeApp();
    await registerAgent(off, 'freshuser');
    const emptyRes = await request(off).post('/api/ai/taste-dna/freshuser').send({}).expect(200);
    expect(emptyRes.body).toMatchObject({ source: 'fallback', archetype: 'The Blank Canvas' });
    expect(emptyRes.body.radar.every((a) => a.score === 0)).toBe(true);

    const populatedRes = await request(off).post('/api/ai/taste-dna/ripley').send({}).expect(200);
    expect(populatedRes.body).toMatchObject({ source: 'fallback', model: null });
    expect(populatedRes.body.signatureTraits).toHaveLength(3);
  });

  it('enforces aiLimiter (429)', async () => {
    const tight = makeApp({}, { auth: 1000, search: 1000, ai: 1, api: 1000 });
    await request(tight).post('/api/ai/taste-dna/ripley').send({}).expect(200);
    expect((await request(tight).post('/api/ai/taste-dna/ripley').send({}).expect(429)).body.error.code).toBe('RATE_LIMITED');
  });
});
