import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import { createApp } from '../app.js';
import { makeApp } from './helpers/http.js';
import { testConfig } from './helpers/setup.js';

// A tiny stand-in for the C++ STACKBREAKER server: no live backend is needed (SPEC §7.11).
/** @type {{ method: string, url: string, headers: http.IncomingHttpHeaders, body: string }[]} */
let seen = [];
let healthMode = 'ok'; // 'ok' | 'bad' | 'hang'
const stub = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    seen.push({ method: req.method, url: req.url, headers: req.headers, body });
    if (req.url === '/api/health') {
      if (healthMode === 'hang') return; // never answers: the health check must time out
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(healthMode === 'ok' ? '{"ok":true,"service":"stackbreaker"}' : 'not json');
    }
    if (req.url === '/api/hand/play') {
      res.writeHead(400, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Set-Cookie': 'x=1' });
      return res.end('{"ok":false,"code":"BAD_HAND","error":"Pick 1-5 cards."}');
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ ok: true, echo: { method: req.method, url: req.url } }));
  });
});

/** A port with nothing listening on it: bind, read the port, close. */
async function closedPort() {
  const s = http.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const { port } = s.address();
  await new Promise((r) => s.close(r));
  return port;
}

let app;
let downApp;
beforeAll(async () => {
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  app = makeApp({ STACKBREAKER_PORT: String(stub.address().port) });
  downApp = makeApp({ STACKBREAKER_PORT: String(await closedPort()) });
});
afterAll(async () => {
  stub.closeAllConnections();
  await new Promise((r) => stub.close(r));
});
beforeEach(() => {
  seen = [];
  healthMode = 'ok';
});

