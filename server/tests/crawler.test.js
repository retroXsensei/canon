import { describe, it, expect } from 'vitest';
import { createPoliteFetcher, runCrawl, USER_AGENT, wikipediaUrl } from '../services/scraper/crawler.js';

const NOW = new Date('2026-12-09T00:00:00Z');
const ROBOTS_OK = { status: 200, type: 'text/plain', body: 'User-agent: *\nDisallow: /private/' };

/** Fake network: url → { status, type, body, location }. Records requests and simulated waiting. */
function fakeNet(routes) {
  let t = 0;
  const requests = [];
  const waits = [];
  const fetchFn = async (url, opts) => {
    requests.push({ url, ua: opts.headers['User-Agent'], redirect: opts.redirect });
    const r = routes[url];
    if (!r) throw new Error(`ECONNREFUSED ${url}`);
    const headers = { 'content-type': r.type ?? 'text/html' };
    if (r.location) headers.location = r.location;
    return new Response(r.body ?? '', { status: r.status ?? 200, headers });
  };
  return { fetchFn, sleep: async (ms) => { waits.push(ms); t += ms; }, clock: () => t, requests, waits };
}

const rss = (items) =>
  `<rss><channel>${items.map((i) => `<item><title>${i.title}</title><link>${i.link}</link><description>${i.desc ?? ''}</description><pubDate>${i.date ?? 'Fri, 4 Dec 2026 10:00:00 +0000'}</pubDate></item>`).join('')}</channel></rss>`;

describe('createPoliteFetcher', () => {
  it('checks robots.txt once per host, sends our UA and spaces requests by the crawl delay', async () => {
    const net = fakeNet({
      'https://a.test/robots.txt': { ...ROBOTS_OK, body: 'User-agent: *\nCrawl-delay: 5' },
      'https://a.test/1': { body: 'one' },
      'https://a.test/2': { body: 'two' },
    });
    const get = createPoliteFetcher(net);
    expect((await get('https://a.test/1')).body).toBe('one');
    expect((await get('https://a.test/2')).body).toBe('two');
    expect(net.requests.map((r) => r.url)).toEqual(['https://a.test/robots.txt', 'https://a.test/1', 'https://a.test/2']);
    expect(net.requests.every((r) => r.ua === USER_AGENT && r.redirect === 'manual')).toBe(true);
    expect(Math.max(...net.waits)).toBe(5000);
  });

  it('never fetches a disallowed path, or anything on a host whose robots.txt is a bot challenge', async () => {
    const net = fakeNet({
      'https://a.test/robots.txt': ROBOTS_OK,
      'https://ign.test/robots.txt': { status: 200, type: 'text/html', body: '<!doctype html><title>Client Challenge</title>' },
    });
    const get = createPoliteFetcher(net);
    expect(await get('https://a.test/private/x')).toEqual({ blocked: 'robots' });
    expect(await get('https://ign.test/articles/x')).toEqual({ blocked: 'robots' });
    expect(net.requests.map((r) => r.url)).toEqual(['https://a.test/robots.txt', 'https://ign.test/robots.txt']);
  });

  it('follows redirects only to allowed URLs', async () => {
    const net = fakeNet({
      'https://a.test/robots.txt': ROBOTS_OK,
      'https://a.test/old': { status: 301, location: '/new' },
      'https://a.test/new': { body: 'moved' },
      'https://a.test/sneaky': { status: 302, location: 'https://a.test/private/y' },
    });
    const get = createPoliteFetcher(net);
    expect((await get('https://a.test/old')).body).toBe('moved');
    expect(await get('https://a.test/sneaky')).toEqual({ blocked: 'robots' });
  });

  it('refuses non-https URLs', async () => {
    const get = createPoliteFetcher(fakeNet({}));
    await expect(get('http://a.test/x')).rejects.toThrow(/https/);
  });
});

const catalog = [
  { id: 'm1', type: 'GAME', title: 'Elden Ring', releaseDate: new Date('2022-02-25') },
  { id: 'm2', type: 'TV', title: 'Arcane', releaseDate: new Date('2021-11-06') },
  { id: 'm3', type: 'MOVIE', title: 'Inception', releaseDate: new Date('2010-07-16') },
  { id: 'm4', type: 'GAME', title: 'Brand New Game', releaseDate: new Date('2026-11-30') },
];

const sources = [
  { id: 'IGN', feedUrl: 'https://feeds.test/ign', typeHint: null, fetchArticles: false },
  { id: 'EUROGAMER', feedUrl: 'https://eg.test/feed', typeHint: 'GAME', fetchArticles: true },
];

const WIKI_INCEPTION = `<h2 id="Reception">Reception</h2><p>Inception received critical acclaim, with praise for its screenplay, direction, themes, action sequences, visual effects and score.</p>`;

