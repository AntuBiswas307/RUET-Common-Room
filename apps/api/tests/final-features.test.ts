import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/index';
import { User } from '../src/models/User';
import { Post } from '../src/models/Post';
import { Comment } from '../src/models/Comment';
import { Notification } from '../src/models/Notification';
import { Media } from '../src/models/Media';
import { ModerationAudit } from '../src/models/ModerationAudit';
import { PendingRegistration } from '../src/models/PendingRegistration';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import * as blobService from '../src/services/blob';
import jwt from 'jsonwebtoken';
import { AUTH_COOKIE_NAME } from '../src/middleware/auth';
import { USER_ROLES } from '@ruet/shared';

describe('Final Implementation Verification — Notifications, Pagination, Guest Media, 4-Digit Signup & Super Admin', () => {
  let studentUser: any;
  let superAdminUser: any;
  let otherStudentUser: any;
  let studentCookie: string;
  let superAdminCookie: string;
  let otherStudentCookie: string;
  const JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';

  beforeAll(async () => {
    await connectDatabase();

    // Clean up test collections
    await User.deleteMany({ email: { $regex: /finaltest|220100|2201099|2205001/i } });
    await Post.deleteMany({ content: { $regex: /finaltest/i } });
    await Notification.deleteMany({});
    await PendingRegistration.deleteMany({});
    await Media.deleteMany({ pathname: { $regex: /finaltest/i } });

    vi.spyOn(blobService, 'getPrivateBlobData').mockResolvedValue({
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      contentType: 'image/png',
    });

    // Create a regular student
    studentUser = await User.create({
      email: '2201001@student.ruet.ac.bd',
      displayName: 'FinalTest Student',
      department: 'CSE',
      series: '2022',
      section: 'A',
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'password',
    });

    // Create another student
    otherStudentUser = await User.create({
      email: '2201002@student.ruet.ac.bd',
      displayName: 'Other FinalTest Student',
      department: 'EEE',
      series: '2022',
      section: 'B',
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'password',
    });

    // Use existing Super Admin or create one if none exists
    superAdminUser = await User.findOne({ role: USER_ROLES.SUPERADMIN });
    if (!superAdminUser) {
      superAdminUser = await User.create({
        email: '2201099@student.ruet.ac.bd',
        displayName: 'Super Admin User',
        department: 'CSE',
        series: '2022',
        section: 'A',
        role: USER_ROLES.SUPERADMIN,
        isProfileComplete: true,
        authProvider: 'password',
      });
    }

    // Generate cookies
    const studentToken = jwt.sign(
      { id: studentUser._id.toString(), email: studentUser.email, role: studentUser.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    studentCookie = `${AUTH_COOKIE_NAME}=${studentToken}`;

    const otherToken = jwt.sign(
      { id: otherStudentUser._id.toString(), email: otherStudentUser.email, role: otherStudentUser.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    otherStudentCookie = `${AUTH_COOKIE_NAME}=${otherToken}`;

    const adminToken = jwt.sign(
      { id: superAdminUser._id.toString(), email: superAdminUser.email, role: superAdminUser.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    superAdminCookie = `${AUTH_COOKIE_NAME}=${adminToken}`;
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: /220100|2201099/ } });
    await Post.deleteMany({ content: { $regex: /finaltest/i } });
    await Notification.deleteMany({});
    await PendingRegistration.deleteMany({});
    await disconnectDatabase();
  });

  describe('Phase 3: 2-Step Sign Up with 4-Digit Verification & 4-Digit Series', () => {
    it('should reject signup initiate with non-4-digit series', async () => {
      const res = await request(app)
        .post('/api/auth/signup/initiate')
        .send({
          displayName: 'Test Student',
          email: '2205001@student.ruet.ac.bd',
          password: 'Password1@',
          confirmPassword: 'Password1@',
          series: '22', // Invalid: only 2 digits
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should initiate signup with exactly 4-digit series and dispatch code', async () => {
      const res = await request(app)
        .post('/api/auth/signup/initiate')
        .send({
          displayName: 'New Registrant',
          email: '2205001@student.ruet.ac.bd',
          password: 'Password1@',
          confirmPassword: 'Password1@',
          department: 'CSE',
          series: '2022',
          section: 'A',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const pending = await PendingRegistration.findOne({ email: '2205001@student.ruet.ac.bd' });
      expect(pending).toBeDefined();
      expect(pending?.displayName).toBe('New Registrant');
      expect(pending?.series).toBe('2022');
      expect(pending?.codeHash).toBeDefined();
    });

    it('should verify 4-digit code and activate student account', async () => {
      // Find pending registration and create known code hash
      const pending = await PendingRegistration.findOne({ email: '2205001@student.ruet.ac.bd' });
      expect(pending).toBeDefined();

      const bcrypt = await import('bcryptjs');
      const testCode = '4829';
      pending!.codeHash = await bcrypt.hash(testCode, 10);
      await pending!.save();

      const res = await request(app)
        .post('/api/auth/signup/verify')
        .send({
          email: '2205001@student.ruet.ac.bd',
          code: testCode,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('2205001@student.ruet.ac.bd');
      expect(res.body.data.user.hasPassword).toBe(true);

      // Verify pending record removed and User activated
      const pendingAfter = await PendingRegistration.findOne({ email: '2205001@student.ruet.ac.bd' });
      expect(pendingAfter).toBeNull();

      const userInDb = await User.findOne({ email: '2205001@student.ruet.ac.bd' });
      expect(userInDb).toBeDefined();
      expect(userInDb?.isProfileComplete).toBe(true);
    });
  });

  describe('Phase 4: In-app Notifications API', () => {
    it('should return empty notifications list initially for user', async () => {
      const res = await request(app)
        .get('/api/notifications')
        .set('Cookie', [studentCookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.notifications)).toBe(true);
      expect(res.body.data.unreadCount).toBe(0);
    });

    it('should create notification on post reaction and retrieve it with unread count', async () => {
      // Create a post by studentUser
      const post = await Post.create({
        author: studentUser._id,
        content: 'Finaltest Notification Post Content',
        category: 'academic-help',
        moderationStatus: 'approved',
      });

      // otherStudentUser reacts to studentUser's post
      await request(app)
        .post(`/api/posts/${post._id}/reactions`)
        .set('Cookie', [otherStudentCookie])
        .send({ type: 'like' });

      // studentUser checks notifications
      const res = await request(app)
        .get('/api/notifications')
        .set('Cookie', [studentCookie]);

      expect(res.status).toBe(200);
      expect(res.body.data.unreadCount).toBeGreaterThanOrEqual(1);

      const notif = res.body.data.notifications[0];
      expect(notif).toBeDefined();
      expect(notif.type).toBe('post_like');
      expect(notif.actor.displayName).toBe('Other FinalTest Student');
      expect(notif.isRead).toBe(false);

      // Mark single notification as read
      const markRes = await request(app)
        .patch(`/api/notifications/${notif.id}/read`)
        .set('Cookie', [studentCookie]);

      expect(markRes.status).toBe(200);
      expect(markRes.body.data.isRead).toBe(true);
      expect(markRes.body.data.unreadCount).toBe(0);
    });

    it('should mark all notifications as read via read-all endpoint', async () => {
      // Create another notification
      await Notification.create({
        recipient: studentUser._id,
        actor: otherStudentUser._id,
        type: 'post_comment',
        entityId: 'dummy-id',
        entityType: 'post',
        content: 'commented on your post',
        isRead: false,
      });

      const res = await request(app)
        .patch('/api/notifications/read-all')
        .set('Cookie', [studentCookie]);

      expect(res.status).toBe(200);
      expect(res.body.data.unreadCount).toBe(0);
    });
  });

  describe('Phase 5: Guest Access to Public Images vs Private Media', () => {
    it('should allow guest (no cookies) to view public post images and avatars', async () => {
      const pathname = 'ruet-common-room/avatars/finaltest-avatar.png';

      await Media.create({
        uploaderId: studentUser._id,
        pathname,
        rawUrl: `https://fakeblob.com/${pathname}`,
        folder: 'avatars',
        accessScope: 'public_student',
        sizeBytes: 1024,
        contentType: 'image/png',
      });

      // Call GET /api/media/file without cookies
      const res = await request(app)
        .get(`/api/media/file?pathname=${encodeURIComponent(pathname)}`);

      // Mock returns 200 buffer
      expect([200, 304]).toContain(res.status);
    });

    it('should strictly reject guest from accessing private chat attachments with 401', async () => {
      const chatPathname = 'ruet-common-room/chat/finaltest-secret.png';

      await Media.create({
        uploaderId: studentUser._id,
        pathname: chatPathname,
        rawUrl: `https://fakeblob.com/${chatPathname}`,
        folder: 'chat',
        accessScope: 'conversation',
        sizeBytes: 1024,
        contentType: 'image/png',
      });

      // Guest access without cookie
      const res = await request(app)
        .get(`/api/media/file?pathname=${encodeURIComponent(chatPathname)}`);

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  describe('Phase 6: Feed Pagination (12 Posts Per Page Maximum)', () => {
    it('should strictly clamp limit to a maximum of 12 posts per page', async () => {
      const res = await request(app)
        .get('/api/posts?limit=50');

      expect(res.status).toBe(200);
      expect(res.body.meta.limit).toBe(12);
      expect(res.body.data.posts.length).toBeLessThanOrEqual(12);
    });
  });

  describe('Phase 7: Super Admin Moderation', () => {
    it('should allow Super Admin to delete any student post with ModerationAudit', async () => {
      const post = await Post.create({
        author: otherStudentUser._id,
        content: 'Finaltest Post To Be Moderated',
        category: 'general-discussion',
        moderationStatus: 'approved',
      });

      // Super admin deletes other student's post
      const res = await request(app)
        .delete(`/api/posts/${post._id}`)
        .set('Cookie', [superAdminCookie])
        .send({ reason: 'Inappropriate content violates guidelines' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Verify post was deleted from DB
      const postInDb = await Post.findById(post._id);
      expect(postInDb).toBeNull();

      // Verify ModerationAudit entry was created
      const audit = await ModerationAudit.findOne({ targetId: post._id });
      expect(audit).toBeDefined();
      expect(audit?.admin.toString()).toBe(superAdminUser._id.toString());
      expect(audit?.action).toBe('delete_post');
    });

    it('should reject a regular student from deleting another student post with 403', async () => {
      const post = await Post.create({
        author: otherStudentUser._id,
        content: 'Finaltest Protected Post',
        category: 'general-discussion',
        moderationStatus: 'approved',
      });

      const res = await request(app)
        .delete(`/api/posts/${post._id}`)
        .set('Cookie', [studentCookie]); // regular student, not author

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });
  });
});
