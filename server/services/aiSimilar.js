// "Like X" (SPEC §7.13): what titles are about, and which ones share it. Works from synopses, because genres alone cannot tell
// a survival-horror game from any other Action / Adventure.
import { FranchiseHub, MediaItem } from '../models/index.js';

/**
 * What a title is about, read from its synopsis and genres. RAWG has no Horror genre, so without this a survival-horror game is
 * only "Action / Adventure" to Canon.
 */
const THEMES = [
  ['survival horror', /\bsurviv\w*[- ]horror\b/i],
  ['horror', /\b(horror|terrif\w+|terror|nightmar\w*|scary|creepy|macabre)\b/i],
  ['zombies', /\b(zombies?|undead|infected|infection|outbreak|mutat\w+|bioweapons?|walking dead)\b/i],
  ['the supernatural', /\b(haunt\w*|ghosts?|demon\w*|occult|paranormal|supernatural|possess(?:ed|ion)|cult)\b/i],
  ['monsters', /\b(monsters?|creatures?|xenomorph\w*)\b/i],
  ['psychological dread', /\b(psychological|madness|insan\w+|paranoi\w+|disturb\w+)\b/i],
  ['a post-apocalyptic world', /\b(post[- ]?apocalyp\w+|apocalyp\w+|wasteland|nuclear war|pandemic)\b/i],
  ['space', /\b(space(?!bar)|spaceship|spacecraft|starship|galaxy|galactic|interstellar|planets?|astronauts?|mars)\b/i],
  ['aliens', /\b(aliens?|extraterrestrial\w*|xenomorph\w*|first contact)\b/i],
  ['cyberpunk', /\b(cyberpunk|cybernetic\w*|megacorp\w*|hackers?|androids?|replicants?)\b/i],
  ['artificial intelligence', /\b(artificial intelligence|robots?|androids?|machines)\b/i],
  ['time travel', /\b(time[- ]?(?:travel\w*|loops?|machine)|paradox\w*|timelines?)\b/i],
  ['bent reality', /\b(dreams?|subconscious|simulat(?:ed|ion)|parallel (?:world|universe)s?|multiverse|illusions?|memor(?:y|ies))\b/i],
  ['high fantasy', /\b(wizards?|magic\w*|sorcer\w*|dragons?|elves|elf|dwar(?:f|ves)|kingdoms?|mythical)\b/i],
  ['monster hunting', /\b(monster[- ](?:hunt\w*|slay\w*)|witchers?)\b/i],
  ['vampires', /\b(vampires?|dracula|werewol\w+)\b/i],
  ['mythology', /\b(myth\w*|gods?|norse|olymp\w+)\b/i],
  ['detective work', /\b(detectives?|investigat\w+|murders?|serial killer|unsolved|clues?)\b/i],
  ['organised crime', /\b(heists?|gangs?|gangsters?|mafia|mob|cartels?|drug|criminals?)\b/i],
  ['war', /\b(world war|wartime|(?:the|civil|cold|at) war|soldiers?|battlefields?|trenches)\b/i],
  ['superheroes', /\b(super-?heroe?s?|super-?villains?|superpowers?|vigilante|gotham|avengers?)\b/i],
  ['samurai and ninja', /\b(samurai|ninjas?|shinobi|shogun\w*|feudal japan)\b/i],
  ['tournament fighting', /\b(tournaments?|fighters?|martial arts?|fighting game)\b/i],
  ['treasure hunting', /\b(treasures?|archaeolog\w+|relics?|tombs?|pirates?)\b/i],
  ['the Old West', /\b(cowboys?|outlaws?|bounty hunters?|old west|wild west|frontier)\b/i],
  ['political intrigue', /\b(politic\w+|throne|empire|noble (?:family|house)s?|dynast\w+|betray\w+)\b/i],
  ['romance', /\b(romance|romantic|falls? in love|lovers?)\b/i],
  ['family life', /\b(famil(?:y|ies)|father|mother|siblings?)\b/i],
  ['growing up', /\b(teen\w*|high school|coming[- ]of[- ]age|childhood)\b/i],
  ['cosy life', /\b(farm\w*|village|villagers|cozy|cosy|heartwarming)\b/i],
  ['platforming', /\b(platform(?:er|ing|ers))\b/i],
  ['racing', /\b(racing|races?|racers?)\b/i],
  ['stealth', /\b(stealth\w*|assassins?|spy|espionage)\b/i],
  ['puzzles', /\b(puzzl\w+)\b/i],
].map(([label, re]) => [label, new RegExp(`(?<!\\b(?:no|without) (?:\\w+ ){0,2})${re.source}`, 'i')]); // "no futuristic and alien threats" is not about aliens
export const textOf = (d) => `${d.title}. ${(d.genres ?? []).join(' ')}. ${d.overview ?? ''}`;
export const themesOf = (d) => {
  const text = textOf(d);
  return THEMES.filter(([, re]) => re.test(text)).map(([label]) => label);
};

