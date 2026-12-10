import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { app } from '../src/index';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { User } from '../src/models/User';
import { Post } from '../src/models/Post';
import { Comment } from '../src/models/Comment';
import { Reaction } from '../src/models/Reaction';
import { CommentReaction } from '../src/models/CommentReaction';
import { EmailOtp } from '../src/models/EmailOtp';
import { Media } from '../src/models/Media';
import { AUTH_COOKIE_NAME } from '../src/middleware/auth';
import { runDevPasswordMigration, DEV_DEFAULT_PASSWORD } from '../scripts/migrate-dev-passwords';
import {
  passwordSchema,
  checkPasswordRules,
  USER_ROLES,
  PASSWORD_RULES,
} from '@ruet/shared';

const TEST_STUDENT_EMAIL = '2101001@student.ruet.ac.bd';
const TEST_PEER_EMAIL = '2101002@student.ruet.ac.bd';
const TEST_SUPERADMIN_EMAIL = '2101999@student.ruet.ac.bd';
const VALID_PASSWORD = 'Password123@';
const NEW_VALID_PASSWORD = 'NewPassword456#';

describe('Password Policy & Password Validation (Shared Schema)', () => {
  it('should accept passwords meeting all requirements (6+ chars, upper, lower, number, symbol)', () => {
    expect(passwordSchema.safeParse('Aa123@').success).toBe(true);
    expect(passwordSchema.safeParse('Password123!').success).toBe(true);
    expect(passwordSchema.safeParse('Ruet2026#').success).toBe(true);

    const check = checkPasswordRules('Aa123@');
    expect(check.valid).toBe(true);
    expect(check.hasMinLength).toBe(true);
    expect(check.hasUppercase).toBe(true);
    expect(check.hasLowercase).toBe(true);
    expect(check.hasNumber).toBe(true);
    expect(check.hasSymbol).toBe(true);
    expect(check.errors.length).toBe(0);
  });

  it('should reject passwords shorter than 6 characters', () => {
    const res = passwordSchema.safeParse('Aa1@');
    expect(res.success).toBe(false);

    const check = checkPasswordRules('Aa1@');
    expect(check.valid).toBe(false);
    expect(check.hasMinLength).toBe(false);
    expect(check.errors).toContain('At least 6 characters');
  });

  it('should reject passwords lacking an uppercase English letter', () => {
    const res = passwordSchema.safeParse('aa123@');
    expect(res.success).toBe(false);

    const check = checkPasswordRules('aa123@');
    expect(check.valid).toBe(false);
    expect(check.hasUppercase).toBe(false);
    expect(check.errors).toContain('At least one uppercase English letter (A-Z)');
  });

  it('should reject passwords lacking a lowercase English letter', () => {
    const res = passwordSchema.safeParse('AA123@');
    expect(res.success).toBe(false);

    const check = checkPasswordRules('AA123@');
    expect(check.valid).toBe(false);
    expect(check.hasLowercase).toBe(false);
    expect(check.errors).toContain('At least one lowercase English letter (a-z)');
  });

  it('should reject passwords lacking a numeric digit', () => {
    const res = passwordSchema.safeParse('Aaaaa@');
    expect(res.success).toBe(false);

    const check = checkPasswordRules('Aaaaa@');
    expect(check.valid).toBe(false);
    expect(check.hasNumber).toBe(false);
    expect(check.errors).toContain('At least one number (0-9)');
  });

  it('should reject passwords lacking a symbol or special character', () => {
    const res = passwordSchema.safeParse('Aa1234');
    expect(res.success).toBe(false);

    const check = checkPasswordRules('Aa1234');
    expect(check.valid).toBe(false);
    expect(check.hasSymbol).toBe(false);
    expect(check.errors).toContain('At least one symbol or special character');
  });
});

