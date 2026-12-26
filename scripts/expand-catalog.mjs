#!/usr/bin/env node
// Online dev tool: pulls a balanced, deduplicated catalog (~300-360 total titles with core seed)
// from TMDB and RAWG into server/data/catalog-expanded.json so `npm run seed` stays 100% offline.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { fetchDetail } from '../server/services/upstream.js';

const ROOT = new URL('../', import.meta.url);
const DATA_DIR = new URL('server/data/', ROOT);
const OUT_FILE = new URL('catalog-expanded.json', DATA_DIR);
const TMDB = 'https://api.themoviedb.org/3';
const RAWG = 'https://api.rawg.io/api';
const THROTTLE_MS = 250;
const TIMEOUT_MS = 10000;
const TARGET_NEW = { MOVIE: 98, TV: 96, GAME: 95 };

const MOVIE_QUERIES = [
  'movie/top_rated?page=1',
  'movie/top_rated?page=2',
  'movie/popular?page=1',
  'discover/movie?with_genres=878&sort_by=vote_average.desc&vote_count.gte=1500&page=1',
  'discover/movie?with_genres=53&sort_by=vote_average.desc&vote_count.gte=1500&page=1',
  'discover/movie?with_genres=27&sort_by=vote_average.desc&vote_count.gte=1200&page=1',
  'discover/movie?with_genres=16&sort_by=vote_average.desc&vote_count.gte=1200&page=1',
  'discover/movie?with_genres=35&sort_by=vote_average.desc&vote_count.gte=1500&page=1',
  'discover/movie?with_genres=28&sort_by=vote_average.desc&vote_count.gte=2000&page=1',
  'discover/movie?with_genres=9648&sort_by=vote_average.desc&vote_count.gte=1200&page=1',
];

const TV_QUERIES = [
  'tv/top_rated?page=1',
  'tv/top_rated?page=2',
  'tv/popular?page=1',
  'discover/tv?with_genres=10765&sort_by=vote_average.desc&vote_count.gte=500&page=1',
  'discover/tv?with_genres=9648&sort_by=vote_average.desc&vote_count.gte=400&page=1',
  'discover/tv?with_genres=80&sort_by=vote_average.desc&vote_count.gte=500&page=1',
  'discover/tv?with_genres=16&sort_by=vote_average.desc&vote_count.gte=500&page=1',
  'discover/tv?with_genres=35&sort_by=vote_average.desc&vote_count.gte=500&page=1',
  'discover/tv?with_genres=10759&sort_by=vote_average.desc&vote_count.gte=500&page=1',
];

const GAME_QUERIES = [
  'ordering=-metacritic&page_size=40&page=1',
  'ordering=-added&page_size=40&page=1',
  'genres=role-playing-games-rpg&ordering=-rating&metacritic=78,100&page_size=30&page=1',
  'genres=indie&ordering=-rating&metacritic=78,100&page_size=30&page=1',
  'tags=horror&ordering=-rating&metacritic=72,100&page_size=25&page=1',
  'tags=sci-fi&ordering=-rating&metacritic=75,100&page_size=25&page=1',
  'genres=action&ordering=-metacritic&page_size=30&page=1',
  'genres=strategy,puzzle&ordering=-rating&metacritic=78,100&page_size=25&page=1',
];

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const normKey = (type, title, year) => `${type}:${title.toLowerCase().replace(/[^a-z0-9]+/g, '')}:${year ?? ''}`;

