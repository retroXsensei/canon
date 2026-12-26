import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import { makeApp, registerAgent } from './helpers/http.js';
import { connectTestDb, disconnectTestDb, clearDb, addMedia } from './helpers/setup.js';
import { ApiCache, FranchiseHub } from '../models/index.js';

// POST /api/ai/franchise-guide/:slug (SPEC §7.13.2) against a scripted Ollama.
let reply; // () => object | 'hang' | 500 | string (raw content)
let chats = [];
const stub = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'guide:latest' }] }));
    if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [] }));
    chats.push(JSON.parse(raw));
    const out = reply();
    if (out === 'hang') return undefined;
    if (out === 500) return void res.writeHead(500).end();
    res.end(JSON.stringify({ message: { role: 'assistant', content: typeof out === 'string' ? out : JSON.stringify(out) } }));
  });
});

let app;
let m;
beforeAll(async () => {
  await connectTestDb();
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  app = makeApp({ OLLAMA_URL: `http://127.0.0.1:${stub.address().port}`, OLLAMA_MODEL: 'guide', OLLAMA_TIMEOUT_MS: '300' });
});
afterAll(async () => {
  stub.closeAllConnections();
  await new Promise((r) => stub.close(r));
  await disconnectTestDb();
});

const step = (stage, media, why = 'A tense, generous way into the whole story.', tip = 'Play on standard and save often.') => ({ stage, mediaKey: media.mediaKey, why, tip });
const good = () => ({ tagline: 'From the mansion to the wider world.', steps: [step('Start Here', m.re2), step('Next Essential', m.re4), step('Deep Cut', m.film)] });
beforeEach(async () => {
  await clearDb();
  chats = [];
  reply = good;
  m = {
    zero: await addMedia('GAME', 'Resident Evil Zero', { year: 2002, overview: 'A train stops in the woods.' }),
    re2: await addMedia('GAME', 'Resident Evil 2', { year: 2019, avgPlaytimeHours: 9, overview: 'A rookie cop reaches Raccoon City.' }),
    re4: await addMedia('GAME', 'Resident Evil 4', { year: 2005, overview: 'An agent searches a village.' }),
    film: await addMedia('MOVIE', 'Resident Evil', { year: 2003, runtimeMinutes: 100, overview: 'A strike team enters the Hive.' }),
    show: await addMedia('TV', 'Infinite Darkness', { year: 2021, episodeCount: 4, seasonCount: 1 }),
    next: await addMedia('GAME', 'Resident Evil Veronica', { year: 2030, upcoming: true, releaseDate: null, releaseWindow: '2030' }),
  };
  await FranchiseHub.create({ slug: 'resident-evil', name: 'Resident Evil', description: 'Bioweapons', items: Object.values(m).map((d, i) => ({ mediaId: d._id, order: i + 1 })) });
});
const guide = (body = {}, { slug = 'resident-evil', on = app } = {}) => request(on).post(`/api/ai/franchise-guide/${slug}`).send(body);
const keys = (res) => res.body.steps.map((s) => s.mediaKey);

