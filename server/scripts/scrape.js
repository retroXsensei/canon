// Controlled review crawl (SPEC §8.3): CLI only, never inside a request handler.
// npm run scrape -- [--sources IGN,EUROGAMER,GAMESRADAR] [--no-wikipedia] [--dry-run]
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { FranchiseHub, MediaItem, ScrapedSignal } from '../models/index.js';
import { SOURCES, createPoliteFetcher, runCrawl } from '../services/scraper/crawler.js';

const SOURCE_IDS = SOURCES.map((s) => s.id);

/** @param {string[]} argv */
export function parseArgs(argv) {
  const i = argv.indexOf('--sources');
  const sources = i > -1 ? String(argv[i + 1] ?? '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) : SOURCE_IDS;
  const unknown = sources.find((s) => !SOURCE_IDS.includes(s));
  if (unknown) throw new Error(`Unknown source "${unknown}". Use ${SOURCE_IDS.join(', ')}`);
  return { dryRun: argv.includes('--dry-run'), wikipedia: !argv.includes('--no-wikipedia'), sources };
}

/** Upsert by url (unique), so re-running the crawl never duplicates and a fresh excerpt replaces a fallback one. */
export async function saveSignals(signals) {
  if (!signals.length) return { inserted: 0, updated: 0 };
  const res = await ScrapedSignal.bulkWrite(signals.map((s) => ({ updateOne: { filter: { url: s.url }, update: { $set: s }, upsert: true } })));
  return { inserted: res.upsertedCount, updated: res.modifiedCount };
}

/** Hub items first: catalog order decides which titles get the limited Wikipedia budget. */
async function loadCatalog() {
  const hubIds = (await FranchiseHub.find({}, 'items.mediaId').lean()).flatMap((h) => h.items.map((i) => String(i.mediaId)));
  const media = await MediaItem.find({}, 'type title releaseDate').lean();
  const rank = (m) => (hubIds.includes(String(m._id)) ? 0 : 1);
  return media.sort((a, b) => rank(a) - rank(b)).map((m) => ({ id: m._id, type: m.type, title: m.title, releaseDate: m.releaseDate }));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (process.env.OFFLINE_MODE === 'true') {
    console.log('OFFLINE_MODE=true: no network calls. Media pages keep showing the seeded fallback signals (server/data/signals.fallback.json).');
    return;
  }
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is missing: copy server/.env.example to server/.env');
  await mongoose.connect(process.env.MONGO_URI);
  try {
    const catalog = await loadCatalog();
    const hasSignal = new Set((await ScrapedSignal.distinct('mediaId')).map(String));
    const { signals, report } = await runCrawl({
      get: createPoliteFetcher(),
      catalog: catalog.map((c) => ({ ...c, id: String(c.id) })),
      sources: SOURCES.filter((s) => opts.sources.includes(s.id)),
      hasSignal,
      wikipedia: opts.wikipedia,
    });

    console.log(`\nSource       fetched  matched  unmatched  robots  errors`);
    for (const [id, r] of Object.entries(report)) {
      console.log(`${id.padEnd(12)} ${String(r.fetched).padStart(7)}  ${String(r.matched).padStart(7)}  ${String(r.unmatched).padStart(9)}  ${String(r.skippedRobots).padStart(6)}  ${String(r.errors).padStart(6)}`);
    }
    const feeds = opts.sources.map((id) => report[id]);
    if (feeds.every((r) => r.errors > 0 && r.matched + r.unmatched === 0)) process.exitCode = 1; // SPEC §8.3: fail only when every source failed
    const titles = new Map(catalog.map((c) => [String(c.id), c.title]));
    for (const s of signals) console.log(`  ${s.source.padEnd(10)} ${s.matchMethod.padEnd(5)} ${titles.get(s.mediaId)} ← ${s.headline}`);

    if (opts.dryRun) {
      console.log(`\n--dry-run: ${signals.length} signal(s) found, nothing written.`);
      return;
    }
    const { inserted, updated } = await saveSignals(signals.map((s) => ({ ...s, mediaId: new mongoose.Types.ObjectId(s.mediaId) })));
    console.log(`\nSaved: ${inserted} new, ${updated} updated.`);
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`scrape failed: ${err.message}`);
    process.exitCode = 1;
  });
}
