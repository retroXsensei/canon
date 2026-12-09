import { Router } from 'express';
import { MEDIA_TYPES } from '../../shared/validation.js';
import { enumParam, intParam } from '../lib/http.js';
import { toMediaSummary } from '../lib/dto.js';
import { MediaItem } from '../models/index.js';
import { RANKING_PARAMS, rankItems, typePriors } from '../services/rankingEngine.js';
import { leaderboardInputs } from '../services/queries.js';

const round3 = (n) => Math.round(n * 1000) / 1000;

export function leaderboardsRouter() {
  const router = Router();

  router.get('/', async (req, res) => {
    const mode = enumParam(req.query.mode, ['trending', 'ranked'], 'trending', 'mode');
    const type = enumParam(req.query.type, ['ALL', ...MEDIA_TYPES], 'ALL', 'type');
    const limit = intParam(req.query.limit, 50, 1, 100, 'limit');
    const now = new Date();
    const inputs = await leaderboardInputs(now);
    const priors = typePriors(inputs); // priors always come from every type's ratings, even when filtering
    const ranked = rankItems(type === 'ALL' ? inputs : inputs.filter((i) => i.type === type), { mode, now, priors }).slice(0, limit);
    const media = new Map((await MediaItem.find({ _id: { $in: ranked.map((r) => r.id) } }).lean()).map((m) => [String(m._id), m]));
    const { m, halfLifeDays, windowDays, weights } = RANKING_PARAMS;
    res.json({
      mode,
      type,
      generatedAt: now.toISOString(),
      params: { m, priors, halfLifeDays, windowDays, weights },
      data: ranked.map((r) => ({
        rank: r.rank,
        media: toMediaSummary(media.get(r.id)),
        score: r.score,
        components: { bayesian: round3(r.components.bayesian), engagement: round3(r.components.engagement), recency: round3(r.components.recency) },
      })),
    });
  });

  return router;
}
