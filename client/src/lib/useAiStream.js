import { useCallback, useEffect, useState } from 'react';
import { sfx } from '../utils/soundEngine.js';
import { ApiError, streamApi } from './api.js';

const FLUSH_MS = 40; // a small model writes ~100 tokens a second: paint them in batches, not one render each
const EMPTY = { meta: null, trace: [], thoughtMs: 0, picks: [], facts: null, answer: null, notice: null, error: null, done: false };

/** Folds one server event into the view state. `trace` keeps reasoning text and lookups in the order they happened. */
function fold(s, event, data, elapsed) {
  if (event === 'thinking') {
    const last = s.trace.at(-1);
    const trace = last?.kind === 'text' ? [...s.trace.slice(0, -1), { kind: 'text', text: last.text + data.text }] : [...s.trace, { kind: 'text', text: data.text }];
    return { ...s, trace, thoughtMs: elapsed };
  }
  if (event === 'meta') return { ...s, meta: data };
  if (event === 'step') return { ...s, trace: [...s.trace, { kind: 'step', ...data }] };
  if (event === 'pick') return { ...s, picks: [...s.picks, data] };
  if (event === 'facts') return { ...s, facts: data.titles };
  if (event === 'notice') return { ...s, notice: data.message };
  if (event === 'result' || event === 'verdict') return { ...s, answer: data, picks: data.results ?? [], done: true };
  if (event === 'error') return { ...s, error: new ApiError(500, data), done: true };
  return s;
}

/**
 * Runs a streamed AI request whenever `request` changes (null = idle) and cancels the previous one, which also stops the
 * local model. Keyed like useApi, so a new request never shows the previous answer.
 * @param {string} path
 * @param {object|null} request
 */
export function useAiStream(path, request) {
  const [nonce, setNonce] = useState(0);
  const key = request ? `${JSON.stringify(request)}#${nonce}` : null;
  const [state, setState] = useState({ key: null, ...EMPTY });

  useEffect(() => {
    if (!key) return undefined;
    const ctrl = new AbortController();
    const started = Date.now();
    let view = EMPTY;
    let timer = null;
    sfx('aiStart');
    const flush = () => {
      clearTimeout(timer);
      timer = null;
      if (!ctrl.signal.aborted) setState({ key, ...view });
    };
    const finish = (error) => {
      if (!view.done) view = { ...view, error, done: true };
      flush();
      if (!ctrl.signal.aborted) sfx(view.answer ? 'aiComplete' : 'error');
    };
    streamApi(path, {
      body: JSON.parse(key.slice(0, key.lastIndexOf('#'))),
      signal: ctrl.signal,
      onEvent: (event, data) => {
        view = fold(view, event, data, Date.now() - started);
        timer ??= setTimeout(flush, FLUSH_MS);
      },
    }).then(() => finish(new ApiError(0, { code: 'NETWORK', message: 'The answer stopped before it was finished.' })), finish);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [key, path]);

  const retry = useCallback(() => setNonce((n) => n + 1), []);
  const view = state.key === key ? state : EMPTY;
  return { ...view, running: key !== null && !view.done, retry };
}
