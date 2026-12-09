// Weighted ranking (SPEC §8.1). Pure functions: no DB access, so the formula is unit-testable with plain arrays.

export const RANKING_PARAMS = Object.freeze({
  m: 5, // prior weight in pseudo-votes
  defaultPrior: 6.0, // C_t when a type has no ratings yet
  minVotesRanked: 3,
  halfLifeDays: 14,
  windowDays: 30,
  weights: Object.freeze({ bayesian: 0.5, engagement: 0.3, recency: 0.2 }),
});

const DAY_MS = 86400000;
const round = (n, dp) => Math.round(n * 10 ** dp) / 10 ** dp;

/** WR = v/(v+m)·R + m/(v+m)·C */
export function bayesian({ v, R, C, m = RANKING_PARAMS.m }) {
  return (v / (v + m)) * R + (m / (v + m)) * C;
}

/**
 * Vote-weighted mean rating per media type.
 * @param {{ type: string, v: number, R: number }[]} items
 */
export function typePriors(items) {
  const priors = {};
  for (const type of ['GAME', 'MOVIE', 'TV']) {
    let sum = 0;
    let votes = 0;
    for (const it of items) if (it.type === type) { sum += it.v * it.R; votes += it.v; }
    priors[type] = votes ? sum / votes : RANKING_PARAMS.defaultPrior;
  }
  return priors;
}

/** 2^(−ageDays / halfLife); 0 when the item has never had activity. */
export function recency(lastActivityAt, now) {
  if (!lastActivityAt) return 0;
  const ageDays = Math.max(0, (now.getTime() - new Date(lastActivityAt).getTime()) / DAY_MS);
  return 2 ** (-ageDays / RANKING_PARAMS.halfLifeDays);
}

/**
 * @typedef {{ id: string, type: 'GAME'|'MOVIE'|'TV', title: string, v: number, R: number,
 *   logs30: number, reviews30: number, likes30: number, lastActivityAt: Date|null }} RankInput
 * @param {RankInput[]} items
 * @param {{ mode: 'ranked'|'trending', now: Date, priors?: Record<string, number> }} opts
 * @returns {(RankInput & { rank: number, score: number, components: { bayesian: number, engagement: number, recency: number } })[]}
 */
export function rankItems(items, { mode, now, priors = typePriors(items) }) {
  if (mode !== 'ranked' && mode !== 'trending') throw new Error(`Unknown ranking mode: ${mode}`);
  const { weights, minVotesRanked } = RANKING_PARAMS;

  const candidates = items.filter((it) => (mode === 'ranked' ? it.v >= minVotesRanked : it.logs30 + it.reviews30 > 0));
  const engagementRaw = (it) => it.logs30 + 2 * it.reviews30 + it.likes30;
  const maxE = Math.max(0, ...candidates.map(engagementRaw));

  return candidates
    .map((it) => {
      const wr = bayesian({ v: it.v, R: it.R, C: priors[it.type] });
      const components = {
        bayesian: wr,
        engagement: maxE ? Math.log(1 + engagementRaw(it)) / Math.log(1 + maxE) : 0,
        recency: recency(it.lastActivityAt, now),
      };
      const score =
        mode === 'ranked'
          ? round(wr, 2)
          : round(100 * (weights.bayesian * (wr / 10) + weights.engagement * components.engagement + weights.recency * components.recency), 1);
      return { ...it, score, components };
    })
    .sort((a, b) => b.score - a.score || b.v - a.v || a.title.localeCompare(b.title))
    .map((it, i) => ({ ...it, rank: i + 1 }));
}
