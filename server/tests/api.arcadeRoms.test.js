import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../app.js';
import { testConfig } from './helpers/setup.js';

// Real files in a throwaway folder stand in for server/arcade-roms/ (SPEC §7.12).
let dir;
let emptyDir;
let app;
let emptyApp;
const limits = { auth: 1000, search: 1000, api: 100000 };
const MSLUG = Buffer.from('PK\u0003\u0004 fake mslug romset bytes');

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canon-roms-'));
  emptyDir = await fs.mkdtemp(path.join(os.tmpdir(), 'canon-roms-empty-'));
  await fs.writeFile(path.join(dir, 'mslug.zip'), MSLUG);
  await fs.writeFile(path.join(dir, 'neogeo.zip'), 'bios');
  await fs.writeFile(path.join(dir, 'ssf2t.zip'), 'ssf2t');
  await fs.writeFile(path.join(dir, 'tekken5dr.iso'), 'iso-image');
  await fs.writeFile(path.join(dir, 'tekken5dr.cso'), 'CISO-compressed');
  await fs.writeFile(path.join(dir, 'secret.txt'), 'must never be served');
  app = createApp(testConfig(), { limits, romDir: dir });
  emptyApp = createApp(testConfig(), { limits, romDir: emptyDir });
});
afterAll(async () => {
  await fs.rm(dir, { recursive: true, force: true });
  await fs.rm(emptyDir, { recursive: true, force: true });
});

describe('GET /api/arcade/roms/status', () => {
  it('reports the preferred variant per slot, fallbacks and the BIOS', async () => {
    const res = await request(app).get('/api/arcade/roms/status').expect(200);
    expect(res.body).toEqual({
      slots: {
        doom: null,
        'metal-slug': { variant: 'mslug', file: 'mslug.zip', size: MSLUG.length },
        'sf3-3rd-strike': { variant: 'ssf2t', file: 'ssf2t.zip', size: 5 },
        'tekken-5-dr': { variant: 'cso', file: 'tekken5dr.cso', size: 15 },
      },
      bios: { neogeo: true },
    });
  });

  it('is still 200 with nothing on disk, so the player never logs a 404', async () => {
    const res = await request(emptyApp).get('/api/arcade/roms/status').expect(200);
    expect(Object.values(res.body.slots)).toEqual([null, null, null, null]);
    expect(res.body.bios).toEqual({ neogeo: false });
  });

  it('falls back to the .iso and then the Tekken 3 disc', async () => {
    await fs.rm(path.join(dir, 'tekken5dr.cso'));
    let res = await request(app).get('/api/arcade/roms/status').expect(200);
    expect(res.body.slots['tekken-5-dr']).toMatchObject({ variant: 'iso', file: 'tekken5dr.iso' });
    await fs.rename(path.join(dir, 'tekken5dr.iso'), path.join(dir, 'tekken3.chd'));
    res = await request(app).get('/api/arcade/roms/status').expect(200);
    expect(res.body.slots['tekken-5-dr']).toMatchObject({ variant: 'tekken3-chd', file: 'tekken3.chd' });
  });
});

describe('GET /api/arcade/rom/:slug and /api/arcade/bios/:name', () => {
  it('streams the slot file as octet-stream with its length', async () => {
    const res = await request(app).get('/api/arcade/rom/metal-slug').buffer(true).parse((r, cb) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/octet-stream');
    expect(res.headers['content-length']).toBe(String(MSLUG.length));
    expect(res.headers['accept-ranges']).toBe('bytes');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
    expect(res.body.equals(MSLUG)).toBe(true);
  });

  it('answers HEAD and byte ranges', async () => {
    const head = await request(app).head('/api/arcade/rom/metal-slug').expect(200);
    expect(head.headers['content-length']).toBe(String(MSLUG.length));
    const part = await request(app).get('/api/arcade/rom/metal-slug').set('Range', 'bytes=0-3').expect(206);
    expect(part.headers['content-range']).toBe(`bytes 0-3/${MSLUG.length}`);
    expect(part.headers['content-length']).toBe('4');
  });

  it('streams the Neo Geo BIOS', async () => {
    const res = await request(app).get('/api/arcade/bios/neogeo').expect(200);
    expect(res.headers['content-type']).toBe('application/octet-stream');
    expect(res.headers['content-length']).toBe('4');
  });

  it('returns 404 JSON for a known slot with no file on disk', async () => {
    const res = await request(emptyApp).get('/api/arcade/rom/metal-slug').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    const bios = await request(emptyApp).get('/api/arcade/bios/neogeo').expect(404);
    expect(bios.body.error.code).toBe('NOT_FOUND');
  });

  it.each([
    '/api/arcade/rom/hexgl',
    '/api/arcade/rom/secret.txt',
    '/api/arcade/rom/..%2Fsecret.txt',
    '/api/arcade/rom/..%2F..%2Fpackage.json',
    '/api/arcade/rom/%2E%2E%2Fsecret.txt',
    '/api/arcade/rom/constructor',
    '/api/arcade/bios/secret.txt',
    '/api/arcade/bios/..%2Fsecret.txt',
    '/api/arcade/bios/mslug',
    '/api/arcade/bios/toString',
  ])('refuses %s: allowlist only, no path traversal', async (url) => {
    const res = await request(app).get(url);
    expect([400, 404]).toContain(res.status);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(JSON.stringify(res.body)).not.toContain('must never be served');
  });
});

describe('cross-origin isolation headers', () => {
  it('sends COOP same-origin, COEP credentialless and CORP same-origin', async () => {
    for (const url of ['/api/health', '/api/arcade/roms/status']) {
      const res = await request(app).get(url).expect(200);
      expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
      expect(res.headers['cross-origin-embedder-policy']).toBe('credentialless');
      expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
    }
  });
});
