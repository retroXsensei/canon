import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { connectTestDb, clearDb, disconnectTestDb, addMedia } from './helpers/setup.js';
import { makeApp, registerAgent } from './helpers/http.js';

beforeAll(connectTestDb);
beforeEach(clearDb);
afterAll(disconnectTestDb);

const app = makeApp();

describe('reviews', () => {
  let movie;
  let author;
  let fan;
  beforeEach(async () => {
    movie = await addMedia('MOVIE', 'Reviewed');
    author = await registerAgent(app, 'author');
    fan = await registerAgent(app, 'fan');
    await author.put(`/api/logs/${movie.mediaKey}`).send({ status: 'COMPLETED', rating: 8 }).expect(201);
  });

  it('creates one review per user per item', async () => {
    const res = await author.post(`/api/media/${movie.mediaKey}/reviews`).send({ body: 'A careful, moving film.', containsSpoilers: false }).expect(201);
    expect(res.body).toEqual({
      id: expect.any(String), mediaKey: movie.mediaKey, author: { username: 'author', displayName: 'author', avatarUrl: null },
      body: 'A careful, moving film.', containsSpoilers: false, authorRating: 8, likeCount: 0, viewerHasLiked: false,
      createdAt: expect.any(String), updatedAt: expect.any(String),
    });
    const dup = await author.post(`/api/media/${movie.mediaKey}/reviews`).send({ body: 'Again!' }).expect(409);
    expect(dup.body.error.details.reviewId).toBe(res.body.id);
    await request(app).post(`/api/media/${movie.mediaKey}/reviews`).send({ body: 'anon' }).expect(401);
    await author.post(`/api/media/${movie.mediaKey}/reviews`).send({ body: '' }).expect(422);
  });

  it('likes are idempotent, never on your own review, and reflected per viewer', async () => {
    const { body: review } = await author.post(`/api/media/${movie.mediaKey}/reviews`).send({ body: 'Likeable review' }).expect(201);
    await fan.put(`/api/reviews/${review.id}/like`).expect(204);
    await fan.put(`/api/reviews/${review.id}/like`).expect(204);
    await author.put(`/api/reviews/${review.id}/like`).expect(403);
    await fan.put('/api/reviews/64b7f9f9f9f9f9f9f9f9f9f9/like').expect(404);
    await fan.put('/api/reviews/not-an-id/like').expect(404);

    const list = await fan.get(`/api/media/${movie.mediaKey}/reviews`).query({ sort: 'popular' }).expect(200);
    expect(list.body.data[0]).toMatchObject({ likeCount: 1, viewerHasLiked: true });
    await fan.delete(`/api/reviews/${review.id}/like`).expect(204);
    await fan.delete(`/api/reviews/${review.id}/like`).expect(204);
    const after = await request(app).get(`/api/media/${movie.mediaKey}/reviews`).query({ sort: 'recent' }).expect(200);
    expect(after.body.data[0]).toMatchObject({ likeCount: 0, viewerHasLiked: false });
    await request(app).get(`/api/media/${movie.mediaKey}/reviews`).query({ sort: 'best' }).expect(400);
  });

  it('only the owner can edit or delete', async () => {
    const { body: review } = await author.post(`/api/media/${movie.mediaKey}/reviews`).send({ body: 'First draft' }).expect(201);
    await fan.patch(`/api/reviews/${review.id}`).send({ body: 'Hijacked' }).expect(403);
    const edited = await author.patch(`/api/reviews/${review.id}`).send({ containsSpoilers: true }).expect(200);
    expect(edited.body).toMatchObject({ body: 'First draft', containsSpoilers: true });
    await fan.delete(`/api/reviews/${review.id}`).expect(403);
    await author.delete(`/api/reviews/${review.id}`).expect(204);
    await author.delete(`/api/reviews/${review.id}`).expect(404);
  });

  it('lists a user’s reviews with media', async () => {
    await author.post(`/api/media/${movie.mediaKey}/reviews`).send({ body: 'Profile review' }).expect(201);
    const res = await request(app).get('/api/users/author/reviews').expect(200);
    expect(res.body.data[0]).toMatchObject({ body: 'Profile review', media: { mediaKey: movie.mediaKey } });
  });
});

