import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { Game } from '../models/index.js';
import { connectTestDb, clearDb, disconnectTestDb, addMedia } from './helpers/setup.js';
import { makeApp } from './helpers/http.js';

beforeAll(connectTestDb);
beforeEach(clearDb);
afterEach(() => vi.unstubAllGlobals());
afterAll(disconnectTestDb);

const app = makeApp(); // online config: proves arcade items never trigger an upstream fetch
const arcade = JSON.parse(readFileSync(new URL('../data/seed/arcade.json', import.meta.url), 'utf8'));
const LONG_AGO = new Date('2020-01-01');

const playable = (slug) => ({
  slug,
  entryUrl: `/arcade/${slug}/index.html`,
  controls: ['Arrow keys: move'],
  license: 'MIT',
  author: 'Someone',
  repoUrl: `https://github.com/someone/${slug}`,
});
const addGame = (n, title, slug) =>
  Game.create({ mediaKey: `game-900000000${n}`, source: 'CANON', externalId: 9000000000 + n, title, year: 2018, overview: `${title} overview`, posterUrl: `/assets/arcade/${slug}.webp`, syncedAt: LONG_AGO, playable: playable(slug) });

describe('GET /api/media/playable', () => {
  it('lists only playable games, sorted by title, as PlayableGame', async () => {
    await addMedia('GAME', 'Not Playable');
    await addGame(2, 'Underrun', 'underrun');
    await addGame(1, 'HexGL', 'hexgl');

    const res = await request(app).get('/api/media/playable').expect(200);
    expect(res.body.data.map((g) => g.title)).toEqual(['HexGL', 'Underrun']);
    expect(res.body.data[0]).toEqual({
      mediaKey: 'game-9000000001', type: 'GAME', title: 'HexGL', year: 2018, posterUrl: '/assets/arcade/hexgl.webp', genres: [],
      overview: 'HexGL overview', playable: playable('hexgl'),
    });
  });

  it('returns an empty list when no game is playable', async () => {
    await addMedia('GAME', 'Not Playable');
    expect((await request(app).get('/api/media/playable').expect(200)).body).toEqual({ data: [] });
  });
});

describe('GET /api/media/playable/:slug', () => {
  it('finds a game by slug', async () => {
    await addGame(1, 'HexGL', 'hexgl');
    const res = await request(app).get('/api/media/playable/hexgl').expect(200);
    expect(res.body).toMatchObject({ mediaKey: 'game-9000000001', playable: { slug: 'hexgl' } });
  });

  it('404s for an unknown or malformed slug', async () => {
    await addGame(1, 'HexGL', 'hexgl');
    for (const slug of ['nope', 'HEXGL', 'a', '..%2Fsecret']) {
      const res = await request(app).get(`/api/media/playable/${slug}`).expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
  });
});

describe('GET /api/media/:mediaKey for an arcade game', () => {
  it('serves it from MongoDB with playable, never refreshing upstream even when old', async () => {
    const calls = [];
    vi.stubGlobal('fetch', async (url) => {
      calls.push(url);
      throw new Error('network down');
    });
    await addGame(1, 'HexGL', 'hexgl');
    const res = await request(app).get('/api/media/game-9000000001').expect(200);
    expect(res.body).toMatchObject({ title: 'HexGL', isStale: false, playable: playable('hexgl') });
    expect(calls).toEqual([]);
  });

  it('reports playable: null for ordinary media', async () => {
    const game = await addMedia('GAME', 'Elden Ring');
    expect((await request(app).get(`/api/media/${game.mediaKey}`).expect(200)).body.playable).toBeNull();
  });
});

describe('playable schema', () => {
  it('rejects an entryUrl that does not match the slug, and arbitrary relative posters', async () => {
    await expect(Game.create({ mediaKey: 'game-9000000009', source: 'CANON', externalId: 9000000009, title: 'X', playable: { ...playable('x1'), entryUrl: '/arcade/other/index.html' } })).rejects.toThrow(/entryUrl/);
    await expect(Game.create({ mediaKey: 'game-9000000009', source: 'CANON', externalId: 9000000009, title: 'X', posterUrl: '/etc/passwd' })).rejects.toThrow(/posterUrl/);
    await expect(Game.create({ mediaKey: 'game-9000000009', source: 'CANON', externalId: 9000000009, title: 'X', playable: { ...playable('x1'), controls: [] } })).rejects.toThrow(/control/);
  });
});

describe('arcade.json fixture', () => {
  const pub = (path) => new URL(`../../client/public${path}`, import.meta.url);

  it('points every game at a vendored build with its license, credits and local cover', () => {
    expect(arcade.length).toBeGreaterThanOrEqual(4);
    for (const g of arcade) {
      expect(g.source).toBe('CANON');
      expect(existsSync(pub(g.playable.entryUrl))).toBe(true);
      expect(existsSync(pub(g.posterUrl))).toBe(true);
      const files = readdirSync(pub(`/arcade/${g.playable.slug}/`));
      expect(files).toContain('SOURCE.txt');
      expect(files.some((f) => /^licen[cs]e/i.test(f))).toBe(true);
      expect(readFileSync(pub(`/arcade/${g.playable.slug}/SOURCE.txt`), 'utf8')).toContain(g.playable.repoUrl);
    }
  });
});
