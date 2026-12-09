// TMDB + RAWG clients. Responses are untrusted (CONSTRAINTS R6): every field is type-checked and bounded before storage.
import { ApiError } from '../lib/errors.js';

const TMDB = 'https://api.themoviedb.org/3';
const RAWG = 'https://api.rawg.io/api';
const TMDB_IMG = 'https://image.tmdb.org/t/p/';
const TIMEOUT_MS = 8000;

const str = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const num = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const day = (v) => {
  const d = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
const names = (arr, pick, max) => (Array.isArray(arr) ? arr.map(pick).filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim().slice(0, 100)).slice(0, max) : []);
const tmdbImage = (path, size) => (typeof path === 'string' && /^\/[\w.-]+$/.test(path) ? `${TMDB_IMG}${size}${path}` : null);
const rawgImage = (url) => (typeof url === 'string' && /^https:\/\/media\.rawg\.io\/[^\s"'<>]+$/.test(url) ? url : null);

function base(type, source, id, title, json, released) {
  if (!Number.isInteger(id) || id < 1 || !str(title, 300)) throw new Error('Invalid upstream payload');
  const releaseDate = day(released);
  return {
    mediaKey: `${type.toLowerCase()}-${id}`,
    type,
    source,
    externalId: id,
    title: str(title, 300),
    releaseDate,
    year: releaseDate ? releaseDate.getUTCFullYear() : null,
    genres: names(json.genres, (g) => g?.name, 10),
  };
}

export function normalizeTmdbMovie(json) {
  return {
    ...base('MOVIE', 'TMDB', json.id, json.title, json, json.release_date),
    originalTitle: str(json.original_title, 300),
    overview: str(json.overview, 2000) ?? '',
    posterUrl: tmdbImage(json.poster_path, 'w500'),
    backdropUrl: tmdbImage(json.backdrop_path, 'w1280'),
    runtimeMinutes: num(json.runtime, 0, 1000),
    directors: names(json.credits?.crew?.filter((c) => c?.job === 'Director'), (c) => c.name, 10),
    originalLanguage: str(json.original_language, 10),
  };
}

export function normalizeTmdbTv(json) {
  const seasons = (Array.isArray(json.seasons) ? json.seasons : [])
    .filter((s) => Number.isInteger(s?.season_number) && s.season_number >= 1 && Number.isInteger(s.episode_count) && s.episode_count >= 0)
    .slice(0, 100)
    .map((s) => ({ number: s.season_number, episodeCount: s.episode_count, airDate: day(s.air_date) }));
  return {
    ...base('TV', 'TMDB', json.id, json.name, json, json.first_air_date),
    originalTitle: str(json.original_name, 300),
    overview: str(json.overview, 2000) ?? '',
    posterUrl: tmdbImage(json.poster_path, 'w500'),
    backdropUrl: tmdbImage(json.backdrop_path, 'w1280'),
    seasonCount: num(json.number_of_seasons, 0, 1000) ?? seasons.length,
    episodeCount: num(json.number_of_episodes, 0, 100000) ?? seasons.reduce((n, s) => n + s.episodeCount, 0),
    seasons,
    originalLanguage: str(json.original_language, 10),
  };
}

export function normalizeRawgGame(json) {
  return {
    ...base('GAME', 'RAWG', json.id, json.name, json, json.released),
    originalTitle: str(json.name_original, 300),
    overview: str(json.description_raw, 2000) ?? '',
    posterUrl: rawgImage(json.background_image),
    backdropUrl: rawgImage(json.background_image_additional),
    platforms: names(json.platforms, (p) => p?.platform?.name, 30),
    developers: names(json.developers, (d) => d?.name, 10),
    avgPlaytimeHours: num(json.playtime, 0, 10000),
  };
}

async function getJson(url, fetchFn) {
  let res;
  try {
    res = await fetchFn(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new Error('Upstream request failed'); // never echo the URL: it carries the API key
  }
  if (res.status === 404) throw new ApiError(404, 'NOT_FOUND', 'Media not found');
  if (!res.ok) throw new Error(`Upstream responded ${res.status}`);
  return res.json();
}

/**
 * @param {string} mediaKey e.g. game-3328
 * @param {{ tmdbApiKey: string, rawgApiKey: string }} config
 */
export async function fetchDetail(mediaKey, config, fetchFn = globalThis.fetch) {
  const [kind, id] = mediaKey.split('-');
  const tmdbKey = encodeURIComponent(config.tmdbApiKey);
  if (kind === 'game') return normalizeRawgGame(await getJson(`${RAWG}/games/${id}?key=${encodeURIComponent(config.rawgApiKey)}`, fetchFn));
  if (kind === 'movie') return normalizeTmdbMovie(await getJson(`${TMDB}/movie/${id}?api_key=${tmdbKey}&append_to_response=credits`, fetchFn));
  return normalizeTmdbTv(await getJson(`${TMDB}/tv/${id}?api_key=${tmdbKey}`, fetchFn));
}

const summary = (type, id, title, released, posterUrl, genres = []) => {
  const d = day(released);
  return { mediaKey: `${type.toLowerCase()}-${id}`, type, title: str(title, 300), year: d ? d.getUTCFullYear() : null, posterUrl, genres };
};

/**
 * One page (20 results) of upstream search, normalised to MediaSummary.
 * @returns {Promise<{ results: object[], total: number }>}
 */
export async function searchUpstream(type, q, page, config, fetchFn = globalThis.fetch) {
  const query = encodeURIComponent(q);
  if (type === 'GAME') {
    const json = await getJson(`${RAWG}/games?key=${encodeURIComponent(config.rawgApiKey)}&search=${query}&page=${page}&page_size=20&search_precise=true`, fetchFn);
    const results = (json.results ?? [])
      .filter((g) => Number.isInteger(g?.id) && str(g.name, 300))
      .map((g) => summary('GAME', g.id, g.name, g.released, rawgImage(g.background_image), names(g.genres, (x) => x?.name, 3)));
    return { results, total: num(json.count, 0, 1e9) ?? results.length };
  }
  const path = type === 'MOVIE' ? 'movie' : 'tv';
  const json = await getJson(`${TMDB}/search/${path}?api_key=${encodeURIComponent(config.tmdbApiKey)}&query=${query}&page=${page}&include_adult=false`, fetchFn);
  const results = (json.results ?? [])
    .filter((r) => Number.isInteger(r?.id) && str(type === 'MOVIE' ? r.title : r.name, 300))
    .map((r) => summary(type, r.id, type === 'MOVIE' ? r.title : r.name, type === 'MOVIE' ? r.release_date : r.first_air_date, tmdbImage(r.poster_path, 'w500')));
  return { results, total: num(json.total_results, 0, 1e9) ?? results.length };
}
