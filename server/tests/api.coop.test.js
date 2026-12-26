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
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'coop:latest' }] }));
    if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [] }));
    chats.push(JSON.parse(raw));
    const out = reply();
    if (out === 'hang') return undefined;
    if (out === 500) return void res.writeHead(500).end();
    res.end(JSON.stringify({ message: { role: 'assistant', content: typeof out === 'string' ? out : JSON.stringify(out) } }));
  });
});

let app;
let items;
let alice;
let bob;

beforeAll(async () => {
  await connectTestDb();
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  app = makeApp({ OLLAMA_URL: `http://127.0.0.1:${stub.address().port}`, OLLAMA_MODEL: 'coop', OLLAMA_TIMEOUT_MS: '300' });
});
afterAll(async () => {
  stub.closeAllConnections();
  await new Promise((r) => stub.close(r));
  await disconnectTestDb();
});

beforeEach(async () => {
  await clearDb();
  chats = [];
  items = {
    aDone: await addMedia('GAME', 'Finished By Alice', { genres: ['Sci-Fi', 'Action'], overview: 'Neon action adventure.' }),
    bDone: await addMedia('MOVIE', 'Finished By Bob', { genres: ['Sci-Fi', 'Thriller'], overview: 'Mind-bending sci-fi mystery.' }),
    cand1: await addMedia('MOVIE', 'Arrival Echoes', { genres: ['Sci-Fi', 'Drama'], overview: 'Chaotic late-night first contact story.' }),
    cand2: await addMedia('GAME', 'Cyber Drifter', { genres: ['Sci-Fi', 'Action'], overview: 'Fast neon co-op exploration.' }),
    cand3: await addMedia('TV', 'Orbital Station', { genres: ['Sci-Fi', 'Thriller'], overview: 'Tense mystery aboard a space station.' }),
    cand4: await addMedia('GAME', 'Pixel Racer', {
      source: 'CANON',
      genres: ['Arcade', 'Action'],
      overview: 'Retro arcade racer.',
      playable: {
        slug: 'pixel-racer',
        entryUrl: '/arcade/pixel-racer/index.html',
        controls: ['Arrows: steer'],
        license: 'MIT',
        author: 'Canon',
        repoUrl: 'https://example.com/pixel-racer',
      },
    }),
  };
  alice = await registerAgent(app, 'alice');
  bob = await registerAgent(app, 'bob');
  await alice.put(`/api/logs/${items.aDone.mediaKey}`).send({ status: 'COMPLETED', rating: 9 }).expect(201);
  await bob.put(`/api/logs/${items.bDone.mediaKey}`).send({ status: 'COMPLETED', rating: 10 }).expect(201);

  reply = () => ({
    compatibilityNote: 'Alice and Bob both gravitate toward high-tension Sci-Fi worlds.',
    picks: [
      { mediaKey: items.cand1.mediaKey, matchScore: 95, whyBoth: 'Smart sci-fi stakes for both.', forUserA: 'Sci-Fi focus.', forUserB: 'Atmospheric tension.' },
      { mediaKey: items.cand2.mediaKey, matchScore: 91, whyBoth: 'Action-packed sci-fi adventure.', forUserA: 'Matches Action taste.', forUserB: 'Sci-Fi setting.' },
      { mediaKey: items.cand3.mediaKey, matchScore: 88, whyBoth: 'Tense sci-fi thriller.', forUserA: 'Fast-paced arcs.', forUserB: 'Matches Thriller taste.' },
      { mediaKey: items.cand4.mediaKey, matchScore: 82, whyBoth: 'Quick arcade session.', forUserA: 'High-speed action.', forUserB: 'Easy pick-up game.' },
    ],
  });
});

describe('GET /api/users/directory', () => {
  it('returns public user summaries with logCount and never leaks emails', async () => {
    await alice.put(`/api/logs/${items.cand1.mediaKey}`).send({ status: 'PLANNED' }).expect(201);
    const res = await request(app).get('/api/users/directory').expect(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0]).toEqual({ username: 'alice', displayName: 'alice', avatarUrl: null, logCount: 2 });
    expect(res.body.data[1]).toEqual({ username: 'bob', displayName: 'bob', avatarUrl: null, logCount: 1 });
    expect(res.body.data[0]).not.toHaveProperty('email');
    expect(res.body.data[0]).not.toHaveProperty('passwordHash');
  });
});

