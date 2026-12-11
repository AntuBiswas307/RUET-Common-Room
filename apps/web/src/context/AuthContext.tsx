'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { UserProfile } from '@ruet/shared';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  resolveAuthResponseOutcome,
  isLatestAuthGeneration,
  shouldSuppressAuthCheck,
} from '../lib/authSession';
import { API_BASE } from '../lib/api';
import { resetChatSocket } from '../lib/socket';

export interface AuthNotice {
  title: string;
  description: string;
}

export interface CheckAuthOptions {
  force?: boolean;
}

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  checkAuth: (options?: CheckAuthOptions) => Promise<UserProfile | null>;
  logout: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  showAuthNotice: (notice: AuthNotice) => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  checkAuth: async () => null,
  logout: async () => {},
  setUser: () => {},
  showAuthNotice: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUserState] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState<AuthNotice | null>(null);
  const isInitialCheckRef = useRef(true);
  const userRef = useRef<UserProfile | null>(null);
  const authSeqRef = useRef(0);
  const inFlightCheckRef = useRef<Promise<UserProfile | null> | null>(null);
  const isLoggingOutRef = useRef(false);
  const suppressAuthCheckUntilRef = useRef(0);

  const showAuthNotice = useCallback((notice: AuthNotice) => {
    setAuthNotice(notice);
  }, []);

  const setUser: React.Dispatch<React.SetStateAction<UserProfile | null>> = useCallback((value) => {
    // Advance auth generation so older in-flight checkAuth responses cannot overwrite this update
    authSeqRef.current += 1;
    inFlightCheckRef.current = null;
    setUserState((prev) => {
      const next = typeof value === 'function' ? value(prev) : value;
      userRef.current = next;
      if (next) {
        isLoggingOutRef.current = false;
        suppressAuthCheckUntilRef.current = 0;
      }
      return next;
    });
  }, []);

  const checkAuth = useCallback(async (options?: CheckAuthOptions): Promise<UserProfile | null> => {
    const force = Boolean(options?.force);

    if (
      shouldSuppressAuthCheck({
        force,
        isLoggingOut: isLoggingOutRef.current,
        suppressUntilMs: suppressAuthCheckUntilRef.current,
      })
    ) {
      return null;
    }

    if (force) {
      isLoggingOutRef.current = false;
      suppressAuthCheckUntilRef.current = 0;
    } else if (inFlightCheckRef.current) {
      return inFlightCheckRef.current;
    }

    const requestSeq = ++authSeqRef.current;

    let promise: Promise<UserProfile | null> | null = null;

    promise = (async (): Promise<UserProfile | null> => {
      try {
        const res = await fetch(`${API_BASE}/auth/me`, {
          credentials: 'include',
          cache: 'no-store',
        });

        let json: { success?: boolean; data?: { user?: UserProfile | null } } | null = null;
        if (res.ok) {
          json = await res.json().catch(() => null);
        }

        // Ignore stale or superseded responses (e.g. pre-login 401 or post-logout)
        if (!isLatestAuthGeneration(requestSeq, authSeqRef.current) || isLoggingOutRef.current) {
          return userRef.current;
        }

        const outcome = resolveAuthResponseOutcome(res.status, res.ok, json, userRef.current);

        if (outcome.action === 'set_user' && outcome.user) {
          userRef.current = outcome.user;
          setUserState(outcome.user);
          if (typeof window !== 'undefined' && sessionStorage.getItem('ruet_oauth_pending') === '1') {
            sessionStorage.removeItem('ruet_oauth_pending');
            setAuthNotice({
              title: 'Signed in successfully.',
              description: `Welcome back, ${outcome.user.displayName || 'RUETian'}!`,
            });
          }
          return outcome.user;
        }

        if (outcome.action === 'clear_user') {
          userRef.current = null;
          setUserState(null);
          return null;
        }

        // Preserve existing user state on transient non-401 responses (e.g. 5xx)
        return userRef.current;
      } catch (err) {
        // Do not erase a valid user on temporary network errors
        console.warn('[AuthContext] Session check encountered a network error:', err);
        return userRef.current;
      } finally {
        if (inFlightCheckRef.current === promise) {
          inFlightCheckRef.current = null;
        }
        if (isLatestAuthGeneration(requestSeq, authSeqRef.current)) {
          setLoading(false);
        }
      }
    })();

    inFlightCheckRef.current = promise;
    return promise;
  }, []);

  // Initial session check on mount
  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // Re-verify session on route change (skipping immediate post-logout transition to /login)
  useEffect(() => {
    if (isInitialCheckRef.current) {
      isInitialCheckRef.current = false;
      return;
    }
    checkAuth();
  }, [pathname, checkAuth]);

  // Global window focus listener to sync session state across browser tabs
  useEffect(() => {
    function handleFocus() {
      checkAuth();
    }
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [checkAuth]);

  const logout = useCallback(async () => {
    isLoggingOutRef.current = true;
    suppressAuthCheckUntilRef.current = Date.now() + 2500;
    authSeqRef.current += 1;
    inFlightCheckRef.current = null;
    userRef.current = null;
    setUserState(null);
    setLoading(false);
    resetChatSocket();

    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
      });
    } catch (err) {
      console.error('Logout request error:', err);
    } finally {
      suppressAuthCheckUntilRef.current = Date.now() + 1500;
      isLoggingOutRef.current = false;
      setAuthNotice({
        title: 'Signed out successfully.',
        description: 'You have been signed out of your RUET Common Room account.',
      });
      router.push('/login');
    }
  }, [router]);

  return (
    <AuthContext.Provider value={{ user, loading, checkAuth, logout, setUser, showAuthNotice }}>
      {children}
      <ConfirmDialog
        isOpen={Boolean(authNotice)}
        dialogId="auth-status-notice-dialog"
        confirmButtonId="btn-close-auth-status-notice"
        title={authNotice?.title || 'Notice'}
        description={authNotice?.description || ''}
        confirmLabel="OK"
        hideCancel
        confirmVariant="primary"
        onCancel={() => setAuthNotice(null)}
        onConfirm={() => setAuthNotice(null)}
      />
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

