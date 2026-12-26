import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import { makeApp } from './helpers/http.js';
import { connectTestDb, disconnectTestDb, clearDb, addMedia } from './helpers/setup.js';
import { FranchiseHub } from '../models/index.js';
import { runTool } from '../services/aiAgent.js';
import { parseQuery, readIntent } from '../services/aiIntent.js';
import { claimsTheme, loadIndex, neighbours } from '../services/aiSimilar.js';

// "like X, but not X" (SPEC §7.13). The stub answers both chat styles and hands back whatever picks a test scripts.
const Q = 'find me a game like resident evil, make sure it is not resident evil';
let picks = () => [];
let chats = [];
let down = false;
const stub = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'stub:latest' }] }));
    if (req.url === '/api/show') return res.end(JSON.stringify({ capabilities: ['completion'] }));
    if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [] }));
    const body = JSON.parse(raw);
    chats.push(body);
    if (down) return void res.writeHead(500).end();
    const content = JSON.stringify({ summary: 'Dread, scarce ammo and things in the dark.', picks: picks(), followUps: ['Shorter please', 'Less gore', 'Colder and stranger'] });
    res.end(`${JSON.stringify({ message: { role: 'assistant', content }, done: true, done_reason: 'stop' })}\n`);
  });
});

const HORROR = 'Fight for survival in this survival horror game.';
let app;
let base;
/** @type {Record<string, any>} */
let m;
beforeAll(async () => {
  await connectTestDb();
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${stub.address().port}`;
  app = makeApp({ OLLAMA_URL: base, OLLAMA_MODEL: 'stub', OLLAMA_TIMEOUT_MS: '2000' });
});
afterAll(async () => {
  stub.closeAllConnections();
  await new Promise((r) => stub.close(r));
  await disconnectTestDb();
});
beforeEach(async () => {
  await clearDb();
  chats = [];
  down = false;
  picks = () => [];
  const game = (title, overview, extra) => addMedia('GAME', title, { genres: ['Action', 'Adventure'], overview, ...extra });
  m = {
    re2: await game('Resident Evil 2', `${HORROR} Zombies overrun Raccoon City after a virus outbreak.`),
    re4: await game('Resident Evil 4', `${HORROR} Villagers infected by a parasite hunt an agent.`),
    village: await game('Biohazard Village', `${HORROR} A father searches a village of monsters.`), // in the hub, but the name is not in the title
    reFilm: await addMedia('MOVIE', 'Resident Evil', { genres: ['Horror', 'Action'], overview: 'A virus outbreak turns workers into zombies.' }),
    sh2: await game('Silent Hill 2', 'A widower walks into a fog-bound town. Psychological horror with monsters shaped by guilt.'),
    isolation: await game('Alien: Isolation', 'An action-survival horror game. One creature hunts an engineer across a dying station.'),
    tlou: await game('The Last of Us', 'A smuggler and a girl cross a country of infected after a fungal pandemic.'),
    dead: await game('Dead Space', 'A ship systems engineer cuts through undead crew. Horror in zero gravity.'),
    left: await game('Left 4 Dead', 'Four survivors shoot through zombies in a co-operative campaign.'),
    cyber: await game('Cyberpunk 2077', 'A mercenary chases an implant in a neon megacity ruled by corporations. Evil never sleeps.'),
    farm: await addMedia('GAME', 'Stardew Valley', { genres: ['Simulation'], overview: 'Restore an old farm and befriend the village.' }),
  };
  await FranchiseHub.create({ slug: 'resident-evil', name: 'Resident Evil', description: 'Bioweapons', items: [m.re2, m.re4, m.village, m.reFilm].map((d, i) => ({ mediaId: d._id, order: i + 1 })) });
});

const RE = () => [m.re2, m.re4, m.village, m.reFilm].map((d) => d.mediaKey);
const noResidentEvil = (keys) => expect(keys.filter((k) => RE().includes(k))).toEqual([]);
const ask = async (a = app, body = {}) => {
  const res = await request(a).post('/api/ai/ask').send({ query: Q, ...body }).buffer(true).parse((r, cb) => {
    let text = '';
    r.setEncoding('utf8').on('data', (c) => (text += c)).on('end', () => cb(null, text));
  }).expect(200);
  return res.body.split('\n\n').filter(Boolean).map((f) => [f.match(/^event: (\w+)/)[1], JSON.parse(f.slice(f.indexOf('data: ') + 6))]);
};
const resultOf = (frames) => frames.find(([e]) => e === 'result')[1];
const pick = (d, reason, matchTag = 'Survival Horror') => ({ slug: d.mediaKey, reason, matchTag });

describe('the reported request: like Resident Evil, but not Resident Evil', () => {
  it('discover: no Resident Evil among candidates, and the similar games are the ones offered', async () => {
    picks = () => [pick(m.re4, 'The best Resident Evil of them all.'), pick(m.sh2, 'Like Resident Evil, Silent Hill 2 traps you in claustrophobic survival horror.'), pick(m.isolation, 'One creature hunts you across a dying station.')];
    const { body } = await request(app).post('/api/ai/discover').send({ query: Q }).expect(200);
    const offered = chats[0].format.properties.picks.items.properties.slug.enum;
    noResidentEvil(offered);
    for (const d of [m.sh2, m.isolation, m.tlou, m.dead, m.left]) expect(offered).toContain(d.mediaKey);
    expect(offered).not.toContain(m.cyber.mediaKey); // "evil" in a synopsis is not a likeness
    expect(chats[0].messages[1].content).toMatch(/LIKE: Resident Evil \(what they share: .*horror.*\)\nNEVER: Resident Evil\nONLY: games/);
    expect(body.source).toBe('ollama');
    // The model named a banned title anyway: dropped, and nothing is padded in to replace it.
    expect(body.results.map((r) => r.mediaKey)).toEqual([m.sh2.mediaKey, m.isolation.mediaKey]);
    expect(body.results[0].reason).toBe('Like Resident Evil, Silent Hill 2 traps you in claustrophobic survival horror.');
  });

  it('ask: keeps comparisons with the named title, replaces a reason that passes the card off as it', async () => {
    picks = () => [
      pick(m.isolation, 'Like Resident Evil, it rations every bullet while survival horror closes in.'),
      pick(m.dead, 'Resident Evil fans will know this dread, moved into zero gravity.', 'Resident Evil'),
      pick(m.sh2, 'A fresh entry in the Resident Evil series with fixed cameras.'),
      pick(m.tlou, 'Resident Evil 4 follows an agent through a cursed place.'),
      pick(m.re2, 'A virus outbreak in Raccoon City.'),
    ];
    const frames = await ask();
    const { results, source } = resultOf(frames);
    expect(source).toBe('ollama');
    noResidentEvil([...results, ...frames.filter(([e]) => e === 'pick').map(([, p]) => p)].map((r) => r.mediaKey));
    const by = Object.fromEntries(results.map((r) => [r.mediaKey, r]));
    expect(by[m.isolation.mediaKey].reason).toBe('Like Resident Evil, it rations every bullet while survival horror closes in.');
    expect(by[m.dead.mediaKey].reason).toMatch(/^Resident Evil fans/);
    expect(by[m.dead.mediaKey].matchTag).not.toMatch(/Resident/); // the reference is not a tag
    expect(by[m.sh2.mediaKey].reason).toMatch(/^Shares .* with Resident Evil/);
    expect(by[m.tlou.mediaKey].reason).toMatch(/^Shares .* with Resident Evil/);
    expect(JSON.stringify(results)).not.toMatch(/Matches “|"Rated /);
    expect(frames.find(([e]) => e === 'step')[1].label).toBe('games like Resident Evil, nothing from Resident Evil');
  });

  it('everyday words shared with one other candidate do not cost a reason its place', async () => {
    for (let i = 0; i < 6; i++) await addMedia('TV', `Filler ${i}`, { overview: 'A classic with a strong core and a rich atmosphere.' });
    await addMedia('GAME', 'Dread Harbour', { genres: ['Action', 'Adventure'], overview: `${HORROR} A classic with a strong core and rich atmosphere, a lighthouse and a hermit.` });
    const honest = 'A classic with a strong core: monsters, guilt and a thick atmosphere.';
    picks = () => [pick(m.sh2, honest), pick(m.isolation, 'A hermit guards a lighthouse.')];
    const { results } = resultOf(await ask());
    expect(results[0].reason).toBe(honest);
    expect(results[1].reason).toMatch(/^Shares /); // another title's plot
  });

  it.each([['switched off', false], ['failing', true]])('fallback with the AI %s: only similar games, with a real reason each', async (_n, broken) => {
    down = broken;
    const { source, results } = resultOf(await ask(broken ? app : makeApp()));
    expect(source).toBe('fallback');
    noResidentEvil(results.map((r) => r.mediaKey));
    expect(results.length).toBeGreaterThanOrEqual(4);
    expect(results.map((r) => r.title)).not.toContain('Cyberpunk 2077');
    for (const r of results) expect(r.reason).toMatch(/^Shares .+ with Resident Evil/);
  });

  it('stores answers under the v3 cache key and serves the repeat from it', async () => {
    picks = () => [pick(m.sh2, 'Fog, guilt and monsters.'), pick(m.isolation, 'One creature hunts you across a dying station.')];
    await ask();
    expect(resultOf(await ask()).cached).toBe(true);
    const { ApiCache } = await import('../models/index.js');
    expect((await ApiCache.find().lean()).every((c) => c.key.startsWith('ai:v3:'))).toBe(true);
  });

  it('an exclusion survives a follow-up, and binds the tools and every medium', async () => {
    picks = () => [pick(m.sh2, 'Fog, guilt and monsters.'), pick(m.isolation, 'One creature hunts you across a dying station.')];
    await ask(app, { query: 'something shorter tonight', previous: { query: Q, keys: [] } });
    noResidentEvil(chats[0].format.properties.picks.items.properties.slug.enum);
    const index = await loadIndex();
    const input = { medium: 'ALL', playableOnly: false, taste: null, index, intent: readIntent(Q, index) };
    for (const call of [{ name: 'search_catalog', args: { words: 'resident evil virus zombies' } }, { name: 'similar_to', args: { title: 'Resident Evil' } }]) {
      const { rows } = await runTool(call, input);
      expect(rows.length).toBeGreaterThan(0);
      noResidentEvil(rows.map((r) => r.mediaKey));
    }
  });
});

describe('reading a request', () => {
  const read = async (q) => {
    const index = await loadIndex();
    const i = readIntent(q, index);
    return { like: i.anchors.map((a) => a.label), never: i.banned, medium: i.medium, out: index.docs.filter(i.bans).map((d) => d.title), positive: i.positive };
  };

  it.each([
    ['a zombie game but not resident evil'],
    ['zombie game, no resident evil please'],
    ['zombies without resident evil'],
    ['any horror except resident evil'],
    ['horror excluding resident evil'],
    ['anything but resident evil'],
    ["horror, don't include resident evil"],
    ["horror, make sure it isn't resident evil"],
    ['horror, nothing from Resident Evil'],
  ])('%s: rules out the whole franchise', async (q) => {
    const { like, never, out } = await read(q);
    expect(like).toEqual([]);
    expect(never).toEqual(['Resident Evil']);
    expect(out.sort()).toEqual(['Biohazard Village', 'Resident Evil', 'Resident Evil 2', 'Resident Evil 4']);
  });

  it.each([
    ['something like dead space', ['Dead Space'], [], 'ALL'],
    ['a film similar to Alien: Isolation', ['Alien: Isolation'], [], 'MOVIE'],
    ['a game with the vibe of stardew valley, no romance', ['Stardew Valley'], ['romance'], 'GAME'],
    ['like dead space and silent hill 2 but not the last of us or left 4 dead', ['Dead Space', 'Silent Hill 2'], ['The Last of Us', 'Left 4 Dead'], 'ALL'],
    ['not a movie, something scary', [], ['movie'], 'ALL'],
    ["I'd like dead space", [], [], 'ALL'], // a wish, not a comparison
    ["I'm not sure what to play", [], [], 'ALL'],
    ['a fantasy epic, not too long', [], [], 'ALL'],
    ["a game like no man's sky", [], [], 'GAME'], // not in the catalog, and not an exclusion
    // The medium asked for, not the one that describes the reference or the exclusion.
    ['games similar to the resident evil series', ['Resident Evil'], [], 'GAME'],
    ['tv shows like the resident evil games', ['Resident Evil'], [], 'TV'],
    ['a series like the Resident Evil franchise', ['Resident Evil'], [], 'TV'],
    ['movies like the foo bar games', [], [], 'MOVIE'],
    ['games in the foo bar series', [], [], 'GAME'],
    ['a game or a series about space', [], [], 'ALL'],
    ['something scary but not a resident evil movie', [], ['Resident Evil'], 'ALL'],
    ['a scary game, not an actual entry in the original resident evil trilogy', [], ['Resident Evil'], 'GAME'],
    ['space games excluding ds', [], [], 'GAME'], // two letters are too few for a short form
    ['horror games excluding tlou', [], ['The Last of Us'], 'GAME'],
  ])('%s', async (q, like, never, medium) => {
    expect(await read(q)).toMatchObject({ like, never, medium });
  });

  it('a genre or theme can be ruled out, and never becomes a search word', async () => {
    const { out, positive } = await read('a game with action but no zombies');
    expect(out).toEqual(expect.arrayContaining(['Resident Evil 2', 'Left 4 Dead']));
    expect(out).not.toContain('Alien: Isolation');
    expect(parseQuery('x', positive).terms).not.toContain('zombies');
    expect((await read('something tense, no horror')).out).toEqual(expect.arrayContaining(['Dead Space', 'Resident Evil', 'Silent Hill 2']));
  });

  it('a synopsis that says it has none of a theme does not have it', async () => {
    const cs = await addMedia('GAME', 'Counter-Strike', { genres: ['Shooter'], overview: 'No futuristic and alien threats, only terrorists.' });
    expect((await loadIndex()).docs.find((d) => d.mediaKey === cs.mediaKey).themes).toEqual([]);
  });

  it('a genre the whole series shares outranks a passing theme', async () => {
    const add = (title, genres, overview) => addMedia('GAME', title, { genres, overview });
    for (const n of [1, 2, 3]) await add(`Star Marine ${n}`, ['Shooter'], 'A marine fights aliens.');
    await add('Web Hero', ['Action'], 'A hero swings past aliens.');
    await add('Void Trooper', ['Shooter'], 'A trooper fights aliens.');
    const { rows } = neighbours(readIntent('games like star marine 1 or star marine 2 or star marine 3', await loadIndex()).anchors, await loadIndex(), { medium: 'GAME' });
    const score = (title) => rows.find((r) => r.doc.title === title).score;
    expect(rows[0].doc.title).toBe('Void Trooper');
    expect(score('Web Hero')).toBeLessThan(score('Void Trooper') * 0.7);
  });

  it('"like X" alone returns neither X nor, while others fit, its series', async () => {
    const { results } = resultOf(await ask(makeApp(), { query: 'games like resident evil', limit: 4 }));
    noResidentEvil(results.map((r) => r.mediaKey));
  });
});

describe('claimsTheme', () => {
  const silent = { title: 'Silent Hill 3', genres: ['Action'], overview: 'A teenager is trapped in a nightmare town.' };
  it.each([
    ['A psychological horror game with zombies.', true],
    ['Monsters and high fantasy, like The Witcher.', true],
    ['Survival horror in a fog-bound town.', false], // horror is proven, in other words
    ['A nightmare town without zombies or space travel.', true], // only the first is denied
    ['A nightmare town, no zombies.', false],
    ['A warm, wartorn nightmare.', false], // "war" is a word, not a prefix
  ])('%s → %s', (reason, expected) => expect(claimsTheme(reason, silent)).toBe(expected));
});