describe('Password Authentication, Management & Account Deletion API', () => {
  let studentCookie: string;
  let peerCookie: string;
  let superadminCookie: string;

  beforeAll(async () => {
    await connectDatabase();

    // Clean up test data
    const emails = [TEST_STUDENT_EMAIL, TEST_PEER_EMAIL, TEST_SUPERADMIN_EMAIL];
    await User.deleteMany({ email: { $in: emails } });
    await EmailOtp.deleteMany({ email: { $in: emails } });

    // Seed passwordless student (e.g. registered via Google OAuth or OTP)
    const studentUser = await User.create({
      email: TEST_STUDENT_EMAIL,
      displayName: 'Test Student One',
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'google',
    });

    const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret';
    const studentToken = jwt.sign(
      { id: studentUser._id.toString(), email: studentUser.email, role: studentUser.role },
      jwtSecret,
      { expiresIn: '1d' }
    );
    studentCookie = `${AUTH_COOKIE_NAME}=${studentToken}`;

    // Seed peer user
    const peerUser = await User.create({
      email: TEST_PEER_EMAIL,
      displayName: 'Peer Student',
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'email_otp',
    });
    const peerToken = jwt.sign(
      { id: peerUser._id.toString(), email: peerUser.email, role: peerUser.role },
      jwtSecret,
      { expiresIn: '1d' }
    );
    peerCookie = `${AUTH_COOKIE_NAME}=${peerToken}`;
  });

  afterAll(async () => {
    const emails = [TEST_STUDENT_EMAIL, TEST_PEER_EMAIL, TEST_SUPERADMIN_EMAIL];
    const users = await User.find({ email: { $in: emails } });
    const userIds = users.map((u) => u._id);
    await Post.deleteMany({ author: { $in: userIds } });
    await Comment.deleteMany({ author: { $in: userIds } });
    await Reaction.deleteMany({ userId: { $in: userIds } });
    await CommentReaction.deleteMany({ userId: { $in: userIds } });
    await User.deleteMany({ email: { $in: emails } });
    await EmailOtp.deleteMany({ email: { $in: emails } });
    await disconnectDatabase();
  });

  describe('1. Password Creation for Google / Passwordless Accounts', () => {
    it('should show hasPassword: false and passwordSetupRequired: true initially', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', [studentCookie]);

      expect(res.status).toBe(200);
      expect(res.body.data.user.hasPassword).toBe(false);
      expect(res.body.data.user.passwordSetupRequired).toBe(true);
      expect(res.body.data.user.passwordHash).toBeUndefined();
    });

    it('should reject setting password with weak password failing policy', async () => {
      const res = await request(app)
        .post('/api/auth/set-password')
        .set('Cookie', [studentCookie])
        .send({
          newPassword: 'weak',
          confirmPassword: 'weak',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject setting password when confirmPassword does not match', async () => {
      const res = await request(app)
        .post('/api/auth/set-password')
        .set('Cookie', [studentCookie])
        .send({
          newPassword: VALID_PASSWORD,
          confirmPassword: 'DifferentPassword123@',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should successfully set password for authenticated Google user and store bcrypt hash', async () => {
      const res = await request(app)
        .post('/api/auth/set-password')
        .set('Cookie', [studentCookie])
        .send({
          newPassword: VALID_PASSWORD,
          confirmPassword: VALID_PASSWORD,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify in DB that hash is stored and never plaintext
      const user = await User.findOne({ email: TEST_STUDENT_EMAIL }).select('+passwordHash');
      expect(user?.passwordHash).toBeDefined();
      expect(user?.passwordHash).not.toBe(VALID_PASSWORD);
      expect(user?.passwordHash).toMatch(/^\$2[aby]\$\d+\$/);
      expect(await bcrypt.compare(VALID_PASSWORD, user!.passwordHash!)).toBe(true);
    });

    it('should now report hasPassword: true and passwordSetupRequired: false', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', [studentCookie]);

      expect(res.status).toBe(200);
      expect(res.body.data.user.hasPassword).toBe(true);
      expect(res.body.data.user.passwordSetupRequired).toBe(false);
      expect(res.body.data.user.passwordHash).toBeUndefined();
    });
  });

  describe('2. Password Login (POST /api/auth/login)', () => {
    it('should successfully log in with correct RUET email and password', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: TEST_STUDENT_EMAIL,
          password: VALID_PASSWORD,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe(TEST_STUDENT_EMAIL);
      expect(res.body.data.user.hasPassword).toBe(true);
      expect(res.body.data.user.passwordHash).toBeUndefined();

      // Verify HttpOnly cookie is set
      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      const authCookie = cookies.find((c: string) => c.startsWith(`${AUTH_COOKIE_NAME}=`));
      expect(authCookie).toBeDefined();
      expect(authCookie).toContain('HttpOnly');
    });

    it('should reject incorrect password with explicit INCORRECT_PASSWORD error code', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: TEST_STUDENT_EMAIL,
          password: 'WrongPassword123!',
        });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
      expect(res.body.error.message).toBe('Incorrect password. Please try again.');
      // Never expose credentials or sensitive debugging information
      expect(res.body.error.details).toBeUndefined();
    });

    it('should reject non-existent user with explicit USER_NOT_FOUND error code and signup advice', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: '9999999@student.ruet.ac.bd',
          password: VALID_PASSWORD,
        });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('USER_NOT_FOUND');
      expect(res.body.error.message).toBe('User not found. Please sign up to create an account.');
      // Never expose credentials or sensitive debugging information
      expect(res.body.error.details).toBeUndefined();
    });

    it('should reject non-RUET emails with 400', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'notstudent@gmail.com',
          password: VALID_PASSWORD,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });

  describe('3. Change Password (POST /api/auth/change-password)', () => {
    it('should reject change password if current password is incorrect', async () => {
      const res = await request(app)
        .post('/api/auth/change-password')
        .set('Cookie', [studentCookie])
        .send({
          currentPassword: 'WrongCurrentPassword123!',
          newPassword: NEW_VALID_PASSWORD,
          confirmPassword: NEW_VALID_PASSWORD,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.message).toContain('Incorrect current password');
    });

    it('should reject change password if new password does not meet policy rules', async () => {
      const res = await request(app)
        .post('/api/auth/change-password')
        .set('Cookie', [studentCookie])
        .send({
          currentPassword: VALID_PASSWORD,
          newPassword: 'short',
          confirmPassword: 'short',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should successfully update password when current password is verified', async () => {
      const res = await request(app)
        .post('/api/auth/change-password')
        .set('Cookie', [studentCookie])
        .send({
          currentPassword: VALID_PASSWORD,
          newPassword: NEW_VALID_PASSWORD,
          confirmPassword: NEW_VALID_PASSWORD,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.message).toContain('Password updated successfully');

      // Verify old password no longer works
      const oldLogin = await request(app)
        .post('/api/auth/login')
        .send({
          email: TEST_STUDENT_EMAIL,
          password: VALID_PASSWORD,
        });
      expect(oldLogin.status).toBe(401);

      // Verify new password works
      const newLogin = await request(app)
        .post('/api/auth/login')
        .send({
          email: TEST_STUDENT_EMAIL,
          password: NEW_VALID_PASSWORD,
        });
      expect(newLogin.status).toBe(200);
    });
  });

  describe('4. Forgot Password Flow with RUET Email OTP', () => {
    it('should request 4-digit reset code via POST /api/auth/forgot-password/request', async () => {
      const res = await request(app)
        .post('/api/auth/forgot-password/request')
        .send({ email: TEST_STUDENT_EMAIL });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const record = await EmailOtp.findOne({ email: TEST_STUDENT_EMAIL, purpose: 'forgot_password', isUsed: false });
      expect(record).toBeDefined();
      expect(record?.hashedOtp).toBeDefined();
    });

    it('should reject reset password with invalid 4-digit code', async () => {
      const res = await request(app)
        .post('/api/auth/forgot-password/reset')
        .send({
          email: TEST_STUDENT_EMAIL,
          code: '0000',
          newPassword: 'ResetPassword999@',
          confirmPassword: 'ResetPassword999@',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should successfully reset password with valid OTP code', async () => {
      // Simulate known OTP for test
      const testCode = '4321';
      const hashedOtp = await bcrypt.hash(testCode, 10);
      await EmailOtp.create({
        email: TEST_STUDENT_EMAIL,
        hashedOtp,
        expiresAt: new Date(Date.now() + 600000),
        attempts: 0,
        isUsed: false,
        purpose: 'forgot_password',
      });

      const RESET_PASSWORD = 'BrandNewPassword789$';
      const res = await request(app)
        .post('/api/auth/forgot-password/reset')
        .send({
          email: TEST_STUDENT_EMAIL,
          code: testCode,
          newPassword: RESET_PASSWORD,
          confirmPassword: RESET_PASSWORD,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify login with newly reset password
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: TEST_STUDENT_EMAIL,
          password: RESET_PASSWORD,
        });
      expect(loginRes.status).toBe(200);
    });
  });

  describe('5. Development Password Migration (scripts/migrate-dev-passwords.ts)', () => {
    it('should assign temporary password Aa123@ to existing test accounts lacking a password', async () => {
      // Ensure peer user has no password before migration test
      await User.updateOne({ email: TEST_PEER_EMAIL }, { $unset: { passwordHash: 1 } });
      const peerBefore = await User.findOne({ email: TEST_PEER_EMAIL }).select('+passwordHash');
      expect(peerBefore?.passwordHash).toBeFalsy();

      // Run migration
      const result = await runDevPasswordMigration();
      expect(result.updatedCount).toBeGreaterThanOrEqual(1);

      // Verify peer now has password hash
      const peerAfter = await User.findOne({ email: TEST_PEER_EMAIL }).select('+passwordHash');
      expect(peerAfter?.passwordHash).toBeDefined();
      expect(await bcrypt.compare(DEV_DEFAULT_PASSWORD, peerAfter!.passwordHash!)).toBe(true);

      // Peer can now log in using Aa123@
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({
          email: TEST_PEER_EMAIL,
          password: DEV_DEFAULT_PASSWORD,
        });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.success).toBe(true);
    });

    it('should be idempotent and skip accounts that already have passwords', async () => {
      const peerBefore = await User.findOne({ email: TEST_PEER_EMAIL }).select('+passwordHash');
      const hashBefore = peerBefore?.passwordHash;
      expect(hashBefore).toBeDefined();

      await runDevPasswordMigration();

      const peerAfter = await User.findOne({ email: TEST_PEER_EMAIL }).select('+passwordHash');
      expect(peerAfter?.passwordHash).toBe(hashBefore);
      expect(await bcrypt.compare(DEV_DEFAULT_PASSWORD, peerAfter!.passwordHash!)).toBe(true);
    });

    it('should strictly refuse to execute migration in production mode', async () => {
      const origEnv = process.env.NODE_ENV;
      try {
        process.env.NODE_ENV = 'production';
        await expect(runDevPasswordMigration()).rejects.toThrow(/production/i);
      } finally {
        process.env.NODE_ENV = origEnv;
      }
    });
  });

  describe('6. Account Deletion & Security Safeguards', () => {
    it('should prevent deleting the only super-admin account', async () => {
      // Ensure only 1 superadmin exists
      await User.deleteMany({ role: USER_ROLES.SUPERADMIN });
      const superadmin = await User.create({
        email: TEST_SUPERADMIN_EMAIL,
        displayName: 'Sole SuperAdmin',
        role: USER_ROLES.SUPERADMIN,
        isProfileComplete: true,
        passwordHash: await bcrypt.hash('AdminPass123@', 12),
      });

      const jwtSecret = process.env.JWT_SECRET || 'test-jwt-secret';
      const adminToken = jwt.sign(
        { id: superadmin._id.toString(), email: superadmin.email, role: superadmin.role },
        jwtSecret,
        { expiresIn: '1d' }
      );
      superadminCookie = `${AUTH_COOKIE_NAME}=${adminToken}`;

      const res = await request(app)
        .delete('/api/auth/account')
        .set('Cookie', [superadminCookie])
        .send({
          confirmationText: 'DELETE MY ACCOUNT',
          password: 'AdminPass123@',
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('CANNOT_DELETE_ONLY_SUPERADMIN');
    });

    it('should reject account deletion if confirmation text is missing or incorrect', async () => {
      const res = await request(app)
        .delete('/api/auth/account')
        .set('Cookie', [peerCookie])
        .send({
          confirmationText: 'delete me',
          password: DEV_DEFAULT_PASSWORD,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject account deletion if password reauthentication fails', async () => {
      const res = await request(app)
        .delete('/api/auth/account')
        .set('Cookie', [peerCookie])
        .send({
          confirmationText: 'DELETE MY ACCOUNT',
          password: 'IncorrectPassword123@',
        });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('INVALID_REAUTH');
    });

    it('should successfully delete account, cleanup authored posts & reactions, and revoke session', async () => {
      const peerUser = await User.findOne({ email: TEST_PEER_EMAIL });
      expect(peerUser).toBeDefined();

      // Create an authored post for peer
      const testPost = await Post.create({
        author: peerUser!._id,
        category: 'general-discussion',
        content: 'Test post authored by peer before deletion',
        images: [{ url: 'https://blob.example.com/test.jpg', pathname: 'ruet-common-room/posts/test.jpg', contentType: 'image/jpeg', sizeBytes: 100 }],
        reactionsCount: { like: 1, insightful: 0, support: 0 },
        commentsCount: 0,
      });

      // Create reaction by peer on another entity
      const peerReaction = await Reaction.create({
        userId: peerUser!._id,
        postId: testPost._id,
        type: 'like',
      });

      // Delete account
      const res = await request(app)
        .delete('/api/auth/account')
        .set('Cookie', [peerCookie])
        .send({
          confirmationText: 'DELETE MY ACCOUNT',
          password: DEV_DEFAULT_PASSWORD,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify user document is deleted
      const deletedUser = await User.findById(peerUser!._id);
      expect(deletedUser).toBeNull();

      // Verify authored post is cleaned up
      const deletedPost = await Post.findById(testPost._id);
      expect(deletedPost).toBeNull();

      // Verify reactions by user are deleted
      const deletedReaction = await Reaction.findById(peerReaction._id);
      expect(deletedReaction).toBeNull();

      // Verify session cookie is cleared
      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      const clearedCookie = cookies.find((c: string) => c.startsWith(`${AUTH_COOKIE_NAME}=;`));
      expect(clearedCookie).toBeDefined();

      // Verify login with deleted account fails
      const loginAttempt = await request(app)
        .post('/api/auth/login')
        .send({
          email: TEST_PEER_EMAIL,
          password: 'DevPassword999!',
        });
      expect(loginAttempt.status).toBe(404);
      expect(loginAttempt.body.error.code).toBe('USER_NOT_FOUND');
    });
  });
});