describe('POST /api/ai/coop-match', () => {
  it('excludes titles completed by EITHER user and returns grounded Ollama picks', async () => {
    const res = await request(app).post('/api/ai/coop-match').send({ userA: 'alice', userB: 'bob', medium: 'all', mood: 'late-night sci-fi' }).expect(200);
    expect(res.body).toMatchObject({ source: 'ollama', model: 'coop', cached: false, medium: 'all', mood: 'late-night sci-fi' });
    expect(res.body.userA.username).toBe('alice');
    expect(res.body.userB.username).toBe('bob');
    const returnedKeys = res.body.picks.map((p) => p.mediaKey);
    expect(returnedKeys).not.toContain(items.aDone.mediaKey);
    expect(returnedKeys).not.toContain(items.bDone.mediaKey);
    expect(returnedKeys).toContain(items.cand1.mediaKey);
    const offeredEnum = chats[0].format.properties.picks.items.properties.mediaKey.enum;
    expect(offeredEnum).not.toContain(items.aDone.mediaKey);
    expect(offeredEnum).not.toContain(items.bDone.mediaKey);
  });

  it('serves repeated queries from ApiCache under ai:coop:v1:', async () => {
    await request(app).post('/api/ai/coop-match').send({ userA: 'alice', userB: 'bob' }).expect(200);
    const second = await request(app).post('/api/ai/coop-match').send({ userA: 'alice', userB: 'bob' }).expect(200);
    expect(second.body).toMatchObject({ source: 'ollama', cached: true });
    expect(chats).toHaveLength(1);
    const keys = (await ApiCache.find().lean()).map((c) => c.key);
    expect(keys).toEqual([expect.stringMatching(/^ai:coop:v1:/)]);
  });

  it('filters by medium including playable arcade', async () => {
    reply = () => ({
      compatibilityNote: 'Arcade showdown ready.',
      picks: [{ mediaKey: items.cand4.mediaKey, matchScore: 90, whyBoth: 'Instant arcade race.', forUserA: 'Fast action.', forUserB: 'Playable right now.' }],
    });
    const res = await request(app).post('/api/ai/coop-match').send({ userA: 'alice', userB: 'bob', medium: 'playable' }).expect(200);
    expect(res.body.picks).toHaveLength(1);
    expect(res.body.picks[0]).toMatchObject({ mediaKey: items.cand4.mediaKey, playSlug: 'pixel-racer' });
  });

  it.each([
    ['hallucinates mediaKeys', () => ({ compatibilityNote: 'Fake', picks: [{ mediaKey: 'game-999999', matchScore: 99, whyBoth: 'Fake', forUserA: 'A', forUserB: 'B' }] })],
    ['picks completed titles', () => ({ compatibilityNote: 'Done', picks: [{ mediaKey: items.aDone.mediaKey, matchScore: 90, whyBoth: 'Done', forUserA: 'A', forUserB: 'B' }] })],
    ['returns invalid JSON', () => 'not-json {'],
    ['answers 500', () => 500],
    ['times out', () => 'hang'],
  ])('falls back deterministically without caching when Ollama %s', async (_label, bad) => {
    reply = bad;
    const res = await request(app).post('/api/ai/coop-match').send({ userA: 'alice', userB: 'bob' }).expect(200);
    expect(res.body).toMatchObject({ source: 'fallback', model: null, cached: false });
    const returnedKeys = res.body.picks.map((p) => p.mediaKey);
    expect(returnedKeys.length).toBeGreaterThanOrEqual(2);
    expect(returnedKeys).not.toContain(items.aDone.mediaKey);
    expect(returnedKeys).not.toContain(items.bDone.mediaKey);
    expect(await ApiCache.countDocuments()).toBe(0);
  });

  it('works cleanly when Ollama is disabled', async () => {
    const offlineApp = makeApp();
    const res = await request(offlineApp).post('/api/ai/coop-match').send({ userA: 'alice', userB: 'bob', medium: 'MOVIE' }).expect(200);
    expect(res.body).toMatchObject({ source: 'fallback', model: null, cached: false, medium: 'movie' });
    expect(res.body.picks.map((p) => p.mediaKey)).toEqual([items.cand1.mediaKey]);
  });

  it('validates inputs (400, 404, 415, 429)', async () => {
    expect((await request(app).post('/api/ai/coop-match').send({ userA: 'alice', userB: 'alice' }).expect(400)).body.error.details.fields).toHaveProperty('userB');
    expect((await request(app).post('/api/ai/coop-match').send({ userA: '!', userB: 123, medium: 9, mood: 'x'.repeat(201), extra: true }).expect(400)).body.error.details.fields).toMatchObject({
      userA: expect.any(String),
      userB: expect.any(String),
      medium: expect.any(String),
      mood: expect.any(String),
      extra: expect.any(String),
    });
    expect((await request(app).post('/api/ai/coop-match').send({ userA: 'alice', userB: 'bob', medium: 'book' }).expect(400)).body.error.details.fields).toHaveProperty('medium');
    expect((await request(app).post('/api/ai/coop-match').send({ userA: 'alice', userB: 'ghostuser' }).expect(404)).body.error.code).toBe('NOT_FOUND');
    await request(app).post('/api/ai/coop-match').send('userA=alice').expect(415);

    const tight = makeApp({}, { auth: 1000, search: 1000, ai: 1, api: 1000 });
    await request(tight).post('/api/ai/coop-match').send({ userA: 'alice', userB: 'bob' }).expect(200);
    expect((await request(tight).post('/api/ai/coop-match').send({ userA: 'alice', userB: 'bob' }).expect(429)).body.error.code).toBe('RATE_LIMITED');
  });
});