describe('lists', () => {
  it('supports full CRUD with ordered mixed-media items and private visibility', async () => {
    const [g, t] = await Promise.all([addMedia('GAME', 'List Game', { posterUrl: 'https://media.rawg.io/g.jpg' }), addMedia('TV', 'List Show')]);
    const owner = await registerAgent(app, 'curator');
    const other = await registerAgent(app, 'snoop');

    const created = await owner.post('/api/lists').send({ title: 'Mixed', isPublic: false, items: [{ mediaKey: g.mediaKey, note: 'first' }, { mediaKey: t.mediaKey }] }).expect(201);
    expect(created.body).toMatchObject({
      title: 'Mixed', owner: { username: 'curator' }, isPublic: false, itemCount: 2, previewPosters: ['https://media.rawg.io/g.jpg'], typeCounts: { GAME: 1, MOVIE: 0, TV: 1 },
      description: '', items: [{ position: 1, note: 'first', media: { mediaKey: g.mediaKey } }, { position: 2, note: '', media: { mediaKey: t.mediaKey } }],
    });
    const id = created.body.id;

    await other.get(`/api/lists/${id}`).expect(404);
    await request(app).get(`/api/lists/${id}`).expect(404);
    expect((await request(app).get('/api/users/curator/lists')).body.data).toHaveLength(0);
    expect((await owner.get('/api/users/curator/lists')).body.data).toHaveLength(1);

    const patched = await owner.patch(`/api/lists/${id}`).send({ isPublic: true, items: [{ mediaKey: t.mediaKey }, { mediaKey: g.mediaKey }] }).expect(200);
    expect(patched.body.items.map((i) => i.media.mediaKey)).toEqual([t.mediaKey, g.mediaKey]);
    expect((await request(app).get('/api/lists')).body.data.map((l) => l.id)).toEqual([id]);
    await other.patch(`/api/lists/${id}`).send({ title: 'Mine now' }).expect(403);
    await other.delete(`/api/lists/${id}`).expect(403);
    await owner.delete(`/api/lists/${id}`).expect(204);
    await owner.get(`/api/lists/${id}`).expect(404);
  });

  it('validates items and refuses unknown media', async () => {
    const owner = await registerAgent(app, 'validator');
    await owner.post('/api/lists').send({ title: 'Bad', isPublic: true, items: [{ mediaKey: 'nope' }] }).expect(422);
    await request(app).post('/api/lists').send({ title: 'Anon', isPublic: true }).expect(401);
  });
});

