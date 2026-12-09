import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { connectTestDb, clearDb, disconnectTestDb } from './helpers/setup.js';
import { makeApp } from './helpers/http.js';

beforeAll(connectTestDb);
beforeEach(clearDb);
afterAll(disconnectTestDb);

describe('app core', () => {
  const app = makeApp();

  it('GET /api/health reports db and offline mode', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.body).toEqual({ status: 'ok', db: 'up', offlineMode: false });
  });

  it('sets security headers (helmet) and hides the framework', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain('https://image.tmdb.org');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('allows CORS with credentials only for CLIENT_URL', async () => {
    const ok = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const evil = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns the standard error shape for unknown routes', async () => {
    const res = await request(app).get('/api/nope').expect(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  it('rejects non-JSON bodies on mutations (CSRF guard) with 415', async () => {
    const res = await request(app).post('/api/auth/login').type('form').send('identifier=a&password=b').expect(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('rejects malformed JSON with 400 and oversized bodies with 413', async () => {
    const bad = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"identifier":').expect(400);
    expect(bad.body.error.code).toBe('BAD_REQUEST');
    const big = await request(app).post('/api/auth/login').send({ identifier: 'x'.repeat(200 * 1024), password: 'y' }).expect(413);
    expect(big.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('rate-limits auth endpoints with 429', async () => {
    const limited = makeApp({}, { auth: 2, search: 100, api: 1000 });
    for (let i = 0; i < 2; i++) await request(limited).post('/api/auth/login').send({ identifier: 'a', password: 'b' }).expect(401);
    const res = await request(limited).post('/api/auth/login').send({ identifier: 'a', password: 'b' }).expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('issues an HttpOnly, SameSite=Lax session cookie that is not Secure on localhost', async () => {
    const res = await request(app).post('/api/auth/register').send({ username: 'cookie', email: 'c@x.io', password: 'password123' }).expect(201);
    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/^canon\.sid=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).not.toMatch(/Secure/);
  });

  it('marks the cookie Secure in production (so it is never sent over plain http)', async () => {
    const prod = makeApp({ NODE_ENV: 'production' });
    const res = await request(prod).post('/api/auth/register').send({ username: 'prod', email: 'p@x.io', password: 'password123' }).expect(201);
    expect(res.headers['set-cookie']).toBeUndefined(); // express-session refuses Secure cookies over http
  });
});
