import { sfx } from '../utils/soundEngine.js';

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
    sfx('error');
    throw new ApiError(0, { code: 'NETWORK', message: 'Canon’s server is unreachable. Is the API running on port 5000?' });
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error);
  return data;
}

/**
 * POSTs and reads the answer as server-sent events (EventSource can only GET). Rejects like api() if the request itself fails.
 * @param {string} path
 * @param {{ body: any, signal: AbortSignal, onEvent: (event: string, data: any) => void }} options
 */
export async function streamApi(path, { body, signal, onEvent }) {
  const offline = () => new ApiError(0, { code: 'NETWORK', message: 'The connection to Canon’s server dropped. Is the API running on port 5000?' });
  let res;
  try {
    res = await fetch(BASE + path, { method: 'POST', signal, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw offline();
  }
  if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => null))?.error);
  const reader = res.body.pipeThrough(new window.TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read().catch((err) => {
      throw err.name === 'AbortError' ? err : offline();
    });
    if (done) return;
    buffer += value;
    let end;
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const [event, data] = buffer.slice(0, end).split('\n');
      buffer = buffer.slice(end + 2);
      onEvent(event.slice('event: '.length), JSON.parse(data.slice('data: '.length)));
    }
  }
}

/** Downloads an authenticated file attachment (e.g. JSON or CSV log export). */
export async function downloadFile(path, filename) {
  let res;
  try {
    res = await fetch(BASE + path, { credentials: 'include' });
  } catch {
    throw new ApiError(0, { code: 'NETWORK', message: 'Canon’s server is unreachable. Is the API running on port 5000?' });
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return blob;
}
