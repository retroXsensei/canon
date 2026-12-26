import http from 'node:http';
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { connectTestDb, disconnectTestDb, addMedia } from './helpers/setup.js';
import { makeApp, registerAgent } from './helpers/http.js';
import { addClient, closeAll, getClientCount, MAX_CLIENTS } from '../services/eventBus.js';

const app = makeApp();
let server;
let port;
const streams = [];

beforeAll(async () => {
  await connectTestDb();
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
afterEach(() => {
  streams.splice(0).forEach((s) => s.close());
  closeAll();
});
afterAll(async () => {
  closeAll();
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await disconnectTestDb();
});

/** Opens a real SSE connection and parses frames as they arrive. */
function openStream() {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/events/stream' }, (res) => {
      const events = [];
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let end;
        while ((end = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, end);
          buf = buf.slice(end + 2);
          const event = /^event: (.+)$/m.exec(block)?.[1];
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (event) events.push({ event, data: JSON.parse(data) });
        }
      });
      const stream = { res, events, close: () => req.destroy() };
      streams.push(stream);
      resolve(stream);
    });
    req.on('error', reject);
  });
}
const waitForEvent = (stream, name) =>
  vi.waitFor(() => {
    const found = stream.events.find((e) => e.event === name);
    if (!found) throw new Error(`no ${name} yet`);
    return found;
  });

describe('GET /api/events/stream', () => {
  it('streams text/event-stream with anti-buffering headers and a connected greeting', async () => {
    const stream = await openStream();
    expect(stream.res.statusCode).toBe(200);
    expect(stream.res.headers['content-type']).toMatch(/^text\/event-stream/);
    expect(stream.res.headers['cache-control']).toBe('no-cache, no-transform');
    expect(stream.res.headers['x-accel-buffering']).toBe('no');
    expect(stream.res.headers['cross-origin-embedder-policy']).toBe('credentialless');
    expect((await waitForEvent(stream, 'connected')).data).toEqual({ clients: 1 });
    expect(getClientCount()).toBe(1);
  });

  it('frees its slot when the client disconnects', async () => {
    const stream = await openStream();
    await waitForEvent(stream, 'connected');
    stream.close();
    await vi.waitFor(() => expect(getClientCount()).toBe(0));
  });

  it('delivers a sanitized log:saved event when a log is saved', async () => {
    const game = await addMedia('GAME', 'Live Hades', { platforms: ['PC'] });
    const agent = await registerAgent(app, 'livelogger');
    const stream = await openStream();
    await waitForEvent(stream, 'connected');
    const { body: log } = await agent.put(`/api/logs/${game.mediaKey}`).send({ status: 'COMPLETED', rating: 9, notes: 'private thoughts' }).expect(201);

    const { data } = await waitForEvent(stream, 'log:saved');
    expect(data).toEqual({
      id: log.id, username: 'livelogger', displayName: expect.any(String), mediaSlug: game.mediaKey, mediaTitle: 'Live Hades',
      medium: 'GAME', posterUrl: null, status: 'COMPLETED', rating: 9, updatedAt: log.updatedAt,
    });
    expect(JSON.stringify(data)).not.toMatch(/@test\.io|password|private thoughts|canon\.sid/);
  });

  it('publishes log:liked only when the like set changes', async () => {
    const movie = await addMedia('MOVIE', 'Liked Film');
    const author = await registerAgent(app, 'likeauthor');
    const fan = await registerAgent(app, 'likefan');
    const { body: log } = await author.put(`/api/logs/${movie.mediaKey}`).send({ status: 'COMPLETED', rating: 8 }).expect(201);
    const { body: review } = await author.post(`/api/media/${movie.mediaKey}/reviews`).send({ body: 'Worth a like' }).expect(201);
    const stream = await openStream();
    await waitForEvent(stream, 'connected');

    await fan.put(`/api/reviews/${review.id}/like`).expect(204);
    await fan.put(`/api/reviews/${review.id}/like`).expect(204); // idempotent repeat: no second event
    await fan.delete(`/api/reviews/${review.id}/like`).expect(204);
    await vi.waitFor(() => expect(stream.events.filter((e) => e.event === 'log:liked')).toHaveLength(2));
    expect(stream.events.filter((e) => e.event === 'log:liked').map((e) => e.data)).toEqual([
      { logId: log.id, reviewId: review.id, likesCount: 1 },
      { logId: log.id, reviewId: review.id, likesCount: 0 },
    ]);
  });

  it('answers 503 STREAM_LIMIT once the client cap is reached', async () => {
    for (let i = 0; i < MAX_CLIENTS; i++) addClient({ write: () => true, end: () => {} });
    const res = await request(app).get('/api/events/stream').expect(503);
    expect(res.body.error.code).toBe('STREAM_LIMIT');
  });
});

describe('GET /api/events/recent', () => {
  it('returns the newest logs, newest first, in the public log:saved shape', async () => {
    const show = await addMedia('TV', 'Recent Show');
    const film = await addMedia('MOVIE', 'Recent Film');
    const agent = await registerAgent(app, 'recentlogger');
    await agent.put(`/api/logs/${show.mediaKey}`).send({ status: 'IN_PROGRESS', notes: 'secret note' }).expect(201);
    const { body: newest } = await agent.put(`/api/logs/${film.mediaKey}`).send({ status: 'COMPLETED', rating: 7 }).expect(201);

    const res = await request(app).get('/api/events/recent?limit=2').expect(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0]).toEqual({
      id: newest.id, username: 'recentlogger', displayName: expect.any(String), mediaSlug: film.mediaKey, mediaTitle: 'Recent Film',
      medium: 'MOVIE', posterUrl: null, status: 'COMPLETED', rating: 7, updatedAt: newest.updatedAt,
    });
    expect(res.body.data[1].mediaSlug).toBe(show.mediaKey);
    expect(JSON.stringify(res.body)).not.toMatch(/@test\.io|password|secret note|userId|mediaId/);
  });

  it('rejects a bad limit with 400', async () => {
    const res = await request(app).get('/api/events/recent?limit=99').expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });
});
