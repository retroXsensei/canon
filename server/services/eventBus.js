// In-memory pub/sub for Server-Sent Events (SPEC §7.14). One process, no persistence: a missed event is simply missed.

export const MAX_CLIENTS = 50;
const HEARTBEAT_MS = 25_000;

/** @type {Set<import('express').Response>} */
const clients = new Set();
/** @type {NodeJS.Timeout|null} */
let heartbeat = null;

const frame = (event, payload) => `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;

function stopHeartbeatIfIdle() {
  if (clients.size === 0 && heartbeat) {
    clearInterval(heartbeat);
    heartbeat = null;
  }
}

/**
 * Registers an open SSE response. Returns false when the cap is reached (the caller answers 503).
 * @param {import('express').Response} res headers already sent
 */
export function addClient(res) {
  if (clients.size >= MAX_CLIENTS) return false;
  clients.add(res);
  if (!heartbeat) {
    // A comment frame keeps proxies from timing the stream out; unref() so it never holds the process open.
    heartbeat = setInterval(() => clients.forEach((c) => c.write(': ping\n\n')), HEARTBEAT_MS).unref();
  }
  return true;
}

/** @param {import('express').Response} res */
export function removeClient(res) {
  clients.delete(res);
  stopHeartbeatIfIdle();
}

/** Sends one named event to every open stream. The payload must already be public (built from an allowlist). */
export function publish(event, payload) {
  const data = frame(event, payload);
  clients.forEach((c) => c.write(data));
}

/** Sends to one stream only (the `connected` greeting). */
export const sendTo = (res, event, payload) => res.write(frame(event, payload));

/** Ends every stream: server shutdown and test teardown, so no HTTP handle stays open. */
export function closeAll() {
  clients.forEach((c) => c.end());
  clients.clear();
  stopHeartbeatIfIdle();
}

export const getClientCount = () => clients.size;
