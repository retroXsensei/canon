import { describe, it, expect } from 'vitest';
import {
  validateRegister,
  validateLogin,
  validateProfilePatch,
  validateLogInput,
  validateReview,
  validateList,
  isMediaKey,
  isValidReleaseYear,
  isUpcomingMedia,
  STATUSES_BY_TYPE,
} from '../../shared/validation.js';

const TODAY = new Date('2026-12-09T12:00:00Z');
const game = { type: 'GAME', platforms: ['PC', 'PS5'] };
const movie = { type: 'MOVIE' };
const tv = { type: 'TV', seasons: [{ number: 1, episodeCount: 9 }, { number: 2, episodeCount: 7 }] };

describe('isMediaKey', () => {
  it('accepts short keys and rejects anything else', () => {
    expect(isMediaKey('game-3328')).toBe(true);
    expect(isMediaKey('tv-1399')).toBe(true);
    expect(isMediaKey('movie-0')).toBe(false);
    expect(isMediaKey('book-1')).toBe(false);
    expect(isMediaKey({ $ne: 1 })).toBe(false);
  });
});

describe('release years and upcoming detection', () => {
  it('accepts release years up to 2030 and flags upcoming titles cleanly', () => {
    expect(isValidReleaseYear(2026)).toBe(true);
    expect(isValidReleaseYear(2027)).toBe(true);
    expect(isValidReleaseYear(2028)).toBe(true);
    expect(isValidReleaseYear(2030)).toBe(true);
    expect(isValidReleaseYear(2031)).toBe(false);
    expect(isValidReleaseYear(null)).toBe(true);

    expect(isUpcomingMedia({ year: 2026, releaseDate: '2026-02-27T00:00:00Z' }, TODAY)).toBe(false);
    expect(isUpcomingMedia({ year: 2027, upcoming: true, releaseWindow: 'Fall 2027' }, TODAY)).toBe(true);
    expect(isUpcomingMedia({ year: 2028 }, TODAY)).toBe(true);
  });
});

describe('validateRegister', () => {
  const ok = { username: 'Alice_1', email: ' Alice@Example.com ', password: 'correct horse' };

  it('normalises a valid payload', () => {
    const { value, errors } = validateRegister(ok);
    expect(errors).toBeNull();
    expect(value).toEqual({ username: 'alice_1', email: 'alice@example.com', password: 'correct horse', displayName: 'alice_1' });
  });

  it('keeps a provided display name', () => {
    expect(validateRegister({ ...ok, displayName: '  Ali  ' }).value.displayName).toBe('Ali');
  });

  it('reports every invalid field', () => {
    const { errors } = validateRegister({ username: 'a!', email: 'nope', password: 'short', displayName: '' });
    expect(Object.keys(errors).sort()).toEqual(['displayName', 'email', 'password', 'username']);
  });

  it('rejects passwords over 72 bytes (bcrypt limit)', () => {
    expect(validateRegister({ ...ok, password: 'é'.repeat(40) }).errors.password).toMatch(/72/);
  });

  it('rejects unknown fields and non-object bodies', () => {
    expect(validateRegister({ ...ok, isAdmin: true }).errors.isAdmin).toBe('Unknown field');
    expect(validateRegister([ok]).errors._body).toBeDefined();
    expect(validateRegister(null).errors._body).toBeDefined();
  });

  it('rejects non-string values (operator injection)', () => {
    expect(validateRegister({ ...ok, username: { $gt: '' } }).errors.username).toBeDefined();
  });
});

describe('validateLogin', () => {
  it('accepts identifier + password', () => {
    expect(validateLogin({ identifier: ' Alice ', password: 'x' })).toEqual({ value: { identifier: 'alice', password: 'x' }, errors: null });
  });
  it('requires both fields as strings', () => {
    expect(Object.keys(validateLogin({ identifier: { $ne: null } }).errors).sort()).toEqual(['identifier', 'password']);
  });
});

