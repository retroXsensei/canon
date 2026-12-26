import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import { makeApp, registerAgent } from './helpers/http.js';
import { connectTestDb, disconnectTestDb, clearDb, addMedia, testConfig } from './helpers/setup.js';
import { decideProfile, reportSpeed } from '../services/aiProfile.js';
import { completePicks, runTool } from '../services/aiAgent.js';
import { readIntent } from '../services/aiIntent.js';
import { loadIndex } from '../services/aiSimilar.js';
import { chatStream } from '../services/ollamaStream.js';
import { validateAiAsk, validateAiCompare } from '../../shared/validation.js';

// A scripted Ollama that streams NDJSON (SPEC §7.13). `script` holds one reply per /api/chat call, in order.
let script = [];
let chats = [];
let capabilities = ['completion', 'tools', 'thinking'];
const say = (message) => ({ message: { role: 'assistant', content: '', ...message }, done: false });
const end = (reason = 'stop') => ({ message: { role: 'assistant', content: '' }, done: true, done_reason: reason, eval_count: 40, eval_duration: 1e9 });
const stub = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const json = (obj) => res.end(JSON.stringify(obj));
    if (req.url === '/api/tags') return json({ models: [{ name: 'stream-model:latest' }, { name: 'plain-model:latest' }] });
    if (req.url === '/api/show') return json({ capabilities: JSON.parse(raw).model === 'plain-model' ? ['completion'] : capabilities });
    if (req.url === '/api/ps') return json({ models: [] });
    chats.push(JSON.parse(raw));
    const reply = script.shift() ?? 'hang';
    if (reply === 'hang') return undefined;
    if (reply === 500) return void res.writeHead(500).end();
    // Split mid-line on purpose: a real socket does not respect line ends.
    const body = reply.map((l) => `${JSON.stringify(l)}\n`).join('');
    res.write(body.slice(0, 25));
    return void setTimeout(() => res.end(body.slice(25)), 5);
  });
});

/** Parses the SSE body into [event, data] pairs. */
const frames = (res) =>
  res.text
    .split('\n\n')
    .filter(Boolean)
    .map((f) => {
      const [event, data] = f.split('\n');
      return [event.slice(7), JSON.parse(data.slice(6))];
    });
const of = (all, name) => all.filter(([e]) => e === name).map(([, d]) => d);
const post = async (agent, path, body) => frames(await agent.post(`/api/ai/${path}`).send(body).buffer(true).parse((res, cb) => {
  let text = '';
  res.setEncoding('utf8');
  res.on('data', (c) => (text += c));
  res.on('end', () => {
    res.text = text;
    cb(null, text);
  });
}).expect(200));

