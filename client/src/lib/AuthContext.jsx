import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

/** @typedef {{ username: string, displayName: string, bio: string|null, avatarUrl: string|null, joinedAt: string, favorites: object }} PublicUser */

const AuthContext = createContext(/** @type {any} */ (null));

/** Hydrated once from GET /api/auth/me (SPEC §5 route guards). */
export function AuthProvider({ children }) {
  const [state, setState] = useState({ ready: false, user: /** @type {PublicUser|null} */ (null) });

  useEffect(() => {
    api('/auth/me').then(
      (r) => setState({ ready: true, user: r.user }),
      () => setState({ ready: true, user: null }),
    );
  }, []);

  const login = useCallback(async (identifier, password) => {
    const { user } = await api('/auth/login', { method: 'POST', body: { identifier, password } });
    setState({ ready: true, user });
    return user;
  }, []);

  const register = useCallback(async (body) => {
    const { user } = await api('/auth/register', { method: 'POST', body });
    setState({ ready: true, user });
    return user;
  }, []);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' });
    setState({ ready: true, user: null });
  }, []);

  const value = useMemo(() => ({ ...state, login, register, logout }), [state, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** @returns {{ ready: boolean, user: PublicUser|null, login: Function, register: Function, logout: Function }} */
export const useAuth = () => useContext(AuthContext);
