'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch, clearSession, getAccessToken, storeSession, type SessionTokens } from './api';

export type UserRole = 'client' | 'freelancer' | 'admin';

interface MeResponse {
  user: { id: string; email?: string };
  role: UserRole;
  status: string;
}

interface AuthContextValue {
  user: { id: string; email?: string } | null;
  role: UserRole | null;
  loading: boolean;
  register: (input: {
    email: string;
    password: string;
    fullName: string;
    role: 'client' | 'freelancer';
  }) => Promise<{ emailConfirmed: boolean }>;
  login: (email: string, password: string) => Promise<UserRole>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<{ id: string; email?: string } | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    if (!getAccessToken()) {
      setUser(null);
      setRole(null);
      return;
    }
    try {
      const me = await apiFetch<MeResponse>('/me');
      setUser(me.user);
      setRole(me.role);
    } catch {
      setUser(null);
      setRole(null);
    }
  }, []);

  useEffect(() => {
    refreshUser().finally(() => setLoading(false));
  }, [refreshUser]);

  const register = useCallback(
    async (input: { email: string; password: string; fullName: string; role: 'client' | 'freelancer' }) => {
      const res = await apiFetch<{
        user: { id: string; email?: string };
        session?: SessionTokens;
        message: string;
      }>('/auth/register', { method: 'POST', body: input });

      if (res.session) {
        storeSession(res.session);
        setUser(res.user);
        setRole(input.role);
      }
      return { emailConfirmed: Boolean(res.session) };
    },
    []
  );

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<{ user: { id: string; email?: string }; session: SessionTokens; role: UserRole }>(
      '/auth/login',
      { method: 'POST', body: { email, password } }
    );
    storeSession(res.session);
    setUser(res.user);
    setRole(res.role);
    return res.role;
  }, []);

  const logout = useCallback(async () => {
    await apiFetch<void>('/auth/logout', { method: 'POST' }).catch(() => undefined);
    clearSession();
    setUser(null);
    setRole(null);
  }, []);

  const value = useMemo(
    () => ({ user, role, loading, register, login, logout, refreshUser }),
    [user, role, loading, register, login, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
