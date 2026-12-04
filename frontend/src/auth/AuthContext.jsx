import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import * as authApi from '../api/auth.js';
import { setUnauthenticatedHandler } from '../api/client.js';

const noop = async () => {};

// Default value lets components render (signed out) without a provider.
const AuthContext = createContext({
  user: null,
  status: 'unknown',
  setUser: () => {},
  signOut: noop,
  signOutError: null,
});

/**
 * Holds the signed-in user. The session is verified lazily: never at the
 * Landing page `/` (Requirement 12.5, no API calls there), but once on the
 * first render of any other route. No token or hint is stored client-side;
 * the auth cookie is httpOnly.
 */
export function AuthProvider({ children }) {
  const { pathname } = useLocation();
  const [user, setUserState] = useState(null);
  const [status, setStatus] = useState('unknown'); // unknown | checking | ready
  const [signOutError, setSignOutError] = useState(null);
  const started = useRef(false);
  const generation = useRef(0);

  const setUser = useCallback((u) => {
    generation.current += 1; // invalidates any in-flight /me result
    setUserState(u);
    setStatus('ready');
    setSignOutError(null);
  }, []);

  // A 401 `unauthenticated` from any API call means the session expired:
  // clear the user. RequireAuth then redirects protected pages to /login.
  useEffect(() => {
    setUnauthenticatedHandler(() => setUser(null));
    return () => setUnauthenticatedHandler(null);
  }, [setUser]);

  useEffect(() => {
    if (pathname === '/' || started.current) return;
    started.current = true;
    const gen = generation.current;
    setStatus('checking');
    authApi
      .me()
      .then((u) => {
        if (gen !== generation.current) return;
        setUserState(u);
      })
      .catch(() => {
        // 401 (signed out) or network error: stay anonymous, no noise.
      })
      .finally(() => {
        if (gen === generation.current) setStatus('ready');
      });
  }, [pathname]);

  const signOut = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      setSignOutError('Could not log out. Try again.');
      return;
    }
    setUser(null);
  }, [setUser]);

  const value = useMemo(
    () => ({ user, status, setUser, signOut, signOutError }),
    [user, status, setUser, signOut, signOutError],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
