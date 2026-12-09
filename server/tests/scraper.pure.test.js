import { describe, it, expect } from 'vitest';
import { parseRobots, isAllowed, robotsFromResponse } from '../services/scraper/robots.js';
import { normalizeTitle, cleanHeadline, matchHeadline } from '../services/scraper/matcher.js';
import { parseFeed, parseArticle, parseWikipedia, excerpt } from '../services/scraper/parse.js';

const EUROGAMER_ROBOTS = `
User-agent: *
Disallow: /search?q=
Disallow: /search/
Disallow: /*?preview_key=

# comment
User-agent: BadBot
Disallow: /
`;

describe('robots.txt', () => {
  it('applies the * group when our token has none', () => {
    const r = parseRobots(EUROGAMER_ROBOTS, 'CanonStudentBot');
    expect(isAllowed(r, '/review/some-game-review')).toBe(true);
    expect(isAllowed(r, '/search/foo')).toBe(false);
    expect(isAllowed(r, '/search?q=x')).toBe(false);
    expect(isAllowed(r, '/a?preview_key=1')).toBe(false);
  });

  it('prefers a group naming our token', () => {
    const r = parseRobots('User-agent: *\nDisallow:\n\nUser-agent: canonstudentbot\nDisallow: /private\nCrawl-delay: 5', 'CanonStudentBot');
    expect(isAllowed(r, '/private/x')).toBe(false);
    expect(isAllowed(r, '/public')).toBe(true);
    expect(r.crawlDelay).toBe(5);
  });

  it('supports leading wildcards, $ anchors and longest-match Allow', () => {
    const r = parseRobots('User-agent: *\nDisallow: */comments/*\nDisallow: /*.pdf$\nDisallow: /games/\nAllow: /games/reviews/', 'x');
    expect(isAllowed(r, '/uk/comments/123')).toBe(false);
    expect(isAllowed(r, '/file.pdf')).toBe(false);
    expect(isAllowed(r, '/file.pdf?x=1')).toBe(true);
    expect(isAllowed(r, '/games/news')).toBe(false);
    expect(isAllowed(r, '/games/reviews/elden-ring')).toBe(true);
  });

  it('treats multiple user-agent lines as one group', () => {
    const r = parseRobots('User-agent: a\nUser-agent: *\nDisallow: /x', 'zzz');
    expect(isAllowed(r, '/x')).toBe(false);
  });

  it('allows everything when no group applies', () => {
    expect(isAllowed(parseRobots('User-agent: other\nDisallow: /', 'me'), '/anything')).toBe(true);
  });

  it('resolves equal-length Allow/Disallow ties in favour of Allow (RFC 9309)', () => {
    const r = parseRobots('User-agent: *\nDisallow: /page\nAllow: /page', 'x');
    expect(isAllowed(r, '/page')).toBe(true);
    const r2 = parseRobots('User-agent: *\nAllow: /page\nDisallow: /page', 'x');
    expect(isAllowed(r2, '/page')).toBe(true);
  });

  it('ignores malformed lines, rules before any user-agent and non-numeric Crawl-delay', () => {
    const r = parseRobots('Disallow: /orphan\nnonsense line\n: empty key\nUser-agent: *\nCrawl-delay: soon\nDisallow: /x', 'x');
    expect(isAllowed(r, '/orphan')).toBe(true);
    expect(isAllowed(r, '/x')).toBe(false);
    expect(r.crawlDelay).toBeNull();
  });

  it('treats unreadable robots.txt as a disallowed domain', () => {
    expect(robotsFromResponse({ status: 200, contentType: null, body: 'User-agent: *' }, 'x')).toBeNull();
    expect(robotsFromResponse({ status: 404, contentType: 'text/plain', body: '' }, 'x')).toBeNull();
    expect(robotsFromResponse({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Client Challenge</title>' }, 'x')).toBeNull();
    expect(robotsFromResponse({ status: 200, contentType: 'text/plain', body: '<html>' }, 'x')).toBeNull();
    expect(isAllowed(null, '/feed')).toBe(false);
    expect(isAllowed(robotsFromResponse({ status: 200, contentType: 'text/plain; charset=utf-8', body: 'User-agent: *\nAllow: /' }, 'x'), '/feed')).toBe(true);
  });
});

describe('matcher', () => {
  it('normalises case, accents, punctuation and ampersands', () => {
    expect(normalizeTitle('Shōgun')).toBe('shogun');
    expect(normalizeTitle('  Mario & Luigi: Brothership! ')).toBe('mario and luigi brothership');
  });

  it('strips review markers, site suffixes and platform tags', () => {
    expect(cleanHeadline('The Last of Us Part II Review')).toEqual({ title: 'the last of us part ii', typeHint: null });
    expect(cleanHeadline('Elden Ring review - a masterpiece of dread')).toEqual({ title: 'elden ring', typeHint: null });
    expect(cleanHeadline('Review: Hades (Switch)')).toEqual({ title: 'hades', typeHint: 'GAME' });
    expect(cleanHeadline('Arcane – IGN')).toEqual({ title: 'arcane', typeHint: null });
  });

  it('detects TV season and episode reviews', () => {
    expect(cleanHeadline('Percy Jackson and the Olympians Season 3, Episodes 5 & 6 Recap and Review')).toEqual({
      title: 'percy jackson and the olympians',
      typeHint: 'TV',
    });
  });

  const catalog = [
    { id: 1, type: 'GAME', title: 'The Last of Us Part II' },
    { id: 2, type: 'TV', title: 'The Last of Us' },
    { id: 3, type: 'GAME', title: 'The Last of Us' },
    { id: 4, type: 'MOVIE', title: 'Up' },
    { id: 5, type: 'TV', title: 'Arcane' },
  ];

  it('matches exactly, respecting the type hint', () => {
    expect(matchHeadline('The Last of Us Season 2 Review', catalog)).toEqual({ item: catalog[1], method: 'EXACT' });
    expect(matchHeadline('The Last of Us Review', catalog, 'GAME')).toEqual({ item: catalog[2], method: 'EXACT' });
  });

  it('falls back to the longest whole-word title contained in the headline', () => {
    expect(matchHeadline('The Last of Us Part II Remastered Review', catalog)).toEqual({ item: catalog[0], method: 'TEXT' });
    expect(matchHeadline('Arcane Season 2 Act 3 Review', catalog)).toEqual({ item: catalog[4], method: 'EXACT' });
  });

  it('does not attach a sequel review to the original (number, roman numeral or "Part" right after the title)', () => {
    const shows = [{ id: 1, type: 'TV', title: 'Cyberpunk: Edgerunners' }, { id: 2, type: 'MOVIE', title: 'Dune' }];
    expect(matchHeadline('Cyberpunk: Edgerunners 2 review: "Another nova Night City story"', shows)).toBeNull();
    expect(matchHeadline('Dune Part Three review', shows)).toBeNull();
    expect(matchHeadline('Dune III Review', shows)).toBeNull();
    expect(matchHeadline('Cyberpunk: Edgerunners is still the best anime of the decade', shows)).toEqual({ item: shows[0], method: 'TEXT' });
  });

  it('prefers the longest of several contained titles and refuses equal-length ties', () => {
    const games = [{ id: 1, type: 'GAME', title: 'Portal' }, { id: 2, type: 'GAME', title: 'Portal Reloaded Deluxe' }, { id: 3, type: 'GAME', title: 'Hades' }, { id: 4, type: 'GAME', title: 'Celes' }];
    expect(matchHeadline('Portal Reloaded Deluxe is a brilliant mod', games)).toEqual({ item: games[1], method: 'TEXT' });
    expect(matchHeadline('Hades and Celes walk into a bar', games)).toBeNull();
  });

  it('ignores very short titles and unrelated headlines', () => {
    expect(matchHeadline('Grown Up Review', catalog)).toBeNull();
    expect(matchHeadline('Something Else Entirely Review', catalog)).toBeNull();
  });
});

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Reviews</title>
<item><title><![CDATA[Elden Ring Review]]></title><link>https://example.com/elden-ring-review</link>
<description><![CDATA[<p>Review: A <b>towering</b> achievement.</p>]]></description>
<pubDate>Fri, 4 Dec 2026 22:47:25 +0000</pubDate><dc:creator><![CDATA[Jane Critic]]></dc:creator></item>
<item><title>No Date Review</title><link>https://example.com/no-date</link><description></description></item>
</channel></rss>`;

describe('parseFeed', () => {
  it('reads RSS items with CDATA, HTML descriptions and dc:creator', () => {
    const items = parseFeed(RSS);
    expect(items).toHaveLength(2);
    expect(items[0]).toEqual({
      title: 'Elden Ring Review',
      link: 'https://example.com/elden-ring-review',
      description: 'Review: A towering achievement.',
      pubDate: new Date('2026-12-04T22:47:25Z'),
      author: 'Jane Critic',
    });
    expect(items[1]).toMatchObject({ pubDate: null, author: null, description: '' });
  });

  it('drops items without a title or an https link', () => {
    expect(parseFeed('<rss><channel><item><title>x</title><link>javascript:alert(1)</link></item></channel></rss>')).toEqual([]);
  });
});

describe('excerpt', () => {
  it('cuts at a word boundary and adds an ellipsis', () => {
    expect(excerpt('short')).toBe('short');
    const out = excerpt('word '.repeat(100), 20);
    expect(out.length).toBeLessThanOrEqual(20);
    expect(out.endsWith('…')).toBe(true);
  });
});

describe('parseArticle', () => {
  it('prefers JSON-LD Review data (including @graph and arrays)', () => {
    const html = `<html><head>
      <meta property="og:description" content="OG text">
      <script type="application/ld+json">{ not json }</script>
      <script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":["Review"],"reviewRating":{"ratingValue":"9","bestRating":"10"},"author":[{"name":"Jane Critic"}]}]}</script>
    </head></html>`;
    expect(parseArticle(html)).toEqual({ score: { value: 9, best: 10, label: '9/10' }, author: 'Jane Critic', snippet: 'OG text' });
  });

  it('falls back to meta description without a score', () => {
    expect(parseArticle('<meta name="description" content=" Plain  text ">')).toEqual({ score: null, author: null, snippet: 'Plain text' });
  });

  it('defaults bestRating to 5 stars when absent and reads string authors', () => {
    const html = '<script type="application/ld+json">[{"@type":"Review","reviewRating":{"ratingValue":4},"author":"Solo","description":"LD text"}]</script>';
    expect(parseArticle(html)).toEqual({ score: { value: 4, best: 5, label: '4/5' }, author: 'Solo', snippet: 'LD text' });
  });
});

const WIKI = `<div class="mw-parser-output">
<div class="mw-heading mw-heading2"><h2 id="Plot">Plot</h2></div><p>Plot text that is long enough to be a paragraph but is not the reception section at all.</p>
<div class="mw-heading mw-heading2"><h2 id="Reception">Reception</h2></div>
<div class="video-game-reviews"><table><caption>Reception</caption>
<tr><th colspan="2">Aggregate score</th></tr><tr><th>Aggregator</th><th>Score</th></tr>
<tr><td>OpenCritic</td><td>95% recommend</td></tr>
<tr><td>Metacritic</td><td>PS4: 93/100</td></tr></table></div>
<p>Short.</p>
<p>The game received "universal acclaim" according to review aggregator Metacritic.<sup class="reference">[12]</sup> Critics praised its storytelling and characters.</p>
<div class="mw-heading mw-heading2"><h2 id="Legacy">Legacy</h2></div><p>Legacy paragraph that should never be selected because it is after the reception section.</p>
</div>`;

describe('parseWikipedia', () => {
  it('takes the first substantial Reception paragraph without citation markers, plus the Metacritic score', () => {
    expect(parseWikipedia(WIKI)).toEqual({
      snippet: 'The game received "universal acclaim" according to review aggregator Metacritic. Critics praised its storytelling and characters.',
      score: { value: 93, best: 100, label: 'Metacritic 93/100' },
    });
  });

  it('supports alternative section ids and percentage scores', () => {
    const html = `<h2 id="Critical_response">Critical response</h2><table><tr><th>Aggregate score</th></tr><tr><td>Rotten Tomatoes</td><td>87%</td></tr></table>
      <p>On the review aggregator website Rotten Tomatoes, the film holds an approval rating of 87% based on many reviews.</p>`;
    expect(parseWikipedia(html)).toEqual({
      snippet: 'On the review aggregator website Rotten Tomatoes, the film holds an approval rating of 87% based on many reviews.',
      score: { value: 87, best: 100, label: 'Rotten Tomatoes 87%' },
    });
  });

  it('prefers a critical-response subsection over a Reception section that only opens with box office', () => {
    const html = `<div class="mw-heading mw-heading2"><h2 id="Reception">Reception</h2></div>
      <div class="mw-heading mw-heading3"><h3 id="Box_office">Box office</h3></div>
      <p>The film grossed $171 million in the United States and Canada and $292 million in other territories worldwide.</p>
      <div class="mw-heading mw-heading3"><h3 id="Critical_response">Critical response</h3></div>
      <p>Critics widely praised the film for its innovative visual effects, action sequences and philosophical themes.</p>`;
    expect(parseWikipedia(html).snippet).toMatch(/^Critics widely praised/);
  });

  it('falls back to the next section id when the first one has no substantial paragraph', () => {
    const html = `<h2 id="Reception">Reception</h2><table><tr><td>Award</td></tr></table>
      <h3 id="Reviews">Reviews</h3><p>Reviewers called it one of the best games of the year, highlighting its combat and its world.</p>`;
    expect(parseWikipedia(html).snippet).toMatch(/^Reviewers called/);
  });

  it('reads paragraphs nested in <section> wrappers and skips infobox/table paragraphs', () => {
    const html = `<section><div class="mw-heading mw-heading2"><h2 id="Reception">Reception</h2></div>
      <section><table class="wikitable"><tr><td><p>A paragraph inside a table cell that is long enough to count but must be ignored.</p></td></tr></table>
      <div class="mw-heading mw-heading4"><h4 id="Season_1">Season 1</h4></div>
      <p>The first season received widespread acclaim from critics, who praised the writing, performances and direction.</p></section>
      <section><div class="mw-heading mw-heading2"><h2 id="Legacy">Legacy</h2></div><p>Not this one, it belongs to the next top-level section entirely.</p></section></section>`;
    expect(parseWikipedia(html).snippet).toMatch(/^The first season received/);
  });

  it('supports the legacy <span class="mw-headline" id> heading markup', () => {
    const html = `<h2><span class="mw-headline" id="Reception">Reception</span></h2>
      <p>Resident Evil received generally negative reviews from critics, though audiences responded more warmly to it.</p>`;
    expect(parseWikipedia(html).snippet).toMatch(/^Resident Evil received/);
  });

  it('skips sales and box-office subsections and never reads past the next h2', () => {
    const html = `<h2 id="Reception">Reception</h2><h3 id="Sales">Sales</h3><p>The game sold over thirteen million copies within its first few weeks on sale worldwide.</p>
      <h2 id="Legacy">Legacy</h2><p>The game has been cited as an influence on many later narrative-driven action titles.</p>`;
    expect(parseWikipedia(html)).toBeNull();
  });

  it('descends into critic subsections of a Reception h2, skipping pre-release coverage', () => {
    const html = `<h2 id="Reception">Reception</h2><h3 id="Pre-release">Pre-release</h3><p>The game was highly anticipated before its release and won many awards at trade shows.</p>
      <h3 id="Post-release">Post-release</h3><p>The PC version received generally favorable reviews, while console versions were widely criticised.</p>`;
    expect(parseWikipedia(html).snippet).toMatch(/^The PC version/);
  });

  it('strips cleanup-template markers like [citation needed] as well as references', () => {
    const html = `<h2 id="Reception">Reception</h2><p>The series received critical acclaim in the United States and Japan.<sup class="noprint Inline-Template">[<i>citation needed</i>]</sup> Critics praised its cast.</p>`;
    expect(parseWikipedia(html).snippet).toBe('The series received critical acclaim in the United States and Japan. Critics praised its cast.');
  });

  it('matches reception-like section ids by pattern', () => {
    const html = `<h2 id="Reception_and_legacy">Reception and legacy</h2><h3 id="Critical_reviews_and_commentary">Critical reviews</h3>
      <p>Early reviews of the first season were mixed, but critics warmed to the series from its second season onward.</p>`;
    expect(parseWikipedia(html).snippet).toMatch(/^Early reviews/);
  });

  it('returns null when there is no reception section', () => {
    expect(parseWikipedia('<h2 id="Plot">Plot</h2><p>Nothing about reviews here, just plot description that is long enough.</p>')).toBeNull();
  });
});
