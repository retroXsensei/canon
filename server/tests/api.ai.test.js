import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import { makeApp, registerAgent } from './helpers/http.js';
import { connectTestDb, disconnectTestDb, clearDb, addMedia, testConfig } from './helpers/setup.js';
import { loadConfig } from '../config.js';
import { ApiCache, FranchiseHub } from '../models/index.js';
import { readIntent } from '../services/aiIntent.js';
import { loadIndex } from '../services/aiSimilar.js';
import { localOllamaOrigin, warmOllama } from '../services/ollamaClient.js';

// A tiny stand-in for the Ollama daemon (SPEC §7.13): no live model is ever needed.
let mode = 'ok';
let hangClosed = false; // 'ok' | 'hang' | 'badjson' | 'think400' | 'error' | 'ghosts'
let picks = [];
let external;
let toolCalls = []; // scripted Deep Think lookups, all in the first turn
/** @type {{ url: string, body: any }[]} */
let seen = [];
const stub = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const body = raw ? JSON.parse(raw) : null;
    seen.push({ url: req.url, body });
    const json = (status, obj) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    if (req.url === '/api/tags') return json(200, { models: [{ name: 'stub-model:latest' }] });
    if (req.url === '/api/generate') return json(200, { done: true });
    if (mode === 'hang') return void res.on('close', () => (hangClosed = true)); // never answers: the client must time out or give up
    if (mode === 'error') return json(500, { error: 'boom' });
    if (mode === 'think400' && body.think !== undefined) return json(400, { error: '"stub-model" does not support thinking' });
    if (req.url === '/api/show') return json(200, { capabilities: ['completion', 'tools', 'thinking'] });
    if (body?.stream && body.think) return json(200, { message: { role: 'assistant', thinking: 'Weighing it up.', tool_calls: chats().length === 1 ? toolCalls : [] }, done: true, done_reason: 'stop' });
    const content = mode === 'badjson' ? 'not json {' : JSON.stringify({ summary: 'Stub summary.', picks, ...(external && { external }) });
    json(200, { message: { role: 'assistant', content }, done: true, done_reason: 'stop' });
  });
});

let base;
let app;
const chats = () => seen.filter((s) => s.url === '/api/chat');
const ask = (a, body) => a.post('/api/ai/discover').send(body);

