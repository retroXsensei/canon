import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { makeApp, registerAgent } from './helpers/http.js';
import { connectTestDb, disconnectTestDb, clearDb, addMedia } from './helpers/setup.js';
import { FranchiseHub } from '../models/index.js';

let app;
let media;

beforeAll(async () => {
  await connectTestDb();
  app = makeApp();
});
afterAll(disconnectTestDb);

beforeEach(async () => {
  await clearDb();
  media = {
    w3: await addMedia('GAME', 'The Witcher 3', { year: 2015, genres: ['RPG', 'Action'] }),
    wShow: await addMedia('TV', 'The Witcher', { year: 2019, genres: ['Fantasy', 'Drama'] }),
    arc: await addMedia('GAME', 'Stackbreaker', {
      source: 'CANON',
      year: 2025,
      genres: ['Arcade'],
      playable: {
        slug: 'stackbreaker',
        entryUrl: '/arcade/stackbreaker/index.html',
        controls: ['Arrows: move'],
        license: 'MIT',
        author: 'Canon',
        repoUrl: 'https://example.com/stackbreaker',
      },
    }),
    soon: await addMedia('MOVIE', 'Future Horizon', { year: 2030, upcoming: true, releaseDate: null }),
  };
  await FranchiseHub.create({
    slug: 'the-witcher',
    name: 'The Witcher',
    description: 'Monsters and destiny.',
    items: [
      { mediaId: media.w3._id, order: 1 },
      { mediaId: media.wShow._id, order: 2 },
    ],
  });
});

describe('GET /api/galaxy', () => {
  it('returns franchises, lean media nodes without internal ids, and empty userLoggedKeys when logged out', async () => {
    const start = Date.now();
    const res = await request(app).get('/api/galaxy').expect(200);
    expect(Date.now() - start).toBeLessThan(1000);
    expect(res.body.userLoggedKeys).toEqual([]);
    expect(res.body.franchises).toEqual([
      {
        slug: 'the-witcher',
        name: 'The Witcher',
        description: 'Monsters and destiny.',
        entryCount: 2,
        mediaKeys: [media.w3.mediaKey, media.wShow.mediaKey],
      },
    ]);
    expect(res.body.items).toHaveLength(4);
    const arcItem = res.body.items.find((i) => i.mediaKey === media.arc.mediaKey);
    expect(arcItem).toEqual({
      mediaKey: media.arc.mediaKey,
      title: 'Stackbreaker',
      type: 'GAME',
      year: 2025,
      genres: ['Arcade'],
      rating: null,
      posterUrl: null,
      playSlug: 'stackbreaker',
      upcoming: false,
    });
    expect(arcItem).not.toHaveProperty('_id');
    expect(res.body.items.find((i) => i.mediaKey === media.soon.mediaKey).upcoming).toBe(true);
  });

  it('includes community ratings and authenticated viewer userLoggedKeys only', async () => {
    const alice = await registerAgent(app, 'alice');
    const bob = await registerAgent(app, 'bob');
    await alice.put(`/api/logs/${media.w3.mediaKey}`).send({ status: 'COMPLETED', rating: 10 }).expect(201);
    await bob.put(`/api/logs/${media.w3.mediaKey}`).send({ status: 'COMPLETED', rating: 8 }).expect(201);
    await bob.put(`/api/logs/${media.wShow.mediaKey}`).send({ status: 'PLANNED' }).expect(201);

    const res = await alice.get('/api/galaxy').expect(200);
    expect(res.body.userLoggedKeys).toEqual([media.w3.mediaKey]);
    expect(res.body.items.find((i) => i.mediaKey === media.w3.mediaKey).rating).toBe(9);
  });
});
