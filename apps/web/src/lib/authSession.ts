import type { UserProfile } from '@ruet/shared';

export interface AuthCheckOutcome {
  action: 'set_user' | 'clear_user' | 'preserve_user';
  user: UserProfile | null;
}

/**
 * Determines how `AuthContext` should update user state after an `/api/auth/me` HTTP response.
 * - Clears user state ONLY on explicit HTTP 401 (`UNAUTHENTICATED` / invalid session).
 * - Preserves existing user state on 5xx / transient non-401 failures so temporary server
 *   restarts or network blips do not downgrade an authenticated session to Guest.
 */
export function resolveAuthResponseOutcome(
  status: number,
  ok: boolean,
  json: { success?: boolean; data?: { user?: UserProfile | null } } | null,
  currentUser: UserProfile | null
): AuthCheckOutcome {
  if (ok && json?.success && json.data?.user) {
    return { action: 'set_user', user: json.data.user };
  }

  if (status === 401) {
    return { action: 'clear_user', user: null };
  }

  return { action: 'preserve_user', user: currentUser };
}

/**
 * Checks whether an async auth response still belongs to the latest auth state generation.
 */
export function isLatestAuthGeneration(requestSeq: number, currentSeq: number): boolean {
  return requestSeq === currentSeq;
}

/**
 * Prevents logout route transitions / focus events from immediately re-running `checkAuth()`
 * while navigation to `/login` is settling, unless explicitly forced (e.g. during sign-in).
 */
export function shouldSuppressAuthCheck(params: {
  force?: boolean;
  isLoggingOut: boolean;
  suppressUntilMs: number;
  nowMs?: number;
}): boolean {
  if (params.force) {
    return false;
  }
  const now = params.nowMs ?? Date.now();
  return params.isLoggingOut || now < params.suppressUntilMs;
}
