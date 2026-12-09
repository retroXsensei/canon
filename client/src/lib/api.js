// The one place the client talks to the Canon API. Session auth rides on the httpOnly cookie.
const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api';

/** Mirrors the SPEC §7.1 error shape: { error: { code, message, details? } }. */
export class ApiError extends Error {
  /** @param {number} status @param {{ code?: string, message?: string, details?: any }} [error] */
  constructor(status, error = {}) {
    super(error.message ?? 'Something went wrong');
    this.status = status;
    this.code = error.code ?? 'INTERNAL';
    this.details = error.details ?? null;
    /** @type {Record<string, string>} field errors from a 422/409 */
    this.fields = error.details?.fields ?? {};
  }
}

/**
 * @param {string} path e.g. '/media/game-3328'
 * @param {{ method?: string, body?: any, signal?: AbortSignal }} [options]
 */
export async function api(path, { method = 'GET', body, signal } = {}) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      signal,
      credentials: 'include',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, { code: 'NETWORK', message: 'Canon’s server is unreachable. Is the API running on port 5000?' });
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error);
  return data;
}
