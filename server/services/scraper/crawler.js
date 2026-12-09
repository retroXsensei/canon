// Polite review crawler (SPEC §8.3, CONSTRAINTS R8). Network access is injected so tests never touch the internet.
import { robotsFromResponse, isAllowed } from './robots.js';
import { parseFeed, parseArticle, parseWikipedia, excerpt } from './parse.js';
import { matchHeadline } from './matcher.js';

export const USER_AGENT = 'CanonStudentBot/1.0 (non-commercial university project)';
const TOKEN = 'CanonStudentBot';
const DAY_MS = 86400000;

export const SOURCES = [
  // www.ign.com answers even /robots.txt with a bot challenge (checked 2026-12-09): feed only.
  { id: 'IGN', feedUrl: 'https://feeds.feedburner.com/ign/reviews', typeHint: null, fetchArticles: false },
  { id: 'EUROGAMER', feedUrl: 'https://www.eurogamer.net/feed/reviews', typeHint: 'GAME', fetchArticles: true },
  { id: 'GAMESRADAR', feedUrl: 'https://www.gamesradar.com/feeds/articletype/review/', typeHint: null, fetchArticles: true },
];
export const CAPS = { feeds: 3, articles: 30, wikipedia: 20 };

/** encodeURIComponent leaves ' unescaped, which the stored-URL validator (rightly) rejects. */
export const wikipediaUrl = (title) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/'/g, '%27')}`;

/**
 * Returns `get(url)` → `{ status, contentType, body }` or `{ blocked: 'robots' }`.
 * Checks robots.txt once per origin, waits ≥ minGap (or Crawl-delay) per host, follows ≤ 3 redirects re-checking robots.
 */
export function createPoliteFetcher({
  fetchFn = globalThis.fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  clock = Date.now,
  minGapMs = 2000,
  timeoutMs = 10000,
} = {}) {
  const robotsByOrigin = new Map();
  const lastByOrigin = new Map();

  async function request(url) {
    const { origin } = new URL(url);
    const gap = Math.max(minGapMs, (robotsByOrigin.get(origin)?.crawlDelay ?? 0) * 1000);
    if (lastByOrigin.has(origin)) {
      const wait = lastByOrigin.get(origin) + gap - clock();
      if (wait > 0) await sleep(wait);
    }
    lastByOrigin.set(origin, clock());
    const res = await fetchFn(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/rss+xml, application/xml, text/html, text/plain' },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: res.status, contentType: res.headers.get('content-type'), location: res.headers.get('location'), body: await res.text() };
  }

  async function robotsFor(origin) {
    if (!robotsByOrigin.has(origin)) {
      let robots;
      try {
        robots = robotsFromResponse(await request(`${origin}/robots.txt`), TOKEN);
      } catch {
        robots = null; // unreachable robots.txt → domain disallowed for this run
      }
      robotsByOrigin.set(origin, robots);
    }
    return robotsByOrigin.get(origin);
  }

  return async function get(startUrl) {
    let url = startUrl;
    for (let hop = 0; hop <= 3; hop++) {
      const u = new URL(url);
      if (u.protocol !== 'https:') throw new Error('Only https URLs are crawled');
      if (!isAllowed(await robotsFor(u.origin), u.pathname + u.search)) return { blocked: 'robots' };
      const res = await request(url);
      if (res.status < 300 || res.status >= 400 || !res.location) return res;
      url = new URL(res.location, url).href;
    }
    throw new Error('Too many redirects');
  };
}

const emptyReport = () => ({ fetched: 0, matched: 0, unmatched: 0, skippedRobots: 0, errors: 0 });

/**
 * @param {{ get: Function, catalog: { id: any, type: string, title: string, releaseDate?: Date|null, wikiTitle?: string }[],
 *   sources?: typeof SOURCES, now?: Date, hasSignal?: Set<any>, wikipedia?: boolean, caps?: Partial<typeof CAPS> }} opts
 *   `catalog` order decides Wikipedia priority (put trending and hub items first).
 */
export async function runCrawl({ get, catalog, sources = SOURCES, now = new Date(), hasSignal = new Set(), wikipedia = true, caps = {} }) {
  const limits = { ...CAPS, ...caps };
  const report = {};
  const signals = [];
  const covered = new Set(hasSignal);
  const base = { kind: 'CRITIC', score: null, author: null, publishedAt: null, status: 'FRESH', fetchedAt: now };
  let articles = 0;

  for (const source of sources.slice(0, limits.feeds)) {
    const r = (report[source.id] = emptyReport());
    let res;
    try {
      res = await get(source.feedUrl);
    } catch {
      r.errors++;
      continue;
    }
    if (res.blocked) { r.skippedRobots++; continue; }
    if (res.status !== 200) { r.errors++; continue; }

    const items = parseFeed(res.body).filter((i) => !i.pubDate || now - i.pubDate <= 90 * DAY_MS);
    r.fetched = items.length;
    for (const item of items) {
      const match = matchHeadline(item.title, catalog, source.typeHint);
      if (!match) { r.unmatched++; continue; }
      let page = {};
      if (source.fetchArticles && articles < limits.articles) {
        articles++;
        try {
          const res2 = await get(item.link);
          if (res2.blocked) r.skippedRobots++;
          else if (res2.status === 200) page = parseArticle(res2.body);
        } catch {
          r.errors++;
        }
      }
      const snippet = excerpt(page.snippet || item.description);
      if (!snippet) continue; // nothing quotable
      r.matched++;
      covered.add(match.item.id);
      signals.push({
        ...base,
        mediaId: match.item.id,
        source: source.id,
        url: item.link,
        headline: excerpt(item.title, 200),
        snippet,
        score: page.score ?? null,
        author: page.author ?? item.author,
        publishedAt: item.pubDate,
        matchMethod: match.method,
      });
    }
  }

  if (wikipedia) {
    const r = (report.WIKIPEDIA = emptyReport());
    for (const item of catalog) {
      if (r.fetched >= limits.wikipedia) break;
      if (covered.has(item.id) || !item.releaseDate || now - item.releaseDate < 180 * DAY_MS) continue;
      r.fetched++;
      const url = wikipediaUrl(item.wikiTitle ?? item.title);
      try {
        const res = await get(url);
        if (res.blocked) { r.skippedRobots++; continue; }
        const parsed = res.status === 200 ? parseWikipedia(res.body) : null;
        if (!parsed) { r.unmatched++; continue; }
        r.matched++;
        signals.push({ ...base, mediaId: item.id, source: 'WIKIPEDIA', url, headline: `${item.title} — Reception`, snippet: parsed.snippet, score: parsed.score, matchMethod: 'EXACT' });
      } catch {
        r.errors++;
      }
    }
  }

  const byUrl = new Map(signals.map((s) => [s.url, s]));
  return { signals: [...byUrl.values()], report };
}
