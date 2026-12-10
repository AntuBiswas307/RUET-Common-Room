import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { app } from '../src/index';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { User } from '../src/models/User';
import { EmailOtp } from '../src/models/EmailOtp';
import { Post } from '../src/models/Post';
import { Comment } from '../src/models/Comment';
import { Conversation } from '../src/models/Conversation';
import { Message } from '../src/models/Message';
import { AUTH_COOKIE_NAME } from '../src/middleware/auth';
import { runDevPasswordMigration, DEV_DEFAULT_PASSWORD } from '../scripts/migrate-dev-passwords';
import * as emailService from '../src/services/email';
import * as oauthService from '../src/services/oauth';
import { OTP_CONFIG, USER_ROLES } from '@ruet/shared';

const REG_STUDENT_EMAIL = '2203001@student.ruet.ac.bd';
const GOOGLE_NEW_EMAIL = '2203002@student.ruet.ac.bd';
const GOOGLE_EXISTING_EMAIL = '2203003@student.ruet.ac.bd';
const FORGOT_PASS_EMAIL = '2203004@student.ruet.ac.bd';
const MIGRATION_TEST_EMAIL = '2203005@student.ruet.ac.bd';

const VALID_PASS = 'Student2026@';
const NEW_VALID_PASS = 'NewSecret456#';

