// What a request means before anything is looked up (SPEC §7.13): its moods and words, the titles it compares itself to, and
// what it rules out. "like resident evil, but not resident evil" must never turn into a keyword search for "resident" and "evil".
import { inTitle, textOf } from './aiSimilar.js';

export const STOP = new Set(
  'the and for with than same mood but instead fewer that this something some like want show shows movie movies film films game games series give under over about from into what who are any not very really more most less good great best watch play find looking recommend hours hour minutes across right now actual actually real true original mainline franchise franchises trilogy saga title titles entry entries need needs exclude excluding except dont doesnt isnt tonight today weekend evening kind type stuff thing things feel feels plot genuinely night make sure please similar vibe vibes else other another anything everything nothing include including is it its me my be been was were has have had can could would should you your they them there one ones also just only never without except too'.split(' '),
);
const KNOWN_GENRES = ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Drama', 'Family', 'Fantasy', 'Fighting', 'Horror', 'Mystery', 'Platformer', 'Puzzle', 'Racing', 'Romance', 'RPG', 'Shooter', 'Simulation', 'Strategy', 'Thriller', 'War', 'Western'];
const REWATCH_RE = /\b(re-?watch\w*|re-?play\w*|again|revisit\w*)\b/;

/** Local vibe vocabulary: query phrase → extra search terms + catalog genres (+ a hint used by the fallback score). */
const MOODS = [
  { tag: 'Cozy', re: /\b(cozy|cosy|comfort\w*|wholesome|chill|relax\w*|feel[- ]good|warm)\b/, terms: ['family', 'friendship', 'heartwarming', 'charming'], genres: ['Family', 'Comedy', 'Animation', 'Romance', 'Casual', 'Simulation'] },
  { tag: 'Mind-bending', re: /\b(mind[- ]?bend\w*|trippy|surreal|cerebral|brain\w*|reality)\b/, terms: ['reality', 'memory', 'dream', 'simulation', 'paradox'], genres: ['Mystery', 'Science Fiction', 'Sci-Fi & Fantasy', 'Puzzle'] },
  { tag: 'Plot twist', re: /\b(plot[- ]?twists?|twists?|twisty|unpredictable)\b/, terms: ['secret', 'truth', 'betrayal', 'conspiracy', 'identity'], genres: ['Mystery', 'Thriller', 'Crime'] },
  { tag: 'Dark', re: /\b(dark\w*|bleak|grim|gritty|noir|disturbing|brooding)\b/, terms: ['murder', 'revenge', 'survival', 'dystopian', 'war'], genres: ['Crime', 'Thriller', 'Horror', 'War'] },
  { tag: 'Short & sweet', re: /\b(short|quick|bite[- ]?sized|break|one[- ]sitting|under \d+\s*(h|hours?|min\w*))\b/, terms: [], genres: ['Arcade', 'Puzzle'], short: true },
  { tag: 'Fast-paced', re: /\b(fast\w*|frantic|adrenaline|intense|action[- ]packed|high[- ]octane)\b/, terms: ['race', 'fight', 'chase', 'battle'], genres: ['Action', 'Shooter', 'Racing', 'Fighting'] },
  { tag: 'Sci-fi', re: /\b(sci[- ]?fi|science fiction|space|cyberpunk|futur\w*|aliens?|robots?)\b/, terms: ['space', 'future', 'alien', 'robot', 'planet'], genres: ['Science Fiction', 'Sci-Fi & Fantasy'] },
  { tag: 'Horror', re: /\b(horror|scary|creepy|terrif\w*|spooky|zombies?)\b/, terms: ['zombie', 'monster', 'haunted', 'survival'], genres: ['Horror'] },
  { tag: 'Retro', re: /\b(retro|classic|old[- ]school|arcade|8[- ]?bit|pixel)\b/, terms: ['classic', 'arcade'], genres: ['Arcade', 'Platformer', 'Fighting'], playable: true },
  { tag: 'Co-op', re: /\b(co-?op|multiplayer|friends|together|couch|party)\b/, terms: ['cooperative', 'multiplayer', 'team'], genres: ['Fighting', 'Racing', 'Massively Multiplayer'] },
  { tag: 'Acclaimed', re: /\b(acclaimed|masterpiece|top[- ]rated|award\w*|critically|hidden gems?|underrated)\b/, terms: [], genres: [], acclaimed: true },
];