beforeAll(async () => {
  await connectTestDb();
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${stub.address().port}`;
  app = makeApp({ OLLAMA_URL: base, OLLAMA_MODEL: 'stub-model', OLLAMA_TIMEOUT_MS: '300' });
});
afterAll(async () => {
  stub.closeAllConnections(); // the 'hang' case leaves a request open
  await new Promise((r) => stub.close(r));
  await disconnectTestDb();
});

let twist;
let gem;
let comedy;
beforeEach(async () => {
  await clearDb();
  mode = 'ok';
  seen = [];
  external = undefined;
  toolCalls = [];
  twist = await addMedia('MOVIE', 'Memento', { genres: ['Mystery', 'Thriller'], overview: 'A man with no short-term memory hunts a killer. The twist reframes everything.' });
  gem = await addMedia('MOVIE', 'Primer', { genres: ['Science Fiction', 'Thriller'], overview: 'Two engineers build a time machine in a garage.' });
  comedy = await addMedia('TV', 'Parks and Recreation', { genres: ['Comedy'], overview: 'A cheerful civil servant in a small town.' });
  picks = [
    { slug: 'movie-999999', reason: 'Invented title.', matchTag: 'Ghost' },
    { slug: gem.mediaKey, reason: 'Loops back on itself.', matchTag: 'Mind-bending' },
    { slug: gem.mediaKey, reason: 'Duplicate.', matchTag: 'Dup' },
    { slug: twist.mediaKey, reason: 'Told\u0000 backwards.', matchTag: 'Plot Twist' },
  ];
});

describe('GET /api/ai/status', () => {
  it('reports the local model when Ollama answers and has it installed', async () => {
    const res = await request(app).get('/api/ai/status').expect(200);
    expect(res.body).toEqual({ available: true, provider: 'ollama', model: 'stub-model', canThink: true, profile: 'full', profileReason: 'set in OLLAMA_PROFILE' });
  });

  it('reports fallback when the model is missing or Ollama is disabled', async () => {
    const other = makeApp({ OLLAMA_URL: base, OLLAMA_MODEL: 'not-installed' });
    expect((await request(other).get('/api/ai/status').expect(200)).body).toMatchObject({ available: false, provider: 'fallback' });
    expect((await request(makeApp()).get('/api/ai/status').expect(200)).body).toEqual({ available: false, provider: 'fallback', model: null, canThink: false, profile: 'eco', profileReason: 'local AI is off' });
  });

  it('warms the model and never throws', async () => {
    expect(await warmOllama({ url: base, model: 'stub-model' })).toBe(true);
    // Same context size as chat, or Ollama reloads the model before the first question.
    expect(seen.find((s) => s.url === '/api/generate').body).toMatchObject({ model: 'stub-model', keep_alive: '10m', options: { num_ctx: 4096 } });
    expect(await warmOllama({ url: 'http://example.com', model: 'x' })).toBe(false);
    expect(await warmOllama({ url: null })).toBe(false);
  });
});

describe('POST /api/ai/discover validation', () => {
  it.each([
    [{ query: 'hi' }, 'query'],
    [{ query: 'x'.repeat(241) }, 'query'],
    [{}, 'query'],
    [{ query: 'dark sci-fi', medium: 'BOOK' }, 'medium'],
    [{ query: 'dark sci-fi', playableOnly: 'yes' }, 'playableOnly'],
    [{ query: 'dark sci-fi', limit: 0 }, 'limit'],
    [{ query: 'dark sci-fi', admin: true }, 'admin'],
  ])('400 for %j', async (body, field) => {
    const res = await ask(request(app), body).expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
    expect(res.body.error.details.fields).toHaveProperty(field);
    expect(chats()).toHaveLength(0);
  });

  it('415 for a non-JSON body and 429 past the limit', async () => {
    await request(app).post('/api/ai/discover').send('query=dark').expect(415);
    const tight = makeApp({}, { auth: 1000, search: 1000, ai: 1, api: 1000 });
    await ask(request(tight), { query: 'dark sci-fi' }).expect(200);
    expect((await ask(request(tight), { query: 'dark sci-fi' }).expect(429)).body.error.code).toBe('RATE_LIMITED');
  });
});

describe('SSRF pinning of OLLAMA_URL', () => {
  it.each(['http://169.254.169.254', 'http://example.com:11434', 'http://10.0.0.5:11434', 'ftp://127.0.0.1:11434', 'http://user:pw@127.0.0.1:11434', 'not a url'])('rejects %s', (url) => {
    expect(() => localOllamaOrigin(url)).toThrow(/OLLAMA_URL/);
    expect(() => testConfig({ OLLAMA_URL: url })).toThrow(/OLLAMA_URL/);
  });

  it('accepts loopback hosts and keeps only the origin', () => {
    expect(localOllamaOrigin('http://localhost:11434/api/evil?x=1')).toBe('http://localhost:11434');
    expect(localOllamaOrigin('http://[::1]:11434')).toBe('http://[::1]:11434');
    expect(testConfig({ OLLAMA_URL: 'http://127.0.0.1:11434' }).ollama.url).toBe('http://127.0.0.1:11434');
  });

  it('is off under NODE_ENV=test unless pointed at a stub, and on by default otherwise', () => {
    expect(testConfig().ollama.url).toBeNull();
    const dev = loadConfig({ MONGO_URI: 'mongodb://127.0.0.1/x', SESSION_SECRET: 's'.repeat(40), NODE_ENV: 'development' });
    expect(dev.ollama).toMatchObject({ url: 'http://127.0.0.1:11434', timeoutMs: 25000 });
    expect(() => testConfig({ OLLAMA_TIMEOUT_MS: 'soon' })).toThrow(/OLLAMA_TIMEOUT_MS/);
  });
});

describe('POST /api/ai/discover with the Ollama stub', () => {
  it('returns only grounded, deduplicated picks and sends the documented request', async () => {
    const res = await ask(request(app), { query: 'mind-bending thriller with a plot twist', limit: 3 }).expect(200);
    expect(res.body).toMatchObject({ source: 'ollama', model: 'stub-model', cached: false, summary: 'Stub summary.' });
    expect(res.body.results.map((r) => r.mediaKey)).toEqual([gem.mediaKey, twist.mediaKey]); // two real picks stay two: nothing is padded in
    expect(res.body.results[0]).toMatchObject({ title: 'Primer', type: 'MOVIE', reason: 'Loops back on itself.', matchTag: 'Mind-bending', playSlug: null });
    expect(res.body.results[1].reason).toBe('Told backwards.'); // control characters stripped
    expect(JSON.stringify(res.body)).not.toContain('movie-999999');

    const [call] = chats();
    expect(call.body).toMatchObject({ model: 'stub-model', stream: false, think: false, keep_alive: '10m', options: { temperature: 0.3, num_ctx: 4096 } });
    expect(call.body.format.properties.picks.items.properties.slug.enum.sort()).toEqual([twist.mediaKey, gem.mediaKey, comedy.mediaKey].sort());
    expect(call.body.messages[1].content).toContain('REQUEST: mind-bending thriller with a plot twist');
  });

  it('serves a repeat query from ApiCache without calling Ollama again', async () => {
    await ask(request(app), { query: 'Mind-bending  thriller' }).expect(200);
    const again = await ask(request(app), { query: 'mind-bending thriller' }).expect(200);
    expect(again.body).toMatchObject({ source: 'ollama', cached: true });
    expect(chats()).toHaveLength(1);
  });

  it('retries once without `think` when Ollama rejects it', async () => {
    mode = 'think400';
    const res = await ask(request(app), { query: 'dark thriller' }).expect(200);
    expect(res.body.source).toBe('ollama');
    expect(chats()).toHaveLength(2);
    expect(chats()[1].body).not.toHaveProperty('think');
  });

  it('replaces a tag that is only a piece of the title or its slug', async () => {
    picks = [{ slug: twist.mediaKey, reason: 'Told backwards.', matchTag: 'memento-20' }];
    const res = await ask(request(app), { query: 'a mind-bending plot twist' }).expect(200);
    expect(res.body.results[0].title).toBe('Memento');
    expect(res.body.results[0].matchTag).not.toMatch(/memento/i);
  });

  it('matchTaste anchors on top-rated logs and skips COMPLETED titles unless asked to rewatch', async () => {
    const agent = await registerAgent(app, 'taster');
    await agent.put(`/api/logs/${twist.mediaKey}`).send({ status: 'COMPLETED', rating: 10 }).expect(201);
    const res = await ask(agent, { query: 'something with a twist', matchTaste: true }).expect(200);
    expect(res.body.results.map((r) => r.mediaKey)).not.toContain(twist.mediaKey);
    const call = chats().at(-1).body;
    expect(call.format.properties.picks.items.properties.slug.enum).not.toContain(twist.mediaKey);
    expect(call.messages[1].content).toContain('VIEWER LOVED: Memento (MOVIE, 5★');

    picks = [{ slug: twist.mediaKey, reason: 'Told backwards.', matchTag: 'Again' }];
    const rewatch = await ask(agent, { query: 'a twist I could rewatch', matchTaste: true }).expect(200);
    expect(rewatch.body.results.map((r) => r.mediaKey)).toContain(twist.mediaKey);
  });

  it('keeps a model reason only when it talks about its own title', async () => {
    picks = [
      { slug: gem.mediaKey, reason: 'Memento-style reverse storytelling with a killer twist.', matchTag: 'Time Loop, Sci-Fi, Indie' },
      { slug: twist.mediaKey, reason: 'Memento is told backwards.', matchTag: 'Backwards' },
    ];
    const res = await ask(request(app), { query: 'films that play with time', limit: 2 }).expect(200);
    const [first, second] = res.body.results;
    expect(first.reason).not.toContain('Memento'); // mixed up with another candidate: replaced by the grounded local reason
    expect(first.matchTag).toBe('Time Loop'); // comma lists are cut to the first tag
    expect(second.reason).toBe('Memento is told backwards.');
  });

  it('stops the Ollama call when the client disconnects', async () => {
    mode = 'hang';
    hangClosed = false;
    const slow = makeApp({ OLLAMA_URL: base, OLLAMA_MODEL: 'stub-model', OLLAMA_TIMEOUT_MS: '10000' });
    const server = await new Promise((r) => {
      const s = slow.listen(0, '127.0.0.1', () => r(s));
    });
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path: '/api/ai/discover', method: 'POST', headers: { 'Content-Type': 'application/json' } });
    req.on('error', () => undefined); // we hang up on purpose
    req.end(JSON.stringify({ query: 'mind-bending thriller' }));
    while (!chats().length) await new Promise((r) => setTimeout(r, 20));
    req.destroy();
    const t = Date.now();
    while (!hangClosed && Date.now() - t < 3000) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => server.close(r));
    expect(hangClosed).toBe(true); // well before the 10 s timeout
  });

  it('never starts an Ollama job for a client that hung up before the handler ran', async () => {
    // React StrictMode aborts its first request within ms; with a session cookie the Mongo session
    // lookup is still running, so `close` fires before the route can listen for it.
    mode = 'hang';
    hangClosed = false;
    const slow = makeApp({ OLLAMA_URL: base, OLLAMA_MODEL: 'stub-model', OLLAMA_TIMEOUT_MS: '10000' });
    const reg = await request(slow).post('/api/auth/register').send({ username: 'hangup', email: 'hangup@test.io', password: 'password123' }).expect(201);
    const cookie = reg.headers['set-cookie'][0].split(';')[0];
    const server = await new Promise((r) => {
      const s = slow.listen(0, '127.0.0.1', () => r(s));
    });
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path: '/api/ai/discover', method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie } });
    req.on('error', () => undefined);
    req.end(JSON.stringify({ query: 'mind-bending thriller' }), () => req.destroy());
    await new Promise((r) => setTimeout(r, 600));
    await new Promise((r) => server.close(r));
    expect(chats().length === 0 || hangClosed).toBe(true); // no orphan job left running in the model queue
  });

  it('drops a reason that is really about a taste anchor, keeps an honest comparison', async () => {
    const agent = await registerAgent(app, 'mixer');
    await agent.put(`/api/logs/${twist.mediaKey}`).send({ status: 'COMPLETED', rating: 10 }).expect(201);
    picks = [
      { slug: gem.mediaKey, reason: 'Memento features a backwards story with a gut-punch twist.', matchTag: 'Twist' },
      { slug: comedy.mediaKey, reason: 'Like Memento, Parks and Recreation rewards close attention.', matchTag: 'Comfort' },
    ];
    const res = await ask(agent, { query: 'something with a twist', matchTaste: true, limit: 2 }).expect(200);
    const byKey = Object.fromEntries(res.body.results.map((r) => [r.mediaKey, r.reason]));
    expect(byKey[gem.mediaKey]).not.toContain('backwards story'); // the mixed-up text is gone…
    expect(byKey[gem.mediaKey]).toMatch(/your 5★ Memento\.$/); // …replaced by the grounded local reason
    expect(byKey[comedy.mediaKey]).toBe('Like Memento, Parks and Recreation rewards close attention.');
  });

  it('ignores matchTaste when logged out', async () => {
    await ask(request(app), { query: 'something with a twist', matchTaste: true }).expect(200);
    expect(chats().at(-1).body.messages[1].content).not.toContain('VIEWER LOVED');
  });

  it('drops external suggestions it cannot resolve to a real catalog item', async () => {
    picks = [{ slug: comedy.mediaKey, reason: 'Warm.', matchTag: 'Cozy' }, { slug: gem.mediaKey, reason: 'Loops back on itself.', matchTag: 'Loops' }];
    external = [{ title: 'A Film That Does Not Exist', medium: 'MOVIE', reason: 'Made up.' }];
    const res = await ask(request(app), { query: 'zzqx obscure vibe', limit: 3 }).expect(200);
    expect(chats().at(-1).body.format.properties).toHaveProperty('external');
    expect(res.body.results.map((r) => r.title)).toEqual(['Parks and Recreation', 'Primer']);
  });
});

describe('POST /api/ai/discover fallback', () => {
  const expectFallback = async (a, body = { query: 'mind-bending thriller with a plot twist' }) => {
    const res = await ask(a, body).expect(200);
    expect(res.body).toMatchObject({ source: 'fallback', model: null, cached: false });
    expect(res.body.results.length).toBeGreaterThan(0);
    for (const r of res.body.results) expect(r.reason).toMatch(/\.$/);
    return res.body;
  };

  it.each(['hang', 'badjson', 'error', 'ghosts'])('falls back when Ollama %s', async (m) => {
    mode = m === 'ghosts' ? 'ok' : m;
    if (m === 'ghosts') picks = [{ slug: 'movie-424242', reason: 'Invented.', matchTag: 'X' }];
    const body = await expectFallback(request(app));
    expect(body.results[0].mediaKey).toBe(twist.mediaKey); // best local match: thriller + twist + mystery
  });

  it('falls back when Ollama is unreachable or disabled, and never caches the fallback', async () => {
    await expectFallback(request(makeApp({ OLLAMA_URL: 'http://127.0.0.1:1' })));
    await expectFallback(request(makeApp()));
    mode = 'ok';
    expect((await ask(request(app), { query: 'mind-bending thriller with a plot twist' }).expect(200)).body.cached).toBe(false);
  });

  it('respects medium and playableOnly filters, and explains taste overlap', async () => {
    const agent = await registerAgent(makeApp(), 'fallbacker');
    await agent.put(`/api/logs/${gem.mediaKey}`).send({ status: 'COMPLETED', rating: 9 }).expect(201);
    const tv = await expectFallback(agent, { query: 'cozy feel-good comedy', medium: 'TV', matchTaste: true });
    expect(tv.results.map((r) => r.type)).toEqual(['TV']);
    const tasted = await expectFallback(agent, { query: 'sci-fi please', matchTaste: true });
    expect(tasted.summary).toContain('tuned to your top-rated logs');
    const none = await ask(request(makeApp()), { query: 'quick arcade break', playableOnly: true }).expect(200);
    expect(none.body).toMatchObject({ source: 'fallback', results: [] });
  });
});

describe.each([
  ['Halo', 'Find me games that are similar to the Halo series, make sure it is not an actual halo game'],
  ['Resident Evil', 'find me a game like resident evil, make sure it is not resident evil'],
])('regression: games like %s, never %s itself', (name, query) => {
  /** @type {any[]} */ let banned;
  /** @type {any[]} */ let series;
  /** @type {any[]} */ let good;
  const BAD_REASON = /Matches [“"]?(make|halo|resident|evil|series|actual)/i;

  beforeEach(async () => {
    const halo = name === 'Halo';
    const about = halo ? 'A super soldier fights an alien covenant in deep space.' : 'Survival horror: zombies overrun a city.';
    const genres = halo ? ['Shooter', 'Action'] : ['Action', 'Adventure'];
    banned = [
      await addMedia('GAME', halo ? 'Halo: Combat Evolved' : 'Resident Evil 2', { genres, overview: about }),
      await addMedia('GAME', `${name} 3`, { genres, overview: about }),
      await addMedia('TV', name, { genres: ['Sci-Fi & Fantasy'], overview: about }),
      await addMedia('MOVIE', 'Forward Unto Dawn', { genres: ['Action'], overview: about }), // only the hub knows it belongs
    ];
    await FranchiseHub.create({ slug: name.toLowerCase().replace(' ', '-'), name, description: 'x', items: banned.map((d, i) => ({ mediaId: d._id, order: i + 1 })) });
    series = [
      await addMedia('TV', 'Andor', { genres: ['Sci-Fi & Fantasy'], overview: about }),
      await addMedia('TV', 'Doraemon', { genres: ['Animation'], overview: 'A robot cat helps a boy make friends, make sure he is safe.' }),
    ];
    good = await Promise.all(['Half-Life 2', 'Destiny 2', 'Dead Space'].map((t) => addMedia('GAME', t, { genres, overview: `${about} ${t} moves fast.` })));
    await addMedia('GAME', 'Farm Friends', { genres: ['Simulation'], overview: 'Make a farm. Make sure the actual cows are happy.' });
    // The worst a model can do: name the franchise, the wrong medium and real answers in one breath.
    picks = [...banned, ...series, ...good].map((d) => ({ slug: d.mediaKey, reason: `Like ${name} (GAME 2001), it keeps the pressure on.`, matchTag: 'Pressure' }));
    toolCalls = [
      { function: { name: 'search_catalog', arguments: { words: `${name} actual series make`, medium: 'TV' } } },
      { function: { name: 'similar_to', arguments: { title: name } } },
    ];
  });
  const onlyGood = (list) => {
    expect(list.length).toBeGreaterThanOrEqual(2);
    for (const p of list) {
      expect(good.map((g) => g.mediaKey)).toContain(p.mediaKey);
      expect(p.type).toBe('GAME');
      expect(p.reason).not.toMatch(BAD_REASON);
    }
  };
  const stream = async (on, mode) => {
    const res = await request(on).post('/api/ai/ask').send({ query, medium: 'ALL', mode }).buffer(true).parse((r, cb) => {
      let text = '';
      r.setEncoding('utf8').on('data', (c) => (text += c)).on('end', () => cb(null, text));
    }).expect(200);
    return res.body.split('\n\n').filter(Boolean).map((f) => [f.match(/^event: (\w+)/)[1], JSON.parse(f.slice(f.indexOf('data: ') + 6))]);
  };
  const offered = (chat) => chat.body.format.properties.picks.items.properties.slug.enum;

  it('reads GAME as the effective medium and rules out the whole franchise in every medium', async () => {
    const index = await loadIndex();
    const intent = readIntent(query, index);
    expect(intent.medium).toBe('GAME');
    expect(intent.banned).toEqual([name]);
    expect(index.docs.filter(intent.bans).map((d) => d.mediaKey).sort()).toEqual(banned.map((d) => d.mediaKey).sort());
  });

  it('discover: clean candidates, clean answer', async () => {
    const { body } = await ask(request(app), { query, medium: 'ALL' }).expect(200);
    expect(offered(chats()[0]).sort()).toEqual(good.map((g) => g.mediaKey).sort());
    expect(body.source).toBe('ollama');
    onlyGood(body.results);
    expect(body.results[0].reason).toBe(`Like ${name}, it keeps the pressure on.`); // a real explanation survives
  });

  it.each(['fast', 'deep'])('ask (%s): clean tools, candidates, picks and cache', async (mode) => {
    const all = await stream(app, mode);
    const result = all.find(([e]) => e === 'result')[1];
    expect(result).toMatchObject({ source: 'ollama', mode });
    onlyGood(result.results);
    onlyGood(all.filter(([e]) => e === 'pick').map(([, p]) => p));
    expect(offered(chats().at(-1)).sort()).toEqual(good.map((g) => g.mediaKey).sort());
    expect((await ApiCache.find({ key: /^ai:/ }).lean()).every((c) => c.key.startsWith('ai:v3:ask:'))).toBe(true);
    if (mode === 'fast') return;
    expect(chats()[0].body.messages[0].content).toContain(`ACTIVE NOW: games only; nothing from ${name}, in any medium.`);
    const tools = chats()[1].body.messages.filter((x) => x.role === 'tool');
    expect(tools).toHaveLength(2);
    expect(tools[1].content).toContain('Half-Life 2');
    for (const t of tools) for (const d of [...banned, ...series]) expect(t.content).not.toContain(`${d.title} (`);
  });

  it.each(['switched off', 'down', 'left with one valid pick'])('fallback, model %s: same rules, real reasons', async (how) => {
    if (how === 'down') mode = 'error';
    if (how.startsWith('left')) picks = [...banned, good[0]].map((d) => ({ slug: d.mediaKey, reason: 'Fits.', matchTag: 'X' }));
    const result = (await stream(how === 'switched off' ? makeApp() : app, 'deep')).find(([e]) => e === 'result')[1];
    expect(result.source).toBe('fallback');
    onlyGood(result.results);
    for (const r of result.results) expect(r.reason).toMatch(new RegExp(`^Shares .+ with ${name}`));
  });
});
