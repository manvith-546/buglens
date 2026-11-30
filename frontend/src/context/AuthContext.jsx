import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/endpoints';
import { isDemo, setDemo, tokenStore } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | signed-in | signed-out
  // True after the person pressed Sign out: the next sign-in starts on the dashboard, not on the last page.
  const [leftOnPurpose, setLeftOnPurpose] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      // Screenshot and test builds can ask to open the sample workspace straight away.
      if (isDemo() && typeof window !== 'undefined' && window.__BUGLENS_DEMO_AUTOLOGIN__) {
        const { SAMPLE_LOGIN } = await import('../api/demo.js');
        const res = await api.auth.login(SAMPLE_LOGIN.email, SAMPLE_LOGIN.password);
        tokenStore.set(res.token);
        if (!cancelled) {
          setUser(res.user);
          setStatus('signed-in');
        }
        return;
      }
      if (!tokenStore.get()) {
        setStatus('signed-out');
        return;
      }
      try {
        const me = await api.auth.me();
        if (!cancelled) {
          setUser(me);
          setStatus('signed-in');
        }
      } catch (err) {
        // Keep the token when the server is only unreachable; it is still valid once the server is back.
        if (err?.status !== 0) tokenStore.clear();
        if (!cancelled) setStatus('signed-out');
      }
    }
    restore();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      setStatus('signed-out');
    };
    window.addEventListener('buglens:unauthorized', onExpired);
    return () => window.removeEventListener('buglens:unauthorized', onExpired);
  }, []);

  const signIn = useCallback(async (email, password) => {
    const res = await api.auth.login(email, password);
    tokenStore.set(res.token);
    setUser(res.user);
    setStatus('signed-in');
  }, []);

  const register = useCallback(async (name, email, password) => {
    const res = await api.auth.register(name, email, password);
    tokenStore.set(res.token);
    setUser(res.user);
    setStatus('signed-in');
  }, []);

  const signOut = useCallback(() => {
    tokenStore.clear();
    setLeftOnPurpose(true);
    setUser(null);
    setStatus('signed-out');
  }, []);

  /** Switches to the in-browser demo (used when no server is running) and opens the sample workspace. */
  const openSample = useCallback(async () => {
    setDemo(true);
    const { SAMPLE_LOGIN } = await import('../api/demo.js');
    const res = await api.auth.login(SAMPLE_LOGIN.email, SAMPLE_LOGIN.password);
    tokenStore.set(res.token);
    setUser(res.user);
    setStatus('signed-in');
  }, []);

  const updateProfile = useCallback(async (name) => {
    const me = await api.auth.updateProfile(name);
    setUser(me);
    return me;
  }, []);

  const value = useMemo(
    () => ({ user, status, leftOnPurpose, signIn, register, signOut, updateProfile, openSample }),
    [user, status, leftOnPurpose, signIn, register, signOut, updateProfile, openSample],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
