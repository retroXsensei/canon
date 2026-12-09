import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { connectTestDb, disconnectTestDb, addMedia } from './helpers/setup.js';
import { saveSignals, parseArgs } from '../scripts/scrape.js';
import { ScrapedSignal } from '../models/index.js';

describe('scrape CLI helpers', () => {
  beforeAll(connectTestDb);
  afterAll(disconnectTestDb);

  it('parses the SPEC §8.3 flags and rejects unknown sources', () => {
    expect(parseArgs(['--dry-run', '--no-wikipedia', '--sources', 'IGN,EUROGAMER'])).toEqual({ dryRun: true, wikipedia: false, sources: ['IGN', 'EUROGAMER'] });
    expect(parseArgs([])).toEqual({ dryRun: false, wikipedia: true, sources: ['IGN', 'EUROGAMER', 'GAMESRADAR'] });
    expect(() => parseArgs(['--sources', 'METACRITIC'])).toThrow(/Unknown source/);
  });

  it('upserts signals by url so re-runs are idempotent and a fresh crawl replaces the fallback', async () => {
    const media = await addMedia('GAME', 'Hades');
    const signal = (status, snippet) => ({
      mediaId: media._id, source: 'EUROGAMER', kind: 'CRITIC', url: 'https://www.eurogamer.net/hades-review', headline: 'Hades review',
      snippet, score: null, author: null, publishedAt: new Date('2026-11-20'), matchMethod: 'EXACT', status, fetchedAt: new Date(),
    });
    expect(await saveSignals([signal('FALLBACK', 'Old excerpt')])).toEqual({ inserted: 1, updated: 0 });
    expect(await saveSignals([signal('FRESH', 'New excerpt')])).toEqual({ inserted: 0, updated: 1 });
    const stored = await ScrapedSignal.find({ url: 'https://www.eurogamer.net/hades-review' }).lean();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ status: 'FRESH', snippet: 'New excerpt' });
  });
});
