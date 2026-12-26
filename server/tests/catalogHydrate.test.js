import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { ApiCache, MediaItem } from '../models/index.js';
import { hydrateByTitle } from '../services/catalogHydrate.js';
import { connectTestDb, clearDb, disconnectTestDb, addMedia } from './helpers/setup.js';

beforeAll(connectTestDb);
beforeEach(clearDb);
afterAll(disconnectTestDb);

const onlineConfig = { tmdbApiKey: 'tmdb-key', rawgApiKey: 'rawg-key', offlineMode: false };

function stubFetch(routes) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
    if (!hit) throw new Error('network down');
    return new Response(JSON.stringify(hit[1].body ?? {}), { status: hit[1].status ?? 200 });
  };
  return { fn, calls };
}

describe('hydrateByTitle', () => {
  it('returns an existing local MediaItem without hitting upstream', async () => {
    const local = await addMedia('MOVIE', 'Arrival', { year: 2016 });
    const { fn, calls } = stubFetch({});
    const res = await hydrateByTitle({ title: 'arrival', medium: 'movie', year: 2016 }, { config: onlineConfig, fetchFn: fn, allowInTest: true });
    expect(res.mediaKey).toBe(local.mediaKey);
    expect(calls).toHaveLength(0);
  });

  it('fails closed (returns null) on invalid input, offline mode, missing keys, or default NODE_ENV=test', async () => {
    const { fn, calls } = stubFetch({});
    expect(await hydrateByTitle({ title: '', medium: 'MOVIE' })).toBeNull();
    expect(await hydrateByTitle({ title: 'Dune', medium: 'BOOK' })).toBeNull();
    expect(await hydrateByTitle({ title: 'Dune', medium: 'MOVIE' }, { config: onlineConfig, fetchFn: fn })).toBeNull();
    expect(await hydrateByTitle({ title: 'Dune', medium: 'MOVIE' }, { config: { ...onlineConfig, offlineMode: true }, fetchFn: fn, allowInTest: true })).toBeNull();
    expect(await hydrateByTitle({ title: 'Dune', medium: 'MOVIE' }, { config: { ...onlineConfig, tmdbApiKey: null }, fetchFn: fn, allowInTest: true })).toBeNull();
    expect(await hydrateByTitle({ title: 'Hades', medium: 'GAME' }, { config: { ...onlineConfig, rawgApiKey: null }, fetchFn: fn, allowInTest: true })).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('hydrates from TMDB, caches search in ApiCache, and upserts into MongoDB', async () => {
    const { fn, calls } = stubFetch({
      'https://api.themoviedb.org/3/search/movie': {
        body: { total_results: 1, results: [{ id: 329865, title: 'Arrival', release_date: '2016-11-10', poster_path: '/arr.jpg' }] },
      },
      'https://api.themoviedb.org/3/movie/329865?': {
        body: {
          id: 329865, title: 'Arrival', original_title: 'Arrival', release_date: '2016-11-10', overview: 'A linguist works with the military.',
          poster_path: '/arr.jpg', backdrop_path: '/arr-bg.jpg', runtime: 116, genres: [{ name: 'Sci-Fi' }], original_language: 'en',
          credits: { crew: [{ job: 'Director', name: 'Denis Villeneuve' }] },
        },
      },
    });
    const saved = await hydrateByTitle({ title: 'Arrival', medium: 'MOVIE', year: 2016 }, { config: onlineConfig, fetchFn: fn, allowInTest: true });
    expect(saved).toMatchObject({ mediaKey: 'movie-329865', type: 'MOVIE', title: 'Arrival', year: 2016, runtimeMinutes: 116 });
    expect(calls).toHaveLength(2);
    expect(await ApiCache.countDocuments({ key: 'hydrate:search:MOVIE:arrival' })).toBe(1);
    expect(await MediaItem.countDocuments({ mediaKey: 'movie-329865' })).toBe(1);

    // Second call resolves directly from MongoDB with zero new upstream calls.
    const second = await hydrateByTitle({ title: 'Arrival', medium: 'film', year: 2016 }, { config: onlineConfig, fetchFn: fn, allowInTest: true });
    expect(second.mediaKey).toBe('movie-329865');
    expect(calls).toHaveLength(2);
  });

  it('hydrates RAWG games and handles upstream failures without throwing', async () => {
    const { fn } = stubFetch({
      'https://api.rawg.io/api/games?': {
        body: { count: 1, results: [{ id: 58175, name: 'God of War (2018)', released: '2018-04-20', genres: [{ name: 'Action' }] }] },
      },
      'https://api.rawg.io/api/games/58175?': {
        body: {
          id: 58175, name: 'God of War (2018)', released: '2018-04-20', description_raw: 'Kratos and Atreus journey through Midgard.',
          background_image: 'https://media.rawg.io/media/games/gow.jpg', playtime: 32, genres: [{ name: 'Action' }],
          platforms: [{ platform: { name: 'PC' } }], developers: [{ name: 'Santa Monica Studio' }],
        },
      },
    });
    const game = await hydrateByTitle({ title: 'God of War', medium: 'GAME', year: 2018 }, { config: onlineConfig, fetchFn: fn, allowInTest: true });
    expect(game).toMatchObject({ mediaKey: 'game-58175', type: 'GAME', avgPlaytimeHours: 32 });

    const broken = stubFetch({});
    expect(await hydrateByTitle({ title: 'Unknown Title', medium: 'TV', year: 2024 }, { config: onlineConfig, fetchFn: broken.fn, allowInTest: true })).toBeNull();
  });
});
