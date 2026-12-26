import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { connectTestDb, disconnectTestDb } from './helpers/setup.js';
import { makeApp } from './helpers/http.js';
import { seedDatabase, disableNetwork, DEMO_USERNAMES } from '../scripts/seed.js';
import { User, MediaItem, LogEntry, Review, CustomList, FranchiseHub, ScrapedSignal } from '../models/index.js';
import { existsSync, readFileSync } from 'node:fs';

const fixture = (path) => JSON.parse(readFileSync(new URL(`../data/${path}`, import.meta.url), 'utf8'));
const media = fixture('seed/media.json');
const franchises = fixture('seed/franchises.json');
const signals = fixture('signals.fallback.json');
const arcade = fixture('seed/arcade.json');
const expandedUrl = new URL('../data/catalog-expanded.json', import.meta.url);
const expanded = existsSync(expandedUrl) ? JSON.parse(readFileSync(expandedUrl, 'utf8')) : [];
const coreKeys = media.map((m) => m.mediaKey);

const PASSWORD = 'seed-test-password';
const count = async () => ({
  users: await User.countDocuments(),
  media: await MediaItem.countDocuments({ mediaKey: { $in: coreKeys } }),
  expanded: await MediaItem.countDocuments({ source: { $ne: 'CANON' }, mediaKey: { $nin: coreKeys } }),
  arcade: await MediaItem.countDocuments({ source: 'CANON' }),
  logs: await LogEntry.countDocuments(),
  reviews: await Review.countDocuments(),
  lists: await CustomList.countDocuments(),
  hubs: await FranchiseHub.countDocuments(),
  signals: await ScrapedSignal.countDocuments(),
});

