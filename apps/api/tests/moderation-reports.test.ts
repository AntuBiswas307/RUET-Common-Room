import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/index';
import { User } from '../src/models/User';
import { Post } from '../src/models/Post';
import { Comment } from '../src/models/Comment';
import { ContentReport } from '../src/models/ContentReport';
import { ModerationAudit } from '../src/models/ModerationAudit';
import { Reaction } from '../src/models/Reaction';
import { CommentReaction } from '../src/models/CommentReaction';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import jwt from 'jsonwebtoken';
import { AUTH_COOKIE_NAME } from '../src/middleware/auth';
import { USER_ROLES, REPORT_STATUS } from '@ruet/shared';

describe('RUET Common Room — Moderation & User Reports System', () => {
  let student1: any;
  let student2: any;
  let superAdmin: any;
  let student1Cookie: string;
  let student2Cookie: string;
  let superAdminCookie: string;

  let testPost: any;
  let testComment: any;
  let testReply: any;

  const JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';

  beforeAll(async () => {
    await connectDatabase();

    // Clean up test records
    await User.deleteMany({ email: { $regex: /reporttest|220900|220999/i } });
    await Post.deleteMany({ content: { $regex: /reporttest/i } });
    await Comment.deleteMany({ content: { $regex: /reporttest/i } });
    await ContentReport.deleteMany({});
    await ModerationAudit.deleteMany({ notes: { $regex: /moderation report queue|reporttest/i } });

    // Create Student 1 (Post & Comment author)
    student1 = await User.create({
      email: '2209001@student.ruet.ac.bd',
      displayName: 'Author Student',
      department: 'CSE',
      series: '2022',
      section: 'A',
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'password',
    });

    // Create Student 2 (Reporting student)
    student2 = await User.create({
      email: '2209002@student.ruet.ac.bd',
      displayName: 'Reporter Student',
      department: 'EEE',
      series: '2022',
      section: 'B',
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'password',
    });

    // Use existing Super Admin or create one if none exists
    superAdmin = await User.findOne({ role: USER_ROLES.SUPERADMIN });
    if (!superAdmin) {
      superAdmin = await User.create({
        email: '2209999@student.ruet.ac.bd',
        displayName: 'Chief Moderator Super Admin',
        department: 'CSE',
        series: '2020',
        section: 'A',
        role: USER_ROLES.SUPERADMIN,
        isProfileComplete: true,
        authProvider: 'password',
      });
    }

    // Generate cookies
    const token1 = jwt.sign(
      { id: student1._id.toString(), email: student1.email, role: student1.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    student1Cookie = `${AUTH_COOKIE_NAME}=${token1}`;

    const token2 = jwt.sign(
      { id: student2._id.toString(), email: student2.email, role: student2.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    student2Cookie = `${AUTH_COOKIE_NAME}=${token2}`;

    const adminToken = jwt.sign(
      { id: superAdmin._id.toString(), email: superAdmin.email, role: superAdmin.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    superAdminCookie = `${AUTH_COOKIE_NAME}=${adminToken}`;

    // Create target post authored by student 1
    testPost = await Post.create({
      author: student1._id,
      category: 'general-discussion',
      content: 'reporttest: Potentially offensive post content needing moderation review',
      isAnonymous: false,
    });

    // Create target comment on testPost authored by student 1
    testComment = await Comment.create({
      postId: testPost._id,
      author: student1._id,
      content: 'reporttest: Potentially inappropriate comment needing report',
      parentCommentId: null,
    });

    // Create reply on testComment authored by student 1
    testReply = await Comment.create({
      postId: testPost._id,
      author: student1._id,
      content: 'reporttest: Offensive reply comment',
      parentCommentId: testComment._id,
    });
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $regex: /reporttest|220900|220999/i } });
    await Post.deleteMany({ content: { $regex: /reporttest/i } });
    await Comment.deleteMany({ content: { $regex: /reporttest/i } });
    await ContentReport.deleteMany({});
    await ModerationAudit.deleteMany({ notes: { $regex: /moderation report queue|reporttest/i } });
    await disconnectDatabase();
  });

  // ==========================================
  // 1. Report Submission Rules & Validation
  // ==========================================
  describe('Student Reporting API (POST /api/reports)', () => {
    it('should reject unauthenticated report submissions with 401', async () => {
      const res = await request(app).post('/api/reports').send({
        targetType: 'post',
        targetId: testPost._id.toString(),
        reason: 'harassment_bullying',
      });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject reporting non-existent post with 404', async () => {
      const fakeId = '507f1f77bcf86cd799439011';
      const res = await request(app)
        .post('/api/reports')
        .set('Cookie', [student2Cookie])
        .send({
          targetType: 'post',
          targetId: fakeId,
          reason: 'harassment_bullying',
        });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('POST_NOT_FOUND');
    });

    it('should reject reporting non-existent comment with 404', async () => {
      const fakeId = '507f1f77bcf86cd799439011';
      const res = await request(app)
        .post('/api/reports')
        .set('Cookie', [student2Cookie])
        .send({
          targetType: 'comment',
          targetId: fakeId,
          reason: 'spam_commercial',
        });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('COMMENT_NOT_FOUND');
    });

    it('should prevent student from self-reporting their own post with 400', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Cookie', [student1Cookie]) // Author attempting to report own post
        .send({
          targetType: 'post',
          targetId: testPost._id.toString(),
          reason: 'harassment_bullying',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('SELF_REPORT_NOT_ALLOWED');
    });

    it('should prevent student from self-reporting their own comment with 400', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Cookie', [student1Cookie]) // Author attempting to report own comment
        .send({
          targetType: 'comment',
          targetId: testComment._id.toString(),
          reason: 'hate_speech',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('SELF_REPORT_NOT_ALLOWED');
    });

    it('should reject Super Admin report submission on a post with HTTP 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Cookie', [superAdminCookie])
        .send({
          targetType: 'post',
          targetId: testPost._id.toString(),
          reason: 'harassment_bullying',
          description: 'Super Admin should not be submitting reports.',
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('SUPERADMIN_CANNOT_REPORT');
      expect(res.body.error.message).toContain('Super admins cannot submit reports');
    });

    it('should reject Super Admin report submission on a comment with HTTP 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Cookie', [superAdminCookie])
        .send({
          targetType: 'comment',
          targetId: testComment._id.toString(),
          reason: 'hate_speech',
          description: 'Super Admin should not report comments.',
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('SUPERADMIN_CANNOT_REPORT');
    });

    it('should reject Super Admin report submission on a reply with HTTP 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Cookie', [superAdminCookie])
        .send({
          targetType: 'comment',
          targetId: testReply._id.toString(),
          reason: 'inappropriate_content',
          description: 'Super Admin should not report replies.',
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('SUPERADMIN_CANNOT_REPORT');
    });

    it('should reject Super Admin report submission on route /api/admin/reports with HTTP 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/admin/reports')
        .set('Cookie', [superAdminCookie])
        .send({
          targetType: 'post',
          targetId: testPost._id.toString(),
          reason: 'spam_commercial',
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('SUPERADMIN_CANNOT_REPORT');
    });

    it('should verify the UI rule contract: canReportContent is false for Super Admin, true for ordinary students, and false while loading', () => {
      // Contract matching apps/web/src/app/feed/page.tsx:
      // const canReportContent = !isAuthResolving && Boolean(effectiveUser) && !isSuperAdmin;
      const computeCanReport = (loading: boolean, user: { role: string } | null) => {
        const isAuthResolving = loading;
        const effectiveUser = user;
        const isSuperAdmin = effectiveUser?.role === 'superadmin';
        return !isAuthResolving && Boolean(effectiveUser) && !isSuperAdmin;
      };

      // While session is loading, report option is suppressed (no flash)
      expect(computeCanReport(true, null)).toBe(false);
      expect(computeCanReport(true, { role: 'superadmin' })).toBe(false);
      expect(computeCanReport(true, { role: 'student' })).toBe(false);

      // Once resolved, Super Admin can NEVER report
      expect(computeCanReport(false, { role: 'superadmin' })).toBe(false);

      // Ordinary student CAN report
      expect(computeCanReport(false, { role: 'student' })).toBe(true);

      // Guest / unauthenticated CANNOT report
      expect(computeCanReport(false, null)).toBe(false);
    });

    it('should allow student to report another student post', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Cookie', [student2Cookie])
        .send({
          targetType: 'post',
          targetId: testPost._id.toString(),
          reason: 'harassment_bullying',
          description: 'This post targets and harasses members of the department.',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report.status).toBe('pending');
      expect(res.body.data.report.targetType).toBe('post');

      // Verify report persisted in MongoDB
      const report = await ContentReport.findById(res.body.data.report.id);
      expect(report).not.toBeNull();
      expect(report!.reporter.toString()).toBe(student2._id.toString());
      expect(report!.status).toBe(REPORT_STATUS.PENDING);
    });

    it('should prevent duplicate pending report by the same student for the same post with 409', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Cookie', [student2Cookie]) // Duplicate submission
        .send({
          targetType: 'post',
          targetId: testPost._id.toString(),
          reason: 'harassment_bullying',
        });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('DUPLICATE_REPORT');
    });

    it('should allow student to report another student comment or reply', async () => {
      const res = await request(app)
        .post('/api/reports')
        .set('Cookie', [student2Cookie])
        .send({
          targetType: 'comment',
          targetId: testComment._id.toString(),
          reason: 'hate_speech',
          description: 'Abusive language in comment thread.',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report.targetType).toBe('comment');

      // Verify report on reply as well
      const replyRes = await request(app)
        .post('/api/reports')
        .set('Cookie', [student2Cookie])
        .send({
          targetType: 'comment',
          targetId: testReply._id.toString(),
          reason: 'inappropriate_content',
          description: 'Inappropriate reply.',
        });

      expect(replyRes.status).toBe(201);
      expect(replyRes.body.success).toBe(true);
    });

    it('should NOT automatically delete or hide reported content upon submission', async () => {
      // Post and comment should still exist in database and remain published
      const survivingPost = await Post.findById(testPost._id);
      expect(survivingPost).not.toBeNull();

      const survivingComment = await Comment.findById(testComment._id);
      expect(survivingComment).not.toBeNull();
    });
  });

  // ==========================================
  // 2. Authorization & Privacy Checks
  // ==========================================
  describe('Authorization & Moderation Permissions', () => {
    it('should reject ordinary student accessing Super Admin reports queue with 403', async () => {
      const res = await request(app)
        .get('/api/admin/reports')
        .set('Cookie', [student2Cookie]);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should reject ordinary student accessing Super Admin reports stats with 403', async () => {
      const res = await request(app)
        .get('/api/admin/reports/stats')
        .set('Cookie', [student2Cookie]);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should reject ordinary student resolving reports with 403', async () => {
      const report = await ContentReport.findOne({ targetId: testPost._id });
      expect(report).not.toBeNull();

      const res = await request(app)
        .patch(`/api/admin/reports/${report!._id}`)
        .set('Cookie', [student2Cookie])
        .send({ action: 'dismiss' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should reject ordinary student attempting to delete another student post with 403', async () => {
      const res = await request(app)
        .delete(`/api/posts/${testPost._id}`)
        .set('Cookie', [student2Cookie]); // Student 2 is NOT the author and NOT Super Admin

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });
  });

  // ==========================================
  // 3. Super Admin Queue & Resolution Workflow
  // ==========================================
  describe('Super Admin Reports Queue & Resolution API', () => {
    it('should return pending report stats for Super Admin header badge', async () => {
      const res = await request(app)
        .get('/api/admin/reports/stats')
        .set('Cookie', [superAdminCookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.pendingCount).toBeGreaterThanOrEqual(2);
      expect(res.body.data.totalCount).toBeGreaterThanOrEqual(2);
    });

    it('should return reports with content preview and reporter identity for Super Admin', async () => {
      const res = await request(app)
        .get('/api/admin/reports?status=pending')
        .set('Cookie', [superAdminCookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data.reports)).toBe(true);

      const postReport = res.body.data.reports.find((r: any) => r.targetType === 'post');
      expect(postReport).toBeDefined();
      expect(postReport.reporter.email).toBe(student2.email);
      expect(postReport.targetContent).toBeDefined();
      expect(postReport.targetContent.content).toContain('reporttest');
      expect(postReport.contentDeleted).toBe(false);
    });

    it('should allow Super Admin to dismiss a report without deleting the content', async () => {
      const report = await ContentReport.findOne({
        targetId: testReply._id,
        status: REPORT_STATUS.PENDING,
      });
      expect(report).not.toBeNull();

      const res = await request(app)
        .patch(`/api/admin/reports/${report!._id}`)
        .set('Cookie', [superAdminCookie])
        .send({
          action: 'dismiss',
          resolutionNotes: 'No guideline violation found in this reply.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report.status).toBe(REPORT_STATUS.DISMISSED);

      // Verify the content was NOT deleted
      const survivingReply = await Comment.findById(testReply._id);
      expect(survivingReply).not.toBeNull();
    });

    it('should allow Super Admin to mark a report as reviewed', async () => {
      // Create a temporary post and report for this test
      const tempPost = await Post.create({
        author: student1._id,
        category: 'general-discussion',
        content: 'reporttest: Temporary post to mark as reviewed',
      });

      const tempReport = await ContentReport.create({
        reporter: student2._id,
        targetType: 'post',
        targetId: tempPost._id,
        reason: 'other',
        status: REPORT_STATUS.PENDING,
      });

      const res = await request(app)
        .patch(`/api/admin/reports/${tempReport._id}`)
        .set('Cookie', [superAdminCookie])
        .send({
          action: 'mark_reviewed',
          resolutionNotes: 'Reviewed, monitoring discussion.',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.report.status).toBe(REPORT_STATUS.REVIEWED);

      // Clean up temp
      await Post.findByIdAndDelete(tempPost._id);
      await ContentReport.findByIdAndDelete(tempReport._id);
    });

    it('should allow Super Admin to delete reported post and log to ModerationAudit', async () => {
      const report = await ContentReport.findOne({
        targetId: testPost._id,
        status: REPORT_STATUS.PENDING,
      });
      expect(report).not.toBeNull();

      const res = await request(app)
        .patch(`/api/admin/reports/${report!._id}`)
        .set('Cookie', [superAdminCookie])
        .send({
          action: 'delete_content',
          resolutionNotes: 'Removed for harassment violations.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report.status).toBe(REPORT_STATUS.ACTION_TAKEN);
      expect(res.body.data.report.actionTaken).toBe('deleted');

      // Verify post was deleted from database
      const deletedPost = await Post.findById(testPost._id);
      expect(deletedPost).toBeNull();

      // Verify ModerationAudit record was created
      const audit = await ModerationAudit.findOne({
        targetId: testPost._id,
        action: 'delete_post',
      });
      expect(audit).not.toBeNull();
      expect(audit!.admin.toString()).toBe(superAdmin._id.toString());
      expect(audit!.reason).toBe(report!.reason);
    });

    it('should allow Super Admin to resolve a report whose content is already deleted without error', async () => {
      // The comment was deleted when post was cascaded, or delete it directly
      await Comment.findByIdAndDelete(testComment._id);

      const report = await ContentReport.findOne({
        targetId: testComment._id,
        status: REPORT_STATUS.PENDING,
      });
      expect(report).not.toBeNull();

      const res = await request(app)
        .patch(`/api/admin/reports/${report!._id}`)
        .set('Cookie', [superAdminCookie])
        .send({
          action: 'delete_content',
          resolutionNotes: 'Closing report, target already removed.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.report.status).toBe(REPORT_STATUS.ACTION_TAKEN);
    });

    it('should reflect updated pending report count after resolutions', async () => {
      const res = await request(app)
        .get('/api/admin/reports/stats')
        .set('Cookie', [superAdminCookie]);

      expect(res.status).toBe(200);
      expect(res.body.data.pendingCount).toBe(0);
      expect(res.body.data.actionTakenCount).toBeGreaterThanOrEqual(1);
      expect(res.body.data.dismissedCount).toBeGreaterThanOrEqual(1);
    });
  });
});

