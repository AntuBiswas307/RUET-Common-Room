import { describe, it, expect } from 'vitest';
import type { UserProfile } from '@ruet/shared';
import {
  resolveAuthResponseOutcome,
  isLatestAuthGeneration,
  shouldSuppressAuthCheck,
} from '../src/lib/authSession';

const mockUser: UserProfile = {
  id: '65e000000000000000000001',
  email: '2103001@student.ruet.ac.bd',
  displayName: 'Antu Biswas',
  role: 'student',
  isProfileComplete: true,
  hasPassword: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('Frontend Auth Session Helpers', () => {
  describe('resolveAuthResponseOutcome', () => {
    it('sets user when /api/auth/me succeeds with a user object', () => {
      const outcome = resolveAuthResponseOutcome(
        200,
        true,
        { success: true, data: { user: mockUser } },
        null
      );
      expect(outcome).toEqual({ action: 'set_user', user: mockUser });
    });

    it('clears user only on explicit 401 unauthenticated response', () => {
      const outcome = resolveAuthResponseOutcome(401, false, null, mockUser);
      expect(outcome).toEqual({ action: 'clear_user', user: null });
    });

    it('preserves existing authenticated user on 5xx / transient server errors', () => {
      for (const status of [500, 502, 503, 504, 429]) {
        const outcome = resolveAuthResponseOutcome(status, false, null, mockUser);
        expect(outcome).toEqual({ action: 'preserve_user', user: mockUser });
      }
    });

    it('preserves null user if unauthenticated when transient 5xx occurs', () => {
      const outcome = resolveAuthResponseOutcome(503, false, null, null);
      expect(outcome).toEqual({ action: 'preserve_user', user: null });
    });
  });

  describe('isLatestAuthGeneration', () => {
    it('ignores older out-of-order checkAuth responses when a newer request or setUser occurred', () => {
      expect(isLatestAuthGeneration(1, 2)).toBe(false);
      expect(isLatestAuthGeneration(2, 2)).toBe(true);
    });
  });

  describe('shouldSuppressAuthCheck', () => {
    it('suppresses automatic checkAuth during logout or post-logout navigation window', () => {
      expect(
        shouldSuppressAuthCheck({
          force: false,
          isLoggingOut: true,
          suppressUntilMs: 0,
          nowMs: 1000,
        })
      ).toBe(true);

      expect(
        shouldSuppressAuthCheck({
          force: false,
          isLoggingOut: false,
          suppressUntilMs: 2500,
          nowMs: 2000,
        })
      ).toBe(true);

      expect(
        shouldSuppressAuthCheck({
          force: false,
          isLoggingOut: false,
          suppressUntilMs: 2500,
          nowMs: 2500,
        })
      ).toBe(false);
    });

    it('allows explicit forced checkAuth (e.g. handlePasswordLogin) even within suppression window', () => {
      expect(
        shouldSuppressAuthCheck({
          force: true,
          isLoggingOut: true,
          suppressUntilMs: 999999,
          nowMs: 1000,
        })
      ).toBe(false);
    });
  });
});