describe('POST /api/ai/franchise-guide/:slug', () => {
  it('returns the three-step path, limited to released titles of the hub', async () => {
    const res = await guide().expect(200);
    expect(res.body).toMatchObject({ slug: 'resident-evil', name: 'Resident Evil', focus: 'all', source: 'ollama', model: 'guide', cached: false, tagline: 'From the mansion to the wider world.' });
    expect(res.body.steps.map((s) => s.stage)).toEqual(['Start Here', 'Next Essential', 'Deep Cut']);
    expect(res.body.steps[0]).toEqual({ stage: 'Start Here', mediaKey: m.re2.mediaKey, why: 'A tense, generous way into the whole story.', tip: 'Play on standard and save often.', media: expect.objectContaining({ mediaKey: m.re2.mediaKey, title: 'Resident Evil 2', type: 'GAME' }) });
    expect(res.body.comingNext).toMatchObject({ mediaKey: m.next.mediaKey, upcoming: true });
    const offered = chats[0].format.properties.steps.items.properties.mediaKey.enum;
    expect(offered).toHaveLength(5);
    expect(offered).not.toContain(m.next.mediaKey);
    expect(chats[0].messages[1].content).not.toContain('Veronica');
  });

  it('serves the repeat from ApiCache, separately per focus', async () => {
    await guide().expect(200);
    const again = await guide({ focus: 'all' }).expect(200);
    expect(again.body).toMatchObject({ source: 'ollama', cached: true, steps: [{ mediaKey: m.re2.mediaKey }, {}, {}] });
    expect(chats).toHaveLength(1);
    expect((await ApiCache.find().lean()).map((c) => c.key)).toEqual([expect.stringMatching(/^ai:v2:guide:/)]);
    await guide({ focus: 'game' }).expect(200);
    expect(chats).toHaveLength(2);
    expect(chats[1].format.properties.steps.items.properties.mediaKey.enum.sort()).toEqual([m.zero, m.re2, m.re4].map((d) => d.mediaKey).sort());
  });

  it('puts steps in stage order and swaps out single sentences it cannot trust', async () => {
    reply = () => ({ tagline: '', steps: [step('Deep Cut', m.film, 'Ok.'), step('Start Here', m.re4, 'Resident Evil Zero opens on a stranded train at night.'), step('Next Essential', m.re2, undefined, 'Won every award in 1987, so go in fresh.')] });
    const { body } = await guide().expect(200);
    expect(body.source).toBe('ollama');
    expect(body.steps.map((s) => s.mediaKey)).toEqual([m.re4.mediaKey, m.re2.mediaKey, m.film.mediaKey]);
    expect(body.steps[0].why).not.toContain('Zero'); // that is another card's story
    expect(body.steps[1].tip).toBe('Set aside about 9 hours.'); // no roster title is from 1987
    expect(body.steps[2].why).toMatch(/another side of Resident Evil/);
    expect(body.tagline).toMatch(/^Start with /);
  });

  it('checks "the first game" and release years against the roster', async () => {
    const claim = 'This is the first game in the series, a solid foundation.';
    reply = () => ({ ...good(), steps: [step('Start Here', m.re2, claim, 'Look for the 2005 version of this one.'), step('Next Essential', m.zero, claim, 'It came out in 2002, so expect fixed cameras.'), step('Deep Cut', m.film)] });
    const { body } = await guide().expect(200);
    expect(body.steps[0]).toMatchObject({ why: 'A clear place to begin with Resident Evil, from 2019.', tip: 'Set aside about 9 hours.' });
    expect(body.steps[1]).toMatchObject({ why: claim, tip: 'It came out in 2002, so expect fixed cameras.' });
  });

  it('never offers a re-release next to the game itself', async () => {
    const extra = await addMedia('GAME', 'Resident Evil 4 - Gold Edition', { year: 2024 });
    await FranchiseHub.updateOne({ slug: 'resident-evil' }, { $push: { items: { mediaId: extra._id, order: 9 } } });
    await guide().expect(200);
    expect(chats[0].format.properties.steps.items.properties.mediaKey.enum).not.toContain(extra.mediaKey);
  });

  it('does not pass a copied synopsis off as a reason', async () => {
    reply = () => ({ ...good(), steps: [step('Start Here', m.re2, 'A rookie cop reaches Raccoon City.'), ...good().steps.slice(1)] });
    const { body } = await guide().expect(200);
    expect(body.steps[0]).toMatchObject({ mediaKey: m.re2.mediaKey, why: 'A clear place to begin with Resident Evil, from 2019.' });
  });

  it.each([
    ['invents a key', () => ({ ...good(), steps: [...good().steps.slice(0, 2), step('Deep Cut', { mediaKey: 'game-999999' })] })],
    ['picks an unreleased title', () => ({ ...good(), steps: [step('Start Here', m.next), ...good().steps.slice(1)] })],
    ['repeats a title', () => ({ ...good(), steps: [step('Start Here', m.re2), step('Next Essential', m.re2), step('Deep Cut', m.film)] })],
    ['stops early', () => ({ ...good(), steps: good().steps.slice(0, 1) })],
    ['returns nonsense', () => 'not json {'],
    ['answers 500', () => 500],
    ['times out', () => 'hang'],
  ])('falls back, uncached, when Ollama %s', async (_name, bad) => {
    reply = bad;
    const { body } = await guide().expect(200);
    expect(body).toMatchObject({ source: 'fallback', model: null, cached: false });
    expect(body.steps).toHaveLength(3);
    expect(await ApiCache.countDocuments()).toBe(0);
  });

  it('works with the AI off: best rated first, then the next best, then another medium', async () => {
    const off = makeApp();
    const agent = await registerAgent(off, 'guidefan');
    await agent.put(`/api/logs/${m.re4.mediaKey}`).send({ status: 'COMPLETED', rating: 10 }).expect(201);
    await agent.put(`/api/logs/${m.re2.mediaKey}`).send({ status: 'COMPLETED', rating: 9 }).expect(201);
    const res = await guide({}, { on: off }).expect(200);
    expect(keys(res)).toEqual([m.re4.mediaKey, m.re2.mediaKey, m.film.mediaKey]);
    expect(res.body.steps[0].why).toBe('A good place to begin with Resident Evil: 5.0★ from 1 Canon rating.');
    expect(res.body.steps[2].tip).toBe('Set aside 1 h 40 min.');
    expect(keys(await guide({}, { on: off }))).toEqual(keys(res)); // deterministic
    const tv = await guide({ focus: 'tv' }, { on: off }).expect(200);
    expect(tv.body.steps).toMatchObject([{ stage: 'Start Here', mediaKey: m.show.mediaKey, tip: 'Set aside 4 episodes over 1 season.' }]);
  });

  it('answers with no steps when nothing is released for the focus', async () => {
    await FranchiseHub.create({ slug: 'soon', name: 'Soon', description: '', items: [{ mediaId: m.show._id, order: 1 }, { mediaId: m.next._id, order: 2 }] });
    const { body } = await guide({ focus: 'game' }, { slug: 'soon' }).expect(200);
    expect(body).toMatchObject({ source: 'fallback', steps: [], comingNext: { title: 'Resident Evil Veronica' } });
    expect(chats).toHaveLength(0);
  });

  it('serves a three-title hub that mixes media (cyberpunk), with and without the model', async () => {
    const trio = [await addMedia('GAME', 'Cyberpunk 2077', { year: 2020 }), await addMedia('GAME', 'Cyberpunk 2077: Phantom Liberty', { year: 2023 }), await addMedia('TV', 'Cyberpunk: Edgerunners', { year: 2022 })];
    await FranchiseHub.create({ slug: 'cyberpunk', name: 'Cyberpunk', description: 'Night City', items: trio.map((d, i) => ({ mediaId: d._id, order: i + 1 })) });
    reply = () => ({ tagline: 'Welcome to Night City.', steps: [step('Start Here', trio[2]), step('Next Essential', trio[0]), step('Deep Cut', trio[1])] });
    for (const [on, source] of [[app, 'ollama'], [makeApp(), 'fallback']]) {
      const { body } = await request(on).post('/api/ai/franchise-guide/cyberpunk').send({ focus: 'all' }).expect(200);
      expect(body).toMatchObject({ slug: 'cyberpunk', source });
      expect(body.steps.map((s) => s.mediaKey).sort()).toEqual(trio.map((d) => d.mediaKey).sort());
    }
    expect((await request(app).post('/api/ai/franchise-guide/cyberpunk').send({ focus: 'tv' }).expect(200)).body.steps).toHaveLength(1);
  });

  it('404, 400, 415 and 429 use the shared error shape', async () => {
    expect((await guide({}, { slug: 'no-such-hub' }).expect(404)).body.error.code).toBe('NOT_FOUND');
    expect((await guide({ focus: 'book' }).expect(400)).body.error.details.fields).toHaveProperty('focus');
    expect((await guide({ focus: 'all', admin: true }).expect(400)).body.error.details.fields).toHaveProperty('admin');
    await request(app).post('/api/ai/franchise-guide/resident-evil').send('focus=all').expect(415);
    const tight = makeApp({}, { auth: 1000, search: 1000, ai: 1, api: 1000 });
    await guide({}, { on: tight }).expect(200);
    expect((await guide({}, { on: tight }).expect(429)).body.error.code).toBe('RATE_LIMITED');
  });
});
