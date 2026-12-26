// Profile "Taste DNA" & Critic Persona: deterministic 6-axis radar + local Ollama persona with offline fallback.
import { ApiCache, LogEntry, User } from '../models/index.js';
import { notFound } from '../lib/errors.js';
import { clean, sha1 } from './aiDiscover.js';
import { chatStructured } from './ollamaClient.js';
import { resolveProfile } from './aiProfile.js';

const CACHE_MS = 24 * 60 * 60 * 1000;

export const RADAR_AXES = [
  { key: 'actionThrill', label: 'Action & Thrill', primary: ['action', 'adventure', 'thriller', 'shooter', 'fighting', 'war', 'sports', 'racing'], secondary: ['crime', 'stealth', 'martial'] },
  { key: 'sciFi', label: 'Sci-Fi & Speculative', primary: ['sci-fi', 'science fiction', 'cyberpunk', 'strategy', 'simulation'], secondary: ['mystery', 'mecha', 'futuristic', 'space'] },
  { key: 'horrorDark', label: 'Horror & Dark', primary: ['horror', 'survival', 'noir', 'psychological', 'dark'], secondary: ['thriller', 'crime', 'mystery', 'zombie'] },
  { key: 'dramaStory', label: 'Drama & Story', primary: ['drama', 'history', 'biography', 'documentary', 'romance', 'western'], secondary: ['crime', 'war', 'narrative'] },
  { key: 'fantasyRpg', label: 'Fantasy & RPG', primary: ['fantasy', 'rpg', 'role-playing', 'animation', 'anime', 'platformer'], secondary: ['adventure', 'myth', 'magic'] },
  { key: 'comedyIndie', label: 'Comedy & Indie', primary: ['comedy', 'indie', 'family', 'music', 'puzzle', 'arcade', 'casual'], secondary: ['animation', 'romance', 'cozy'] },
];

const ARCHETYPES = {
  actionThrill: { title: 'The Adrenaline Architect', subtitle: 'Chases kinetic set-pieces, tight pacing, and high-stakes momentum.' },
  sciFi: { title: 'The Neon Futurist', subtitle: 'Gravitates toward bold world-building, speculative twists, and synth-lit worlds.' },
  horrorDark: { title: 'The Midnight Survivalist', subtitle: 'Thrives in tension, shadow, and stories that keep the lights on.' },
  dramaStory: { title: 'The Prestige Auteur', subtitle: 'Drawn to character weight, slow-burn stakes, and craft that lingers.' },
  fantasyRpg: { title: 'The Lore Archivist', subtitle: 'Builds camp in sprawling realms, mythic quests, and deep progression.' },
  comedyIndie: { title: 'The Offbeat Curator', subtitle: 'Hunts for sharp wit, left-field charm, and unmistakable indie voice.' },
};

/** Pure deterministic 6-axis 0–100 radar computation from populated user logs. */
export function computeRadar(logs) {
  if (!logs.length) return RADAR_AXES.map(({ key, label }) => ({ key, label, score: 0 }));
  const totals = new Map(RADAR_AXES.map((a) => [a.key, 0]));
  for (const log of logs) {
    const genres = (log.mediaId?.genres ?? []).map((g) => g.toLowerCase());
    const weight = (log.rating != null ? 0.5 + log.rating / 10 : 1) * (log.status === 'COMPLETED' ? 1.15 : 1);
    let matched = false;
    for (const axis of RADAR_AXES) {
      const hitPrimary = genres.some((g) => axis.primary.some((k) => g.includes(k)));
      const hitSecondary = !hitPrimary && genres.some((g) => axis.secondary.some((k) => g.includes(k)));
      if (hitPrimary || hitSecondary) {
        totals.set(axis.key, totals.get(axis.key) + (hitPrimary ? weight : weight * 0.45));
        matched = true;
      }
    }
    if (!matched) {
      const fallbackAxis = log.type === 'GAME' ? 'actionThrill' : log.type === 'MOVIE' ? 'dramaStory' : 'sciFi';
      totals.set(fallbackAxis, totals.get(fallbackAxis) + weight * 0.5);
    }
  }
  const maxRaw = Math.max(...totals.values(), 0);
  return RADAR_AXES.map(({ key, label }) => {
    const raw = totals.get(key) ?? 0;
    const score = maxRaw > 0 && raw > 0 ? Math.min(100, Math.max(12, Math.round(Math.pow(raw / maxRaw, 0.72) * 96))) : 0;
    return { key, label, score };
  });
}

