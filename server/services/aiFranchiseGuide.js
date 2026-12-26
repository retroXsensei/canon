// "Where should I start?" (SPEC §7.13.2): three steps into a franchise. The local model chooses and explains; every step has to be
// a released title of that hub, and without the model the community's ratings and the release order decide.
import { ApiCache, FranchiseHub } from '../models/index.js';
import { isUpcomingMedia } from '../../shared/validation.js';
import { notFound } from '../lib/errors.js';
import { toMediaSummary } from '../lib/dto.js';
import { clean, firstSentence, ratingStats, sha1, TYPE_LABEL } from './aiDiscover.js';
import { chatStructured } from './ollamaClient.js';
import { resolveProfile } from './aiProfile.js';

export const STAGES = ['Start Here', 'Next Essential', 'Deep Cut'];
const CACHE_MS = 24 * 60 * 60 * 1000;
const MAX_ROSTER = 24; // a longer list times out on a busy GPU

const minutes = (n) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}` : `${n} min`);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
function lengthOf(m) {
  if (m.runtimeMinutes) return minutes(m.runtimeMinutes);
  if (m.avgPlaytimeHours) return `about ${plural(m.avgPlaytimeHours, 'hour')}`;
  return m.episodeCount ? `${plural(m.episodeCount, 'episode')}${m.seasonCount ? ` over ${plural(m.seasonCount, 'season')}` : ''}` : null;
}

/** Best community rating first; the earliest release breaks ties, and decides alone when nothing is rated. */
const byEntryPoint = (a, b) => (b.rating?.shrunk ?? 0) - (a.rating?.shrunk ?? 0) || (a.media.year ?? 9999) - (b.media.year ?? 9999);

/** "The Witcher 3 Wild Hunt - Complete Edition" next to "The Witcher 3: Wild Hunt" is one game, not two steps. */
const plain = (s) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const isReissue = (m, titles) => /\bedition\b/i.test(m.title) && titles.some((t) => t.media !== m && t.media.type === m.type && plain(m.title).startsWith(`${plain(t.media.title)} `));

function localText({ media, rating }, stage, hub) {
  const stars = rating ? `${(rating.avg / 2).toFixed(1)}★ from ${plural(rating.n, 'Canon rating')}` : null;
  const when = media.year ? `, from ${media.year}` : '';
  const why = [
    stars ? `A good place to begin with ${hub.name}: ${stars}.` : `A clear place to begin with ${hub.name}${when}.`,
    stars ? `Next in line on Canon, with ${stars}.` : `The next one to reach for${when}.`,
    `A ${TYPE_LABEL[media.type]} for when you want to see another side of ${hub.name}.`,
  ][stage];
  const length = lengthOf(media);
  return { why, tip: length ? `Set aside ${length}.` : `Released in ${media.year ?? 'an earlier era'}.` };
}

function localSteps(roster, hub) {
  const [first, second, ...rest] = roster;
  const used = new Set([first, second].map((r) => r?.media.type));
  const third = rest.find((r) => !used.has(r.media.type)) ?? rest[0];
  return [first, second, third].filter(Boolean).map((r, i) => ({ stage: STAGES[i], mediaKey: r.media.mediaKey, ...localText(r, i, hub) }));
}

function buildRequest(hub, roster, focus) {
  const keys = roster.map((r) => r.media.mediaKey);
  const system = [
    'You are Canon’s franchise guide. Someone new to a franchise asks where to start.',
    'Choose three different titles from ROSTER, by exact mediaKey, in this order: "Start Here" is the most welcoming, well-loved way in; "Next Essential" is what to do once they are hooked; "Deep Cut" rewards someone who wants more.',
    'why: one sentence, max 24 words, on why this title belongs at this stage. tip: one practical sentence, max 18 words (length, what to know first, how to approach it).',
    'Use only facts from ROSTER, in your own words: never copy a synopsis. No spoilers. tagline: one inviting sentence about the path, max 16 words.',
  ].join('\n');
  const lines = roster.map(({ media: m, rating }) => [m.mediaKey, m.title, `${TYPE_LABEL[m.type]} ${m.year ?? ''}`, (m.genres ?? []).slice(0, 3).join('/'), lengthOf(m), rating && `${(rating.avg / 2).toFixed(1)}★`, firstSentence(m.overview, 90)].filter(Boolean).join(' | '));
  const prompt = `FRANCHISE: ${hub.name}\nFOCUS: ${focus === 'all' ? 'games, films and series' : `${TYPE_LABEL[focus.toUpperCase()]} only`}\nROSTER (mediaKey | title | medium year | genres | length | rating | synopsis):\n${lines.join('\n')}`;
  const step = { type: 'object', properties: { stage: { type: 'string', enum: STAGES }, mediaKey: { type: 'string', enum: keys }, why: { type: 'string' }, tip: { type: 'string' } }, required: ['stage', 'mediaKey', 'why', 'tip'] };
  const count = Math.min(STAGES.length, keys.length);
  return { system, prompt, schema: { type: 'object', properties: { tagline: { type: 'string' }, steps: { type: 'array', minItems: count, maxItems: count, items: step } }, required: ['tagline', 'steps'] } };
}

/** Rejects the answer unless every step is a different real title; single sentences that cannot be trusted fall back on their own. */
function ground(raw, roster, hub) {
  const count = Math.min(STAGES.length, roster.length);
  const byKey = new Map(roster.map((r) => [r.media.mediaKey, r]));
  const steps = Array.isArray(raw?.steps) ? [...raw.steps].sort((a, b) => STAGES.indexOf(a?.stage) - STAGES.indexOf(b?.stage)) : [];
  if (steps.length !== count || new Set(steps.map((s) => s?.mediaKey)).size !== count || !steps.every((s) => byKey.has(s?.mediaKey))) throw new Error('Ollama guide is not grounded in the roster');
  const debut = (own) => !roster.some((r) => r.media.type === own.type && (r.media.year ?? 9999) < (own.year ?? 9999));
  const copied = (text, own) => plain(own.overview).includes(plain(text).slice(0, 40).trim());
  /** The facts a small model gets wrong most, and the roster can check: release years and "the first game". */
  const honest = (text, own) =>
    text.split(' ').length >= 4 &&
    (text.match(/\b(?:19|20)\d\d\b/g) ?? []).every((y) => y === String(own.year) || own.title.includes(y)) &&
    (debut(own) || !/\bfirst (?:entry|game|film|movie|instal?lment|title|chapter|series|season)\b/i.test(text));
  /** Talks about another title of the hub and never about its own: the model swapped two cards. */
  const swapped = (text, own) => !text.includes(own.title) && roster.some((r) => r.media !== own && r.media.title.length > hub.name.length && !own.title.includes(r.media.title) && text.includes(r.media.title));
  return {
    tagline: clean(raw.tagline, 160),
    steps: steps.map((s, i) => {
      const own = byKey.get(s.mediaKey);
      const local = localText(own, i, hub);
      const [why, tip] = [clean(s.why, 240), clean(s.tip, 200)];
      return { stage: STAGES[i], mediaKey: s.mediaKey, why: honest(why, own.media) && !copied(why, own.media) && !swapped(why, own.media) ? why : local.why, tip: honest(tip, own.media) ? tip : local.tip };
    }),
  };
}

/**
 * @param {{ slug: string, focus: 'all'|'game'|'movie'|'tv' }} input validated
 * @param {{ ollama: import('./ollamaClient.js').OllamaConfig, signal?: AbortSignal }} ctx
 */
export async function franchiseGuide({ slug, focus }, { ollama, signal }) {
  const hub = await FranchiseHub.findOne({ slug }).populate('items.mediaId').lean();
  if (!hub) throw notFound('Franchise');
  const stats = await ratingStats();
  const titles = hub.items
    .filter((i) => i.mediaId && (focus === 'all' || i.mediaId.type === focus.toUpperCase()))
    .sort((a, b) => a.order - b.order)
    .map((i) => ({ media: i.mediaId, rating: stats.get(String(i.mediaId._id)) ?? null }));
  // Best entry points first: a small model leans towards the top of the list.
  const roster = titles.filter((t) => !isUpcomingMedia(t.media) && !isReissue(t.media, titles)).sort(byEntryPoint).slice(0, MAX_ROSTER);
  const next = titles.filter((t) => isUpcomingMedia(t.media)).sort((a, b) => (a.media.year ?? 9999) - (b.media.year ?? 9999))[0];
  const byKey = new Map(roster.map((r) => [r.media.mediaKey, r.media]));
  const reply = (guide, rest) => ({ slug: hub.slug, name: hub.name, focus, ...rest, tagline: guide.tagline, steps: guide.steps.map((s) => ({ ...s, media: toMediaSummary(byKey.get(s.mediaKey)) })), comingNext: next ? toMediaSummary(next.media) : null });
  const local = () => {
    const steps = localSteps(roster, hub);
    return reply({ steps, tagline: steps.length ? `Start with ${byKey.get(steps[0].mediaKey).title}, then follow the path outwards.` : `Nothing released here yet for that focus.` }, { source: 'fallback', model: null, cached: false });
  };
  if (!roster.length) return local();

  const chosen = await resolveProfile(ollama);
  if (!chosen.available) return local();
  const { model } = chosen.ollama;
  const key = `ai:v2:guide:${sha1(JSON.stringify([slug, focus, model, [...byKey.keys()]]))}`;
  const hit = await ApiCache.lookup(key, CACHE_MS);
  if (hit) return reply(hit.payload, { source: 'ollama', model, cached: true });
  try {
    const guide = ground(await chatStructured(chosen.ollama, { ...buildRequest(hub, roster, focus), signal }), roster, hub);
    guide.tagline ||= local().tagline;
    await ApiCache.updateOne({ key }, { $set: { payload: guide, createdAt: new Date() } }, { upsert: true });
    return reply(guide, { source: 'ollama', model, cached: false });
  } catch {
    return local();
  }
}
