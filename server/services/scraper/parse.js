// Cheerio parsers for review feeds, review pages and Wikipedia (SPEC §8.3). Pure: HTML/XML strings in, plain data out.
import * as cheerio from 'cheerio';

const collapse = (s) => s.replace(/\s+/g, ' ').trim();
const htmlToText = (html) => collapse(cheerio.load(html).root().text());

/** Shorten to `max` chars at a word boundary. Stored snippets are excerpts, never full text (CONSTRAINTS R8.6). */
export function excerpt(text, max = 300) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : cut.length).replace(/[\s,.;:]+$/, '')}…`;
}

/**
 * @param {string} xml RSS 2.0 document
 * @returns {{ title: string, link: string, description: string, pubDate: Date|null, author: string|null }[]}
 */
export function parseFeed(xml) {
  const $ = cheerio.load(xml, { xmlMode: true });
  return $('item')
    .toArray()
    .map((el) => {
      const item = $(el);
      const date = new Date(item.find('pubDate').first().text().trim());
      return {
        title: collapse(item.find('title').first().text()),
        link: item.find('link').first().text().trim(),
        description: htmlToText(item.find('description').first().text()),
        pubDate: Number.isNaN(date.getTime()) ? null : date,
        author: collapse(item.find('dc\\:creator, author').first().text()) || null,
      };
    })
    .filter((it) => it.title && /^https:\/\//.test(it.link));
}

function jsonLdNodes($) {
  const nodes = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    let data;
    try {
      data = JSON.parse($(el).text());
    } catch {
      return; // malformed JSON-LD is common on the web; skip that block only
    }
    const stack = [data];
    while (stack.length) {
      const node = stack.pop();
      if (Array.isArray(node)) stack.push(...node);
      else if (node && typeof node === 'object') {
        nodes.push(node);
        if (node['@graph']) stack.push(node['@graph']);
      }
    }
  });
  return nodes;
}

const isReview = (n) => [].concat(n['@type'] ?? []).includes('Review');
const authorName = (a) => {
  const first = [].concat(a ?? [])[0];
  return typeof first === 'string' ? first : (first?.name ?? null);
};

/**
 * @param {string} html review page
 * @returns {{ score: {value:number,best:number,label:string}|null, author: string|null, snippet: string|null }}
 */
export function parseArticle(html) {
  const $ = cheerio.load(html);
  const review = jsonLdNodes($).find(isReview);
  const value = Number(review?.reviewRating?.ratingValue);
  const best = Number(review?.reviewRating?.bestRating ?? 5);
  const meta = $('meta[property="og:description"]').attr('content') ?? $('meta[name="description"]').attr('content') ?? review?.description ?? '';
  return {
    score: Number.isFinite(value) && Number.isFinite(best) && best > 0 ? { value, best, label: `${value}/${best}` } : null,
    author: authorName(review?.author),
    snippet: collapse(meta) || null,
  };
}

// Critic-specific sections first: a bare "Reception" often opens with box office or sales figures.
const RECEPTION_PATTERNS = [/^Critical_(reception|response|reviews)/i, /^Reviews?$/i, /^Reception/i];
// Subsections of a Reception h2 that are not critics' opinions.
const NON_CRITIC = /box_office|sales|commercial|accolade|award|ratings|viewership|audience|pre-release/i;

function aggregateScore($) {
  const scores = [];
  $('table').each((_, table) => {
    if (!/aggregate score/i.test($(table).text())) return;
    $(table).find('tr').each((__, tr) => {
      const cells = $(tr).children('th, td');
      if (cells.length !== 2) return;
      const label = collapse($(cells[0]).text());
      const raw = collapse($(cells[1]).text());
      const frac = raw.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+)/);
      const pct = raw.match(/(\d+)\s*%/);
      if (frac) scores.push({ value: Number(frac[1]), best: Number(frac[2]), label: `${label} ${frac[1]}/${frac[2]}` });
      else if (pct) scores.push({ value: Number(pct[1]), best: 100, label: `${label} ${pct[1]}%` });
    });
  });
  return scores.find((s) => /metacritic/i.test(s.label)) ?? scores[0] ?? null;
}

/**
 * @param {string} html Wikipedia article
 * @returns {{ snippet: string, score: object|null } | null}
 */
export function parseWikipedia(html) {
  const $ = cheerio.load(html);
  // Document order copes with all three markups Wikipedia serves: flat siblings, nested <section>s, legacy span ids.
  const flow = $('h2, h3, p').toArray();
  const idOf = (node) => node.attribs.id ?? $(node).find('.mw-headline').attr('id') ?? '';
  const headings = flow.filter((n) => n.tagName !== 'p');

  /** First substantial critic paragraph under a heading, or null. */
  const sectionSnippet = (heading) => {
    let skipping = false;
    for (const node of flow.slice(flow.indexOf(heading) + 1)) {
      if (node.tagName === 'h2' || (node.tagName === 'h3' && heading.tagName === 'h3')) return null;
      if (node.tagName === 'h3') {
        skipping = NON_CRITIC.test(idOf(node));
        continue;
      }
      const el = $(node);
      if (skipping || el.closest('table, figure, .infobox, .thumb').length) continue;
      el.find('sup').remove(); // footnote refs and [citation needed]-style cleanup markers
      const text = collapse(el.text());
      if (text.length >= 80) return excerpt(text);
    }
    return null;
  };

  let snippet = null;
  for (const pattern of RECEPTION_PATTERNS) {
    for (const heading of headings.filter((h) => pattern.test(idOf(h)))) {
      snippet = sectionSnippet(heading);
      if (snippet) break;
    }
    if (snippet) break;
  }
  return snippet ? { snippet, score: aggregateScore($) } : null;
}
