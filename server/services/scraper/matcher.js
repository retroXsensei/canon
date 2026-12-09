// Links editorial review headlines to catalog items (SPEC §8.3 step 3–4). Pure.

/** Lowercase, strip accents, `&` → and, punctuation → spaces. */
export function normalizeTitle(s) {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const SITE_SUFFIX = /\s+[-–—|]\s*(ign|eurogamer|gamesradar\+?)\s*$/i;
const REVIEW_PREFIX = /^\s*review\s*[:\-–—]\s*/i;
const REVIEW_MARKER = /\s*(?:[-–—:|,]\s*)?\b(?:recap (?:and|&) review|review in progress|review)\b.*$/i;
const PLATFORM_TAG = /\s*\((?:pc|ps5|ps4|xbox[^)]*|switch[^)]*|steam deck|ios|android)\)/i;
const TV_MARKER = /\s*,?\s*\b(?:season|series|episodes?)\s+\d+.*$/i;

/**
 * @param {string} headline
 * @returns {{ title: string, typeHint: 'GAME'|'TV'|null }}
 */
export function cleanHeadline(headline) {
  let s = headline.replace(SITE_SUFFIX, '').replace(REVIEW_PREFIX, '').replace(REVIEW_MARKER, '');
  let typeHint = null;
  if (PLATFORM_TAG.test(s)) { typeHint = 'GAME'; s = s.replace(PLATFORM_TAG, ''); }
  if (TV_MARKER.test(s)) { typeHint = 'TV'; s = s.replace(TV_MARKER, ''); }
  return { title: normalizeTitle(s), typeHint };
}

/**
 * @template {{ type: string, title: string }} T
 * @param {string} headline
 * @param {T[]} catalog
 * @param {'GAME'|'MOVIE'|'TV'|null} [sourceTypeHint] e.g. Eurogamer only reviews games
 * @returns {{ item: T, method: 'EXACT'|'TEXT' } | null}
 */
export function matchHeadline(headline, catalog, sourceTypeHint = null) {
  const { title, typeHint } = cleanHeadline(headline);
  const hint = typeHint ?? sourceTypeHint;
  const pool = catalog.filter((it) => !hint || it.type === hint).map((item) => ({ item, norm: normalizeTitle(item.title) }));

  const exact = pool.filter((c) => c.norm === title);
  if (exact.length === 1) return { item: exact[0].item, method: 'EXACT' };
  if (exact.length > 1) return null; // ambiguous (same title as game and show) — never guess

  const hay = ` ${title} `;
  // "Edgerunners 2", "Dune Part Three": a sequel number right after the title means a different work (a 4-digit year does not).
  const SEQUEL = /^(\d{1,2}|ii|iii|iv|v|vi|vii|viii|ix|x|part)$/;
  const nextWord = (norm) => hay.slice(hay.indexOf(` ${norm} `) + norm.length + 2).split(' ')[0];
  const contained = pool
    .filter((c) => c.norm.length >= 4 && hay.includes(` ${c.norm} `) && !SEQUEL.test(nextWord(c.norm)))
    .sort((a, b) => b.norm.length - a.norm.length);
  if (!contained.length || (contained[1] && contained[1].norm.length === contained[0].norm.length)) return null;
  return { item: contained[0].item, method: 'TEXT' };
}
