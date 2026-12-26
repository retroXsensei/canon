import { localOllamaOrigin } from './services/ollamaClient.js';

/**
 * Validates the environment once at startup (SPEC §9). Throws a readable error instead of starting half-configured.
 * @param {Record<string, string|undefined>} env
 */
export function loadConfig(env = process.env) {
  const errors = [];
  if (!env.MONGO_URI) errors.push('MONGO_URI is required');
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) errors.push('SESSION_SECRET must be at least 32 characters');
  // Canon's synced STACKBREAKER build listens here (the unsynced ../dsa-project binary is fixed to 8080).
  const stackbreakerPort = env.STACKBREAKER_PORT ? Number(env.STACKBREAKER_PORT) : 8080;
  if (!Number.isInteger(stackbreakerPort) || stackbreakerPort < 1 || stackbreakerPort > 65535) errors.push('STACKBREAKER_PORT must be a port number (1-65535)');
  // Local AI (SPEC §7.13): off in tests unless a test points it at its own stub; pinned to loopback (no SSRF).
  const ollamaRaw = env.OLLAMA_URL || (env.NODE_ENV === 'test' ? null : 'http://127.0.0.1:11434');
  let ollamaUrl = null;
  if (ollamaRaw) {
    try {
      ollamaUrl = localOllamaOrigin(ollamaRaw);
    } catch (err) {
      errors.push(err.message);
    }
  }
  const ollamaTimeoutMs = env.OLLAMA_TIMEOUT_MS ? Number(env.OLLAMA_TIMEOUT_MS) : 25000;
  if (!Number.isInteger(ollamaTimeoutMs) || ollamaTimeoutMs < 100 || ollamaTimeoutMs > 120000) errors.push('OLLAMA_TIMEOUT_MS must be 100-120000');
  const ollamaProfile = env.OLLAMA_PROFILE || (env.NODE_ENV === 'test' ? 'full' : 'auto');
  if (!['auto', 'full', 'eco'].includes(ollamaProfile)) errors.push('OLLAMA_PROFILE must be auto, full or eco');
  if (errors.length) throw new Error(`Invalid environment:\n- ${errors.join('\n- ')}`);

  const tmdbApiKey = env.TMDB_API_KEY || null;
  const rawgApiKey = env.RAWG_API_KEY || null;
  return {
    port: Number(env.PORT) || 5000,
    isProduction: env.NODE_ENV === 'production',
    clientUrl: env.CLIENT_URL || 'http://localhost:5173',
    mongoUri: env.MONGO_URI,
    sessionSecret: env.SESSION_SECRET,
    tmdbApiKey,
    rawgApiKey,
    offlineMode: env.OFFLINE_MODE === 'true' || !tmdbApiKey || !rawgApiKey,
    stackbreakerPort,
    ollama: { url: ollamaUrl, model: env.OLLAMA_MODEL || 'qwen3:8b', timeoutMs: ollamaTimeoutMs, ecoModel: env.OLLAMA_ECO_MODEL || 'qwen3:1.7b', profile: ollamaProfile },
    // Background sync + backend auto-start (SPEC §7.11). Never in tests: they must not spawn the real C++ server.
    stackbreakerAutostart: env.NODE_ENV !== 'test' && env.STACKBREAKER_AUTOSTART !== '0',
  };
}