function crawlNet(extra = {}) {
  return fakeNet({
    'https://feeds.test/robots.txt': ROBOTS_OK,
    'https://feeds.test/ign': {
      type: 'text/xml',
      body: rss([
        { title: 'Arcane Season 2 Review', link: 'https://ign.test/articles/arcane', desc: 'A stunning finale.' },
        { title: 'Unknown Thing Review', link: 'https://ign.test/articles/unknown', desc: 'Who knows.' },
        { title: 'Old Review', link: 'https://ign.test/articles/old', desc: 'Old.', date: 'Mon, 1 Jan 2024 00:00:00 +0000' },
      ]),
    },
    'https://eg.test/robots.txt': ROBOTS_OK,
    'https://eg.test/feed': { type: 'application/rss+xml', body: rss([{ title: 'Elden Ring review - dread', link: 'https://eg.test/elden-ring-review', desc: '' }]) },
    'https://eg.test/elden-ring-review': {
      body: '<meta property="og:description" content="A masterpiece."><script type="application/ld+json">{"@type":"Review","reviewRating":{"ratingValue":5,"bestRating":5},"author":{"name":"EG Critic"}}</script>',
    },
    'https://en.wikipedia.org/robots.txt': ROBOTS_OK,
    'https://en.wikipedia.org/wiki/Inception': { body: WIKI_INCEPTION },
    ...extra,
  });
}

describe('runCrawl', () => {
  it('matches feed items, enriches allowed articles and falls back to Wikipedia', async () => {
    const net = crawlNet();
    const { signals, report } = await runCrawl({ get: createPoliteFetcher(net), catalog, sources, now: NOW });

    expect(signals).toEqual([
      expect.objectContaining({ mediaId: 'm2', source: 'IGN', url: 'https://ign.test/articles/arcane', snippet: 'A stunning finale.', score: null, matchMethod: 'EXACT', status: 'FRESH' }),
      expect.objectContaining({ mediaId: 'm1', source: 'EUROGAMER', snippet: 'A masterpiece.', score: { value: 5, best: 5, label: '5/5' }, author: 'EG Critic' }),
      expect.objectContaining({ mediaId: 'm3', source: 'WIKIPEDIA', url: 'https://en.wikipedia.org/wiki/Inception', publishedAt: null, headline: 'Inception — Reception' }),
    ]);
    expect(report.IGN).toEqual({ fetched: 2, matched: 1, unmatched: 1, skippedRobots: 0, errors: 0 });
    expect(report.EUROGAMER.matched).toBe(1);
    expect(report.WIKIPEDIA.matched).toBe(1);
    // IGN is feed-only; m4 is too recent for the Wikipedia fallback
    expect(net.requests.some((r) => r.url.startsWith('https://ign.test'))).toBe(false);
    expect(net.requests.some((r) => r.url.includes('Brand_New_Game'))).toBe(false);
  });

  it('skips Wikipedia for items that already have a signal, and when disabled', async () => {
    const net = crawlNet();
    await runCrawl({ get: createPoliteFetcher(net), catalog, sources, now: NOW, hasSignal: new Set(['m3']) });
    expect(net.requests.some((r) => r.url.includes('wikipedia'))).toBe(false);
    const net2 = crawlNet();
    await runCrawl({ get: createPoliteFetcher(net2), catalog, sources, now: NOW, wikipedia: false });
    expect(net2.requests.some((r) => r.url.includes('wikipedia'))).toBe(false);
  });

  it('counts robots skips and network errors per source and keeps going', async () => {
    const net = crawlNet({ 'https://eg.test/robots.txt': { ...ROBOTS_OK, body: 'User-agent: *\nDisallow: /' }, 'https://feeds.test/ign': undefined });
    const { report, signals } = await runCrawl({ get: createPoliteFetcher(net), catalog, sources, now: NOW });
    expect(report.IGN.errors).toBe(1);
    expect(report.EUROGAMER.skippedRobots).toBe(1);
    expect(signals.map((s) => s.source)).toEqual(['WIKIPEDIA']);
  });

  it('respects the article cap', async () => {
    const net = crawlNet();
    await runCrawl({ get: createPoliteFetcher(net), catalog, sources, now: NOW, caps: { articles: 0, wikipedia: 0 } });
    expect(net.requests.some((r) => r.url === 'https://eg.test/elden-ring-review')).toBe(false);
  });
});

describe('wikipediaUrl', () => {
  it('builds an article URL that also escapes apostrophes, so it passes the https URL validator', () => {
    expect(wikipediaUrl("Baldur's Gate 3")).toBe('https://en.wikipedia.org/wiki/Baldur%27s_Gate_3');
    expect(wikipediaUrl('Shōgun (2024 TV series)')).toBe('https://en.wikipedia.org/wiki/Sh%C5%8Dgun_(2024_TV_series)');
  });
});
