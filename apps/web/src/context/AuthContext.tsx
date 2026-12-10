'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { UserProfile } from '@ruet/shared';
import { ConfirmDialog } from '../components/ConfirmDialog';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');

export interface AuthNotice {
  title: string;
  description: string;
}

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  checkAuth: () => Promise<UserProfile | null>;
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
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState<AuthNotice | null>(null);
  const isInitialCheckRef = useRef(true);

  const showAuthNotice = useCallback((notice: AuthNotice) => {
    setAuthNotice(notice);
  }, []);

  const checkAuth = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const res = await fetch(`${API_BASE}/auth/me`, {
        credentials: 'include',
        cache: 'no-store',
      });

      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data?.user) {
          setUser(json.data.user);
          if (typeof window !== 'undefined' && sessionStorage.getItem('ruet_oauth_pending') === '1') {
            sessionStorage.removeItem('ruet_oauth_pending');
            setAuthNotice({
              title: 'Signed in successfully.',
              description: `Welcome back, ${json.data.user.displayName || 'RUETian'}!`,
            });
          }
          return json.data.user;
        }
      }

      // If 401 or not ok, clear user state
      setUser(null);
      return null;
    } catch (err) {
      console.warn('[AuthContext] Session check encountered an error:', err);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial session check on mount
  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // Re-verify session on route change if needed (e.g. after OAuth redirect or navigation)
  useEffect(() => {
    if (isInitialCheckRef.current) {
      isInitialCheckRef.current = false;
      return;
    }
    // Re-check authentication when navigating to ensure freshest state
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
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch (err) {
      console.error('Logout request error:', err);
    } finally {
      setUser(null);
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