let base;
let app;
let memento;
let zodiac;
let game;
beforeAll(async () => {
  await connectTestDb();
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${stub.address().port}`;
  app = makeApp({ OLLAMA_URL: base, OLLAMA_MODEL: 'stream-model', OLLAMA_TIMEOUT_MS: '300' });
});
afterAll(async () => {
  stub.closeAllConnections();
  await new Promise((r) => stub.close(r));
  await disconnectTestDb();
});
beforeEach(async () => {
  await clearDb();
  script = [];
  chats = [];
  capabilities = ['completion', 'tools', 'thinking'];
  memento = await addMedia('MOVIE', 'Memento', { genres: ['Mystery', 'Thriller'], runtimeMinutes: 113, overview: 'A man without short-term memory hunts a killer using tattoos and polaroids.' });
  await addMedia('MOVIE', 'Primer', { genres: ['Science Fiction', 'Thriller'], runtimeMinutes: 77, overview: 'Engineers accidentally build a time machine inside a garage.' });
  zodiac = await addMedia('MOVIE', 'Zodiac', { genres: ['Mystery', 'Crime', 'Thriller'], runtimeMinutes: 157, overview: 'A cartoonist becomes obsessed with an unsolved murder case.' });
  game = await addMedia('GAME', 'Return of the Obra Dinn', { genres: ['Mystery', 'Puzzle'], avgPlaytimeHours: 9, overview: 'An insurance inspector reconstructs a lost ship.' });
});

const answerOf = (picks, extra = {}) => [say({ content: JSON.stringify({ summary: 'Three puzzles worth a quiet night.', picks, followUps: ['Shorter please', 'Something funnier', 'Colder and stranger'], ...extra }) }), end()];
const pick = (m, reason, matchTag = 'Mystery') => ({ slug: m.mediaKey, reason, matchTag });

describe('POST /api/ai/ask', () => {
  it('fast mode: streams grounded picks, then one result with follow-ups, and never asks for thinking', async () => {
    script = [answerOf([pick(memento, 'Tattoos and polaroids stand in for a memory.', 'KILLER HUNT'), { slug: 'movie-999', reason: 'Made up entirely here.', matchTag: 'X' }, pick(zodiac, 'Obsession with an unsolved case eats a life.', 'Corporate Dystopia')])];
    const all = await post(request(app), 'ask', { query: 'a mystery that needs attention', limit: 3 });
    expect(all[0]).toEqual(['meta', { source: 'ollama', model: 'stream-model', profile: 'full', profileReason: 'set in OLLAMA_PROFILE', mode: 'fast', canThink: true }]);
    expect(of(all, 'pick').map((p) => p.title)).toEqual(['Memento', 'Zodiac']);
    const [result] = of(all, 'result');
    expect(result).toMatchObject({ source: 'ollama', cached: false, mode: 'fast', summary: 'Three puzzles worth a quiet night.', followUps: ['Shorter please', 'Something funnier', 'Colder and stranger'] });
    expect(result.results).toHaveLength(2); // never padded with titles the model did not choose
    expect(result.results[0].matchTag).toBe('Killer Hunt');
    expect(result.results[1].matchTag).toBe('Mystery'); // a tag from nowhere is replaced
    expect(chats).toHaveLength(1);
    expect(chats[0]).toMatchObject({ stream: true, think: false, options: { num_ctx: 4096 } });
    expect(chats[0]).not.toHaveProperty('tools');
  });

  it('Deep Think: streams reasoning, runs the tool the model chose on the real catalog, and shows its rows to the model', async () => {
    script = [
      [say({ thinking: 'They want a ' }), say({ thinking: 'puzzle.' }), say({ tool_calls: [{ function: { name: 'search_catalog', arguments: { words: 'unsolved case', genres: ['Mystery'], medium: 'MOVIE', max_hours: 2 } } }] }), end()],
      [say({ thinking: 'Memento is tighter.' }), end()],
      answerOf([pick(memento, 'Tattoos and polaroids stand in for a memory.'), pick(zodiac, 'Obsession with an unsolved case eats a life.')]),
    ];
    const all = await post(request(app), 'ask', { query: 'an unsolved case', mode: 'deep' });
    expect(of(all, 'thinking').map((t) => t.text).join('')).toContain('They want a puzzle.');
    const tool = of(all, 'step').find((s) => s.by === 'model');
    expect(tool).toEqual({ tool: 'search_catalog', label: 'unsolved case · Mystery · ≤ 2 h', count: 1, by: 'model' }); // Zodiac is 2.6 h, the game is not a film, Primer has nothing to do with it
    expect(chats[0]).toMatchObject({ think: true });
    expect(chats[0].tools.map((t) => t.function.name)).toEqual(['search_catalog', 'similar_to']);
    expect(chats[1].messages.at(-1)).toMatchObject({ role: 'tool', tool_name: 'search_catalog' });
    expect(chats[1].messages.at(-1).content).toContain('Memento (2020, film, Mystery/Thriller, 1.9 h)');
    expect(chats[2].messages[1].content).toContain('YOUR NOTES:');
    expect(of(all, 'result')[0]).toMatchObject({ mode: 'deep', source: 'ollama' });
  });

  it('asks for just the tool call when the thinking budget runs out first', async () => {
    script = [
      [say({ thinking: 'Rambling on and on' }), end('length')],
      [say({ tool_calls: [{ function: { name: 'similar_to', arguments: { title: 'Memento' } } }] }), end()],
      [say({ thinking: 'Good.' }), end()],
      answerOf([pick(zodiac, 'Obsession with an unsolved case eats a life.')]),
    ];
    const all = await post(request(app), 'ask', { query: 'films like Memento', mode: 'deep' });
    expect(chats[1]).toMatchObject({ think: false });
    expect(of(all, 'step').find((s) => s.by === 'model')).toMatchObject({ tool: 'similar_to', label: 'Memento' });
    expect(of(all, 'result')[0].results.map((r) => r.title)).not.toContain('Memento'); // asked for its neighbours
  });

  it('replays a saved answer with its reasoning, and falls back to fast on a model that cannot think', async () => {
    script = [[say({ thinking: 'Hmm.' }), end()], answerOf([pick(memento, 'Tattoos and polaroids stand in for a memory.'), pick(zodiac, 'Obsession with an unsolved case eats a life.')])];
    await post(request(app), 'ask', { query: 'memory puzzles', mode: 'deep' });
    const again = await post(request(app), 'ask', { query: 'memory  puzzles', mode: 'deep' });
    expect(of(again, 'result')[0].cached).toBe(true);
    expect(of(again, 'thinking')[0].text).toContain('Hmm.');
    expect(chats).toHaveLength(2);

    script = [answerOf([pick(memento, 'Tattoos and polaroids stand in for a memory.'), pick(zodiac, 'Obsession with an unsolved case eats a life.')])];
    const plain = await post(request(makeApp({ OLLAMA_URL: base, OLLAMA_MODEL: 'plain-model' })), 'ask', { query: 'memory puzzles', mode: 'deep' });
    expect(plain[0][1]).toMatchObject({ mode: 'fast', canThink: false });
    expect(chats.at(-1)).not.toHaveProperty('think');
  });

  it('a follow-up keeps the earlier mood, skips what was shown and honours a medium named in words', async () => {
    script = [answerOf([pick(game, 'An inspector rebuilds a lost ship by deduction.')])];
    const all = await post(request(app), 'ask', { query: 'same mood, but a game', previous: { query: 'a twisty mystery', keys: [memento.mediaKey] } });
    expect(of(all, 'result')[0].results.map((r) => r.type)).toEqual(['GAME']);
    expect(chats[0].messages[1].content).toContain('EARLIER REQUEST: a twisty mystery');
    expect(chats[0].messages[1].content).not.toContain(memento.mediaKey);
  });

  it('never shows the question back as a tag', async () => {
    script = [answerOf([pick(memento, 'Polaroids replace a broken memory.', 'A_quiet_mystery_for_tonight')])];
    const all = await post(request(app), 'ask', { query: 'a quiet mystery for tonight' });
    expect(of(all, 'pick')[0].matchTag).not.toMatch(/_|quiet mystery for/i);
  });

  it('replaces a reason that claims a fact from the request the title does not have', async () => {
    script = [answerOf([pick(zodiac, 'A gripping tale of polaroids and dread.'), pick(memento, 'Polaroids replace a broken memory.')])];
    const all = await post(request(app), 'ask', { query: 'something about polaroids' });
    const [z, m] = of(all, 'result')[0].results;
    expect(z.reason).not.toMatch(/polaroids and dread/);
    expect(m.reason).toBe('Polaroids replace a broken memory.');
  });

  it.each([
    ['hangs', ['hang']],
    ['answers 500', [500]],
    ['returns nonsense', [[say({ content: 'not json' }), end()]]],
    ['drops the stream', [[say({ content: '{"summary":' })]]],
    ['reports an error', [[{ error: 'out of memory' }]]],
    ['rejects its own pick', 'reject'],
  ])('degrades to Smart Match with a notice when Ollama %s', async (_name, plan) => {
    script = plan === 'reject' ? [answerOf([pick(memento, "This title doesn't fit the request at all.")])] : plan;
    const all = await post(request(app), 'ask', { query: 'a twisty mystery' });
    expect(of(all, 'notice')).toHaveLength(1);
    expect(of(all, 'result')[0]).toMatchObject({ source: 'fallback', model: null });
    expect(of(all, 'result')[0].results.length).toBeGreaterThan(0);
  });

  it('works with the AI switched off or nothing to show, and rejects bad input as JSON', async () => {
    const off = await post(request(makeApp()), 'ask', { query: 'a dark twist', mode: 'deep' });
    expect(off[0][1]).toMatchObject({ source: 'fallback', mode: 'fast' });
    expect(of(off, 'result')[0].followUps).toHaveLength(3);
    const none = await post(request(app), 'ask', { query: 'arcade break', playableOnly: true });
    expect(of(none, 'result')[0]).toMatchObject({ results: [], followUps: [] });
    const bad = await request(app).post('/api/ai/ask').send({ query: 'ok then', mode: 'slow' }).expect(400);
    expect(bad.body.error.details.fields).toHaveProperty('mode');
  });
});

describe('POST /api/ai/compare', () => {
  const verdict = (winner, headline = 'Memento wins because one evening is all it needs from you.') => [say({ content: JSON.stringify({ winner, headline, verdicts: [{ slug: memento.mediaKey, bestFor: 'A focused night', watchOut: 'Needs attention' }] }) }), end()];

  it('sends facts from MongoDB first, then a grounded verdict', async () => {
    const agent = await registerAgent(app, 'judge');
    await agent.put(`/api/logs/${memento.mediaKey}`).send({ status: 'COMPLETED', rating: 9 }).expect(201);
    script = [[say({ thinking: 'Memento is shorter.' }), end()], verdict(memento.mediaKey)];
    const all = await post(agent, 'compare', { keys: [memento.mediaKey, zodiac.mediaKey], occasion: 'one short evening', mode: 'deep' });
    expect(all.map(([e]) => e)).toEqual(['meta', 'facts', 'thinking', 'verdict']);
    const [a, b] = of(all, 'facts')[0].titles;
    expect(a).toMatchObject({ hours: 1.9, rating: { stars: 4.5, count: 1 }, sharedGenres: ['Mystery', 'Thriller'] });
    expect(b).toMatchObject({ hours: 2.6, rating: null });
    expect(a).not.toHaveProperty('score');
    const [v] = of(all, 'verdict');
    expect(v).toMatchObject({ source: 'ollama', winner: memento.mediaKey, headline: 'Memento wins because one evening is all it needs from you.' });
    expect(v.verdicts[0].bestFor).toBe('A focused night');
    expect(v.verdicts[1].bestFor).toMatch(/Anyone after/); // the title the model skipped
  });

  it('replaces an empty headline, and falls back when the winner is not in the match or the AI is off', async () => {
    script = [verdict(memento.mediaKey, 'Memento'), verdict('movie-1')];
    const body = { keys: [memento.mediaKey, zodiac.mediaKey] };
    expect(of(await post(request(app), 'compare', body), 'verdict')[0].headline).toMatch(/edges out/);
    expect(of(await post(request(app), 'compare', body), 'verdict')[0].source).toBe('fallback');
    expect(of(await post(request(makeApp()), 'compare', { ...body, occasion: 'something dark and short' }), 'verdict')[0]).toMatchObject({ source: 'fallback' });
  });

  it('404 for an unknown title, 400 for a bad line-up', async () => {
    expect((await request(app).post('/api/ai/compare').send({ keys: [memento.mediaKey, 'movie-424242'] }).expect(404)).body.error.code).toBe('NOT_FOUND');
    await request(app).post('/api/ai/compare').send({ keys: [memento.mediaKey, memento.mediaKey] }).expect(400);
  });
});

describe('the parts underneath', () => {
  it('picks a profile from power, GPU memory and measured speed', () => {
    const calm = { setting: 'auto', onBattery: false, freeVramMiB: 7000, mainLoaded: false, slowRecently: false };
    expect(decideProfile(calm).name).toBe('full');
    expect(decideProfile({ ...calm, freeVramMiB: null }).name).toBe('full');
    expect(decideProfile({ ...calm, onBattery: true })).toEqual({ name: 'eco', reason: 'on battery' });
    expect(decideProfile({ ...calm, freeVramMiB: 900 }).reason).toBe('GPU memory in use');
    expect(decideProfile({ ...calm, freeVramMiB: 900, mainLoaded: true }).name).toBe('full'); // that memory is our own model
    expect(decideProfile({ ...calm, slowRecently: true }).reason).toBe('GPU is busy');
    expect(decideProfile({ ...calm, setting: 'full', onBattery: true }).name).toBe('full');
    expect(() => testConfig({ OLLAMA_PROFILE: 'turbo' })).toThrow(/OLLAMA_PROFILE/);
  });

  it('sends the next question to the small model after a slow answer from the big one', async () => {
    const auto = makeApp({ OLLAMA_URL: base, OLLAMA_MODEL: 'stream-model', OLLAMA_ECO_MODEL: 'plain-model', OLLAMA_PROFILE: 'auto' });
    reportSpeed('full', 3);
    expect((await request(auto).get('/api/ai/status').expect(200)).body).toMatchObject({ model: 'plain-model', profile: 'eco' });
  });

  it('reads finished picks out of half-written JSON', () => {
    const half = '{"summary":"x","picks":[{"slug":"a","reason":"has } and \\" inside"},{"slug":"b"},{"slug":"c","rea';
    expect(completePicks(half).map((p) => p.slug)).toEqual(['a', 'b']);
    expect(completePicks('{"summary":"')).toEqual([]);
  });

  it('treats tool arguments as untrusted', async () => {
    const index = await loadIndex();
    const input = { medium: 'MOVIE', playableOnly: false, taste: null, index, intent: readIntent('anything', index) };
    expect((await runTool({ name: 'search_catalog', args: { words: 7, genres: 'x', medium: 'GAME', max_hours: 'many' } }, input)).rows.every((r) => r.type === 'MOVIE')).toBe(true);
    expect(await runTool({ name: 'similar_to', args: { title: 'Nope Nope' } }, input)).toMatchObject({ rows: [] });
    expect(await runTool({ name: 'drop_database', args: null }, input)).toMatchObject({ rows: [], note: 'Unknown tool.' });
  });

  it('refuses to stream when disabled', async () => {
    await expect(chatStream({ url: null }, {})).rejects.toThrow(/disabled/);
  });

  it('validates both bodies', () => {
    expect(validateAiAsk({ query: 'dark sci-fi' }).value).toMatchObject({ mode: 'fast', limit: 6, previous: null });
    expect(validateAiAsk({ query: 'dark sci-fi', previous: { query: 'x', keys: ['nope'] } }).errors).toHaveProperty('previous');
    expect(validateAiAsk({ query: 'dark sci-fi', previous: 'x' }).errors).toHaveProperty('previous');
    expect(validateAiAsk({ query: 'dark sci-fi', extra: 1 }).errors).toHaveProperty('extra');
    expect(validateAiCompare({ keys: ['movie-1', 'tv-2'] }).value).toEqual({ keys: ['movie-1', 'tv-2'], occasion: '', mode: 'fast' });
    expect(validateAiCompare({ keys: ['movie-1'] }).errors).toHaveProperty('keys');
    expect(validateAiCompare({ keys: 'movie-1', occasion: 'x'.repeat(241) }).errors).toMatchObject({ keys: expect.any(String), occasion: expect.any(String) });
  });
});
