import { describe, it, expect } from 'vitest';
import { bayesian, typePriors, recency, rankItems, RANKING_PARAMS } from '../services/rankingEngine.js';

const NOW = new Date('2026-12-09T00:00:00Z');
const daysAgo = (d) => new Date(NOW.getTime() - d * 86400000);

describe('bayesian (SPEC §8.1 worked example: C_GAME = 7.0, m = 5)', () => {
  it('Game A: 2 ratings averaging 9.5 → 7.71', () => {
    expect(bayesian({ v: 2, R: 9.5, C: 7.0 })).toBeCloseTo(7.714, 3);
  });
  it('Game B: 40 ratings averaging 8.6 → 8.42, so B outranks A', () => {
    expect(bayesian({ v: 40, R: 8.6, C: 7.0 })).toBeCloseTo(8.422, 3);
    expect(bayesian({ v: 40, R: 8.6, C: 7.0 })).toBeGreaterThan(bayesian({ v: 2, R: 9.5, C: 7.0 }));
  });
  it('an unrated item sits exactly at the prior', () => {
    expect(bayesian({ v: 0, R: 0, C: 6 })).toBe(6);
  });
});

describe('typePriors', () => {
  it('is the vote-weighted mean per type, falling back to 6.0', () => {
    const priors = typePriors([
      { type: 'GAME', v: 2, R: 9 },
      { type: 'GAME', v: 6, R: 5 },
      { type: 'MOVIE', v: 0, R: 0 },
    ]);
    expect(priors).toEqual({ GAME: 6, MOVIE: RANKING_PARAMS.defaultPrior, TV: RANKING_PARAMS.defaultPrior });
  });
});

describe('recency', () => {
  it('halves every 14 days and never exceeds 1', () => {
    expect(recency(daysAgo(0), NOW)).toBe(1);
    expect(recency(daysAgo(14), NOW)).toBeCloseTo(0.5, 6);
    expect(recency(daysAgo(28), NOW)).toBeCloseTo(0.25, 6);
    expect(recency(new Date(NOW.getTime() + 86400000), NOW)).toBe(1);
    expect(recency(null, NOW)).toBe(0);
  });
});

const item = (over) => ({ id: 'x', type: 'GAME', title: 'X', v: 0, R: 0, logs30: 0, reviews30: 0, likes30: 0, lastActivityAt: null, ...over });

describe('rankItems — ranked mode', () => {
  const items = [
    item({ id: 'a', title: 'A', v: 2, R: 9.5 }),
    item({ id: 'b', title: 'B', v: 40, R: 8.6 }),
    item({ id: 'c', title: 'C', v: 3, R: 7 }),
    item({ id: 'd', title: 'D', v: 3, R: 7 }),
  ];

  it('excludes items with fewer than 3 ratings and sorts by WR', () => {
    const out = rankItems(items, { mode: 'ranked', now: NOW, priors: { GAME: 7, MOVIE: 6, TV: 6 } });
    expect(out.map((r) => r.id)).toEqual(['b', 'c', 'd']);
    expect(out[0]).toMatchObject({ rank: 1, score: 8.42 });
    expect(out[0].components.bayesian).toBeCloseTo(8.422, 3);
  });

  it('breaks ties by vote count, then title', () => {
    const out = rankItems([item({ id: 'z', title: 'Zed', v: 3, R: 7 }), item({ id: 'y', title: 'Ann', v: 3, R: 7 }), item({ id: 'w', title: 'Bee', v: 8, R: 7 })], {
      mode: 'ranked',
      now: NOW,
      priors: { GAME: 7, MOVIE: 6, TV: 6 },
    });
    expect(out.map((r) => r.id)).toEqual(['w', 'y', 'z']);
  });

  it('computes priors itself when none are given', () => {
    const out = rankItems([item({ id: 'a', v: 3, R: 8 })], { mode: 'ranked', now: NOW });
    expect(out[0].score).toBe(8);
  });
});

describe('rankItems — trending mode', () => {
  it('only includes items with activity in the window and applies 0.5/0.3/0.2 weights', () => {
    const out = rankItems(
      [
        item({ id: 'hot', title: 'Hot', v: 10, R: 8, logs30: 4, reviews30: 2, likes30: 2, lastActivityAt: daysAgo(0) }), // e = 4 + 4 + 2 = 10
        item({ id: 'warm', title: 'Warm', v: 10, R: 8, logs30: 1, lastActivityAt: daysAgo(14) }), // e = 1
        item({ id: 'cold', title: 'Cold', v: 50, R: 9.9, lastActivityAt: daysAgo(200) }),
      ],
      { mode: 'trending', now: NOW, priors: { GAME: 7, MOVIE: 6, TV: 6 } },
    );
    expect(out.map((r) => r.id)).toEqual(['hot', 'warm']);
    const wr = (10 / 15) * 8 + (5 / 15) * 7; // 7.667
    expect(out[0].score).toBeCloseTo(Math.round(1000 * (0.5 * (wr / 10) + 0.3 * 1 + 0.2 * 1)) / 10, 6);
    expect(out[1].components.engagement).toBeCloseTo(Math.log(2) / Math.log(11), 6);
    expect(out[1].components.recency).toBeCloseTo(0.5, 6);
  });

  it('handles a window where nothing has engagement', () => {
    const out = rankItems([item({ id: 'a', v: 1, R: 5, logs30: 0, reviews30: 0, likes30: 0 })], { mode: 'trending', now: NOW });
    expect(out).toEqual([]);
  });

  it('rejects unknown modes', () => {
    expect(() => rankItems([], { mode: 'popular', now: NOW })).toThrow(/mode/);
  });
});