function loadServerEnv() {
  const envPath = new URL('server/.env', ROOT);
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Za-z0-9_]+)=(.*)$/.exec(line.trim());
    if (!m || process.env[m[1]]) continue;
    process.env[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function roundRobin(buckets) {
  const out = [];
  const max = Math.max(0, ...buckets.map((b) => b.length));
  for (let i = 0; i < max; i++) {
    for (const b of buckets) if (i < b.length) out.push(b[i]);
  }
  return out;
}

async function collectTmdbIds(type, queries, apiKey) {
  const buckets = [];
  for (const q of queries) {
    const sep = q.includes('?') ? '&' : '?';
    try {
      const json = await fetchJson(`${TMDB}/${q}${sep}api_key=${encodeURIComponent(apiKey)}&include_adult=false&language=en-US`);
      const rows = (json.results ?? []).filter((r) => Number.isInteger(r?.id) && typeof r.overview === 'string' && r.overview.trim().length >= 20);
      buckets.push(rows.map((r) => `${type.toLowerCase()}-${r.id}`));
    } catch (err) {
      console.error(`  ! TMDB ${type} page failed (${q.split('?')[0]}): ${err.message}`);
    }
    await pause(THROTTLE_MS);
  }
  return roundRobin(buckets);
}

async function collectRawgIds(queries, apiKey) {
  const buckets = [];
  for (const q of queries) {
    try {
      const json = await fetchJson(`${RAWG}/games?key=${encodeURIComponent(apiKey)}&${q}`);
      const rows = (json.results ?? []).filter((g) => Number.isInteger(g?.id) && typeof g.name === 'string' && g.name.trim());
      buckets.push(rows.map((g) => `game-${g.id}`));
    } catch (err) {
      console.error(`  ! RAWG page failed: ${err.message}`);
    }
    await pause(THROTTLE_MS);
  }
  return roundRobin(buckets);
}

async function hydrateCandidates(type, candidateKeys, target, skipKeys, config) {
  const seenKeys = new Set(skipKeys);
  const seenNorm = new Set();
  const docs = [];
  for (const mediaKey of candidateKeys) {
    if (docs.length >= target) break;
    if (seenKeys.has(mediaKey)) continue;
    seenKeys.add(mediaKey);
    try {
      const doc = await fetchDetail(mediaKey, config);
      if (!doc.title || !doc.overview || doc.overview.trim().length < 20) continue;
      const sig = normKey(doc.type, doc.title, doc.year);
      if (seenNorm.has(sig)) continue;
      seenNorm.add(sig);
      docs.push(doc);
    } catch (err) {
      console.error(`  ! skip ${mediaKey}: ${err.message}`);
    }
    await pause(THROTTLE_MS);
  }
  return docs;
}

async function main() {
  loadServerEnv();
  const tmdbApiKey = process.env.TMDB_API_KEY || '';
  const rawgApiKey = process.env.RAWG_API_KEY || '';
  const config = { tmdbApiKey, rawgApiKey };

  const core = JSON.parse(readFileSync(new URL('seed/media.json', DATA_DIR), 'utf8'));
  const arcade = JSON.parse(readFileSync(new URL('seed/arcade.json', DATA_DIR), 'utf8'));
  const existingExpanded = existsSync(OUT_FILE) ? JSON.parse(readFileSync(OUT_FILE, 'utf8')) : [];
  const skipKeys = new Set([...core, ...arcade].map((m) => m.mediaKey));

  const tmdbJob = async () => {
    if (!tmdbApiKey) {
      console.error('TMDB_API_KEY missing: keeping existing expanded MOVIE/TV records without live fetch.');
      return existingExpanded.filter((m) => (m.type === 'MOVIE' || m.type === 'TV') && !skipKeys.has(m.mediaKey));
    }
    console.log('Collecting TMDB movie & TV candidates...');
    const movieKeys = await collectTmdbIds('MOVIE', MOVIE_QUERIES, tmdbApiKey);
    const movies = await hydrateCandidates('MOVIE', movieKeys, TARGET_NEW.MOVIE, skipKeys, config);
    console.log(`  + ${movies.length} movies normalized`);
    const tvKeys = await collectTmdbIds('TV', TV_QUERIES, tmdbApiKey);
    const shows = await hydrateCandidates('TV', tvKeys, TARGET_NEW.TV, skipKeys, config);
    console.log(`  + ${shows.length} TV shows normalized`);
    return [...movies, ...shows];
  };

  const rawgJob = async () => {
    if (!rawgApiKey) {
      console.error('RAWG_API_KEY missing: keeping existing expanded GAME records without live fetch.');
      return existingExpanded.filter((m) => m.type === 'GAME' && !skipKeys.has(m.mediaKey));
    }
    console.log('Collecting RAWG game candidates...');
    const gameKeys = await collectRawgIds(GAME_QUERIES, rawgApiKey);
    const games = await hydrateCandidates('GAME', gameKeys, TARGET_NEW.GAME, skipKeys, config);
    console.log(`  + ${games.length} games normalized`);
    return games;
  };

  const [tmdbDocs, rawgDocs] = await Promise.all([tmdbJob(), rawgJob()]);
  const combined = [...tmdbDocs, ...rawgDocs].sort((a, b) => a.type.localeCompare(b.type) || a.mediaKey.localeCompare(b.mediaKey));

  writeFileSync(OUT_FILE, `${JSON.stringify(combined, null, 2)}\n`, 'utf8');
  const byType = combined.reduce((acc, m) => ((acc[m.type] = (acc[m.type] || 0) + 1), acc), {});
  console.log(`Wrote ${combined.length} expanded items to server/data/catalog-expanded.json (${JSON.stringify(byType)}).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
