import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AuthUser } from '../rbacTypes';
import { rbacApi } from '../rbacApi';
import { auth, logOut, signInWithGoogle } from '../lib/firebase';
import {
  installFetchInterceptor,
  setOnUnauthorized,
  setStoredAuthToken,
} from './fetchInterceptor';

installFetchInterceptor();

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  authNotice: string;
  isSuperAdmin: boolean;
  login: (username: string, password: string, rememberMe?: boolean) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  hasPermission: (permOrArray: string | string[], mode?: 'any' | 'all') => boolean;
  canAccessMenu: (menuCode: string) => boolean;
  clearAuthNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [authNotice, setAuthNotice] = useState<string>('');

  const handleUnauthorized = useCallback((msg?: string) => {
    setUser(null);
    if (msg) setAuthNotice(msg);
  }, []);

  useEffect(() => {
    setOnUnauthorized(handleUnauthorized);
  }, [handleUnauthorized]);

  const refreshMe = useCallback(async () => {
    await auth.authStateReady();
    if (auth.currentUser) {
      try {
        const synced = await rbacApi.syncFirebaseUser();
        setUser(synced);
      } catch {
        setUser(null);
      } finally {
        setIsLoading(false);
      }
      return;
    }

    try {
      const me = await rbacApi.getMe();
      setUser(me);
    } catch {
      setStoredAuthToken('');
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const synced = await rbacApi.syncFirebaseUser();
          setUser(synced);
        } catch {
          setUser(null);
        } finally {
          setIsLoading(false);
        }
      } else {
        void refreshMe();
      }
    });
    return () => unsubscribe();
  }, [refreshMe]);

  const login = useCallback(async (username: string, password: string, rememberMe = false) => {
    const res = await rbacApi.login(username, password, rememberMe);
    setStoredAuthToken(res.token);
    setAuthNotice('');
    setUser(res.user);
  }, []);

  const loginWithGoogle = useCallback(async () => {
    await signInWithGoogle();
    const synced = await rbacApi.syncFirebaseUser();
    setAuthNotice('');
    setUser(synced);
  }, []);

  const logout = useCallback(async () => {
    try {
      await rbacApi.logout();
    } catch {
      // ignore network error on logout
    }
    try {
      await logOut();
    } catch {
      // ignore firebase signOut error
    }
    setStoredAuthToken('');
    setUser(null);
  }, []);

  const permissionsSet = useMemo(() => new Set(user?.permissions || []), [user]);
  const menusSet = useMemo(() => new Set(user?.allowedMenus || []), [user]);

  const hasPermission = useCallback(
    (permOrArray: string | string[], mode: 'any' | 'all' = 'any') => {
      if (!user) return false;
      if (user.isSuperAdmin) return true;
      const list = Array.isArray(permOrArray) ? permOrArray : [permOrArray];
      if (list.length === 0) return false;
      if (mode === 'all') return list.every((p) => permissionsSet.has(p));
      return list.some((p) => permissionsSet.has(p));
    },
    [user, permissionsSet]
  );

  const canAccessMenu = useCallback(
    (menuCode: string) => {
      if (!user) return false;
      if (user.isSuperAdmin) return true;
      return menusSet.has(menuCode);
    },
    [user, menusSet]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      authNotice,
      isSuperAdmin: Boolean(user?.isSuperAdmin),
      login,
      loginWithGoogle,
      logout,
      refreshMe,
      hasPermission,
      canAccessMenu,
      clearAuthNotice: () => setAuthNotice(''),
    }),
    [user, isLoading, authNotice, login, loginWithGoogle, logout, refreshMe, hasPermission, canAccessMenu]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
