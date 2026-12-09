// ONLINE, dev-only (SPEC §9): resolves data/seed/catalog.json against TMDB/RAWG and Wikipedia, then writes the
// offline seed fixtures. Run once, review the printed matches, commit the JSON. `npm run seed` never touches the network.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadConfig } from '../config.js';
import { fetchDetail, searchUpstream } from '../services/upstream.js';
import { createPoliteFetcher, wikipediaUrl } from '../services/scraper/crawler.js';
import { parseWikipedia } from '../services/scraper/parse.js';
import { normalizeTitle } from '../services/scraper/matcher.js';

const config = loadConfig();
if (config.offlineMode) {
  console.error('snapshot needs TMDB_API_KEY and RAWG_API_KEY in server/.env (and OFFLINE_MODE unset).');
  process.exit(1);
}

const dataDir = new URL('../data/', import.meta.url);
const { hubs, items } = JSON.parse(readFileSync(new URL('seed/catalog.json', dataDir), 'utf8'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Exact title + year ±1, then exact title, then year, then the top hit. */
function pick(results, { title, year }) {
  // RAWG disambiguates remakes as "God of War (2018)"
  const bare = (t) => normalizeTitle(t.replace(/\s*\(\d{4}\)$/, ''));
  const sameTitle = (r) => bare(r.title) === bare(title);
  const nearYear = (r) => r.year != null && Math.abs(r.year - year) <= 1;
  return results.find((r) => sameTitle(r) && nearYear(r)) ?? results.find(sameTitle) ?? results.find(nearYear) ?? results[0];
}

/** search → pick → detail, retried with backoff because a one-off run should survive a dropped connection. */
async function resolveItem(item) {
  for (let attempt = 1; ; attempt++) {
    try {
      const hit = pick((await searchUpstream(item.type, item.title, 1, config)).results, item);
      return hit ? await fetchDetail(hit.mediaKey, config) : null;
    } catch (err) {
      if (attempt === 3) throw err;
      await pause(2000 * attempt);
    }
  }
}

const media = [];
const resolved = [];
for (const item of items) {
  let detail;
  try {
    detail = await resolveItem(item);
  } catch (err) {
    console.error(`  ✗ ${item.type} "${item.title}": ${err.message}`);
    continue;
  }
  if (!detail) {
    console.error(`  ✗ no ${item.type} result for "${item.title}"`);
    continue;
  }
  media.push(detail);
  resolved.push({ ...item, mediaKey: detail.mediaKey });
  const flag = detail.year === item.year ? '✓' : '?';
  console.log(`  ${flag} ${item.type.padEnd(5)} ${item.title} (${item.year}) → ${detail.mediaKey} "${detail.title}" (${detail.year ?? '—'})`);
  await pause(250); // stay well inside TMDB/RAWG free-tier rate limits
}

if (resolved.length !== items.length) {
  console.error(`\n${items.length - resolved.length} item(s) failed; existing fixtures left untouched. Re-run the snapshot.`);
  process.exit(1);
}

const franchises = hubs.map((h) => ({
  ...h,
  items: resolved.filter((r) => r.hub === h.slug).sort((a, b) => a.order - b.order).map((r) => ({ mediaKey: r.mediaKey, order: r.order })),
}));

console.log('\nWikipedia "Reception" excerpts (polite crawler, robots.txt-checked):');
const get = createPoliteFetcher();
const signals = [];
for (const r of resolved) {
  const url = wikipediaUrl(r.wikiTitle);
  try {
    const res = await get(url);
    const parsed = res.status === 200 ? parseWikipedia(res.body) : null;
    if (!parsed) {
      console.log(`  ✗ ${r.wikiTitle}: ${res.blocked ? 'blocked by robots.txt' : `no reception section (HTTP ${res.status})`}`);
      continue;
    }
    signals.push({ mediaKey: r.mediaKey, source: 'WIKIPEDIA', kind: 'CRITIC', url, headline: `${r.title} — Reception`, snippet: parsed.snippet, score: parsed.score, author: null, publishedAt: null });
    console.log(`  ✓ ${r.wikiTitle}${parsed.score ? ` [${parsed.score.label}]` : ''}`);
  } catch (err) {
    console.log(`  ✗ ${r.wikiTitle}: ${err.message}`);
  }
}

const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
writeFileSync(new URL('seed/media.json', dataDir), json(media));
writeFileSync(new URL('seed/franchises.json', dataDir), json(franchises));
writeFileSync(new URL('signals.fallback.json', dataDir), json(signals));
console.log(`\nWrote ${media.length}/${items.length} media, ${franchises.length} hubs, ${signals.length} fallback signals.`);
