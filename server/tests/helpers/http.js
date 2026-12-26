import request from 'supertest';
import { createApp } from '../../app.js';
import { testConfig } from './setup.js';

export function makeApp(env, limits = { auth: 1000, search: 1000, ai: 1000, api: 100000 }) {
  return createApp(testConfig(env), { limits });
}

export async function registerAgent(app, username) {
  const agent = request.agent(app);
  await agent.post('/api/auth/register').send({ username, email: `${username}@test.io`, password: 'password123' }).expect(201);
  return agent;
}
