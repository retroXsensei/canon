import { describe, it, expect } from 'vitest';
import { normalizeTmdbMovie, normalizeTmdbTv, normalizeRawgGame, fetchDetail, searchUpstream } from '../services/upstream.js';

const movieJson = {
  id: 603, title: 'The Matrix', original_title: 'The Matrix', release_date: '1999-03-30', overview: 'x'.repeat(2500),
  poster_path: '/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg', backdrop_path: '/bad path<script>.jpg', runtime: 136,
  genres: [{ id: 28, name: 'Action' }, { name: 42 }], original_language: 'en',
  credits: { crew: [{ job: 'Director', name: 'Lana Wachowski' }, { job: 'Writer', name: 'X' }, { job: 'Director', name: 'Lilly Wachowski' }] },
};

const tvJson = {
  id: 1399, name: 'Game of Thrones', original_name: 'Game of Thrones', first_air_date: '', overview: 'Seven kingdoms.',
  poster_path: null, number_of_seasons: 2, number_of_episodes: 20, original_language: 'en', genres: [],
  seasons: [{ season_number: 0, episode_count: 5 }, { season_number: 1, episode_count: 10, air_date: '2011-04-17' }, { season_number: 2, episode_count: 10, air_date: 'nope' }],
};

const gameJson = {
  id: 3328, name: 'The Witcher 3: Wild Hunt', name_original: 'The Witcher 3: Wild Hunt', released: '2015-05-18', description_raw: 'Geralt.',
  background_image: 'https://media.rawg.io/media/games/618/618c2031a07bbff6b4f611f10b6bcdbc.jpg', playtime: 46, genres: [{ name: 'RPG' }],
  platforms: [{ platform: { name: 'PC' } }, { platform: { name: 'PlayStation 5' } }, { platform: null }], developers: [{ name: 'CD PROJEKT RED' }],
};

describe('normalisers', () => {
  it('normalises a TMDB movie and drops unsafe or invalid values', () => {
    const m = normalizeTmdbMovie(movieJson);
    expect(m).toMatchObject({
      mediaKey: 'movie-603', type: 'MOVIE', source: 'TMDB', externalId: 603, title: 'The Matrix', year: 1999,
      posterUrl: 'https://image.tmdb.org/t/p/w500/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg', backdropUrl: null,
      runtimeMinutes: 136, directors: ['Lana Wachowski', 'Lilly Wachowski'], genres: ['Action'], originalLanguage: 'en',
    });
    expect(m.releaseDate).toEqual(new Date('1999-03-30T00:00:00Z'));
    expect(m.overview).toHaveLength(2000);
    expect(m).not.toHaveProperty('language');
  });

  it('normalises a TMDB show, skipping specials and bad dates', () => {
    expect(normalizeTmdbTv(tvJson)).toMatchObject({
      mediaKey: 'tv-1399', type: 'TV', releaseDate: null, year: null, posterUrl: null, seasonCount: 2, episodeCount: 20,
      seasons: [{ number: 1, episodeCount: 10, airDate: new Date('2011-04-17T00:00:00Z') }, { number: 2, episodeCount: 10, airDate: null }],
    });
  });

  it('normalises a RAWG game and only trusts media.rawg.io images', () => {
    expect(normalizeRawgGame(gameJson)).toMatchObject({
      mediaKey: 'game-3328', type: 'GAME', source: 'RAWG', platforms: ['PC', 'PlayStation 5'], developers: ['CD PROJEKT RED'],
      avgPlaytimeHours: 46, posterUrl: gameJson.background_image, overview: 'Geralt.',
    });
    expect(normalizeRawgGame({ ...gameJson, background_image: 'https://evil.example/x.jpg' }).posterUrl).toBeNull();
  });

  it('rejects payloads without an id or title', () => {
    expect(() => normalizeTmdbMovie({ id: 1 })).toThrow(/Invalid upstream/);
    expect(() => normalizeRawgGame({ name: 'x' })).toThrow(/Invalid upstream/);
  });
});

const config = { tmdbApiKey: 'TMDBKEY', rawgApiKey: 'RAWGKEY' };
const jsonFetch = (routes, calls = []) => async (url) => {
  calls.push(url);
  const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
  if (!hit) return new Response('{}', { status: 500 });
  return new Response(JSON.stringify(hit[1].body), { status: hit[1].status ?? 200 });
};

describe('fetchDetail', () => {
  it('calls the right endpoint with the key server-side', async () => {
    const calls = [];
    const m = await fetchDetail('movie-603', config, jsonFetch({ 'https://api.themoviedb.org/3/movie/603?': { body: movieJson } }, calls));
    expect(m.title).toBe('The Matrix');
    expect(calls[0]).toContain('api_key=TMDBKEY');
    expect(calls[0]).toContain('append_to_response=credits');
    const g = await fetchDetail('game-3328', config, jsonFetch({ 'https://api.rawg.io/api/games/3328?': { body: gameJson } }));
    expect(g.type).toBe('GAME');
    const t = await fetchDetail('tv-1399', config, jsonFetch({ 'https://api.themoviedb.org/3/tv/1399?': { body: tvJson } }));
    expect(t.type).toBe('TV');
  });

  it('maps upstream 404 to NOT_FOUND and hides the key in other errors', async () => {
    await expect(fetchDetail('movie-1', config, jsonFetch({ 'https://api.themoviedb.org': { status: 404, body: {} } }))).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
    const err = await fetchDetail('movie-2', config, jsonFetch({})).catch((e) => e);
    expect(err.message).not.toContain('TMDBKEY');
    expect(err.status).toBeUndefined();
  });
});

describe('searchUpstream', () => {
  it('normalises TMDB and RAWG search results, skipping invalid rows', async () => {
    const f = jsonFetch({
      'https://api.themoviedb.org/3/search/movie': { body: { total_results: 2, results: [{ id: 603, title: 'The Matrix', release_date: '1999-03-30', poster_path: '/a.jpg' }, { title: 'no id' }] } },
      'https://api.themoviedb.org/3/search/tv': { body: { total_results: 1, results: [{ id: 1399, name: 'Game of Thrones', first_air_date: '2011-04-17' }] } },
      'https://api.rawg.io/api/games': { body: { count: 1, results: [{ id: 3328, name: 'The Witcher 3', released: null, background_image: null, genres: [{ name: 'RPG' }] }] } },
    });
    expect(await searchUpstream('MOVIE', 'matrix', 1, config, f)).toEqual({
      total: 2,
      results: [{ mediaKey: 'movie-603', type: 'MOVIE', title: 'The Matrix', year: 1999, posterUrl: 'https://image.tmdb.org/t/p/w500/a.jpg', genres: [] }],
    });
    expect((await searchUpstream('TV', 'thrones', 1, config, f)).results[0].mediaKey).toBe('tv-1399');
    expect((await searchUpstream('GAME', 'witcher', 1, config, f)).results[0]).toEqual({ mediaKey: 'game-3328', type: 'GAME', title: 'The Witcher 3', year: null, posterUrl: null, genres: ['RPG'] });
  });
});