/** @param {string} query what the viewer typed  @param {string} [positive] the same text minus reference titles and exclusions */
export function parseQuery(query, positive = query) {
  const q = positive.toLowerCase();
  const moods = MOODS.filter((m) => m.re.test(q));
  const words = [...new Set(q.match(/[a-z0-9][a-z0-9'-]{2,}/g) ?? [])].filter((w) => !STOP.has(w));
  const genres = new Set(moods.flatMap((m) => m.genres));
  for (const g of KNOWN_GENRES) if (words.includes(g.toLowerCase())) genres.add(g);
  const terms = [...new Set([...words, ...moods.flatMap((m) => m.terms)])].slice(0, 24);
  return { q: query.toLowerCase(), words, moods, terms, genres: [...genres], rewatch: REWATCH_RE.test(q) };
}

/** "Same mood, but a game" names its medium; two media in one request, or none, means all of them. */
const MEDIUM_WORDS = { GAME: /\b(games?|playable)\b/i, MOVIE: /\b(films?|movies?)\b/i, TV: /\b(series|tv|shows?)\b/i };
/** Next to another medium, "series" is only a second one when it is asked for: "a game or a series", not "games in the X series". */
const SERIES_ASKED_RE = /\b(?:tv|shows?|(?:an?|any|some|or|and) series|series (?:or|and))\b/i;
function askedMedium(text) {
  const named = Object.keys(MEDIUM_WORDS).filter((m) => MEDIUM_WORDS[m].test(text) && (m !== 'TV' || SERIES_ASKED_RE.test(text) || !/\b(?:games?|films?|movies?)\b/i.test(text)));
  return named.length === 1 ? named[0] : 'ALL';
}

// ── Reading the request ──────────────────────────────────────────────────────
const NEGATION_RE = /^(?:(?:anything|everything) (?:but|except)|other than|apart from|aside from|except(?: for)?|excluding|exclude|without|avoid|minus|besides|leave out|(?:dont|do not|doesnt|does not|never) (?:include|want|need|give me|show me|show|recommend|suggest|pick|like|contain|have|be|involve)|nothing (?:from|like|with)|isnt|arent|not|no)(?= |$)/;
/** "not only", "not sure", "no idea": the word is there but nothing is being ruled out. */
const HARMLESS_RE = /^(?:not|no) (?:only|just|necessarily|sure|bad|matter|idea|rush|problem|doubt)\b/;
const LIKENESS_RE = /^(?:similar to|in the (?:vein|style|spirit) of|(?:vibes?|feel|feeling|mood|atmosphere|style|spirit) of|reminds me of|reminiscent of|fans? of|like|loved|enjoyed|finished|after|than)(?= |$)/;
const WEAK_LIKENESS = new Set(['loved', 'enjoyed', 'finished', 'after', 'than']); // "after dark" is not about Dark
const WISH = new Set(['id', 'would', 'wed', 'youd', 'might']); // "I'd like a Batman game" asks for Batman
const FILLER = new Set('too very really so much many any a an the another more set in about from with by it its is be being like again old new kind of sort stuff'.split(' '));
/** Words around a name that are not the name: "an actual halo game", "any entry in the original halo trilogy". */
const REF_NOUNS = new Set('game games movie movies film films show shows series franchise franchises trilogy saga universe title titles entry entries one ones video tv'.split(' '));
const REF_LEADS = new Set([...FILLER, ...REF_NOUNS, ...'actual actually real true original mainline main official proper other those these part parts instalment installment of'.split(' ')]);
const REF_GROUP = new Set('series franchise trilogy saga universe games movies films shows'.split(' '));
const PHRASE_END = new Set(['|', 'but', 'and', 'or', 'nor', 'please', 'that', 'which', 'with', 'because', 'if', 'since', 'though', 'for', 'just', 'make', 'something', 'give', 'show', 'find']);
/** Too vague to match against a synopsis: "not too long" is not a request to drop every text containing "long". */
const VAGUE = new Set('long short hard easy boring slow old new big small bad expensive popular mainstream serious heavy'.split(' '));

const NEXT_CLAUSE = new Set([...PHRASE_END, 'not', 'no', 'isnt', 'without', 'except', 'excluding']);
const wordRe = (w) => new RegExp(`\\b${w.replace(/s$/, '')}(?:s|es)?\\b`, 'i');
const isTrait = (word) => KNOWN_GENRES.some((g) => g.toLowerCase() === word) || MOODS.some((m) => m.re.test(word)) || STOP.has(word) || VAGUE.has(word);

/** "gta" → the titles that start with "Grand Theft Auto". */
function shortForm(word, index) {
  if (!/^[a-z]{3,5}$/.test(word) || isTrait(word)) return null;
  const docs = index.docs.filter((d) => d.norm.split(' ').map((w) => w[0]).join('').startsWith(word));
  if (!docs.length) return null;
  const phrase = docs[0].norm.split(' ').slice(0, word.length).join(' ');
  return { label: docs[0].title.split(/\s+/).slice(0, word.length).join(' '), phrase, size: 1, docs: docs.filter((d) => d.norm.startsWith(phrase)), exact: [] };
}

/** The longest run of words from `at` that names a hub or a title. `loose` (exclusions) also accepts a word inside a title: "not zelda". */
function nameAt(tokens, at, index, loose) {
  const end = tokens.indexOf('|', at);
  const span = tokens.slice(at, end < 0 ? undefined : end).slice(0, 8);
  for (let n = span.length; n > 0; n--) {
    const words = span.slice(0, n);
    const phrase = words.join(' ');
    const telling = words.filter((w) => !STOP.has(w) && w.length > 1);
    if (phrase.length < 3 || !telling.length) continue;
    // "the Batman trilogy" is the franchise, "the Batman" alone is the film.
    const hub = index.hubs.find((h) => h.names.includes(REF_GROUP.has(span[n]) ? phrase.replace(/^the /, '') : phrase));
    // One everyday word ("dark", "horror") is a mood, unless it names a hub or is the whole phrase after "like".
    if (n === 1 && isTrait(phrase) && (loose ? !hub : span.length > 1 && !NEXT_CLAUSE.has(span[1]))) continue;
    const exact = index.docs.filter((d) => d.norm === phrase || d.base === phrase || d.norm === `the ${phrase}` || d.base === `the ${phrase}`);
    const distinct = telling.length > 1 || (phrase.length >= 5 && !isTrait(telling[0])); // "a space" is not a name
    const family = index.docs.filter((d) => distinct && (loose ? inTitle(d.title, phrase) : d.norm.startsWith(`${phrase} `)));
    if (!hub && !exact.length && !family.length) continue;
    const docs = [...new Set([...exact, ...family, ...(hub ? index.docs.filter((d) => hub.ids.has(d.id)) : [])])];
    const label = hub?.name ?? exact[0]?.title ?? words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
    return { label, phrase, size: n, docs, exact };
  }
  return span.length ? shortForm(span[0], index) : null;
}

/** `nameAt` for the way people write it: skips what leads up to the name and swallows the nouns after it ("the Halo series"). */
function referenceAt(tokens, at, index, loose) {
  let from = at;
  let hit = nameAt(tokens, from, index, loose);
  while (!hit && REF_LEADS.has(tokens[from]) && from - at < 6) hit = nameAt(tokens, ++from, index, loose);
  if (!hit) return null;
  let end = from + hit.size;
  while (REF_NOUNS.has(tokens[end])) end++;
  return { ...hit, size: end - at };
}

/** "no romance", "without zombies", "not a movie": a test every candidate has to fail. */
function traitAt(tokens, at) {
  const end = tokens.findIndex((t, i) => i >= at && PHRASE_END.has(t));
  const span = tokens.slice(at, end < 0 ? undefined : end).slice(0, 4);
  const medium = Object.keys(MEDIUM_WORDS).find((m) => span.length === 1 && MEDIUM_WORDS[m].test(span[0]));
  if (medium) return { size: 1, label: span[0], test: (d) => d.type === medium };
  const said = span.filter((w) => !STOP.has(w) && !VAGUE.has(w)).join(' ');
  if (said.length < 3) return null;
  const genre = KNOWN_GENRES.find((g) => g.toLowerCase() === said);
  const mood = MOODS.find((m) => (m.tag === 'Horror' || m.tag === 'Sci-fi') && m.re.test(said) && !/zombie|alien|robot|space/.test(said));
  if (mood) return { size: span.length, label: said, test: (d) => mood.genres.some((g) => d.genres?.includes(g)) || mood.re.test(textOf(d).toLowerCase()) };
  if (genre) return { size: span.length, label: said, test: (d) => Boolean(d.genres?.includes(genre)) };
  const re = wordRe(said);
  return { size: span.length, label: said, test: (d) => re.test(textOf(d)) };
}

/**
 * @param {string} query
 * @param {Awaited<ReturnType<typeof import('./aiSimilar.js').loadIndex>>} index
 * @returns {{ anchors: object[], banned: string[], bans: (d: object) => boolean, positive: string, medium: string }}
 *   anchors: titles it compares to · banned: what it rules out, as text · bans: the hard rule every stage applies · positive: the rest
 */
export function readIntent(query, index) {
  // Sentence marks become "|" so a name never runs across them; every other mark is a space ("Alien: Isolation", "Spider-Man").
  const tokens = query.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '').replace(/[,;!?()]|\.(?=\s|$)/g, ' | ').replace(/[^a-z0-9|]+/g, ' ').trim().split(' ');
  const used = new Set();
  const take = (from, n) => {
    for (let i = from; i < from + n; i++) used.add(i);
  };
  const anchors = [];
  const names = [];
  const traits = [];
  /** Records what is ruled out from `at` on; returns where it ends, or `at` when nothing is. */
  const exclude = (at) => {
    const name = referenceAt(tokens, at, index, true);
    let from = at;
    while (!name && REF_LEADS.has(tokens[from]) && !Object.values(MEDIUM_WORDS).some((re) => re.test(tokens[from]))) from++;
    const hit = name ?? (VAGUE.has(tokens[from]) ? null : traitAt(tokens, from));
    if (!hit) return at;
    (name ? names : traits).push(hit);
    return from + hit.size;
  };
  for (let i = 0; i < tokens.length; i++) {
    const text = tokens.slice(i).join(' ');
    const like = text.match(LIKENESS_RE)?.[0];
    if (like && !WISH.has(tokens[i - 1])) {
      const at = i + like.split(' ').length;
      const hit = referenceAt(tokens, at, index, false);
      if (hit && (hit.phrase.length >= 5 || !WEAK_LIKENESS.has(like))) {
        anchors.push(hit);
        let end = at + hit.size;
        for (let more; /^(?:or|and|\|)$/.test(tokens[end] ?? '') && (more = referenceAt(tokens, end + 1, index, false)); end += 1 + more.size) anchors.push(more);
        take(i, end - i);
        i = end - 1;
        continue;
      }
      // A reference Canon doesn't have: in "movies like the Foo games", "games" still describes Foo, not the request.
      const noun = tokens.findIndex((t, j) => j > at && (REF_NOUNS.has(t) || PHRASE_END.has(t)));
      if (!WEAK_LIKENESS.has(like) && REF_NOUNS.has(tokens[noun]) && askedMedium(tokens.slice(0, i).join(' ')) !== 'ALL') used.add(noun);
      if (tokens[at] === 'no') {
        i = at; // a title Canon doesn't have ("like No Man's Sky"), not an exclusion
        continue;
      }
    }
    const not = HARMLESS_RE.test(text) ? null : text.match(NEGATION_RE)?.[0];
    if (!not) continue;
    const start = i + not.split(' ').length;
    let at = exclude(start);
    if (at === start) continue;
    // "not resident evil or silent hill": "or" always goes on; after "and" or a comma only another title does.
    for (;;) {
      const next = tokens[at];
      if (next !== 'or' && next !== 'nor' && !((next === 'and' || next === '|') && referenceAt(tokens, at + 1, index, false))) break;
      const end = exclude(at + 1);
      if (end === at + 1) break;
      at = end;
    }
    take(i, at - i);
    i = at - 1;
  }
  const ids = new Set(names.flatMap((n) => n.docs.map((d) => d.id)));
  const phrases = names.map((n) => n.phrase);
  const positive = tokens.filter((t, i) => !used.has(i) && t !== '|').join(' ');
  return {
    anchors,
    banned: [...names.map((n) => n.label), ...traits.map((t) => t.label)],
    bans: (d) => ids.has(String(d._id)) || phrases.some((p) => inTitle(d.title, p)) || traits.some((t) => t.test(d)),
    positive,
    medium: askedMedium(positive),
  };
}

/** How the prompts state the intent. The same rules are enforced in code afterwards: the model is asked, never trusted. */
export const INTENT_RULES =
  'LIKE names reference titles: choose what shares their themes, and you may compare a pick to them by name. NEVER lists what the viewer ruled out: no pick may be, or belong to, any of it. ONLY limits the medium.';
export function intentLines(intent, medium, themes = []) {
  const lines = [];
  if (intent.anchors.length) lines.push(`LIKE: ${[...new Set(intent.anchors.map((a) => a.label))].join(', ')}${themes.length ? ` (what they share: ${themes.join(', ')})` : ''}`);
  if (intent.banned.length) lines.push(`NEVER: ${[...new Set(intent.banned)].join(', ')}`);
  if (medium !== 'ALL') lines.push(`ONLY: ${{ GAME: 'games', MOVIE: 'films', TV: 'series' }[medium]}`);
  return lines.map((l) => `\n${l}`).join('');
}