function summarizeLogs(logs) {
  const mediumSplit = { GAME: 0, MOVIE: 0, TV: 0 };
  const genreCounts = new Map();
  let completedCount = 0;
  let backlogCount = 0;
  let ratingSum = 0;
  let ratingCount = 0;
  let latestMs = 0;

  for (const log of logs) {
    if (log.type in mediumSplit) mediumSplit[log.type] += 1;
    if (log.status === 'COMPLETED') completedCount += 1;
    if (log.status === 'PLANNED') backlogCount += 1;
    if (log.rating != null) {
      ratingSum += log.rating;
      ratingCount += 1;
    }
    const t = log.updatedAt ? new Date(log.updatedAt).getTime() : 0;
    if (t > latestMs) latestMs = t;
    for (const g of log.mediaId?.genres ?? []) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
  }
  const topGenres = [...genreCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([g]) => g);
  const favorites = [...logs]
    .filter((l) => l.mediaId)
    .sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || new Date(b.updatedAt) - new Date(a.updatedAt))
    .slice(0, 8)
    .map((l) => ({ title: l.mediaId.title, type: l.type, rating: l.rating ?? null, genres: (l.mediaId.genres ?? []).slice(0, 3) }));
  return {
    totalLogged: logs.length,
    completedCount,
    backlogCount,
    avgRating: ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : null,
    mediumSplit,
    topGenres,
    favorites,
    latestMs,
  };
}

function fallbackPersona(radar, stats) {
  if (!stats.totalLogged) {
    return {
      archetype: 'The Blank Canvas',
      subtitle: 'No titles logged yet — your first few ratings will unlock a full critic profile.',
      signatureTraits: ['Fresh Shelf', 'Open Genre Map', 'Unwritten Canon'],
      hiddenPattern: 'Log a couple of games, films, or series to start mapping your cross-media DNA.',
      backlogRoast: 'Zero items in your backlog — either peak discipline or you haven’t started hoarding yet.',
    };
  }
  const ordered = [...radar].sort((a, b) => b.score - a.score);
  const lead = ordered[0];
  const runner = ordered[1];
  const base = ARCHETYPES[lead.key] ?? ARCHETYPES.dramaStory;
  const mediumsActive = Object.values(stats.mediumSplit).filter((n) => n > 0).length;
  const ratingTrait = stats.avgRating == null ? 'Vibes Over Scores' : stats.avgRating >= 8.2 ? 'Generous Enthusiast' : stats.avgRating <= 6.2 ? 'Sharp-Eyed Critic' : 'Balanced Grader';
  const mediumTrait = mediumsActive === 3 ? 'Cross-Media Hopper' : stats.mediumSplit.GAME >= stats.mediumSplit.MOVIE && stats.mediumSplit.GAME >= stats.mediumSplit.TV ? 'Controller-First' : stats.mediumSplit.MOVIE >= stats.mediumSplit.TV ? 'Cinephile Lean' : 'Series Binger';
  const genreTrait = stats.topGenres[0] ? `${stats.topGenres[0]} Devotee` : 'Eclectic Picker';
  const topTitle = stats.favorites[0]?.title;
  const hiddenPattern = topTitle
    ? `Your shelf anchors around ${lead.label}${runner?.score ? ` with a ${runner.label.toLowerCase()} undercurrent` : ''}, led by standouts like ${topTitle}.`
    : `Your logs lean heavily into ${lead.label} across ${stats.totalLogged} tracked titles.`;
  const backlogRoast =
    stats.backlogCount >= 6
      ? `You have ${stats.backlogCount} titles sitting in your backlog — at this pace, your watchlist has its own watchlist.`
      : stats.backlogCount >= 1
        ? `${stats.backlogCount} ${stats.backlogCount === 1 ? 'title is' : 'titles are'} patiently waiting in your backlog while you chase shiny new releases.`
        : 'Zero titles in your backlog — suspiciously tidy, or you just refuse to admit what you plan to watch next.';
  return {
    archetype: base.title,
    subtitle: base.subtitle,
    signatureTraits: [genreTrait, mediumTrait, ratingTrait],
    hiddenPattern,
    backlogRoast,
  };
}