describe('/stackbreaker-api reverse proxy', () => {
  it('strips the prefix and forwards GET with its query string', async () => {
    const res = await request(app).get('/stackbreaker-api/api/codex/traverse?order=inorder').expect(200);
    expect(res.body).toEqual({ ok: true, echo: { method: 'GET', url: '/api/codex/traverse?order=inorder' } });
    expect(seen).toHaveLength(1);
  });

  it('forwards a POST JSON body byte for byte, without Canon cookies', async () => {
    const body = { playerName: 'Ada', seed: 42 };
    await request(app).post('/stackbreaker-api/api/game/new').set('Cookie', 'canon.sid=secret').send(body).expect(200);
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/api/game/new', body: JSON.stringify(body) });
    expect(seen[0].headers['content-type']).toMatch(/application\/json/);
    expect(seen[0].headers.cookie).toBeUndefined();
  });

  it('accepts a bodyless POST (no Content-Type) instead of Canon’s 415', async () => {
    await request(app).post('/stackbreaker-api/api/hand/hold/pop').expect(200);
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/api/hand/hold/pop', body: '' });
  });

  it('passes upstream error statuses through, minus CORS and cookie headers', async () => {
    const res = await request(app).post('/stackbreaker-api/api/hand/play').send({ indices: [] }).expect(400);
    expect(res.body).toEqual({ ok: false, code: 'BAD_HAND', error: 'Pick 1-5 cards.' });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('answers 502 JSON when the C++ server is down', async () => {
    const res = await request(downApp).get('/stackbreaker-api/api/game/state').expect(502);
    expect(res.body).toEqual({ error: { code: 'UPSTREAM_UNAVAILABLE', message: expect.stringMatching(/STACKBREAKER/) } });
  });

  it('only ever reaches /api/* on the pinned 127.0.0.1 upstream (no SSRF)', async () => {
    for (const path of ['/http://169.254.169.254/latest', '//evil.example/api/x', '/..%2F..%2Fapi%2Fhealth', '/admin', '/api/../admin', '/']) {
      const res = await request(app).get(`/stackbreaker-api${path}`).expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
    // A spoofed Host header cannot redirect the proxy either: the stub still receives it.
    await request(app).get('/stackbreaker-api/api/game/state').set('Host', 'evil.example').expect(200);
    expect(seen.map((r) => r.url)).toEqual(['/api/game/state']);
    expect(seen[0].headers.host).toBe(`127.0.0.1:${stub.address().port}`);
  });

  it('rejects other methods and oversized bodies before calling upstream', async () => {
    expect((await request(app).delete('/stackbreaker-api/api/game/state').expect(405)).body.error.code).toBe('METHOD_NOT_ALLOWED');
    const big = { pad: 'x'.repeat(200 * 1024) };
    expect((await request(app).post('/stackbreaker-api/api/game/new').send(big).expect(413)).body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(seen).toEqual([]);
  });
});

describe('GET /api/arcade/stackbreaker/health', () => {
  it('is ok when the backend answers { ok: true }', async () => {
    expect((await request(app).get('/api/arcade/stackbreaker/health').expect(200)).body).toEqual({ ok: true });
  });

  it('is not ok when the backend is down or answers garbage', async () => {
    expect((await request(downApp).get('/api/arcade/stackbreaker/health').expect(200)).body).toEqual({ ok: false });
    healthMode = 'bad';
    expect((await request(app).get('/api/arcade/stackbreaker/health').expect(200)).body).toEqual({ ok: false });
  });

  it('gives up after about a second when the backend hangs', async () => {
    healthMode = 'hang';
    const started = Date.now();
    expect((await request(app).get('/api/arcade/stackbreaker/health').expect(200)).body).toEqual({ ok: false });
    expect(Date.now() - started).toBeLessThan(2500);
  });
});

describe('auto-start (SPEC §7.11)', () => {
  /** A fake backend manager: counts calls, and on ensureRunning() optionally brings up a server on `port`. */
  function fakeManager(port, startsOk = true) {
    const calls = { ensure: 0 };
    let server = null;
    return {
      calls,
      close: () => server?.close(),
      ensureRunning: async () => {
        calls.ensure++;
        if (!startsOk) return false;
        server ??= http.createServer((req, res) => {
          let body = '';
          req.on('data', (c) => (body += c));
          req.on('end', () => res.setHeader('Content-Type', 'application/json').end(JSON.stringify({ ok: true, url: req.url, body })));
        });
        if (!server.listening) await new Promise((r) => server.listen(port, '127.0.0.1', r));
        return true;
      },
    };
  }

  it('keeps the bare health check side-effect free', async () => {
    const port = await closedPort();
    const manager = fakeManager(port);
    const res = await request(createApp(testConfig({ STACKBREAKER_PORT: String(port) }), { stackbreaker: manager })).get('/api/arcade/stackbreaker/health').expect(200);
    expect(res.body).toEqual({ ok: false });
    expect(manager.calls.ensure).toBe(0);
  });

  it('starts the backend for health?ensure=1', async () => {
    const port = await closedPort();
    const manager = fakeManager(port);
    const res = await request(createApp(testConfig({ STACKBREAKER_PORT: String(port) }), { stackbreaker: manager })).get('/api/arcade/stackbreaker/health?ensure=1').expect(200);
    expect(res.body).toEqual({ ok: true });
    expect(manager.calls.ensure).toBe(1);
    manager.close();
  });

  it('reports ok: false when the start fails', async () => {
    const manager = fakeManager(await closedPort(), false);
    const res = await request(createApp(testConfig(), { stackbreaker: manager })).get('/api/arcade/stackbreaker/health?ensure=1').expect(200);
    expect(res.body).toEqual({ ok: false });
  });

  it('treats ensure=1 as a plain check when auto-start is off (no manager, as in tests or STACKBREAKER_AUTOSTART=0)', async () => {
    expect((await request(downApp).get('/api/arcade/stackbreaker/health?ensure=1').expect(200)).body).toEqual({ ok: false });
  });

  it('starts a missing upstream on a proxied request and replays it once', async () => {
    const port = await closedPort();
    const manager = fakeManager(port);
    const proxied = createApp(testConfig({ STACKBREAKER_PORT: String(port) }), { stackbreaker: manager });
    const res = await request(proxied).post('/stackbreaker-api/api/game/new').send({ playerName: 'Ada' }).expect(200);
    expect(res.body).toEqual({ ok: true, url: '/api/game/new', body: JSON.stringify({ playerName: 'Ada' }) });
    expect(manager.calls.ensure).toBe(1);
    manager.close();
  });

  it('still answers 502 when the start fails, without retrying in a loop', async () => {
    const manager = fakeManager(await closedPort(), false);
    const proxied = createApp(testConfig({ STACKBREAKER_PORT: String(await closedPort()) }), { stackbreaker: manager });
    const res = await request(proxied).get('/stackbreaker-api/api/game/state').expect(502);
    expect(res.body.error.code).toBe('UPSTREAM_UNAVAILABLE');
    expect(manager.calls.ensure).toBe(1);
  });
});
