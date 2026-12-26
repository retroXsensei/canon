// Single source of field rules for client forms and server routes (CONSTRAINTS R1).
// Every validator returns { value, errors }: `value` is normalised input, `errors` is null or { field: message }.

export const MEDIA_TYPES = ['GAME', 'MOVIE', 'TV'];
export const STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'PAUSED', 'DROPPED'];
export const STATUSES_BY_TYPE = {
  GAME: STATUSES,
  MOVIE: ['PLANNED', 'COMPLETED', 'DROPPED'],
  TV: STATUSES,
};
export const LIMITS = {
  favoritesPerType: 4,
  listItems: 100,
  hoursPlayed: 10000,
  rewatchCount: 999,
};

const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MEDIA_KEY_RE = /^(game|movie|tv)-[1-9]\d{0,9}$/;
const KEY_PREFIX = { GAME: 'game-', MOVIE: 'movie-', TV: 'tv-' };

export const MAX_RELEASE_YEAR = 2030;
export const isMediaKey = (key) => typeof key === 'string' && MEDIA_KEY_RE.test(key);
export const isValidReleaseYear = (y) => y == null || (Number.isInteger(y) && y >= 1888 && y <= MAX_RELEASE_YEAR);

/** True when a media item is flagged upcoming or has a future release date/year relative to `now`. */
export function isUpcomingMedia(media, now = new Date()) {
  if (!media) return false;
  if (media.upcoming === true) return true;
  if (media.releaseDate) {
    const d = media.releaseDate instanceof Date ? media.releaseDate : new Date(media.releaseDate);
    if (!Number.isNaN(d.getTime()) && d.getTime() > now.getTime()) return true;
  }
  return typeof media.year === 'number' && media.year > now.getUTCFullYear();
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const byteLength = (s) => new TextEncoder().encode(s).length;

/** Collects errors; `done()` returns the validator result. */
function collector(body, allowed) {
  const errors = {};
  if (!isPlainObject(body)) errors._body = 'Expected a JSON object';
  else for (const key of Object.keys(body)) if (!allowed.includes(key)) errors[key] = 'Unknown field';
  return {
    body: isPlainObject(body) ? body : {},
    errors,
    fail: (field, message) => { errors[field] ??= message; },
    done: (value) => ({ value, errors: Object.keys(errors).length ? errors : null }),
  };
}

function text(c, field, raw, { min = 0, max, required = false, emptyAsNull = false }) {
  if (raw === undefined) {
    if (required) c.fail(field, 'Required');
    return undefined;
  }
  if (raw === null && emptyAsNull) return null;
  if (typeof raw !== 'string') return c.fail(field, 'Must be text');
  const s = raw.trim();
  if (s === '' && emptyAsNull) return null;
  if (s.length < min || s.length > max) {
    return c.fail(field, min > 0 ? `Must be ${min}–${max} characters` : `Must be at most ${max} characters`);
  }
  return s;
}

function integer(c, field, raw, min, max) {
  if (!Number.isInteger(raw) || raw < min || raw > max) return c.fail(field, `Must be a whole number from ${min} to ${max}`);
  return raw;
}

function bool(c, field, raw, required = false) {
  if (raw === undefined) {
    if (required) c.fail(field, 'Required');
    return undefined;
  }
  if (typeof raw !== 'boolean') return c.fail(field, 'Must be true or false');
  return raw;
}

/** YYYY-MM-DD that exists on the calendar and is not after `today`. */
function day(c, field, raw, today) {
  if (raw === undefined || raw === null) return null;
  const d = typeof raw === 'string' && DATE_RE.test(raw) ? new Date(`${raw}T00:00:00Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) return c.fail(field, 'Must be a valid date (YYYY-MM-DD)');
  if (raw > today.toISOString().slice(0, 10)) return c.fail(field, 'Cannot be in the future');
  return raw;
}

const omitUndefined = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

export function validateRegister(body) {
  const c = collector(body, ['username', 'email', 'password', 'displayName']);
  const b = c.body;
  const username = typeof b.username === 'string' ? b.username.trim().toLowerCase() : undefined;
  if (!username || !USERNAME_RE.test(username)) c.fail('username', '3–20 characters: letters, numbers or underscores');
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email) || email.length > 254) c.fail('email', 'Enter a valid email address');
  if (typeof b.password !== 'string' || b.password.length < 8) c.fail('password', 'At least 8 characters');
  else if (byteLength(b.password) > 72) c.fail('password', 'At most 72 bytes');
  const displayName = text(c, 'displayName', b.displayName, { min: 1, max: 40 });
  return c.done({ username, email, password: b.password, displayName: displayName ?? username });
}

export function validateLogin(body) {
  const c = collector(body, ['identifier', 'password']);
  const identifier = text(c, 'identifier', c.body.identifier, { min: 1, max: 254, required: true });
  if (typeof c.body.password !== 'string' || !c.body.password || byteLength(c.body.password) > 72) c.fail('password', 'Required');
  return c.done({ identifier: identifier?.toLowerCase(), password: c.body.password });
}

function favorites(c, raw) {
  if (raw === undefined) return undefined;
  if (!isPlainObject(raw)) return c.fail('favorites', 'Must be an object keyed by media type');
  const out = {};
  for (const [type, keys] of Object.entries(raw)) {
    const field = `favorites.${type}`;
    if (!MEDIA_TYPES.includes(type)) c.fail(field, 'Unknown field');
    else if (!Array.isArray(keys) || keys.some((k) => !isMediaKey(k) || !k.startsWith(KEY_PREFIX[type]))) c.fail(field, `Must be a list of ${type.toLowerCase()} keys`);
    else if (keys.length > LIMITS.favoritesPerType) c.fail(field, `At most ${LIMITS.favoritesPerType} favorites`);
    else if (new Set(keys).size !== keys.length) c.fail(field, 'Duplicate items');
    else out[type] = keys;
  }
  return out;
}

export function validateProfilePatch(body) {
  const c = collector(body, ['displayName', 'bio', 'avatarUrl', 'favorites']);
  const b = c.body;
  const value = {
    displayName: text(c, 'displayName', b.displayName, { min: 1, max: 40 }),
    bio: text(c, 'bio', b.bio, { max: 280, emptyAsNull: true }),
    avatarUrl: text(c, 'avatarUrl', b.avatarUrl, { max: 500, emptyAsNull: true }),
    favorites: favorites(c, b.favorites),
  };
  if (value.avatarUrl && !/^https:\/\/[^\s]+$/.test(value.avatarUrl)) c.fail('avatarUrl', 'Must be an https:// URL');
  return c.done(omitUndefined(value));
}

function gameProgress(c, p, media) {
  const platform = text(c, 'progress.platform', p.platform, { min: 1, max: 60, emptyAsNull: true }) ?? null;
  if (platform && media.platforms?.length && !media.platforms.includes(platform)) c.fail('progress.platform', 'Not a platform for this game');
  let hoursPlayed = 0;
  if (p.hoursPlayed !== undefined) {
    if (typeof p.hoursPlayed !== 'number' || !(p.hoursPlayed >= 0 && p.hoursPlayed <= LIMITS.hoursPlayed)) c.fail('progress.hoursPlayed', `Must be 0–${LIMITS.hoursPlayed}`);
    else hoursPlayed = Math.round(p.hoursPlayed * 10) / 10;
  }
  return { platform, hoursPlayed };
}

function movieProgress(c, p, today) {
  return {
    rewatchCount: p.rewatchCount === undefined ? 0 : integer(c, 'progress.rewatchCount', p.rewatchCount, 0, LIMITS.rewatchCount),
    lastWatchedOn: day(c, 'progress.lastWatchedOn', p.lastWatchedOn, today),
  };
}

function tvProgress(c, p, media, status) {
  const seasons = media.seasons ?? [];
  if (status === 'COMPLETED' && seasons.length) {
    const last = seasons[seasons.length - 1];
    return { currentSeason: last.number, currentEpisode: last.episodeCount, episodesWatched: seasons.reduce((n, s) => n + s.episodeCount, 0) };
  }
  const currentSeason = integer(c, 'progress.currentSeason', p.currentSeason ?? 1, 1, seasons.length ? seasons[seasons.length - 1].number : 999);
  const season = seasons.find((s) => s.number === currentSeason);
  const currentEpisode = integer(c, 'progress.currentEpisode', p.currentEpisode ?? 0, 0, season ? season.episodeCount : 9999);
  const before = seasons.filter((s) => s.number < currentSeason).reduce((n, s) => n + s.episodeCount, 0);
  return { currentSeason, currentEpisode, episodesWatched: before + (currentEpisode ?? 0) };
}

const PROGRESS_FIELDS = {
  GAME: ['platform', 'hoursPlayed'],
  MOVIE: ['rewatchCount', 'lastWatchedOn'],
  TV: ['currentSeason', 'currentEpisode'],
};

/**
 * @param {object} body request body
 * @param {{ type: 'GAME'|'MOVIE'|'TV', platforms?: string[], seasons?: {number:number, episodeCount:number}[] }} media
 * @param {Date} [today]
 */
export function validateLogInput(body, media, today = new Date()) {
  const c = collector(body, ['status', 'rating', 'startedOn', 'finishedOn', 'notes', 'progress']);
  const b = c.body;
  const status = STATUSES_BY_TYPE[media.type].includes(b.status) ? b.status : c.fail('status', `Must be one of ${STATUSES_BY_TYPE[media.type].join(', ')}`);
  let rating = null;
  if (b.rating !== undefined && b.rating !== null) {
    rating = integer(c, 'rating', b.rating, 1, 10);
    if (status === 'PLANNED') c.fail('rating', 'Planned items cannot be rated');
  }
  const startedOn = day(c, 'startedOn', b.startedOn, today);
  const finishedOn = day(c, 'finishedOn', b.finishedOn, today);
  if (startedOn && finishedOn && finishedOn < startedOn) c.fail('finishedOn', 'Must be on or after the start date');
  const notes = text(c, 'notes', b.notes, { max: 500, emptyAsNull: true }) ?? null;

  const p = b.progress ?? {};
  if (!isPlainObject(p)) c.fail('progress', 'Must be an object');
  else for (const key of Object.keys(p)) if (!PROGRESS_FIELDS[media.type].includes(key)) c.fail(`progress.${key}`, 'Unknown field');
  const safe = isPlainObject(p) ? p : {};
  const progress =
    media.type === 'GAME' ? gameProgress(c, safe, media) : media.type === 'MOVIE' ? movieProgress(c, safe, today) : tvProgress(c, safe, media, status);

  return c.done({ status, rating, startedOn, finishedOn, notes, progress });
}

export function validateReview(body, { partial = false } = {}) {
  const c = collector(body, ['body', 'containsSpoilers']);
  const value = {
    body: text(c, 'body', c.body.body, { min: 3, max: 5000, required: !partial }),
    containsSpoilers: bool(c, 'containsSpoilers', c.body.containsSpoilers) ?? (partial ? undefined : false),
  };
  return c.done(omitUndefined(value));
}

function listItems(c, raw) {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return c.fail('items', 'Must be a list');
  if (raw.length > LIMITS.listItems) return c.fail('items', `At most ${LIMITS.listItems} items`);
  const items = raw.map((item, i) => {
    if (!isPlainObject(item)) return c.fail(`items.${i}`, 'Must be an object');
    if (!isMediaKey(item.mediaKey)) c.fail(`items.${i}.mediaKey`, 'Invalid media key');
    return { mediaKey: item.mediaKey, note: text(c, `items.${i}.note`, item.note, { max: 200 }) ?? '' };
  });
  if (new Set(raw.map((i) => i?.mediaKey)).size !== raw.length) c.fail('items', 'Duplicate items');
  return items;
}

export function validateList(body, { partial = false } = {}) {
  const c = collector(body, ['title', 'description', 'isPublic', 'items']);
  const b = c.body;
  const value = {
    title: text(c, 'title', b.title, { min: 1, max: 80, required: !partial }),
    description: text(c, 'description', b.description, { max: 500 }) ?? (partial ? undefined : ''),
    isPublic: bool(c, 'isPublic', b.isPublic, !partial),
    items: listItems(c, b.items) ?? (partial ? undefined : []),
  };
  return c.done(omitUndefined(value));
}

/** Ask Canon request body (SPEC §7.13). The route answers 400 with these field errors. */
export const AI_QUERY = { min: 3, max: 240 };
export const AI_MEDIUMS = ['ALL', ...MEDIA_TYPES];
const AI_DISCOVER_FIELDS = ['query', 'medium', 'playableOnly', 'matchTaste', 'limit'];
/** The fields both discovery endpoints share. */
function discoverFields(c) {
  const b = c.body;
  const medium = b.medium === undefined ? 'ALL' : typeof b.medium === 'string' ? b.medium.toUpperCase() : null;
  if (!AI_MEDIUMS.includes(medium)) c.fail('medium', `Must be one of ${AI_MEDIUMS.join(', ')}`);
  return {
    query: text(c, 'query', b.query, { min: AI_QUERY.min, max: AI_QUERY.max, required: true }),
    medium,
    playableOnly: bool(c, 'playableOnly', b.playableOnly) ?? false,
    matchTaste: bool(c, 'matchTaste', b.matchTaste) ?? false,
    limit: b.limit === undefined ? 6 : integer(c, 'limit', b.limit, 1, 12),
  };
}
export function validateAiDiscover(body) {
  const c = collector(body, AI_DISCOVER_FIELDS);
  return c.done(discoverFields(c));
}

export const AI_MODES = ['fast', 'deep'];
function aiMode(c, raw) {
  if (raw === undefined) return 'fast';
  if (!AI_MODES.includes(raw)) c.fail('mode', `Must be one of ${AI_MODES.join(', ')}`);
  return raw;
}
/** Distinct media keys, between min and max of them. */
function mediaKeys(c, field, raw, min, max) {
  if (!Array.isArray(raw) || raw.length < min || raw.length > max || !raw.every(isMediaKey) || new Set(raw).size !== raw.length) {
    return c.fail(field, `Must be ${min}–${max} different media keys`);
  }
  return raw;
}
/** POST /api/ai/ask: discovery plus a thinking mode and, for a follow-up, what was asked and shown before. */
export function validateAiAsk(body) {
  const c = collector(body, [...AI_DISCOVER_FIELDS, 'mode', 'previous']);
  const { previous } = c.body;
  const value = { ...discoverFields(c), mode: aiMode(c, c.body.mode), previous: null };
  if (previous !== undefined) {
    const p = collector(previous, ['query', 'keys']);
    value.previous = { query: text(p, 'query', p.body.query, { min: AI_QUERY.min, max: AI_QUERY.max, required: true }), keys: mediaKeys(p, 'keys', p.body.keys, 0, 12) };
    if (p.done().errors) c.fail('previous', 'Must be { query, keys } from the last answer');
  }
  return c.done(value);
}
/** POST /api/ai/franchise-guide/:slug: which medium the path should stay in. */
export const GUIDE_FOCUS = ['all', ...MEDIA_TYPES.map((t) => t.toLowerCase())];
export function validateFranchiseGuide(body) {
  const c = collector(body, ['focus']);
  const { focus = 'all' } = c.body;
  if (!GUIDE_FOCUS.includes(focus)) c.fail('focus', `Must be one of ${GUIDE_FOCUS.join(', ')}`);
  return c.done({ focus });
}
/** POST /api/ai/compare: two or three titles, and optionally the occasion. */
export const AI_COMPARE = { min: 2, max: 3 };
export function validateAiCompare(body) {
  const c = collector(body, ['keys', 'occasion', 'mode']);
  return c.done({
    keys: mediaKeys(c, 'keys', c.body.keys, AI_COMPARE.min, AI_COMPARE.max),
    occasion: text(c, 'occasion', c.body.occasion, { max: AI_QUERY.max }) ?? '',
    mode: aiMode(c, c.body.mode),
  });
}

/** POST /api/ai/coop-match: two distinct Canon usernames, optional medium and mood. */
export const COOP_MEDIUMS = ['all', 'game', 'movie', 'tv', 'playable'];
export function validateAiCoop(body) {
  const c = collector(body, ['userA', 'userB', 'medium', 'mood']);
  const b = c.body;
  const normUser = (field, raw) => {
    const u = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (!USERNAME_RE.test(u)) c.fail(field, 'Enter a valid Canon username');
    return u;
  };
  const userA = normUser('userA', b.userA);
  const userB = normUser('userB', b.userB);
  if (userA && userB && userA === userB) c.fail('userB', 'Pick two different users');
  const rawMedium = b.medium === undefined ? 'all' : typeof b.medium === 'string' ? b.medium.trim().toLowerCase() : '';
  if (!COOP_MEDIUMS.includes(rawMedium)) c.fail('medium', `Must be one of ${COOP_MEDIUMS.join(', ')}`);
  const mood = text(c, 'mood', b.mood, { max: 200 }) ?? '';
  return c.done({ userA, userB, medium: rawMedium, mood });
}