function buildRequest(user, radar, stats) {
  const system = [
    'You are Canon’s playful, sharp-eyed Taste DNA analyst.',
    'Generate a memorable critic persona grounded ONLY in the user’s real stats and listed titles. NEVER invent or mention any title not present in TOP_TITLES.',
    'archetype: evocative 2–4 word title (e.g. "The Midnight Survivalist"). subtitle: one crisp sentence (max 18 words).',
    'signatureTraits: exactly 3 punchy 2–3 word trait pills.',
    'hiddenPattern: one insightful sentence (max 24 words) tying together their real genres/mediums/favorites.',
    'backlogRoast: one witty, friendly sentence (max 22 words) teasing their backlog count or completion habits.',
  ].join('\n');
  const radarStr = radar.map((r) => `${r.label}: ${r.score}/100`).join(' | ');
  const favStr = stats.favorites.map((f) => `${f.title} (${f.type}${f.rating ? `, ${(f.rating / 2).toFixed(1)}★` : ''})`).join('; ');
  const prompt = [
    `USER: ${user.displayName ?? user.username} (@${user.username})`,
    `STATS: ${stats.totalLogged} logged, ${stats.completedCount} finished, ${stats.backlogCount} in backlog, avg rating ${stats.avgRating ? `${(stats.avgRating / 2).toFixed(1)}★ (${stats.avgRating}/10)` : 'unrated'}`,
    `MEDIUM SPLIT: Games ${stats.mediumSplit.GAME}, Movies ${stats.mediumSplit.MOVIE}, TV ${stats.mediumSplit.TV}`,
    `TOP GENRES: ${stats.topGenres.join(', ') || 'mixed'}`,
    `RADAR: ${radarStr}`,
    `TOP_TITLES: ${favStr || 'none'}`,
  ].join('\n');
  const schema = {
    type: 'object',
    properties: {
      archetype: { type: 'string' },
      subtitle: { type: 'string' },
      signatureTraits: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'string' } },
      hiddenPattern: { type: 'string' },
      backlogRoast: { type: 'string' },
    },
    required: ['archetype', 'subtitle', 'signatureTraits', 'hiddenPattern', 'backlogRoast'],
  };
  return { system, prompt, schema };
}

function groundPersona(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Malformed DNA reply');
  const archetype = clean(raw.archetype, 60);
  const subtitle = clean(raw.subtitle, 160);
  const traits = Array.isArray(raw.signatureTraits) ? raw.signatureTraits.map((t) => clean(t, 36)).filter(Boolean) : [];
  const hiddenPattern = clean(raw.hiddenPattern, 240);
  const backlogRoast = clean(raw.backlogRoast, 220);
  if (!archetype || !subtitle || traits.length !== 3 || !hiddenPattern || !backlogRoast) {
    throw new Error('Incomplete DNA reply');
  }
  return { archetype, subtitle, signatureTraits: traits, hiddenPattern, backlogRoast };
}

/**
 * Computes a user's 6-axis radar and decodes their AI Taste DNA persona.
 * @param {{ username: string }} input
 * @param {{ ollama: import('./ollamaClient.js').OllamaConfig, signal?: AbortSignal }} ctx
 */
export async function tasteDna({ username }, { ollama, signal }) {
  const user = await User.findOne({ username: String(username).trim().toLowerCase() }, 'username displayName').lean();
  if (!user) throw notFound('User');

  const logs = await LogEntry.find({ userId: user._id }, 'mediaId type status rating updatedAt')
    .populate('mediaId', 'mediaKey title type genres')
    .lean();
  const radar = computeRadar(logs);
  const stats = summarizeLogs(logs);
  const publicStats = {
    totalLogged: stats.totalLogged,
    completedCount: stats.completedCount,
    backlogCount: stats.backlogCount,
    avgRating: stats.avgRating,
    mediumSplit: stats.mediumSplit,
    topGenres: stats.topGenres,
  };
  const reply = (persona, meta) => ({
    username: user.username,
    displayName: user.displayName ?? user.username,
    ...meta,
    radar,
    stats: publicStats,
    ...persona,
  });

  if (!logs.length) return reply(fallbackPersona(radar, stats), { source: 'fallback', model: null, cached: false });

  const chosen = await resolveProfile(ollama);
  if (!chosen.available) return reply(fallbackPersona(radar, stats), { source: 'fallback', model: null, cached: false });

  const { model } = chosen.ollama;
  const cacheKey = `ai:dna:v1:${sha1(JSON.stringify([user.username, logs.length, stats.latestMs, model]))}`;
  const hit = await ApiCache.lookup(cacheKey, CACHE_MS);
  if (hit) return reply(hit.payload, { source: 'ollama', model, cached: true });

  try {
    const persona = groundPersona(await chatStructured(chosen.ollama, { ...buildRequest(user, radar, stats), signal }));
    await ApiCache.updateOne({ key: cacheKey }, { $set: { payload: persona, createdAt: new Date() } }, { upsert: true });
    return reply(persona, { source: 'ollama', model, cached: false });
  } catch {
    return reply(fallbackPersona(radar, stats), { source: 'fallback', model: null, cached: false });
  }
}
