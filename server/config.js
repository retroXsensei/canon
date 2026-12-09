/**
 * Validates the environment once at startup (SPEC §9). Throws a readable error instead of starting half-configured.
 * @param {Record<string, string|undefined>} env
 */
export function loadConfig(env = process.env) {
  const errors = [];
  if (!env.MONGO_URI) errors.push('MONGO_URI is required');
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) errors.push('SESSION_SECRET must be at least 32 characters');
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
  };
}
