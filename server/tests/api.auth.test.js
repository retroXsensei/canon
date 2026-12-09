import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { User } from '../models/index.js';
import { connectTestDb, clearDb, disconnectTestDb } from './helpers/setup.js';
import { makeApp } from './helpers/http.js';

beforeAll(connectTestDb);
beforeEach(clearDb);
afterAll(disconnectTestDb);

const app = makeApp();
const alice = { username: 'Alice', email: 'alice@test.io', password: 'password123' };

describe('POST /api/auth/register', () => {
  it('creates the user, hashes the password and logs them in', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/register').send(alice).expect(201);
    expect(res.body.user).toEqual({
      username: 'alice', displayName: 'alice', bio: null, avatarUrl: null, joinedAt: expect.any(String), favorites: { GAME: [], MOVIE: [], TV: [] },
    });
    const stored = await User.findOne({ username: 'alice' }).select('+passwordHash');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(stored.passwordHash).not.toContain('password123');
    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.user.username).toBe('alice');
  });

  it('returns 409 with the conflicting field', async () => {
    await request(app).post('/api/auth/register').send(alice).expect(201);
    const dupUser = await request(app).post('/api/auth/register').send({ ...alice, email: 'other@test.io' }).expect(409);
    expect(dupUser.body.error).toMatchObject({ code: 'CONFLICT', details: { fields: { username: expect.any(String) } } });
    const dupEmail = await request(app).post('/api/auth/register').send({ ...alice, username: 'other' }).expect(409);
    expect(dupEmail.body.error.details.fields.email).toBeDefined();
  });

  it('returns 422 with field errors for invalid input', async () => {
    const res = await request(app).post('/api/auth/register').send({ username: 'x', email: 'bad', password: '1', role: 'admin' }).expect(422);
    expect(Object.keys(res.body.error.details.fields).sort()).toEqual(['email', 'password', 'role', 'username']);
  });
});

describe('POST /api/auth/login + logout + me', () => {
  beforeEach(async () => {
    await request(app).post('/api/auth/register').send(alice).expect(201);
  });

  it('logs in by username or email and rotates the session id', async () => {
    const agent = request.agent(app);
    const first = await agent.get('/api/auth/me');
    const login = await agent.post('/api/auth/login').send({ identifier: 'ALICE@test.io', password: 'password123' }).expect(200);
    expect(login.body.user.username).toBe('alice');
    expect(login.headers['set-cookie'][0]).not.toBe(first.headers['set-cookie']?.[0]);
    await request(app).post('/api/auth/login').send({ identifier: 'alice', password: 'password123' }).expect(200);
  });

  it('gives the same 401 for a wrong password and an unknown user', async () => {
    const wrong = await request(app).post('/api/auth/login').send({ identifier: 'alice', password: 'nope-nope' }).expect(401);
    const unknown = await request(app).post('/api/auth/login').send({ identifier: 'bob', password: 'nope-nope' }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects operator injection in login fields', async () => {
    await request(app).post('/api/auth/login').send({ identifier: { $ne: null }, password: 'x' }).expect(422);
  });

  it('/me exposes session variables; logout destroys the session', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ identifier: 'alice', password: 'password123' }).expect(200);
    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.session).toEqual({ loggedInAt: expect.any(String), recentSearches: [], lastViewed: [] });
    await agent.post('/api/auth/logout').expect(204);
    const after = await agent.get('/api/auth/me').expect(200);
    expect(after.body).toEqual({ user: null, session: { loggedInAt: null, recentSearches: [], lastViewed: [] } });
    await agent.post('/api/auth/logout').expect(204); // idempotent
  });
});