const HORROR = ['survival horror', 'horror', 'zombies', 'psychological dread'];
/** Words for the same thing: a space game may be said to have an "alien world", a zombie game to be "survival horror". */
const KIN = { 'survival horror': HORROR, horror: HORROR, aliens: ['space'], monsters: [...HORROR, 'aliens', 'the supernatural'] };
/** "…with zombies" about a title whose own text and genres have none. "Without zombies" is not such a claim. */
export function claimsTheme(said, own) {
  const has = themesOf(own);
  return THEMES.some(([name]) => {
    const word = name.replace(/^(?:the|an?) /, '').replace(/s$/, '');
    if (has.includes(name) || KIN[name]?.some((t) => has.includes(t))) return false;
    return new RegExp(`(?<!\\b(?:no|not|without|less|fewer|minus|than|of)(?: the| any)? )\\b${word}s?\\b`, 'i').test(said);
  });
}

const norm = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const baseOf = (title) => norm(title.split(/:|\s[–-]\s|\s\(/)[0]);
export const inTitle = (title, phrase) => ` ${norm(title)} `.includes(` ${phrase} `);

/** Every title and hub, enough to recognise a name and compare themes. shortcut: whole catalog per request, fine to a few thousand titles. */
export async function loadIndex() {
  const [docs, hubs] = await Promise.all([MediaItem.find({}, 'mediaKey title type genres overview playable year').lean(), FranchiseHub.find({}, 'name slug items.mediaId').lean()]);
  return {
    docs: docs.map((d) => ({ ...d, id: String(d._id), norm: norm(d.title), base: baseOf(d.title), themes: themesOf(d) })),
    hubs: hubs.map((h) => ({ name: h.name, names: [...new Set([h.name, h.slug, ...h.name.split('/')].map(norm).flatMap((n) => [n, n.replace(/^the /, '')]))], ids: new Set(h.items.map((i) => String(i.mediaId))) })),
  };
}

const PER_SERIES = 2;

/**
 * Titles that share what the reference is really about, best first. Rare themes weigh more than common ones. From the third
 * title on, a series is marked down so it cannot fill the list, and the reference's own series sinks to the end.
 * @returns {{ rows: { doc: object, shared: string[], score: number, sibling: boolean }[], confident: boolean, themes: string[], genres: string[] }}
 */
export function neighbours(anchors, index, { medium = 'ALL', allow = () => true } = {}) {
  const all = anchors.flatMap((a) => a.docs);
  const sameMedium = all.filter((d) => d.type === medium);
  const seeds = sameMedium.length ? sameMedium : all;
  // One or two titles say too little about a franchise: its themes then come from every medium. Genre names differ per medium.
  const about = sameMedium.length >= 3 ? sameMedium : all;
  const share = (has, from = seeds) => from.filter(has).length / from.length;
  const rare = (n) => Math.max(0.1, Math.log(index.docs.length / (1 + n)));
  const rarity = (label) => rare(index.docs.filter((d) => d.themes.includes(label)).length) + 0.5;
  const weights = new Map(THEMES.map(([label]) => [label, share((d) => d.themes.includes(label), about)]).filter(([, s]) => s >= 0.3).map(([label, s]) => [label, s * rarity(label)]));
  const genreRarity = (g) => rare(index.docs.filter((d) => d.genres?.includes(g)).length);
  const genres = new Map([...new Set(seeds.flatMap((d) => d.genres ?? []))].map((g) => [g, share((d) => d.genres?.includes(g)) * genreRarity(g)]));
  // A less common genre nearly the whole reference has ("Shooter" for Halo) is part of what it is: titles without it rank lower.
  const inMedium = index.docs.filter((d) => medium === 'ALL' || d.type === medium);
  const core = [...genres.keys()].filter((g) => share((d) => d.genres?.includes(g)) >= 0.8 && inMedium.filter((d) => d.genres?.includes(g)).length < inMedium.length / 4);
  const own = new Set(all.map((d) => d.id));
  const ownHubs = index.hubs.filter((h) => all.some((d) => h.ids.has(d.id)));
  const related = (d) => own.has(d.id) || ownHubs.some((h) => h.ids.has(d.id));
  const exact = new Set(anchors.flatMap((a) => a.exact.map((d) => d.id)));
  const scored = index.docs
    .filter((d) => !exact.has(d.id) && (medium === 'ALL' || d.type === medium) && allow(d))
    .map((doc) => {
      const shared = doc.themes.filter((t) => weights.has(t)).sort((a, b) => weights.get(b) - weights.get(a));
      const themeScore = shared.reduce((n, t) => n + weights.get(t), 0);
      const genreScore = (doc.genres ?? []).reduce((n, g) => n + (genres.get(g) ?? 0), 0);
      const fit = !core.length || core.some((g) => doc.genres?.includes(g)) ? 1 : 0.6;
      return { doc, shared, themeScore, score: (themeScore + genreScore) * fit, sibling: related(doc) };
    });
  // A series says clearly what it is about, so sharing a theme is a must. One synopsis may just not mention it: genres count too.
  const confident = all.length >= 3 && weights.size > 0;
  const measure = confident ? 'themeScore' : 'score';
  const best = Math.max(0, ...scored.filter((r) => !r.sibling).map((r) => r[measure]));
  const near = scored.filter((r) => r[measure] > 0 && r[measure] >= best * (confident ? 0.2 : 0.4)).sort((a, b) => b.score - a.score);
  const seen = new Map();
  const crowding = (r) => {
    const series = index.hubs.find((h) => h.ids.has(r.doc.id))?.name ?? r.doc.base.replace(/ (?:\d+|[ivx]+)$/, '');
    seen.set(series, (seen.get(series) ?? 0) + 1);
    return r.sibling ? 0.1 : seen.get(series) > PER_SERIES ? 0.7 : 1;
  };
  const rows = near.map((r) => ({ ...r, score: r.score * crowding(r) })).sort((a, b) => b.score - a.score);
  return { rows, confident, themes: [...weights.keys()].sort((a, b) => weights.get(b) - weights.get(a)).slice(0, 5), genres: [...genres.keys()].sort((a, b) => genres.get(b) - genres.get(a)).slice(0, 3) };
}

/** What a neighbour has in common with the reference: themes, and the most telling genre. */
export const nearOf = (row, near) => ({ score: row.score, shared: row.shared, genre: near.genres.find((g) => row.doc.genres?.includes(g)) });

/** For "like X", only titles that share something with X, each carrying what that is. */
export function likeReference(rows, near) {
  if (!near) return rows;
  const byKey = new Map(near.rows.map((r) => [r.doc.mediaKey, r]));
  return rows.flatMap((c) => (byKey.has(c.mediaKey) ? [{ ...c, near: nearOf(byKey.get(c.mediaKey), near) }] : []));
}

const IN_WORDS = { space: 'a space setting', aliens: 'alien encounters', war: 'a war setting' };
/** "a space setting, alien encounters and the Shooter genre" */
export function inCommon(themes, genre) {
  const items = [...themes.map((t) => IN_WORDS[t] ?? t), ...(genre && !themes.some((t) => t.includes(genre.toLowerCase())) ? [`the ${genre} genre`] : [])];
  return items.length > 2 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items.join(' and ');
}
