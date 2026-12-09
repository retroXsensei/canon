import { describe, it, expect } from 'vitest';
import { compareTaste } from '../services/compatibility.js';

const log = (mediaId, type, rating = null) => ({ mediaId, type, rating });
const many = (n, type, rating, prefix = type) => Array.from({ length: n }, (_, i) => log(`${prefix}${i}`, type, rating));

describe('compareTaste', () => {
  it('identical tastes score 100', () => {
    const logs = [...many(6, 'GAME', 8), ...many(6, 'MOVIE', 6)];
    const out = compareTaste({ logs, favorites: [] }, { logs, favorites: [] });
    expect(out.compatibility).toBe(100);
    expect(out.isConclusive).toBe(true);
    expect(out.sharedRatedCount).toBe(12);
    // per type n = 6 → confidence 0.6 → adjusted 0.8 → 100·(0.85·0.8 + 0.15) = 83
    expect(out.byType).toEqual({ GAME: { score: 83, shared: 6 }, MOVIE: { score: 83, shared: 6 }, TV: { score: null, shared: 0 } });
  });

  it('opposite ratings score low', () => {
    const a = many(10, 'MOVIE', 10);
    const b = many(10, 'MOVIE', 1);
    // agreement 0, confidence 1 → adjusted 0; overlap 1 → 0.15 · 1
    expect(compareTaste({ logs: a, favorites: [] }, { logs: b, favorites: [] }).compatibility).toBe(15);
  });

  it('applies the confidence shrink and Jaccard overlap from SPEC §8.2', () => {
    const a = [log('m1', 'MOVIE', 8), log('m2', 'MOVIE', 6), log('m3', 'MOVIE', 9), log('g1', 'GAME'), log('g2', 'GAME')];
    const b = [log('m1', 'MOVIE', 8), log('m2', 'MOVIE', 9), log('m3', 'MOVIE', 9), log('t1', 'TV')];
    // agreement = (1 + 6/9 + 1)/3 = 0.8889; confidence 0.3 → adjusted = 0.3·0.8889 + 0.7·0.5 = 0.61667
    // overlap = 3/6 = 0.5 → min(1, 2.5) = 1 → 100·(0.85·0.61667 + 0.15) = 67.42 → 67
    const out = compareTaste({ logs: a, favorites: [] }, { logs: b, favorites: [] });
    expect(out.compatibility).toBe(67);
    expect(out.byType.MOVIE.shared).toBe(3);
  });

  it('withholds the overall score below 3 shared ratings', () => {
    const out = compareTaste({ logs: [log('a', 'GAME', 9), log('b', 'GAME', 9)], favorites: [] }, { logs: [log('a', 'GAME', 9), log('b', 'GAME', 9)], favorites: [] });
    expect(out).toMatchObject({ compatibility: null, isConclusive: false, sharedRatedCount: 2 });
    expect(out.byType.GAME.shared).toBe(2);
  });

  it('handles users with no overlap at all', () => {
    const out = compareTaste({ logs: [log('a', 'TV', 5)], favorites: [] }, { logs: [log('b', 'TV', 5)], favorites: [] });
    expect(out).toMatchObject({ compatibility: null, isConclusive: false, sharedRatedCount: 0, sharedFavorites: [], disagreements: [] });
  });

  it('ignores unrated logs when comparing ratings', () => {
    const a = [log('a', 'GAME', 7), log('b', 'GAME'), log('c', 'GAME', 7), log('d', 'GAME', 7)];
    const b = [log('a', 'GAME', 7), log('b', 'GAME', 2), log('c', 'GAME', 7), log('d', 'GAME', 7)];
    expect(compareTaste({ logs: a, favorites: [] }, { logs: b, favorites: [] }).sharedRatedCount).toBe(3);
  });

  it('lists shared favorites: pinned-by-both first, then by mean rating', () => {
    const a = [log('x', 'GAME', 8), log('y', 'MOVIE', 10), log('z', 'TV', 9), log('p', 'GAME', 5), log('q', 'TV', 3)];
    const b = [log('x', 'GAME', 9), log('y', 'MOVIE', 10), log('z', 'TV', 7), log('p', 'GAME', 6), log('q', 'TV')];
    const out = compareTaste({ logs: a, favorites: ['p', 'q'] }, { logs: b, favorites: ['p', 'q', 'y'] });
    expect(out.sharedFavorites).toEqual([
      { mediaId: 'p', ratingA: 5, ratingB: 6, isPinnedByBoth: true },
      { mediaId: 'q', ratingA: 3, ratingB: null, isPinnedByBoth: true },
      { mediaId: 'y', ratingA: 10, ratingB: 10, isPinnedByBoth: false },
      { mediaId: 'x', ratingA: 8, ratingB: 9, isPinnedByBoth: false },
    ]);
  });

  it('lists the top 3 disagreements of at least 4 points', () => {
    const a = [log('a', 'GAME', 10), log('b', 'GAME', 9), log('c', 'GAME', 8), log('d', 'GAME', 10), log('e', 'GAME', 5)];
    const b = [log('a', 'GAME', 1), log('b', 'GAME', 4), log('c', 'GAME', 4), log('d', 'GAME', 4), log('e', 'GAME', 6)];
    expect(compareTaste({ logs: a, favorites: [] }, { logs: b, favorites: [] }).disagreements).toEqual([
      { mediaId: 'a', ratingA: 10, ratingB: 1 },
      { mediaId: 'd', ratingA: 10, ratingB: 4 },
      { mediaId: 'b', ratingA: 9, ratingB: 4 },
    ]);
  });

  it('caps shared favorites at 12', () => {
    const logs = many(15, 'MOVIE', 9);
    expect(compareTaste({ logs, favorites: [] }, { logs, favorites: [] }).sharedFavorites).toHaveLength(12);
  });
});
