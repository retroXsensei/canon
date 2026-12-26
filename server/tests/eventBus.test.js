import { describe, it, expect, afterEach, vi } from 'vitest';
import { addClient, closeAll, getClientCount, MAX_CLIENTS, publish, removeClient } from '../services/eventBus.js';

/** Just enough of an Express response for the bus: it only writes and ends. */
const fakeRes = () => ({ chunks: [], ended: false, write(c) { this.chunks.push(c); return true; }, end() { this.ended = true; } });

afterEach(() => {
  closeAll();
  vi.useRealTimers();
});

describe('eventBus', () => {
  it('publishes one SSE frame to every subscriber', () => {
    const [a, b] = [fakeRes(), fakeRes()];
    expect(addClient(a)).toBe(true);
    expect(addClient(b)).toBe(true);
    expect(getClientCount()).toBe(2);
    publish('log:saved', { id: '1', status: 'COMPLETED' });
    const frame = 'event: log:saved\ndata: {"id":"1","status":"COMPLETED"}\n\n';
    expect(a.chunks).toEqual([frame]);
    expect(b.chunks).toEqual([frame]);
  });

  it('stops delivering to a removed client', () => {
    const a = fakeRes();
    addClient(a);
    removeClient(a);
    publish('log:liked', { logId: null, likesCount: 1 });
    expect(a.chunks).toEqual([]);
    expect(getClientCount()).toBe(0);
  });

  it('refuses clients past the cap', () => {
    for (let i = 0; i < MAX_CLIENTS; i++) expect(addClient(fakeRes())).toBe(true);
    expect(addClient(fakeRes())).toBe(false);
    expect(getClientCount()).toBe(MAX_CLIENTS);
  });

  it('sends a comment heartbeat every 25 s while anyone listens', () => {
    vi.useFakeTimers();
    const a = fakeRes();
    addClient(a);
    vi.advanceTimersByTime(25_000);
    expect(a.chunks).toEqual([': ping\n\n']);
    removeClient(a);
    vi.advanceTimersByTime(50_000);
    expect(a.chunks).toHaveLength(1); // timer cleared once idle
  });

  it('closeAll() ends every stream and empties the bus', () => {
    const [a, b] = [fakeRes(), fakeRes()];
    addClient(a);
    addClient(b);
    closeAll();
    expect(a.ended && b.ended).toBe(true);
    expect(getClientCount()).toBe(0);
  });
});
