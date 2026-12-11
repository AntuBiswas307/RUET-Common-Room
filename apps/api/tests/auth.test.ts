import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../src/index';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { User } from '../src/models/User';
import { EmailOtp } from '../src/models/EmailOtp';

const TEST_EMAIL = '1803999@student.ruet.ac.bd';
const NON_RUET_EMAIL = 'student1803999@gmail.com';

describe('Authentication API — Email OTP & Session', () => {
  beforeAll(async () => {
    // Connect to database for integration tests
    await connectDatabase();
    // Clean up any lingering test records
    await User.deleteMany({ email: TEST_EMAIL });
    await EmailOtp.deleteMany({ email: TEST_EMAIL });
  });

  afterAll(async () => {
    await User.deleteMany({ email: TEST_EMAIL });
    await EmailOtp.deleteMany({ email: TEST_EMAIL });
    await disconnectDatabase();
  });

  describe('POST /api/auth/request-otp', () => {
    it('should reject non-RUET student email addresses with 400', async () => {
      const res = await request(app)
        .post('/api/auth/request-otp')
        .send({ email: NON_RUET_EMAIL });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error).toBeDefined();
    });

    it('should accept a valid 7-digit RUET student email and create a hashed OTP', async () => {
      const res = await request(app)
        .post('/api/auth/request-otp')
        .send({ email: TEST_EMAIL });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.email).toBe(TEST_EMAIL);
      // Ensure the OTP code itself is NEVER returned in the API response
      expect(res.body.data.code).toBeUndefined();
      expect(res.body.code).toBeUndefined();

      // Verify OTP is hashed in the database
      const record = await EmailOtp.findOne({ email: TEST_EMAIL, isUsed: false });
      expect(record).toBeDefined();
      expect(record?.hashedOtp).toBeDefined();
      // Verify it's a valid bcrypt hash, not plaintext
      expect(record?.hashedOtp).toMatch(/^\$2[aby]\$\d+\$/);
    });

    it('should allow immediate repeated requests without rate limiting or cooldown', async () => {
      const res = await request(app)
        .post('/api/auth/request-otp')
        .send({ email: TEST_EMAIL });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.email).toBe(TEST_EMAIL);

      // Verify the active record is refreshed
      const record = await EmailOtp.findOne({ email: TEST_EMAIL, isUsed: false });
      expect(record).toBeDefined();
    });
  });

  describe('POST /api/auth/verify-otp', () => {
    it('should reject an incorrect 4-digit code and increment attempts', async () => {
      const res = await request(app)
        .post('/api/auth/verify-otp')
        .send({ email: TEST_EMAIL, code: '0000' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_OTP');

      const record = await EmailOtp.findOne({ email: TEST_EMAIL, isUsed: false });
      expect(record?.attempts).toBe(1);
    });

    it('should successfully verify with the correct OTP and set HttpOnly auth cookie', async () => {
      // Create a known OTP challenge directly in DB for testing
      const knownCode = '7429';
      const hashedOtp = await bcrypt.hash(knownCode, 10);
      await EmailOtp.deleteMany({ email: TEST_EMAIL });
      await EmailOtp.create({
        email: TEST_EMAIL,
        hashedOtp,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        attempts: 0,
        isUsed: false,
      });

      const res = await request(app)
        .post('/api/auth/verify-otp')
        .send({ email: TEST_EMAIL, code: knownCode });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(TEST_EMAIL);
      expect(res.body.data.user.role).toBe('student');

      // Verify HttpOnly cookie header was set
      const cookies = res.headers['set-cookie'] as string[] | undefined;
      expect(cookies).toBeDefined();
      const sessionCookie = cookies?.find((c: string) => c.startsWith('ruet_session='));
      expect(sessionCookie).toBeDefined();
      expect(sessionCookie).toContain('HttpOnly');

      // Verify OTP is marked consumed (single-use)
      const record = await EmailOtp.findOne({ email: TEST_EMAIL });
      expect(record?.isUsed).toBe(true);
    });

    it('should reject reuse of an already consumed OTP', async () => {
      const res = await request(app)
        .post('/api/auth/verify-otp')
        .send({ email: TEST_EMAIL, code: '7429' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('OTP_EXPIRED_OR_INVALID');
    });

    it('should lock out after 5 consecutive incorrect attempts', async () => {
      // Create a fresh challenge
      const knownCode = '8888';
      const hashedOtp = await bcrypt.hash(knownCode, 10);
      await EmailOtp.deleteMany({ email: TEST_EMAIL });
      await EmailOtp.create({
        email: TEST_EMAIL,
        hashedOtp,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        attempts: 4, // 4 prior failures
        isUsed: false,
      });

      // 5th failed attempt
      const res5 = await request(app)
        .post('/api/auth/verify-otp')
        .send({ email: TEST_EMAIL, code: '1111' });

      expect(res5.status).toBe(400);

      // 6th attempt should be blocked with max attempts exceeded
      const res6 = await request(app)
        .post('/api/auth/verify-otp')
        .send({ email: TEST_EMAIL, code: '8888' });

      expect(res6.status).toBe(429);
      expect(res6.body.error.code).toBe('OTP_MAX_ATTEMPTS_EXCEEDED');
    });
  });

  describe('Session Validation & Logout', () => {
    let authCookie: string;

    beforeAll(async () => {
      // Authenticate to get a valid session cookie
      const knownCode = '1234';
      const hashedOtp = await bcrypt.hash(knownCode, 10);
      await EmailOtp.deleteMany({ email: TEST_EMAIL });
      await EmailOtp.create({
        email: TEST_EMAIL,
        hashedOtp,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
        attempts: 0,
        isUsed: false,
      });

      const res = await request(app)
        .post('/api/auth/verify-otp')
        .send({ email: TEST_EMAIL, code: knownCode });

      const cookies = res.headers['set-cookie'] as string[];
      authCookie = cookies.find((c: string) => c.startsWith('ruet_session=')) || '';
    });

    it('GET /api/auth/me should return current user when authenticated with cookie', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', [authCookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(TEST_EMAIL);
      expect(res.body.data.user.role).toBe('student');
    });

    it('GET /api/auth/me should return 401 when no session is provided', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('POST /api/auth/logout should clear the session cookie', async () => {
      const res = await request(app)
        .post('/api/auth/logout')
        .set('Cookie', [authCookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const cookies = res.headers['set-cookie'] as string[] | undefined;
      expect(cookies).toBeDefined();
      const clearedCookie = cookies?.find((c: string) => c.startsWith('ruet_session=;'));
      expect(clearedCookie).toBeDefined();
    });

    it('POST /api/auth/logout should include HttpOnly, Secure, and SameSite=None when NODE_ENV is production', async () => {
      const prevNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const res = await request(app)
          .post('/api/auth/logout')
          .set('Cookie', [authCookie]);

        expect(res.status).toBe(200);
        const cookies = res.headers['set-cookie'] as string[] | undefined;
        const clearedCookie = cookies?.find((c: string) => c.startsWith('ruet_session=;'));
        expect(clearedCookie).toBeDefined();
        expect(clearedCookie).toContain('Path=/');
        expect(clearedCookie).toContain('HttpOnly');
        expect(clearedCookie).toContain('Secure');
        expect(clearedCookie).toContain('SameSite=None');
        expect(clearedCookie).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
      } finally {
        process.env.NODE_ENV = prevNodeEnv;
      }
    });

    it('POST /api/auth/logout should keep SameSite=Lax and omit Secure in development', async () => {
      const prevNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        const res = await request(app)
          .post('/api/auth/logout')
          .set('Cookie', [authCookie]);

        expect(res.status).toBe(200);
        const cookies = res.headers['set-cookie'] as string[] | undefined;
        const clearedCookie = cookies?.find((c: string) => c.startsWith('ruet_session=;'));
        expect(clearedCookie).toBeDefined();
        expect(clearedCookie).toContain('Path=/');
        expect(clearedCookie).toContain('HttpOnly');
        expect(clearedCookie).toContain('SameSite=Lax');
        expect(clearedCookie).not.toContain('Secure');
      } finally {
        process.env.NODE_ENV = prevNodeEnv;
      }
    });

    it('GET /api/auth/socket-token should require authentication and reject unauthenticated callers', async () => {
      const res = await request(app).get('/api/auth/socket-token');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('GET /api/auth/socket-token should issue a short-lived socket token that cannot authenticate REST endpoints', async () => {
      const res = await request(app)
        .get('/api/auth/socket-token')
        .set('Cookie', [authCookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(typeof res.body.data?.token).toBe('string');
      expect(res.body.data?.expiresInSeconds).toBe(300);
      expect(res.headers['cache-control']).toContain('no-store');

      // Socket token must NOT be accepted by REST requireAuth Bearer authentication
      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${res.body.data.token}`);
      expect(meRes.status).toBe(401);
      expect(meRes.body.error.code).toBe('INVALID_TOKEN');
    });
  });
});