describe('users', () => {
  it('shows a profile with counts and updates /me with favorites', async () => {
    const [g, m] = await Promise.all([addMedia('GAME', 'Fav Game'), addMedia('MOVIE', 'Fav Movie')]);
    const agent = await registerAgent(app, 'profiled');
    await agent.put(`/api/logs/${g.mediaKey}`).send({ status: 'COMPLETED', rating: 9 });
    await agent.put(`/api/logs/${m.mediaKey}`).send({ status: 'PLANNED' });

    const patched = await agent.patch('/api/users/me').send({ displayName: 'Profiled Person', bio: 'Hi', favorites: { GAME: [g.mediaKey] } }).expect(200);
    expect(patched.body).toMatchObject({ displayName: 'Profiled Person', bio: 'Hi', favorites: { GAME: [{ mediaKey: g.mediaKey }], MOVIE: [], TV: [] } });
    await agent.patch('/api/users/me').send({ favorites: { MOVIE: ['movie-424242'] } }).expect(422);
    await request(app).patch('/api/users/me').send({ bio: 'x' }).expect(401);

    const profile = await request(app).get('/api/users/profiled').expect(200);
    expect(profile.body.counts).toEqual({ GAME: { logged: 1, completed: 1 }, MOVIE: { logged: 1, completed: 0 }, TV: { logged: 0, completed: 0 } });
    await request(app).get('/api/users/ghost').expect(404);
  });

  it('returns chart-ready stats', async () => {
    const [g, m, t] = await Promise.all([
      addMedia('GAME', 'Stat Game'),
      addMedia('MOVIE', 'Stat Movie', { runtimeMinutes: 120 }),
      addMedia('TV', 'Stat Show', { seasons: [{ number: 1, episodeCount: 8 }], seasonCount: 1, episodeCount: 8 }),
    ]);
    const agent = await registerAgent(app, 'stats');
    await agent.put(`/api/logs/${g.mediaKey}`).send({ status: 'COMPLETED', rating: 10, progress: { hoursPlayed: 40 } });
    await agent.put(`/api/logs/${m.mediaKey}`).send({ status: 'COMPLETED', rating: 7, progress: { rewatchCount: 1 } });
    await agent.put(`/api/logs/${t.mediaKey}`).send({ status: 'COMPLETED' });

    const res = await request(app).get('/api/users/stats/stats').expect(200);
    expect(res.body.totals).toEqual({
      GAME: { logged: 1, completed: 1, hoursPlayed: 40 },
      MOVIE: { logged: 1, completed: 1, minutesWatched: 240, rewatches: 1 },
      TV: { logged: 1, completed: 1, episodesWatched: 8 },
    });
    expect(res.body.statusBreakdown).toContainEqual({ type: 'GAME', status: 'COMPLETED', count: 1 });
    expect(res.body.ratingHistogram).toHaveLength(10);
    expect(res.body.ratingHistogram[9]).toEqual({ rating: 10, count: 1 });
    expect(res.body.activityByMonth).toHaveLength(12);
    expect(res.body.activityByMonth[11]).toMatchObject({ GAME: 1, MOVIE: 1, TV: 1 });
  });
});

describe('GET /api/users/:username/compare', () => {
  it('requires login, rejects self-comparison and enforces the 3-shared-ratings minimum', async () => {
    const items = await Promise.all([1, 2, 3, 4].map((i) => addMedia(i % 2 ? 'GAME' : 'MOVIE', `Shared ${i}`)));
    const a = await registerAgent(app, 'taste_a');
    const b = await registerAgent(app, 'taste_b');
    await request(app).get('/api/users/taste_b/compare').expect(401);
    await a.get('/api/users/taste_a/compare').expect(422);
    await a.get('/api/users/nobody/compare').expect(404);

    for (const [i, m] of items.slice(0, 2).entries()) {
      await a.put(`/api/logs/${m.mediaKey}`).send({ status: 'COMPLETED', rating: 9 - i });
      await b.put(`/api/logs/${m.mediaKey}`).send({ status: 'COMPLETED', rating: 9 - i });
    }
    const early = await a.get('/api/users/taste_b/compare').expect(200);
    expect(early.body).toMatchObject({ with: { username: 'taste_b', displayName: 'taste_b' }, compatibility: null, isConclusive: false, sharedRatedCount: 2 });

    await a.put(`/api/logs/${items[2].mediaKey}`).send({ status: 'COMPLETED', rating: 10 });
    await b.put(`/api/logs/${items[2].mediaKey}`).send({ status: 'COMPLETED', rating: 2 });
    const res = await a.get('/api/users/taste_b/compare').expect(200);
    expect(res.body.isConclusive).toBe(true);
    expect(res.body.compatibility).toEqual(expect.any(Number));
    expect(res.body.byType.GAME.shared).toBe(2);
    expect(res.body.sharedFavorites[0]).toMatchObject({ media: { mediaKey: items[0].mediaKey }, ratingA: 9, ratingB: 9, isPinnedByBoth: false });
    expect(res.body.disagreements).toEqual([{ media: expect.objectContaining({ mediaKey: items[2].mediaKey }), ratingA: 10, ratingB: 2 }]);
  });
});