describe('offline seed', () => {
  const realFetch = globalThis.fetch;
  let first;

  beforeAll(async () => {
    await connectTestDb();
    disableNetwork();
    first = await seedDatabase({ password: PASSWORD, now: new Date('2026-12-01T12:00:00Z') });
  });
  afterAll(async () => {
    globalThis.fetch = realFetch;
    await disconnectTestDb();
  });

  it('disables the network: any fetch during seeding throws', async () => {
    await expect(globalThis.fetch('https://api.themoviedb.org/3')).rejects.toThrow(/offline/i);
  });

  it('loads every fixture, demo users, activity and one fallback signal per media item', async () => {
    const c = await count();
    expect(c).toEqual(first);
    expect(c).toMatchObject({ media: media.length, hubs: franchises.length, signals: signals.length, users: DEMO_USERNAMES.length });
    expect(c.logs).toBeGreaterThan(100);
    expect(c.reviews).toBeGreaterThan(10);
    expect(c.lists).toBeGreaterThanOrEqual(3);
    const withSignal = await ScrapedSignal.distinct('mediaId');
    expect(withSignal).toHaveLength(media.length);
  });

  it('adds the Canon Arcade games as playable, self-hosted items with no generated activity', async () => {
    expect(first.arcade).toBe(arcade.length);
    const games = await MediaItem.find({ source: 'CANON' }).lean();
    expect(games.map((g) => g.playable.slug).sort()).toEqual(arcade.map((g) => g.playable.slug).sort());
    for (const g of games) expect(g.playable.entryUrl).toBe(`/arcade/${g.playable.slug}/index.html`);
    expect(await LogEntry.countDocuments({ mediaId: { $in: games.map((g) => g._id) } })).toBe(0);
  });

  it('merges the expanded offline catalog without altering generated activity or arcade entries', async () => {
    const arcadeKeys = new Set(arcade.map((a) => a.mediaKey));
    const coreSet = new Set(coreKeys);
    const expectedExpanded = new Set(expanded.map((e) => e.mediaKey).filter((k) => !arcadeKeys.has(k) && !coreSet.has(k))).size;
    expect(first.expanded).toBe(expectedExpanded);
    const extraDocs = await MediaItem.find({ source: { $ne: 'CANON' }, mediaKey: { $nin: coreKeys } }, '_id').lean();
    const demoUser = await User.findOne({ username: 'demo' }, '_id').lean();
    expect(await LogEntry.countDocuments({ userId: { $ne: demoUser._id }, mediaId: { $in: extraDocs.map((d) => d._id) } })).toBe(0);
    const indexes = (await MediaItem.collection.indexes()).map((i) => i.key);
    expect(indexes).toContainEqual({ type: 1, year: -1 });
    expect(indexes).toContainEqual({ type: 1, genres: 1 });
  });

  it('includes 25 franchise hubs (+21 net-new) plus Resident Evil and The Witcher additions', async () => {
    expect(franchises).toHaveLength(25);
    expect(await FranchiseHub.countDocuments()).toBe(25);
    const re = await FranchiseHub.findOne({ slug: 'resident-evil' }).populate('items.mediaId', 'title year upcoming releaseWindow').lean();
    const reTitles = re.items.map((i) => i.mediaId.title);
    expect(reTitles).toContain('Resident Evil Requiem');
    expect(reTitles).toContain('Resident Evil Veronica');
    const veronica = re.items.map((i) => i.mediaId).find((m) => m.title === 'Resident Evil Veronica');
    expect(veronica).toMatchObject({ year: 2027, upcoming: true, releaseWindow: 'Fall 2027' });

    const witcher = await FranchiseHub.findOne({ slug: 'the-witcher' }).populate('items.mediaId', 'title year upcoming releaseWindow').lean();
    const witcherTitles = witcher.items.map((i) => i.mediaId.title);
    expect(witcherTitles).toContain('The Witcher IV');
    const w4 = witcher.items.map((i) => i.mediaId).find((m) => m.title === 'The Witcher IV');
    expect(w4).toMatchObject({ year: 2028, upcoming: true, releaseWindow: '2028' });
  });

  it('is idempotent: a second run gives the same counts', async () => {
    const second = await seedDatabase({ password: PASSWORD, now: new Date('2026-12-01T12:00:00Z') });
    expect(second).toEqual(first);
    expect(await count()).toEqual(first);
  });

  it('spreads activity over time so trending and monthly stats are meaningful', async () => {
    const cutoff = new Date('2026-11-01T12:00:00Z');
    expect(await LogEntry.countDocuments({ updatedAt: { $gte: cutoff } })).toBeGreaterThan(0);
    expect(await LogEntry.countDocuments({ updatedAt: { $lt: cutoff } })).toBeGreaterThan(0);
    expect(await LogEntry.countDocuments({ updatedAt: { $gt: new Date('2026-12-01T12:00:00Z') } })).toBe(0);
  });

  it('gives the demo user a partial completion bar on every hub and a conclusive taste match', async () => {
    const app = makeApp();
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ identifier: 'demo', password: PASSWORD }).expect(200);
    const hubs = (await agent.get('/api/franchises').expect(200)).body.data;
    expect(hubs).toHaveLength(franchises.length);
    for (const h of hubs) {
      expect(h.viewerProgress.percent, h.slug).toBeGreaterThan(0);
      expect(h.viewerProgress.percent, h.slug).toBeLessThan(100);
      expect(Object.values(h.typeCounts).filter((n) => n > 0).length, h.slug).toBeGreaterThanOrEqual(2);
    }
    const compare = (await agent.get(`/api/users/${DEMO_USERNAMES[1]}/compare`).expect(200)).body;
    expect(compare.isConclusive).toBe(true);
    let disagreements = 0;
    for (const u of DEMO_USERNAMES.slice(1)) disagreements += (await agent.get(`/api/users/${u}/compare`).expect(200)).body.disagreements.length;
    expect(disagreements, 'the compare page needs some hot takes to show').toBeGreaterThan(0);
    const ranked = (await agent.get('/api/leaderboards?mode=ranked&limit=10').expect(200)).body.data;
    expect(ranked.length).toBeGreaterThan(5);
  });

  it('keeps fixtures valid: ratings, statuses and likes obey the schema rules', async () => {
    expect(await LogEntry.countDocuments({ status: 'PLANNED', rating: { $ne: null } })).toBe(0);
    expect(await LogEntry.countDocuments({ type: 'MOVIE', status: { $nin: ['PLANNED', 'COMPLETED', 'DROPPED'] } })).toBe(0);
    const reviews = await Review.find({}, 'userId likedBy likeCount').lean();
    for (const r of reviews) {
      expect(r.likeCount).toBe(r.likedBy.length);
      expect(r.likedBy.map(String)).not.toContain(String(r.userId));
    }
  });

  it('never calls fetch while seeding', async () => {
    const spy = vi.fn(() => Promise.reject(new Error('network is disabled (offline seed)')));
    globalThis.fetch = spy;
    await seedDatabase({ password: PASSWORD, now: new Date('2026-12-01T12:00:00Z') });
    expect(spy).not.toHaveBeenCalled();
  });
});