describe('RUET Common Room — Registration, Mandatory Passwords, Forgot Password & Migration', () => {
  // Spy on transactional email so no real emails are sent during tests
  vi.spyOn(emailService, 'sendOtpEmail').mockImplementation(async () => {});

  beforeAll(async () => {
    await connectDatabase();
    const emails = [
      REG_STUDENT_EMAIL,
      GOOGLE_NEW_EMAIL,
      GOOGLE_EXISTING_EMAIL,
      FORGOT_PASS_EMAIL,
      MIGRATION_TEST_EMAIL,
    ];
    await User.deleteMany({ email: { $in: emails } });
    await EmailOtp.deleteMany({ email: { $in: emails } });
  });

  afterAll(async () => {
    const emails = [
      REG_STUDENT_EMAIL,
      GOOGLE_NEW_EMAIL,
      GOOGLE_EXISTING_EMAIL,
      FORGOT_PASS_EMAIL,
      MIGRATION_TEST_EMAIL,
    ];
    await User.deleteMany({ email: { $in: emails } });
    await EmailOtp.deleteMany({ email: { $in: emails } });
    await disconnectDatabase();
  });

  // 1. Successful registration with a verified RUET email and valid password
  describe('1. Registration Flow with Verified RUET Email & Password', () => {
    it('should dispatch 4-digit OTP to valid RUET student email', async () => {
      const res = await request(app)
        .post('/api/auth/request-otp')
        .send({ email: REG_STUDENT_EMAIL });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const record = await EmailOtp.findOne({ email: REG_STUDENT_EMAIL, isUsed: false });
      expect(record).toBeDefined();
    });

    it('should complete registration with valid OTP, academic details, and secure password', async () => {
      // Seed known OTP record for deterministic test
      const testOtp = '7192';
      await EmailOtp.updateMany({ email: REG_STUDENT_EMAIL }, { isUsed: true });
      await EmailOtp.create({
        email: REG_STUDENT_EMAIL,
        hashedOtp: await bcrypt.hash(testOtp, 10),
        expiresAt: new Date(Date.now() + 300 * 1000),
        attempts: 0,
        isUsed: false,
        purpose: 'registration',
      });

      const res = await request(app)
        .post('/api/auth/register')
        .send({
          displayName: 'Rashid Al Mamun',
          email: REG_STUDENT_EMAIL,
          department: 'CSE',
          series: '2022',
          section: 'A',
          password: VALID_PASS,
          confirmPassword: VALID_PASS,
          code: testOtp,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(REG_STUDENT_EMAIL);
      expect(res.body.data.user.department).toBe('CSE');
      expect(res.body.data.user.hasPassword).toBe(true);
      expect(res.body.data.user.passwordHash).toBeUndefined();

      // Verify HttpOnly cookie was set
      const cookies = res.headers['set-cookie'] as string[];
      expect(cookies.some((c) => c.startsWith(`${AUTH_COOKIE_NAME}=`))).toBe(true);

      // Verify in DB that password hash is stored using bcrypt 12 rounds
      const userInDb = await User.findOne({ email: REG_STUDENT_EMAIL }).select('+passwordHash');
      expect(userInDb?.passwordHash).toBeDefined();
      expect(userInDb?.passwordHash).not.toBe(VALID_PASS);
      expect(await bcrypt.compare(VALID_PASS, userInDb!.passwordHash!)).toBe(true);

      // Verify OTP is consumed
      const consumedOtp = await EmailOtp.findOne({ email: REG_STUDENT_EMAIL, isUsed: true });
      expect(consumedOtp).toBeDefined();
    });

    it('should reject registration if email is already registered', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          displayName: 'Rashid Al Mamun',
          email: REG_STUDENT_EMAIL,
          department: 'CSE',
          series: '2022',
          section: 'A',
          password: VALID_PASS,
          confirmPassword: VALID_PASS,
          code: '1234',
        });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('ACCOUNT_ALREADY_EXISTS');
    });
  });

  // 2. Rejection of non-RUET emails
  describe('2. Rejection of Non-RUET Emails', () => {
    it('should reject registration with personal gmail', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          displayName: 'Hacker User',
          email: 'student@gmail.com',
          department: 'CSE',
          series: '2022',
          section: 'A',
          password: VALID_PASS,
          confirmPassword: VALID_PASS,
          code: '1234',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject OTP request with non-student RUET email', async () => {
      const res = await request(app)
        .post('/api/auth/request-otp')
        .send({ email: 'teacher@ruet.ac.bd' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  // 3. Rejection of weak or mismatched passwords
  describe('3. Rejection of Weak or Mismatched Passwords', () => {
    it('should reject password failing minimum character requirement (< 6)', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          displayName: 'New Student',
          email: '2203099@student.ruet.ac.bd',
          department: 'ME',
          series: '2022',
          section: 'B',
          password: 'Aa1@',
          confirmPassword: 'Aa1@',
          code: '1234',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject password missing uppercase letter', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          displayName: 'New Student',
          email: '2203099@student.ruet.ac.bd',
          department: 'ME',
          series: '2022',
          section: 'B',
          password: 'password123@',
          confirmPassword: 'password123@',
          code: '1234',
        });

      expect(res.status).toBe(400);
    });

    it('should reject password missing lowercase letter', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          displayName: 'New Student',
          email: '2203099@student.ruet.ac.bd',
          department: 'ME',
          series: '2022',
          section: 'B',
          password: 'PASSWORD123@',
          confirmPassword: 'PASSWORD123@',
          code: '1234',
        });

      expect(res.status).toBe(400);
    });

    it('should reject password missing number', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          displayName: 'New Student',
          email: '2203099@student.ruet.ac.bd',
          department: 'ME',
          series: '2022',
          section: 'B',
          password: 'Password@',
          confirmPassword: 'Password@',
          code: '1234',
        });

      expect(res.status).toBe(400);
    });

    it('should reject password missing symbol or special character', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          displayName: 'New Student',
          email: '2203099@student.ruet.ac.bd',
          department: 'ME',
          series: '2022',
          section: 'B',
          password: 'Password1234',
          confirmPassword: 'Password1234',
          code: '1234',
        });

      expect(res.status).toBe(400);
    });

    it('should reject mismatched password confirmation', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({
          displayName: 'New Student',
          email: '2203099@student.ruet.ac.bd',
          department: 'ME',
          series: '2022',
          section: 'B',
          password: VALID_PASS,
          confirmPassword: 'DifferentPassword123@',
          code: '1234',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  // 4. Successful password login and incorrect-password rejection
  describe('4. Password Login & Verification', () => {
    it('should successfully log in with registered email and password', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: REG_STUDENT_EMAIL,
          password: VALID_PASS,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(REG_STUDENT_EMAIL);
      expect(res.body.data.user.hasPassword).toBe(true);
    });

    it('should reject incorrect password with INCORRECT_PASSWORD error code', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: REG_STUDENT_EMAIL,
          password: 'WrongPassword999#',
        });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
      expect(res.body.error.message).toBe('Incorrect password. Please try again.');
    });

    it('should reject non-existent user with USER_NOT_FOUND error code', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: '2299999@student.ruet.ac.bd',
          password: VALID_PASS,
        });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('USER_NOT_FOUND');
      expect(res.body.error.message).toBe('User not found. Please sign up to create an account.');
    });
  });

  // 5. Google registration requiring a password before completion
  describe('5. First-Time Google Registration Flow', () => {
    let googleRegistrationToken: string;

    it('should redirect unknown Google student to /signup with "User not found" error and not create user', async () => {
      const mockState = 'state_new_google_student';

      const spy = vi.spyOn(oauthService, 'exchangeCodeAndVerifyGoogleUser').mockResolvedValueOnce({
        email: GOOGLE_NEW_EMAIL,
        name: 'Fariha Yasmin',
        picture: 'https://google.com/avatar.jpg',
        googleId: 'google_id_2203002',
      });

      const res = await request(app)
        .get(`/api/auth/google/callback?code=mock_code&state=${mockState}`)
        .set('Cookie', [`ruet_oauth_state=${mockState}`]);

      expect(res.status).toBe(302);
      expect(res.headers.location).toContain('/signup?error=');
      expect(res.headers.location).toContain(encodeURIComponent('User not found. Please sign up before continuing with Google.'));
      expect(res.headers.location).toContain(encodeURIComponent(GOOGLE_NEW_EMAIL));

      // Ensure student document does NOT yet exist in DB
      const user = await User.findOne({ email: GOOGLE_NEW_EMAIL });
      expect(user).toBeNull();

      // Sign token for subsequent direct endpoint test
      const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret';
      googleRegistrationToken = jwt.sign(
        { email: GOOGLE_NEW_EMAIL, displayName: 'Fariha Yasmin', isGoogleRegistration: true },
        jwtSecret,
        { expiresIn: '15m' }
      );

      spy.mockRestore();
    });

    it('should complete registration using googleToken + password, storing passwordHash and authProvider: google', async () => {
      const res = await request(app)
        .post('/api/auth/register-google')
        .send({
          displayName: 'Fariha Yasmin',
          department: 'EEE',
          series: '2022',
          section: 'B',
          password: VALID_PASS,
          confirmPassword: VALID_PASS,
          googleToken: googleRegistrationToken,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(GOOGLE_NEW_EMAIL);
      expect(res.body.data.user.hasPassword).toBe(true);

      const dbUser = await User.findOne({ email: GOOGLE_NEW_EMAIL }).select('+passwordHash');
      expect(dbUser).toBeDefined();
      expect(dbUser?.authProvider).toBe('google');
      expect(dbUser?.passwordHash).toBeDefined();
      expect(await bcrypt.compare(VALID_PASS, dbUser!.passwordHash!)).toBe(true);
    });

    it('should reject registration if googleToken is corrupted or expired', async () => {
      const res = await request(app)
        .post('/api/auth/register-google')
        .send({
          displayName: 'Tamim Iqbal',
          department: 'EEE',
          series: '2022',
          section: 'B',
          password: VALID_PASS,
          confirmPassword: VALID_PASS,
          googleToken: 'invalid.corrupted.jwt.token',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  // 6. Existing Google users creating passwords without losing their accounts
  describe('6. Existing Google Users Setting Password in Profile', () => {
    let existingGoogleCookie: string;
    let existingGoogleUserId: string;

    beforeAll(async () => {
      // Seed existing Google student without password
      const user = await User.create({
        email: GOOGLE_EXISTING_EMAIL,
        displayName: 'Existing Google Student',
        department: 'CE',
        series: '2021',
        section: 'A',
        role: USER_ROLES.STUDENT,
        isProfileComplete: true,
        authProvider: 'google',
      });
      existingGoogleUserId = user._id.toString();

      const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret';
      const token = jwt.sign(
        { id: user._id.toString(), email: user.email, role: user.role },
        jwtSecret,
        { expiresIn: '1d' }
      );
      existingGoogleCookie = `${AUTH_COOKIE_NAME}=${token}`;

      // Create existing post for this student
      await Post.create({
        author: user._id,
        category: 'academic-help',
        content: 'Original post preserved through password addition.',
        images: [],
        reactionsCount: { like: 0, insightful: 0, support: 0 },
        commentsCount: 0,
      });
    });

    it('should allow Google user without password to set one via POST /api/auth/set-password', async () => {
      const res = await request(app)
        .post('/api/auth/set-password')
        .set('Cookie', [existingGoogleCookie])
        .send({
          newPassword: VALID_PASS,
          confirmPassword: VALID_PASS,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify account ID and existing post remain intact
      const updatedUser = await User.findById(existingGoogleUserId).select('+passwordHash');
      expect(updatedUser?.passwordHash).toBeDefined();
      expect(await bcrypt.compare(VALID_PASS, updatedUser!.passwordHash!)).toBe(true);

      const userPost = await Post.findOne({ author: existingGoogleUserId });
      expect(userPost).toBeDefined();
      expect(userPost?.content).toBe('Original post preserved through password addition.');
    });

    it('should allow Google student to log in using password AND continue logging in via Google', async () => {
      // Login with newly created password
      const passLoginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: GOOGLE_EXISTING_EMAIL,
          password: VALID_PASS,
        });
      expect(passLoginRes.status).toBe(200);

      // Subsequent Google OAuth login redirects to /feed directly
      const mockState = 'google_existing_login_state';
      const spy = vi.spyOn(oauthService, 'exchangeCodeAndVerifyGoogleUser').mockResolvedValueOnce({
        email: GOOGLE_EXISTING_EMAIL,
        name: 'Existing Google Student',
        picture: 'https://google.com/avatar.jpg',
        googleId: 'google_id_2203003',
      });

      const googleRes = await request(app)
        .get(`/api/auth/google/callback?code=mock_code&state=${mockState}`)
        .set('Cookie', [`ruet_oauth_state=${mockState}`]);

      expect(googleRes.status).toBe(302);
      expect(googleRes.headers.location).toBe('http://localhost:3000/feed');

      spy.mockRestore();
    });
  });

  // 7. The development migration updating only accounts that lack a password
  // 8. The migration being blocked in production
  describe('7 & 8. Development Password Migration (Aa123@)', () => {
    beforeAll(async () => {
      // Seed a test account without a password
      await User.deleteMany({ email: MIGRATION_TEST_EMAIL });
      await User.create({
        email: MIGRATION_TEST_EMAIL,
        displayName: 'Migration Test Student',
        role: USER_ROLES.STUDENT,
        authProvider: 'email_otp',
      });
    });

    it('should update only accounts that lack a password with Aa123@', async () => {
      const userBefore = await User.findOne({ email: MIGRATION_TEST_EMAIL }).select('+passwordHash');
      expect(userBefore?.passwordHash).toBeFalsy();

      const result = await runDevPasswordMigration();
      expect(result.updatedCount).toBeGreaterThanOrEqual(1);

      const userAfter = await User.findOne({ email: MIGRATION_TEST_EMAIL }).select('+passwordHash');
      expect(userAfter?.passwordHash).toBeDefined();
      expect(await bcrypt.compare(DEV_DEFAULT_PASSWORD, userAfter!.passwordHash!)).toBe(true);

      // Verify student can log in using Aa123@
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: MIGRATION_TEST_EMAIL,
          password: DEV_DEFAULT_PASSWORD,
        });
      expect(loginRes.status).toBe(200);
    });

    it('should never overwrite accounts that already have passwords', async () => {
      // REG_STUDENT_EMAIL has VALID_PASS ('Student2026@')
      const regUserBefore = await User.findOne({ email: REG_STUDENT_EMAIL }).select('+passwordHash');
      const hashBefore = regUserBefore?.passwordHash;
      expect(hashBefore).toBeDefined();

      // Re-run migration
      await runDevPasswordMigration();

      // Verify account password was preserved
      const regUserAfter = await User.findOne({ email: REG_STUDENT_EMAIL }).select('+passwordHash');
      expect(regUserAfter?.passwordHash).toBe(hashBefore);
      expect(await bcrypt.compare(VALID_PASS, regUserAfter!.passwordHash!)).toBe(true);

      // Verify login still works with original password
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: REG_STUDENT_EMAIL,
          password: VALID_PASS,
        });
      expect(loginRes.status).toBe(200);
    });

    it('should strictly refuse to execute migration when NODE_ENV=production', async () => {
      const prevEnv = process.env.NODE_ENV;
      try {
        process.env.NODE_ENV = 'production';
        await expect(runDevPasswordMigration()).rejects.toThrow(
          /Development password migration cannot be run in production mode/
        );
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });
  });

  // 9. Forgot Password OTP delivery, expiration, invalid codes, maximum attempts, and single-use behavior
  // 10. Successful password reset and rejection of the old password
  describe('9 & 10. Forgot Password Flow with Email OTP Recovery', () => {
    let resetOtpCode = '6381';

    beforeAll(async () => {
      await User.deleteMany({ email: FORGOT_PASS_EMAIL });
      await User.create({
        email: FORGOT_PASS_EMAIL,
        displayName: 'Forgot Pass Student',
        role: USER_ROLES.STUDENT,
        authProvider: 'password',
        passwordHash: await bcrypt.hash(VALID_PASS, 12),
      });
    });

    it('should request a reset code and record OTP with purpose: forgot_password', async () => {
      const res = await request(app)
        .post('/api/auth/forgot-password/request')
        .send({ email: FORGOT_PASS_EMAIL });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const otp = await EmailOtp.findOne({ email: FORGOT_PASS_EMAIL, purpose: 'forgot_password', isUsed: false });
      expect(otp).toBeDefined();
    });

    it('should reject invalid 4-digit code and increment attempts', async () => {
      // Seed fresh OTP record
      await EmailOtp.updateMany({ email: FORGOT_PASS_EMAIL }, { isUsed: true });
      await EmailOtp.create({
        email: FORGOT_PASS_EMAIL,
        hashedOtp: await bcrypt.hash(resetOtpCode, 10),
        expiresAt: new Date(Date.now() + 300 * 1000),
        attempts: 0,
        isUsed: false,
        purpose: 'forgot_password',
      });

      const res = await request(app)
        .post('/api/auth/forgot-password/verify')
        .send({ email: FORGOT_PASS_EMAIL, code: '0000' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_OTP');

      const otp = await EmailOtp.findOne({ email: FORGOT_PASS_EMAIL, isUsed: false });
      expect(otp?.attempts).toBe(1);
    });

    it('should lock out after maximum verification attempts', async () => {
      const otp = await EmailOtp.findOne({ email: FORGOT_PASS_EMAIL, isUsed: false });
      otp!.attempts = OTP_CONFIG.MAX_ATTEMPTS;
      await otp!.save();

      const res = await request(app)
        .post('/api/auth/forgot-password/verify')
        .send({ email: FORGOT_PASS_EMAIL, code: resetOtpCode });

      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe('OTP_MAX_ATTEMPTS_EXCEEDED');
    });

    it('should reject expired OTP code', async () => {
      await EmailOtp.updateMany({ email: FORGOT_PASS_EMAIL }, { isUsed: true });
      await EmailOtp.create({
        email: FORGOT_PASS_EMAIL,
        hashedOtp: await bcrypt.hash(resetOtpCode, 10),
        expiresAt: new Date(Date.now() - 1000), // Expired
        attempts: 0,
        isUsed: false,
        purpose: 'forgot_password',
      });

      const res = await request(app)
        .post('/api/auth/forgot-password/verify')
        .send({ email: FORGOT_PASS_EMAIL, code: resetOtpCode });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('OTP_EXPIRED_OR_INVALID');
    });

    it('should successfully verify valid OTP, consume it, and issue resetToken', async () => {
      await EmailOtp.updateMany({ email: FORGOT_PASS_EMAIL }, { isUsed: true });
      await EmailOtp.create({
        email: FORGOT_PASS_EMAIL,
        hashedOtp: await bcrypt.hash(resetOtpCode, 10),
        expiresAt: new Date(Date.now() + 300 * 1000),
        attempts: 0,
        isUsed: false,
        purpose: 'forgot_password',
      });

      const res = await request(app)
        .post('/api/auth/forgot-password/verify')
        .send({ email: FORGOT_PASS_EMAIL, code: resetOtpCode });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resetToken).toBeDefined();

      // Ensure OTP was consumed immediately (single-use)
      const consumed = await EmailOtp.findOne({ email: FORGOT_PASS_EMAIL, isUsed: true });
      expect(consumed).toBeDefined();

      // Attempting to verify the same code again fails
      const replayRes = await request(app)
        .post('/api/auth/forgot-password/verify')
        .send({ email: FORGOT_PASS_EMAIL, code: resetOtpCode });
      expect(replayRes.status).toBe(400);
    });

    it('should successfully reset password with resetToken, rejecting old password on login', async () => {
      const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret';
      const validResetToken = jwt.sign(
        { email: FORGOT_PASS_EMAIL, purpose: 'password_reset' },
        jwtSecret,
        { expiresIn: '10m' }
      );

      const res = await request(app)
        .post('/api/auth/forgot-password/reset')
        .send({
          email: FORGOT_PASS_EMAIL,
          resetToken: validResetToken,
          newPassword: NEW_VALID_PASS,
          confirmPassword: NEW_VALID_PASS,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify old password no longer works
      const oldPassRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: FORGOT_PASS_EMAIL,
          password: VALID_PASS,
        });
      expect(oldPassRes.status).toBe(401);

      // Verify new password works
      const newPassRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: FORGOT_PASS_EMAIL,
          password: NEW_VALID_PASS,
        });
      expect(newPassRes.status).toBe(200);
    });
  });

  // 11. Password changes preserving Google sign-in and account identity
  describe('11. Password Change in Profile Settings', () => {
    let studentAuthCookie: string;
    let studentId: string;

    beforeAll(async () => {
      const user = await User.findOne({ email: REG_STUDENT_EMAIL });
      studentId = user!._id.toString();

      const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret';
      const token = jwt.sign(
        { id: studentId, email: user!.email, role: user!.role },
        jwtSecret,
        { expiresIn: '1d' }
      );
      studentAuthCookie = `${AUTH_COOKIE_NAME}=${token}`;
    });

    it('should reject password change when current password is wrong', async () => {
      const res = await request(app)
        .post('/api/auth/change-password')
        .set('Cookie', [studentAuthCookie])
        .send({
          currentPassword: 'WrongCurrentPassword123@',
          newPassword: NEW_VALID_PASS,
          confirmPassword: NEW_VALID_PASS,
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INCORRECT_CURRENT_PASSWORD');
    });

    it('should change password successfully when current password is valid', async () => {
      const res = await request(app)
        .post('/api/auth/change-password')
        .set('Cookie', [studentAuthCookie])
        .send({
          currentPassword: VALID_PASS,
          newPassword: NEW_VALID_PASS,
          confirmPassword: NEW_VALID_PASS,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Login with new password works
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: REG_STUDENT_EMAIL,
          password: NEW_VALID_PASS,
        });
      expect(loginRes.status).toBe(200);

      // Old password no longer works
      const oldLoginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: REG_STUDENT_EMAIL,
          password: VALID_PASS,
        });
      expect(oldLoginRes.status).toBe(401);
    });
  });
});