describe('validateProfilePatch', () => {
  it('accepts a partial update and maps empty bio to null', () => {
    expect(validateProfilePatch({ bio: '', displayName: 'Bo' })).toEqual({ value: { bio: null, displayName: 'Bo' }, errors: null });
  });
  it('validates avatar URLs (https only, or null)', () => {
    expect(validateProfilePatch({ avatarUrl: 'http://x.io/a.png' }).errors.avatarUrl).toBeDefined();
    expect(validateProfilePatch({ avatarUrl: 'javascript:alert(1)' }).errors.avatarUrl).toBeDefined();
    expect(validateProfilePatch({ avatarUrl: null }).value.avatarUrl).toBeNull();
    expect(validateProfilePatch({ avatarUrl: 'https://x.io/a.png' }).value.avatarUrl).toBe('https://x.io/a.png');
  });
  it('validates favorites per type', () => {
    expect(validateProfilePatch({ favorites: { GAME: ['game-1', 'game-2'] } }).value.favorites).toEqual({ GAME: ['game-1', 'game-2'] });
    expect(validateProfilePatch({ favorites: { GAME: ['movie-1'] } }).errors['favorites.GAME']).toBeDefined();
    expect(validateProfilePatch({ favorites: { GAME: ['game-1', 'game-1'] } }).errors['favorites.GAME']).toMatch(/Duplicate/);
    expect(validateProfilePatch({ favorites: { TV: ['tv-1', 'tv-2', 'tv-3', 'tv-4', 'tv-5'] } }).errors['favorites.TV']).toMatch(/4/);
    expect(validateProfilePatch({ favorites: { BOOK: [] } }).errors['favorites.BOOK']).toBe('Unknown field');
    expect(validateProfilePatch({ favorites: 'x' }).errors.favorites).toBeDefined();
  });
  it('rejects bad bio and display name', () => {
    const { errors } = validateProfilePatch({ bio: 'x'.repeat(281), displayName: 7 });
    expect(Object.keys(errors).sort()).toEqual(['bio', 'displayName']);
  });
});

describe('validateLogInput', () => {
  it('accepts a full game log', () => {
    const { value, errors } = validateLogInput(
      { status: 'COMPLETED', rating: 9, startedOn: '2026-01-02', finishedOn: '2026-02-01', notes: ' great ', progress: { platform: 'PC', hoursPlayed: 112.46 } },
      game,
      TODAY,
    );
    expect(errors).toBeNull();
    expect(value).toEqual({
      status: 'COMPLETED', rating: 9, startedOn: '2026-01-02', finishedOn: '2026-02-01', notes: 'great',
      progress: { platform: 'PC', hoursPlayed: 112.5 },
    });
  });

  it('fills defaults when optional fields are absent', () => {
    expect(validateLogInput({ status: 'PLANNED' }, movie, TODAY).value).toEqual({
      status: 'PLANNED', rating: null, startedOn: null, finishedOn: null, notes: null, progress: { rewatchCount: 0, lastWatchedOn: null },
    });
  });

  it('rejects statuses that do not exist for the type', () => {
    expect(validateLogInput({ status: 'IN_PROGRESS' }, movie, TODAY).errors.status).toBeDefined();
    expect(STATUSES_BY_TYPE.MOVIE).not.toContain('PAUSED');
  });

  it('rejects ratings on planned items and out-of-range ratings', () => {
    expect(validateLogInput({ status: 'PLANNED', rating: 5 }, game, TODAY).errors.rating).toMatch(/planned/i);
    expect(validateLogInput({ status: 'COMPLETED', rating: 11 }, game, TODAY).errors.rating).toBeDefined();
    expect(validateLogInput({ status: 'COMPLETED', rating: 7.5 }, game, TODAY).errors.rating).toBeDefined();
  });

  it('rejects future dates, bad dates and finish before start', () => {
    expect(validateLogInput({ status: 'COMPLETED', finishedOn: '2027-01-01' }, game, TODAY).errors.finishedOn).toMatch(/future/);
    expect(validateLogInput({ status: 'COMPLETED', startedOn: '2026-02-30' }, game, TODAY).errors.startedOn).toBeDefined();
    expect(validateLogInput({ status: 'COMPLETED', startedOn: '2026-03-01', finishedOn: '2026-02-01' }, game, TODAY).errors.finishedOn).toMatch(/after/);
  });

  it('validates game progress against the platform list', () => {
    expect(validateLogInput({ status: 'IN_PROGRESS', progress: { platform: 'Xbox' } }, game, TODAY).errors['progress.platform']).toBeDefined();
    expect(validateLogInput({ status: 'IN_PROGRESS', progress: { platform: 'Xbox' } }, { type: 'GAME', platforms: [] }, TODAY).errors).toBeNull();
    expect(validateLogInput({ status: 'IN_PROGRESS', progress: { hoursPlayed: -1 } }, game, TODAY).errors['progress.hoursPlayed']).toBeDefined();
    expect(validateLogInput({ status: 'IN_PROGRESS', progress: { rewatchCount: 1 } }, game, TODAY).errors['progress.rewatchCount']).toBe('Unknown field');
  });

  it('validates movie progress', () => {
    expect(validateLogInput({ status: 'COMPLETED', progress: { rewatchCount: 2, lastWatchedOn: '2026-11-30' } }, movie, TODAY).value.progress)
      .toEqual({ rewatchCount: 2, lastWatchedOn: '2026-11-30' });
    expect(validateLogInput({ status: 'COMPLETED', progress: { rewatchCount: 1000 } }, movie, TODAY).errors['progress.rewatchCount']).toBeDefined();
  });

  it('computes TV episodesWatched and bounds season/episode', () => {
    expect(validateLogInput({ status: 'IN_PROGRESS', progress: { currentSeason: 2, currentEpisode: 4 } }, tv, TODAY).value.progress)
      .toEqual({ currentSeason: 2, currentEpisode: 4, episodesWatched: 13 });
    expect(validateLogInput({ status: 'IN_PROGRESS', progress: { currentSeason: 3, currentEpisode: 1 } }, tv, TODAY).errors['progress.currentSeason']).toBeDefined();
    expect(validateLogInput({ status: 'IN_PROGRESS', progress: { currentSeason: 1, currentEpisode: 10 } }, tv, TODAY).errors['progress.currentEpisode']).toBeDefined();
  });

  it('sets TV progress to the final episode when completed', () => {
    expect(validateLogInput({ status: 'COMPLETED' }, tv, TODAY).value.progress).toEqual({ currentSeason: 2, currentEpisode: 7, episodesWatched: 16 });
  });

  it('handles TV shows without season data', () => {
    expect(validateLogInput({ status: 'IN_PROGRESS', progress: { currentSeason: 1, currentEpisode: 3 } }, { type: 'TV', seasons: [] }, TODAY).value.progress)
      .toEqual({ currentSeason: 1, currentEpisode: 3, episodesWatched: 3 });
  });

  it('rejects malformed bodies', () => {
    expect(validateLogInput('x', game, TODAY).errors._body).toBeDefined();
    expect(validateLogInput({ status: 'COMPLETED', progress: [] }, game, TODAY).errors.progress).toBeDefined();
    expect(validateLogInput({ status: 'COMPLETED', notes: 'x'.repeat(501) }, game, TODAY).errors.notes).toBeDefined();
  });
});

