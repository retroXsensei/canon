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
  badge: null,
  healthUrl: null,
  byoRom: false,
});
const addGame = (n, title, slug, extra = {}) =>
  Game.create({ mediaKey: `game-900000000${n}`, source: 'CANON', externalId: 9000000000 + n, title, year: 2018, overview: `${title} overview`, posterUrl: `/assets/arcade/${slug}.webp`, syncedAt: LONG_AGO, playable: { ...playable(slug), ...extra } });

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

  it('features badged games first, then the rest by title', async () => {
    await addGame(1, 'Astray', 'astray');
    await addGame(2, 'Stackbreaker', 'stackbreaker', { badge: 'Original · C++ DSA', healthUrl: '/api/arcade/stackbreaker/health' });
    await addGame(3, 'HexGL', 'hexgl');
    const res = await request(app).get('/api/media/playable').expect(200);
    expect(res.body.data.map((g) => g.playable.slug)).toEqual(['stackbreaker', 'astray', 'hexgl']);
    expect(res.body.data[0].playable).toMatchObject({ badge: 'Original · C++ DSA', healthUrl: '/api/arcade/stackbreaker/health' });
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
    // healthUrl is pinned to Canon's own health route for that slug, so seed data can never point the client elsewhere.
    for (const healthUrl of ['/api/arcade/other/health', 'http://127.0.0.1:8080/api/health', '/api/health']) {
      await expect(Game.create({ mediaKey: 'game-9000000009', source: 'CANON', externalId: 9000000009, title: 'X', playable: { ...playable('x1'), healthUrl } })).rejects.toThrow(/healthUrl/);
    }
    await expect(Game.create({ mediaKey: 'game-9000000009', source: 'CANON', externalId: 9000000009, title: 'X', playable: { ...playable('x1'), badge: 'x'.repeat(41) } })).rejects.toThrow(/badge/);
  });
});

describe('arcade.json fixture', () => {
  const pub = (path) => new URL(`../../client/public${path}`, import.meta.url);

  it('ships exactly the 10 playable titles, STACKBREAKER as the one featured original', () => {
    const slugs = arcade.map((g) => g.playable.slug);
    expect(slugs.sort()).toEqual(['astray', 'doom', 'hexgl', 'hextris', 'metal-slug', 'radius-raid', 'sf3-3rd-strike', 'stackbreaker', 'tekken-5-dr', 'underrun']);
    for (const gone of ['spacehuggers', 'tekken-tag', 'server-survival', 'q1k3', 'bounceback', '2048']) expect(slugs).not.toContain(gone);
    expect(arcade.filter((g) => g.playable.byoRom).map((g) => g.playable.slug).sort()).toEqual(['metal-slug', 'sf3-3rd-strike', 'tekken-5-dr']);
    for (const slug of ['doom', 'metal-slug', 'sf3-3rd-strike', 'tekken-5-dr']) {
      expect(readFileSync(pub(`/arcade/${slug}/index.html`), 'utf8')).toContain(`location.replace('/arcade/emulatorjs/player.html?slot=${slug}')`);
    }
    expect(readFileSync(pub('/arcade/emulatorjs/SOURCE.txt'), 'utf8')).toContain('4.2.3');
    expect(readdirSync(pub('/arcade/emulatorjs/data/cores/')).sort()).toEqual([
      'fbneo-legacy-wasm.data', 'fbneo-wasm.data', 'pcsx_rearmed-legacy-wasm.data', 'pcsx_rearmed-wasm.data',
      'ppsspp-assets.dat', 'ppsspp-thread-wasm.data', 'prboom-legacy-wasm.data', 'prboom-wasm.data', 'reports',
    ]);
    // Tekken 5: DR boots an isolated PSP-only 4.3.0-pre runtime: the threaded PPSSPP core and nothing else.
    expect(readFileSync(pub('/arcade/emulatorjs-psp/SOURCE.txt'), 'utf8')).toContain('4.3.0-pre');
    expect(readdirSync(pub('/arcade/emulatorjs-psp/data/cores/')).sort()).toEqual(['ppsspp-assets.dat', 'ppsspp-thread-wasm.data', 'reports']);
    expect(new Set(arcade.map((g) => g.mediaKey)).size).toBe(10);
    expect(arcade.filter((g) => g.playable.badge).map((g) => [g.playable.slug, g.playable.badge, g.playable.healthUrl])).toEqual([
      ['stackbreaker', 'Original · C++ DSA', '/api/arcade/stackbreaker/health'],
    ]);
  });

  it('points every game at a vendored build with its license, credits and local cover', () => {
    expect(arcade.length).toBeGreaterThanOrEqual(4);
    for (const g of arcade) {
      expect(g.source).toBe('CANON');
      expect(existsSync(pub(g.playable.entryUrl))).toBe(true);
      expect(existsSync(pub(g.posterUrl))).toBe(true);
      // Emulator slots (folder = index.html hand-off + SOURCE/LICENSE notices) run in the shared EmulatorJS host.
      const files = readdirSync(pub(`/arcade/${g.playable.slug}/`));
      expect(files).toContain('SOURCE.txt');
      expect(files.some((f) => /^licen[cs]e/i.test(f))).toBe(true);
      expect(readFileSync(pub(`/arcade/${g.playable.slug}/SOURCE.txt`), 'utf8')).toContain(g.playable.repoUrl);
    }
  });
});
