import http from 'node:http';
import express from 'express';
import { ApiError, notFound } from '../lib/errors.js';

// SPEC §7.11: Canon fronts the STACKBREAKER C++ server so its game page stays same-origin.
// The host is a constant, never taken from the request, so the proxy cannot be aimed elsewhere (no SSRF).
const HOST = '127.0.0.1';
const UPSTREAM_PATH = /^\/api\/[a-z0-9/-]*(\?[\w=&%.-]*)?$/i; // no dots, no //, no encoded slashes
const pick = (headers, keys) => Object.fromEntries(keys.filter((k) => headers[k] !== undefined).map((k) => [k, headers[k]]));
const offline = () => new ApiError(502, 'UPSTREAM_UNAVAILABLE', 'The STACKBREAKER backend is offline and Canon could not start it. Run npm run sync:stackbreaker and check the API log.');

/**
 * `/stackbreaker-api/*` → `http://127.0.0.1:<port>/*`. Mount it before session, JSON parsing and requireJson:
 * the game's own bodyless POSTs must pass, and Canon cookies never reach the C++ server.
 * @param {number} port
 * @param {{ timeoutMs?: number, ensureRunning?: (() => Promise<boolean>) | null }} [options] ensureRunning: auto-start hook (SPEC §7.11)
 */
export function stackbreakerProxy(port, { timeoutMs = 10_000, ensureRunning = null } = {}) {
  const router = express.Router();
  router.use((req, _res, next) => {
    if (req.method !== 'GET' && req.method !== 'POST') return next(new ApiError(405, 'METHOD_NOT_ALLOWED', 'Only GET and POST are proxied'));
    if (!UPSTREAM_PATH.test(req.url)) return next(notFound('STACKBREAKER route'));
    next();
  });
  router.use(express.raw({ type: () => true, limit: '100kb' }));
  router.use((req, res, next) => {
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const headers = { ...pick(req.headers, ['content-type', 'accept']), 'content-length': body.length };
    const forward = (mayStart) => {
      const upstream = http.request({ host: HOST, port, method: req.method, path: req.url, headers, timeout: timeoutMs }, (up) => {
        res.status(up.statusCode ?? 502).set(pick(up.headers, ['content-type', 'content-length', 'cache-control']));
        up.pipe(res);
      });
      upstream.on('timeout', () => upstream.destroy(new Error('STACKBREAKER timeout')));
      upstream.on('error', (err) => {
        if (res.headersSent) return res.destroy();
        // Nothing listening yet: start the backend (one shared attempt) and replay the buffered request once.
        if (mayStart && ensureRunning && err.code === 'ECONNREFUSED') {
          return ensureRunning().then((ok) => (ok ? forward(false) : next(offline())), () => next(offline()));
        }
        next(offline());
      });
      upstream.end(body);
    };
    forward(true);
  });
  return router;
}

/**
 * True when the C++ server answers `GET /api/health` with `{ ok: true }` within `timeoutMs`. Never throws.
 * @param {number} port
 * @param {number} [timeoutMs]
 * @returns {Promise<boolean>}
 */
export function pingStackbreaker(port, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const req = http.get({ host: HOST, port, path: '/api/health', timeout: timeoutMs }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        text += chunk;
        if (text.length > 4096) req.destroy();
      });
      res.on('end', () => {
        try {
          resolve(res.statusCode === 200 && JSON.parse(text).ok === true);
        } catch {
          resolve(false); // non-JSON health body: treat as offline
        }
      });
      res.on('error', () => resolve(false));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}
