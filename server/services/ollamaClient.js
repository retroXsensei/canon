// The only place Canon talks to the local Ollama daemon (SPEC §7.13). Built on Node's fetch, no SDK.
// SSRF pinning: the URL must point at this machine, and only its origin is ever used.

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const HEALTH_TIMEOUT_MS = 1500;
// Warm-up and chat must ask for the same context size, or Ollama reloads the model (~8 s) between them.
const NUM_CTX = 4096;

/**
 * Validates an Ollama base URL and returns its origin. Throws on anything that is not http(s) on loopback.
 * @param {string} raw
 */
export function localOllamaOrigin(raw) {
  let url;
  try {
    url = new URL(String(raw));
  } catch {
    throw new Error('OLLAMA_URL must be a valid URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('OLLAMA_URL must use http or https');
  if (url.username || url.password) throw new Error('OLLAMA_URL must not contain credentials');
  if (!LOCAL_HOSTS.has(url.hostname.toLowerCase())) throw new Error('OLLAMA_URL must point at 127.0.0.1, localhost or [::1]');
  return url.origin;
}

/** @typedef {{ url: string|null, model: string, timeoutMs: number }} OllamaConfig  url null = disabled */

async function post(origin, path, body, timeoutMs, signal) {
  const res = await fetch(`${origin}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([AbortSignal.timeout(timeoutMs), signal]) : AbortSignal.timeout(timeoutMs),
    redirect: 'error',
  });
  const text = await res.text();
  return { status: res.status, text };
}

/**
 * Fast probe of /api/tags. Never throws.
 * @param {OllamaConfig} cfg
 * @returns {Promise<{ available: boolean, model: string|null, models: string[] }>}
 */
export async function checkOllamaHealth(cfg) {
  const down = { available: false, model: cfg?.url ? cfg.model : null, models: [] };
  if (!cfg?.url) return down;
  try {
    const origin = localOllamaOrigin(cfg.url);
    const res = await fetch(`${origin}/api/tags`, { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS), redirect: 'error' });
    if (!res.ok) return down;
    const data = await res.json();
    const models = Array.isArray(data?.models) ? data.models.map((m) => m?.name).filter((n) => typeof n === 'string') : [];
    const installed = models.some((n) => n === cfg.model || n === `${cfg.model}:latest`);
    return { available: installed, model: cfg.model, models };
  } catch {
    return down;
  }
}

/**
 * One non-streaming chat turn constrained to a JSON Schema. Returns the parsed object; throws on
 * timeout, HTTP error or invalid JSON (the caller falls back).
 * @param {OllamaConfig} cfg
 * @param {{ system: string, prompt: string, schema: object, timeoutMs?: number, signal?: AbortSignal }} req  signal: the caller gave up
 */
export async function chatStructured(cfg, { system, prompt, schema, timeoutMs, signal }) {
  if (!cfg?.url) throw new Error('Ollama is disabled');
  const origin = localOllamaOrigin(cfg.url);
  const ms = timeoutMs ?? cfg.timeoutMs ?? 25000;
  const body = {
    model: cfg.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: prompt },
    ],
    stream: false,
    think: false,
    format: schema,
    keep_alive: '10m',
    options: { temperature: 0.3, num_ctx: NUM_CTX },
  };
  let res = await post(origin, '/api/chat', body, ms, signal);
  // Older Ollama builds and non-thinking models reject the `think` flag: retry once without it.
  if (res.status === 400 && /think/i.test(res.text)) {
    delete body.think;
    res = await post(origin, '/api/chat', body, ms, signal);
  }
  if (res.status !== 200) throw new Error(`Ollama answered ${res.status}`);
  const content = JSON.parse(res.text)?.message?.content;
  if (typeof content !== 'string') throw new Error('Ollama reply had no message content');
  return JSON.parse(content);
}

/**
 * Loads the model into memory ahead of the first question (a cold 8B load can outlast OLLAMA_TIMEOUT_MS).
 * Fire-and-forget: resolves false on any failure, never throws.
 * @param {OllamaConfig} cfg
 */
export function warmOllama(cfg, keepAlive = '10m') {
  if (!cfg?.url) return Promise.resolve(false);
  return Promise.resolve().then(() => post(localOllamaOrigin(cfg.url), '/api/generate', { model: cfg.model, keep_alive: keepAlive, options: { num_ctx: NUM_CTX } }, 60000)).then(
    (r) => r.status === 200,
    () => false,
  );
}