describe('validateReview', () => {
  it('validates create and partial update', () => {
    expect(validateReview({ body: '  Loved it  ' })).toEqual({ value: { body: 'Loved it', containsSpoilers: false }, errors: null });
    expect(validateReview({ containsSpoilers: true }, { partial: true })).toEqual({ value: { containsSpoilers: true }, errors: null });
    expect(validateReview({ body: 'ok' }).errors.body).toBeDefined();
    expect(validateReview({ body: 'fine text', containsSpoilers: 'yes' }).errors.containsSpoilers).toBeDefined();
  });
});

describe('validateList', () => {
  it('validates a list with items', () => {
    const { value, errors } = validateList({ title: ' Best ', isPublic: false, items: [{ mediaKey: 'game-1', note: ' wow ' }, { mediaKey: 'tv-2' }] });
    expect(errors).toBeNull();
    expect(value).toEqual({ title: 'Best', isPublic: false, description: '', items: [{ mediaKey: 'game-1', note: 'wow' }, { mediaKey: 'tv-2', note: '' }] });
  });
  it('requires title and isPublic on create but not on patch', () => {
    expect(Object.keys(validateList({}).errors).sort()).toEqual(['isPublic', 'title']);
    expect(validateList({ description: 'd' }, { partial: true })).toEqual({ value: { description: 'd' }, errors: null });
  });
  it('rejects duplicate, malformed and too many items', () => {
    expect(validateList({ title: 't', isPublic: true, items: [{ mediaKey: 'game-1' }, { mediaKey: 'game-1' }] }).errors.items).toMatch(/Duplicate/);
    expect(validateList({ title: 't', isPublic: true, items: [{ mediaKey: 'nope' }] }).errors['items.0.mediaKey']).toBeDefined();
    expect(validateList({ title: 't', isPublic: true, items: [{ mediaKey: 'game-1', note: 5 }] }).errors['items.0.note']).toBeDefined();
    expect(validateList({ title: 't', isPublic: true, items: ['x'] }).errors['items.0']).toBeDefined();
    const many = Array.from({ length: 101 }, (_, i) => ({ mediaKey: `game-${i + 1}` }));
    expect(validateList({ title: 't', isPublic: true, items: many }).errors.items).toMatch(/100/);
    expect(validateList({ title: 't', isPublic: true, items: 'x' }).errors.items).toBeDefined();
  });
});
