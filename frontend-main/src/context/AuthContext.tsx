import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { AuthUser, Role } from '../types';
import { cognitoRefreshSession, cognitoSignOut } from '../utils/cognito';
import { tokenStore } from '../utils/tokenStore';

// ── Session key (non-sensitive profile data only — no tokens) ─────────────────
const SESSION_KEY = 'auth_profile';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  login: (user: AuthUser) => void;
  logout: () => void;
  isRole: (role: Role) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function loadProfile(): AuthUser | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function saveProfile(user: AuthUser): void {
  // Store only non-sensitive fields; tokens live in tokenStore (in-memory).
  const safe: AuthUser = { ...user, id_token: '', access_token: '' };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(safe));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser]       = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // On mount: attempt silent token refresh using Cognito's own stored session,
  // then re-hydrate the user profile from sessionStorage.
  useEffect(() => {
    let cancelled = false;

    cognitoRefreshSession()
      .then((tokens) => {
        if (cancelled) return;
        if (tokens) {
          tokenStore.set(tokens.idToken, tokens.accessToken);
          const profile = loadProfile();
          if (profile) setUser(profile);
        }
      })
      .catch(() => { /* no session — stay logged out */ })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => { cancelled = true; };
  }, []);

  const login = useCallback((newUser: AuthUser) => {
    tokenStore.set(newUser.id_token, newUser.access_token);
    saveProfile(newUser);
    setUser(newUser);
  }, []);

  const logout = useCallback(() => {
    cognitoSignOut();
    tokenStore.clear();
    sessionStorage.removeItem(SESSION_KEY);
    setUser(null);
  }, []);

  const isRole = useCallback(
    (role: Role) => user?.role === role,
    [user],
  );

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout, isRole }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
