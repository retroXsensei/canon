import { useEffect, useRef, useState } from 'react';

// Same-origin: Vite proxies /api/events to the API unbuffered (SPEC §7.14).
const STREAM_URL = '/api/events/stream';
const EVENTS = ['connected', 'log:saved', 'log:liked'];
const RETRY_MS = 30_000;

/**
 * Subscribes to Canon's live SSE stream for the component's lifetime.
 * Degrades silently: no throws, no console output; the status just reads 'offline'.
 * @param {{ [event: string]: (data: any) => void }} [handlers] keyed by event name ('connected', 'log:saved', 'log:liked')
 * @returns {'connecting'|'live'|'offline'}
 */
export function useLiveEvents(handlers = {}) {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  const [status, setStatus] = useState(() => (typeof EventSource === 'undefined' ? 'offline' : 'connecting'));

  useEffect(() => {
    if (typeof EventSource === 'undefined') return undefined;
    let source;
    let retry;
    const open = () => {
      source = new EventSource(STREAM_URL);
      for (const name of EVENTS) {
        source.addEventListener(name, (e) => {
          if (name === 'connected') setStatus('live');
          let data;
          try {
            data = JSON.parse(e.data);
          } catch {
            return; // a malformed frame is skipped, never fatal
          }
          latest.current[name]?.(data);
        });
      }
      source.onerror = () => {
        // The browser retries dropped connections itself (CONNECTING); CLOSED means it gave up, so retry later.
        if (source.readyState !== EventSource.CLOSED) return setStatus('connecting');
        setStatus('offline');
        retry = setTimeout(open, RETRY_MS);
      };
    };
    open();
    return () => {
      clearTimeout(retry);
      source.close();
    };
  }, []);

  return status;
}
