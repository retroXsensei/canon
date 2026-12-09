import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

/**
 * GETs `path` and re-fetches when it changes (CONSTRAINTS R5: a hook, not a data library).
 * `reload()` keeps the current data on screen while refreshing; a new path clears it.
 * @param {string|null} path null skips the request
 */
export function useApi(path) {
  const [nonce, setNonce] = useState(0);
  const key = path ? `${path}#${nonce}` : null;
  const [state, setState] = useState({ key: null, path: null, data: null, error: null });

  useEffect(() => {
    if (!key) return undefined;
    const ctrl = new AbortController();
    api(path, { signal: ctrl.signal }).then(
      (data) => setState({ key, path, data, error: null }),
      (error) => {
        if (!ctrl.signal.aborted) setState({ key, path, data: null, error });
      },
    );
    return () => ctrl.abort();
  }, [key, path]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((fn) => setState((s) => ({ ...s, data: typeof fn === 'function' ? fn(s.data) : fn })), []);
  const samePath = state.path === path;
  return {
    data: samePath ? state.data : null,
    error: samePath ? state.error : null,
    loading: key !== null && state.key !== key,
    reload,
    setData,
  };
}
