import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/index';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { User } from '../src/models/User';
import * as oauthService from '../src/services/oauth';

const GOOGLE_TEST_EMAIL = '1903888@student.ruet.ac.bd';

describe('Authentication API — Google OAuth', () => {
  beforeAll(async () => {
    await connectDatabase();
    await User.deleteMany({ email: GOOGLE_TEST_EMAIL });
  });

  afterAll(async () => {
    await User.deleteMany({ email: GOOGLE_TEST_EMAIL });
    await disconnectDatabase();
  });

  describe('GET /api/auth/google', () => {
    it('should redirect to Google accounts and set ruet_oauth_state cookie', async () => {
      const res = await request(app).get('/api/auth/google');

      expect(res.status).toBe(302);
      expect(res.headers.location).toContain('accounts.google.com');

      const cookies = res.headers['set-cookie'] as string[] | undefined;
      expect(cookies).toBeDefined();
      const stateCookie = cookies?.find((c: string) => c.startsWith('ruet_oauth_state='));
      expect(stateCookie).toBeDefined();
      expect(stateCookie).toContain('HttpOnly');
    });

    it('should reject malformed or double-prefixed paths like /api/api/auth/google', async () => {
      const res = await request(app).get('/api/api/auth/google');
      expect(res.status).toBe(404);
    });
  });

  describe('GET /api/auth/google/callback', () => {
    it('should redirect to login with error when state is invalid or missing', async () => {
      const res = await request(app).get('/api/auth/google/callback?code=mock_code&state=bad_state');

      expect(res.status).toBe(302);
      expect(res.headers.location).toContain('/login?error=');
    });

    it('should reject non-RUET emails returned by Google identity exchange', async () => {
      const mockState = 'test_security_state_123';

      // Mock exchangeCodeAndVerifyGoogleUser to return a personal gmail address
      const spy = vi
        .spyOn(oauthService, 'exchangeCodeAndVerifyGoogleUser')
        .mockRejectedValueOnce(
          new Error('Access denied. student@gmail.com is not a valid RUET student email.')
        );

      const res = await request(app)
        .get(`/api/auth/google/callback?code=valid_code&state=${mockState}`)
        .set('Cookie', [`ruet_oauth_state=${mockState}`]);

      expect(res.status).toBe(302);
      expect(res.headers.location).toContain('/login?error=');
      expect(res.headers.location).toContain('RUET');

      spy.mockRestore();
    });

    it('should redirect unknown Google student to signup with "User not found" error and not create account', async () => {
      const mockState = 'test_security_state_new_user';

      // Ensure user does not exist in DB yet
      await User.deleteMany({ email: GOOGLE_TEST_EMAIL });

      const spy = vi
        .spyOn(oauthService, 'exchangeCodeAndVerifyGoogleUser')
        .mockResolvedValueOnce({
          email: GOOGLE_TEST_EMAIL,
          name: 'Shahriar Kabir',
          picture: 'https://lh3.googleusercontent.com/avatar123.jpg',
          googleId: 'google_sub_12345',
        });

      const res = await request(app)
        .get(`/api/auth/google/callback?code=good_code&state=${mockState}`)
        .set('Cookie', [`ruet_oauth_state=${mockState}`]);

      expect(res.status).toBe(302);
      expect(res.headers.location).toContain('/signup?error=');
      expect(res.headers.location).toContain(encodeURIComponent('User not found. Please sign up before continuing with Google.'));
      expect(res.headers.location).toContain(encodeURIComponent(GOOGLE_TEST_EMAIL));

      // Account should NOT be created in DB
      const user = await User.findOne({ email: GOOGLE_TEST_EMAIL });
      expect(user).toBeNull();

      spy.mockRestore();
    });

    it('should reject unverified Google emails and redirect to login with error', async () => {
      const mockState = 'test_security_state_unverified';

      const spy = vi
        .spyOn(oauthService, 'exchangeCodeAndVerifyGoogleUser')
        .mockRejectedValueOnce(
          new Error('Google reports that this email address is not verified.')
        );

      const res = await request(app)
        .get(`/api/auth/google/callback?code=unverified_code&state=${mockState}`)
        .set('Cookie', [`ruet_oauth_state=${mockState}`]);

      expect(res.status).toBe(302);
      expect(res.headers.location).toContain('/login?error=');
      expect(res.headers.location).toContain(encodeURIComponent('Google reports that this email address is not verified.'));

      // Ensure no session cookie was set
      const cookies = res.headers['set-cookie'] as string[] | undefined;
      const sessionCookie = cookies?.find((c: string) => c.startsWith('ruet_session='));
      expect(sessionCookie).toBeUndefined();

      spy.mockRestore();
    });

    it('should successfully authenticate existing Google student and redirect directly to feed', async () => {
      const mockState = 'test_security_state_existing_user';

      // Seed existing student
      await User.deleteMany({ email: GOOGLE_TEST_EMAIL });
      await User.create({
        email: GOOGLE_TEST_EMAIL,
        displayName: 'Shahriar Kabir',
        role: 'student',
        authProvider: 'google',
        isProfileComplete: true,
      });

      const spy = vi
        .spyOn(oauthService, 'exchangeCodeAndVerifyGoogleUser')
        .mockResolvedValueOnce({
          email: GOOGLE_TEST_EMAIL,
          name: 'Shahriar Kabir',
          picture: 'https://lh3.googleusercontent.com/avatar123.jpg',
          googleId: 'google_sub_12345',
        });

      const res = await request(app)
        .get(`/api/auth/google/callback?code=good_code&state=${mockState}`)
        .set('Cookie', [`ruet_oauth_state=${mockState}`]);

      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('http://localhost:3000/feed');

      // Verify session cookie was set
      const cookies = res.headers['set-cookie'] as string[] | undefined;
      expect(cookies).toBeDefined();
      const sessionCookie = cookies?.find((c: string) => c.startsWith('ruet_session='));
      expect(sessionCookie).toBeDefined();

      spy.mockRestore();
    });
  });
});
