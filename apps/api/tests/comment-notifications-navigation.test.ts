import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/index';
import { User } from '../src/models/User';
import { Post } from '../src/models/Post';
import { Comment } from '../src/models/Comment';
import { Notification } from '../src/models/Notification';
import { Reaction } from '../src/models/Reaction';
import { CommentReaction } from '../src/models/CommentReaction';
import { Conversation } from '../src/models/Conversation';
import { Message } from '../src/models/Message';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import jwt from 'jsonwebtoken';
import { AUTH_COOKIE_NAME } from '../src/middleware/auth';
import {
  createInAppNotification,
  cleanOrphanedNotifications,
} from '../src/services/notification.service';
import { USER_ROLES } from '@ruet/shared';

describe('RUET Common Room — Comment Notifications, Deletion & Targeted Navigation', () => {
  let authorUser: any;
  let commenterUser: any;
  let thirdUser: any;
  let superAdminUser: any;

  let authorCookie: string;
  let commenterCookie: string;
  let thirdCookie: string;
  let superAdminCookie: string;

  let testPost: any;

  const JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';

  beforeAll(async () => {
    await connectDatabase();

    // Clean up previous test artifacts
    await User.deleteMany({
      email: {
        $in: [
          '2209101@student.ruet.ac.bd',
          '2209102@student.ruet.ac.bd',
          '2209103@student.ruet.ac.bd',
        ],
      },
    });
    await Post.deleteMany({ content: { $regex: /notiftest/i } });
    await Comment.deleteMany({ content: { $regex: /notiftest/i } });
    await Notification.deleteMany({});
    await Reaction.deleteMany({});
    await CommentReaction.deleteMany({});
    await Conversation.deleteMany({});
    await Message.deleteMany({});

    authorUser = await User.create({
      email: '2209101@student.ruet.ac.bd',
      displayName: 'Post Author Student',
      department: 'CSE',
      series: '2022',
      section: 'A',
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'password',
    });

    commenterUser = await User.create({
      email: '2209102@student.ruet.ac.bd',
      displayName: 'Active Commenter Student',
      department: 'EEE',
      series: '2022',
      section: 'B',
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'password',
    });

    thirdUser = await User.create({
      email: '2209103@student.ruet.ac.bd',
      displayName: 'Third Student',
      department: 'ME',
      series: '2022',
      section: 'A',
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'password',
    });

    // Use existing Super Admin or create one if none exists
    superAdminUser = await User.findOne({ role: USER_ROLES.SUPERADMIN });
    if (!superAdminUser) {
      superAdminUser = await User.create({
        email: '2209104@student.ruet.ac.bd',
        displayName: 'Super Admin User',
        department: 'CSE',
        series: '2020',
        section: 'A',
        role: USER_ROLES.SUPERADMIN,
        isProfileComplete: true,
        authProvider: 'password',
      });
    }

    const tokenAuthor = jwt.sign(
      { id: authorUser._id.toString(), email: authorUser.email, role: authorUser.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    authorCookie = `${AUTH_COOKIE_NAME}=${tokenAuthor}`;

    const tokenCommenter = jwt.sign(
      { id: commenterUser._id.toString(), email: commenterUser.email, role: commenterUser.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    commenterCookie = `${AUTH_COOKIE_NAME}=${tokenCommenter}`;

    const tokenThird = jwt.sign(
      { id: thirdUser._id.toString(), email: thirdUser.email, role: thirdUser.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    thirdCookie = `${AUTH_COOKIE_NAME}=${tokenThird}`;

    const tokenSuper = jwt.sign(
      { id: superAdminUser._id.toString(), email: superAdminUser.email, role: superAdminUser.role },
      JWT_SECRET,
      { expiresIn: '1d' }
    );
    superAdminCookie = `${AUTH_COOKIE_NAME}=${tokenSuper}`;

    testPost = await Post.create({
      author: authorUser._id,
      category: 'academic-help',
      content: 'notiftest: Original post for comment notification testing',
      isAnonymous: false,
    });
  });

  afterAll(async () => {
    await User.deleteMany({
      email: {
        $in: [
          '2209101@student.ruet.ac.bd',
          '2209102@student.ruet.ac.bd',
          '2209103@student.ruet.ac.bd',
        ],
      },
    });
    await Post.deleteMany({ content: { $regex: /notiftest/i } });
    await Comment.deleteMany({ content: { $regex: /notiftest/i } });
    await Notification.deleteMany({});
    await Reaction.deleteMany({});
    await CommentReaction.deleteMany({});
    await Conversation.deleteMany({});
    await Message.deleteMany({});
    await disconnectDatabase();
  });

  // ==========================================
  // 1. Separate Notifications for Every Comment & Reply
  // ==========================================
  describe('Separate Notifications for Every Comment & Reply', () => {
    it('1. Two separate comments by the same student generate two notifications', async () => {
      // Clear notifications before test
      await Notification.deleteMany({});

      // First comment by commenterUser
      const res1 = await request(app)
        .post(`/api/posts/${testPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: First distinct comment on the post', isAnonymous: false });
      expect(res1.status).toBe(201);

      // Second comment by same commenterUser on same post
      const res2 = await request(app)
        .post(`/api/posts/${testPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Second distinct comment on the post', isAnonymous: false });
      expect(res2.status).toBe(201);

      // Check authorUser notifications
      const notifs = await Notification.find({ recipient: authorUser._id, type: 'post_comment' });
      expect(notifs.length).toBe(2);
      expect(notifs[0]._id.toString()).not.toBe(notifs[1]._id.toString());
      expect(notifs[0].commentId!.toString()).not.toBe(notifs[1].commentId!.toString());

      // Fetch via API to verify unreadCount = 2
      const apiRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(apiRes.status).toBe(200);
      expect(apiRes.body.data.notifications.length).toBe(2);
      expect(apiRes.body.data.unreadCount).toBe(2);
    });

    it('2. A public comment and an anonymous comment on the same post generate two separate notifications', async () => {
      await Notification.deleteMany({});

      // Public comment
      const pubRes = await request(app)
        .post(`/api/posts/${testPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Public comment', isAnonymous: false });
      expect(pubRes.status).toBe(201);

      // Anonymous comment by the same student on the same post
      const anonRes = await request(app)
        .post(`/api/posts/${testPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Anonymous comment', isAnonymous: true });
      expect(anonRes.status).toBe(201);

      const notifs = await Notification.find({ recipient: authorUser._id, type: 'post_comment' }).sort({ createdAt: 1 });
      expect(notifs.length).toBe(2);
      expect(notifs[0].isAnonymous).toBe(false);
      expect(notifs[1].isAnonymous).toBe(true);

      const apiRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(apiRes.body.data.unreadCount).toBe(2);
    });

    it('3. Two replies to the same comment generate two notifications', async () => {
      // Create a comment authored by thirdUser
      const parentComment = await Comment.create({
        postId: testPost._id,
        author: thirdUser._id,
        content: 'notiftest: Top-level comment by thirdUser to receive replies',
        parentCommentId: null,
      });

      await Notification.deleteMany({});

      // Reply 1 by commenterUser
      const reply1 = await request(app)
        .post(`/api/posts/${testPost._id}/comments/${parentComment._id}/replies`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Reply number 1', isAnonymous: false });
      expect(reply1.status).toBe(201);

      // Reply 2 by commenterUser
      const reply2 = await request(app)
        .post(`/api/posts/${testPost._id}/comments/${parentComment._id}/replies`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Reply number 2', isAnonymous: false });
      expect(reply2.status).toBe(201);

      // Check thirdUser notifications
      const replyNotifs = await Notification.find({ recipient: thirdUser._id, type: 'comment_reply' });
      expect(replyNotifs.length).toBe(2);
      expect(replyNotifs[0].replyId!.toString()).not.toBe(replyNotifs[1].replyId!.toString());

      const apiRes = await request(app).get('/api/notifications').set('Cookie', [thirdCookie]);
      expect(apiRes.body.data.unreadCount).toBe(2);
    });

    it('4. Retrying the same comment creation event does not generate duplicate notifications', async () => {
      await Notification.deleteMany({});

      // Call notification service with identical commentId twice
      const sampleCommentId = '660000000000000000000001';
      const notif1 = await createInAppNotification({
        recipientId: authorUser._id,
        actorId: commenterUser._id,
        type: 'post_comment',
        entityId: sampleCommentId,
        entityType: 'comment',
        postId: testPost._id,
        commentId: sampleCommentId,
        content: 'notiftest: Idempotency check comment',
      });

      const notif2 = await createInAppNotification({
        recipientId: authorUser._id,
        actorId: commenterUser._id,
        type: 'post_comment',
        entityId: sampleCommentId,
        entityType: 'comment',
        postId: testPost._id,
        commentId: sampleCommentId,
        content: 'notiftest: Idempotency check comment',
      });

      expect(notif1).not.toBeNull();
      expect(notif2).not.toBeNull();
      expect(notif1!._id.toString()).toBe(notif2!._id.toString());

      const count = await Notification.countDocuments({ recipient: authorUser._id, type: 'post_comment' });
      expect(count).toBe(1);
    });

    it('5. Anonymous notifications expose no real identity through API payload', async () => {
      await Notification.deleteMany({});

      // Post anonymous comment
      await request(app)
        .post(`/api/posts/${testPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Secret anonymous comment', isAnonymous: true });

      const res = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(res.status).toBe(200);

      const notif = res.body.data.notifications[0];
      expect(notif).toBeDefined();
      expect(notif.isAnonymous).toBe(true);
      expect(notif.actor.id).toBe('anonymous');
      expect(notif.actor.displayName).toBe('An anonymous student');
      expect(notif.actor.profilePictureUrl).toBe('');
      expect(notif.actor.email).toBeUndefined();
      expect(notif.actor.displayName).not.toContain(commenterUser.displayName);
      expect(notif.actor.displayName).not.toContain(commenterUser.email);
    });

    it('6. Normal comment notifications identify the commenter correctly', async () => {
      await Notification.deleteMany({});

      // Post normal comment
      await request(app)
        .post(`/api/posts/${testPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Identified comment', isAnonymous: false });

      const res = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(res.status).toBe(200);

      const notif = res.body.data.notifications[0];
      expect(notif).toBeDefined();
      expect(notif.isAnonymous).toBe(false);
      expect(notif.actor.id).toBe(commenterUser._id.toString());
      expect(notif.actor.displayName).toBe(commenterUser.displayName);
      expect(notif.actor.department).toBe(commenterUser.department);
    });
  });

  // ==========================================
  // 2. Individual & Bulk Notification Deletion
  // ==========================================
  describe('Notification Deletion (Individual & Bulk)', () => {
    it('7. Users can delete individual notifications they own but cannot delete another user\'s notifications', async () => {
      await Notification.deleteMany({});

      // Create a notification for authorUser
      const notifAuthor = await Notification.create({
        recipient: authorUser._id,
        actor: commenterUser._id,
        type: 'post_comment',
        entityId: testPost._id,
        entityType: 'comment',
        content: 'notiftest: For author',
        isRead: false,
      });

      // Create a notification for thirdUser
      const notifThird = await Notification.create({
        recipient: thirdUser._id,
        actor: commenterUser._id,
        type: 'post_comment',
        entityId: testPost._id,
        entityType: 'comment',
        content: 'notiftest: For third',
        isRead: false,
      });

      // Author attempts to delete thirdUser's notification -> rejected with 403
      const forbiddenRes = await request(app)
        .delete(`/api/notifications/${notifThird._id}`)
        .set('Cookie', [authorCookie]);
      expect(forbiddenRes.status).toBe(403);
      expect(forbiddenRes.body.error.code).toBe('FORBIDDEN');

      // Verify thirdUser notification still exists
      const stillExists = await Notification.findById(notifThird._id);
      expect(stillExists).not.toBeNull();

      // Author deletes their own notification -> succeeds with 200
      const successRes = await request(app)
        .delete(`/api/notifications/${notifAuthor._id}`)
        .set('Cookie', [authorCookie]);
      expect(successRes.status).toBe(200);
      expect(successRes.body.success).toBe(true);

      // Verify author's notification was removed
      const authorDoc = await Notification.findById(notifAuthor._id);
      expect(authorDoc).toBeNull();
    });

    it('8 & 9. Unread counts remain accurate after individual and bulk deletion', async () => {
      await Notification.deleteMany({});

      // Create 2 unread notifications and 1 read notification for authorUser
      const unread1 = await Notification.create({
        recipient: authorUser._id,
        actor: commenterUser._id,
        type: 'post_comment',
        entityId: testPost._id,
        entityType: 'comment',
        content: 'notiftest: unread 1',
        isRead: false,
      });

      const unread2 = await Notification.create({
        recipient: authorUser._id,
        actor: commenterUser._id,
        type: 'post_comment',
        entityId: testPost._id,
        entityType: 'comment',
        content: 'notiftest: unread 2',
        isRead: false,
      });

      const read1 = await Notification.create({
        recipient: authorUser._id,
        actor: commenterUser._id,
        type: 'post_comment',
        entityId: testPost._id,
        entityType: 'comment',
        content: 'notiftest: read 1',
        isRead: true,
      });

      // Initial unread count should be 2
      let res = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(res.body.data.unreadCount).toBe(2);

      // Deleting read notification should NOT decrease unread count
      const delReadRes = await request(app)
        .delete(`/api/notifications/${read1._id}`)
        .set('Cookie', [authorCookie]);
      expect(delReadRes.status).toBe(200);
      expect(delReadRes.body.data.unreadCount).toBe(2);

      // Deleting 1 unread notification should decrement unread count by 1
      const delUnreadRes = await request(app)
        .delete(`/api/notifications/${unread1._id}`)
        .set('Cookie', [authorCookie]);
      expect(delUnreadRes.status).toBe(200);
      expect(delUnreadRes.body.data.unreadCount).toBe(1);

      // Delete All Notifications removes only the authenticated user's records and sets count to 0
      // Create a notification for thirdUser to ensure bulk delete doesn't touch other users
      const thirdNotif = await Notification.create({
        recipient: thirdUser._id,
        actor: commenterUser._id,
        type: 'post_comment',
        entityId: testPost._id,
        entityType: 'comment',
        content: 'notiftest: third user keep',
        isRead: false,
      });

      const bulkRes = await request(app)
        .delete('/api/notifications')
        .set('Cookie', [authorCookie]);
      expect(bulkRes.status).toBe(200);
      expect(bulkRes.body.data.unreadCount).toBe(0);

      // Author list should be empty
      const authorListRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(authorListRes.body.data.notifications.length).toBe(0);
      expect(authorListRes.body.data.unreadCount).toBe(0);

      // Third user notification must be untouched
      const thirdKeep = await Notification.findById(thirdNotif._id);
      expect(thirdKeep).not.toBeNull();
    });

    it('Deleting a notification must never delete its associated underlying post or comment', async () => {
      // Verify underlying testPost still exists in database
      const postStillHere = await Post.findById(testPost._id);
      expect(postStillHere).not.toBeNull();
      expect(postStillHere!.content).toContain('notiftest');
    });
  });

  // ==========================================
  // 3. Navigation Target Identifiers
  // ==========================================
  describe('Targeted Navigation Data & Post Details API', () => {
    it('10. Reaction notifications store and return correct postId', async () => {
      await Notification.deleteMany({});

      // Toggle like on testPost by commenterUser
      const reactRes = await request(app)
        .post(`/api/posts/${testPost._id}/reactions`)
        .set('Cookie', [commenterCookie])
        .send({ type: 'like' });
      expect(reactRes.status).toBe(200);

      const notifsRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(notifsRes.status).toBe(200);

      const likeNotif = notifsRes.body.data.notifications.find((n: any) => n.type === 'post_like');
      expect(likeNotif).toBeDefined();
      expect(likeNotif.postId).toBe(testPost._id.toString());
    });

    it('11. Comment notifications preserve postId and commentId', async () => {
      await Notification.deleteMany({});

      const commentRes = await request(app)
        .post(`/api/posts/${testPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Navigation target test comment', isAnonymous: false });
      expect(commentRes.status).toBe(201);
      const createdCommentId = commentRes.body.data.comment.id;

      const notifsRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      const commentNotif = notifsRes.body.data.notifications[0];
      expect(commentNotif).toBeDefined();
      expect(commentNotif.postId).toBe(testPost._id.toString());
      expect(commentNotif.commentId).toBe(createdCommentId);
    });

    it('12. Reply notifications preserve postId, commentId, and replyId', async () => {
      // Create top-level comment
      const parentComment = await Comment.create({
        postId: testPost._id,
        author: authorUser._id,
        content: 'notiftest: Top level for reply target',
      });

      await Notification.deleteMany({});

      // Create reply
      const replyRes = await request(app)
        .post(`/api/posts/${testPost._id}/comments/${parentComment._id}/replies`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Target reply text', isAnonymous: false });
      expect(replyRes.status).toBe(201);
      const createdReplyId = replyRes.body.data.comment.id;

      const notifsRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      const replyNotif = notifsRes.body.data.notifications[0];
      expect(replyNotif).toBeDefined();
      expect(replyNotif.postId).toBe(testPost._id.toString());
      expect(replyNotif.commentId).toBe(parentComment._id.toString());
      expect(replyNotif.replyId).toBe(createdReplyId);
    });

    it('13. Targeted navigation works when the post is not in the first 12 feed results (GET /api/posts/:id)', async () => {
      // GET /api/posts/:id loads the exact post regardless of pagination
      const res = await request(app).get(`/api/posts/${testPost._id}`).set('Cookie', [authorCookie]);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.post.id).toBe(testPost._id.toString());
      expect(res.body.data.post.content).toBe(testPost.content);
    });

    it('14. Deleted or inaccessible target content is handled gracefully with 404 / POST_NOT_FOUND', async () => {
      const nonExistentId = '660000000000000000000099';
      const res = await request(app).get(`/api/posts/${nonExistentId}`).set('Cookie', [authorCookie]);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('POST_NOT_FOUND');
    });

    it('15. Existing message notification grouping and real-time unread counters still work', async () => {
      await Notification.deleteMany({});

      // Simulate 2 messages in the same conversation
      const convId = '660000000000000000000055';
      await createInAppNotification({
        recipientId: authorUser._id,
        actorId: commenterUser._id,
        type: 'message_received',
        entityId: convId,
        entityType: 'conversation',
        content: 'New message 1',
      });

      await createInAppNotification({
        recipientId: authorUser._id,
        actorId: commenterUser._id,
        type: 'message_received',
        entityId: convId,
        entityType: 'conversation',
        content: 'New message 2',
      });

      // Message notifications should be grouped into a single notification item
      const msgNotifs = await Notification.find({ recipient: authorUser._id, type: 'message_received' });
      expect(msgNotifs.length).toBe(1);
      expect(msgNotifs[0].content).toBe('New message 2');

      const apiRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(apiRes.body.data.unreadCount).toBe(1);
    });
  });

  // =================================================================
  // 4. Notification Cleanup when Actions are Undone (Deletion & Reaction Removal)
  // =================================================================
  describe('Notification Cleanup when Actions are Undone (Deletion & Reaction Removal)', () => {
    it('1. Deleting a comment removes its notifications', async () => {
      await Notification.deleteMany({});

      // commenterUser comments on authorUser's testPost
      const commentRes = await request(app)
        .post(`/api/posts/${testPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Comment to be deleted', isAnonymous: false });
      expect(commentRes.status).toBe(201);
      const commentId = commentRes.body.data.comment.id;

      // authorUser should have 1 unread notification
      let notifs = await Notification.find({ recipient: authorUser._id, type: 'post_comment' });
      expect(notifs.length).toBe(1);

      let notifApi = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(notifApi.body.data.unreadCount).toBe(1);

      // commenterUser deletes their comment
      const deleteRes = await request(app)
        .delete(`/api/posts/${testPost._id}/comments/${commentId}`)
        .set('Cookie', [commenterCookie]);
      expect(deleteRes.status).toBe(200);

      // Notification should be removed and unreadCount updated to 0
      notifs = await Notification.find({ recipient: authorUser._id, type: 'post_comment' });
      expect(notifs.length).toBe(0);

      notifApi = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(notifApi.body.data.unreadCount).toBe(0);
      expect(notifApi.body.data.notifications.length).toBe(0);
    });

    it('2. Deleting a reply removes its notifications', async () => {
      await Notification.deleteMany({});

      // thirdUser creates parent comment
      const parentComment = await Comment.create({
        postId: testPost._id,
        author: thirdUser._id,
        content: 'notiftest: Parent comment for reply deletion test',
      });

      // commenterUser replies to thirdUser's comment
      const replyRes = await request(app)
        .post(`/api/posts/${testPost._id}/comments/${parentComment._id}/replies`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Reply to be deleted', isAnonymous: false });
      expect(replyRes.status).toBe(201);
      const replyId = replyRes.body.data.comment.id;

      // thirdUser should have 1 notification
      let replyNotifs = await Notification.find({ recipient: thirdUser._id, type: 'comment_reply' });
      expect(replyNotifs.length).toBe(1);

      let notifApi = await request(app).get('/api/notifications').set('Cookie', [thirdCookie]);
      expect(notifApi.body.data.unreadCount).toBe(1);

      // commenterUser deletes the reply
      const delReplyRes = await request(app)
        .delete(`/api/posts/${testPost._id}/comments/${replyId}`)
        .set('Cookie', [commenterCookie]);
      expect(delReplyRes.status).toBe(200);

      // Notification must be deleted
      replyNotifs = await Notification.find({ recipient: thirdUser._id, type: 'comment_reply' });
      expect(replyNotifs.length).toBe(0);

      notifApi = await request(app).get('/api/notifications').set('Cookie', [thirdCookie]);
      expect(notifApi.body.data.unreadCount).toBe(0);
    });

    it('3. Deleting a parent comment cleans up notifications for the parent AND its deleted replies', async () => {
      await Notification.deleteMany({});

      // authorUser creates a parent comment on testPost (no self-notification)
      const parentComment = await Comment.create({
        postId: testPost._id,
        author: authorUser._id,
        content: 'notiftest: Parent comment with multiple cascading replies',
      });

      // commenterUser replies (notification for authorUser)
      const reply1 = await request(app)
        .post(`/api/posts/${testPost._id}/comments/${parentComment._id}/replies`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Cascading reply 1', isAnonymous: false });
      expect(reply1.status).toBe(201);

      // thirdUser replies (another notification for authorUser)
      const reply2 = await request(app)
        .post(`/api/posts/${testPost._id}/comments/${parentComment._id}/replies`)
        .set('Cookie', [thirdCookie])
        .send({ content: 'notiftest: Cascading reply 2', isAnonymous: false });
      expect(reply2.status).toBe(201);

      // authorUser has 2 reply notifications
      let authorNotifs = await Notification.find({ recipient: authorUser._id, type: 'comment_reply' });
      expect(authorNotifs.length).toBe(2);

      // authorUser deletes the top-level parent comment
      const delParentRes = await request(app)
        .delete(`/api/posts/${testPost._id}/comments/${parentComment._id}`)
        .set('Cookie', [authorCookie]);
      expect(delParentRes.status).toBe(200);

      // Both reply notifications for authorUser should be cleaned up
      authorNotifs = await Notification.find({ recipient: authorUser._id, type: 'comment_reply' });
      expect(authorNotifs.length).toBe(0);

      const notifApi = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(notifApi.body.data.unreadCount).toBe(0);
    });

    it('4. Deleting a post cleans up notifications associated with its deleted content', async () => {
      await Notification.deleteMany({});

      // thirdUser creates a new post
      const newPost = await Post.create({
        author: thirdUser._id,
        category: 'academic-help',
        content: 'notiftest: Post destined for deletion cleanup',
      });

      // commenterUser likes the post (reaction notification for thirdUser)
      await request(app)
        .post(`/api/posts/${newPost._id}/reactions`)
        .set('Cookie', [commenterCookie])
        .send({ type: 'like' });

      // commenterUser comments on the post (comment notification for thirdUser)
      await request(app)
        .post(`/api/posts/${newPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Comment on doomed post', isAnonymous: false });

      let thirdNotifs = await Notification.find({ recipient: thirdUser._id });
      expect(thirdNotifs.length).toBe(2);

      let thirdApi = await request(app).get('/api/notifications').set('Cookie', [thirdCookie]);
      expect(thirdApi.body.data.unreadCount).toBe(2);

      // thirdUser deletes the post
      const delPostRes = await request(app)
        .delete(`/api/posts/${newPost._id}`)
        .set('Cookie', [thirdCookie]);
      expect(delPostRes.status).toBe(200);

      // Notifications associated with the post must be deleted
      thirdNotifs = await Notification.find({ recipient: thirdUser._id });
      expect(thirdNotifs.length).toBe(0);

      thirdApi = await request(app).get('/api/notifications').set('Cookie', [thirdCookie]);
      expect(thirdApi.body.data.unreadCount).toBe(0);
    });

    it('5. Removing a post reaction removes only its notification, and re-adding creates a fresh notification', async () => {
      await Notification.deleteMany({});
      await Reaction.deleteMany({});
      await CommentReaction.deleteMany({});

      // commenterUser likes testPost
      const likeRes = await request(app)
        .post(`/api/posts/${testPost._id}/reactions`)
        .set('Cookie', [commenterCookie])
        .send({ type: 'like' });
      expect(likeRes.status).toBe(200);
      expect(likeRes.body.data.active).toBe(true);

      let notif = await Notification.findOne({ recipient: authorUser._id, type: 'post_like' });
      expect(notif).toBeDefined();
      expect(notif?.isRead).toBe(false);

      let apiRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(apiRes.body.data.unreadCount).toBe(1);

      // commenterUser unlikes testPost (toggles like off)
      const unlikeRes = await request(app)
        .post(`/api/posts/${testPost._id}/reactions`)
        .set('Cookie', [commenterCookie])
        .send({ type: 'like' });
      expect(unlikeRes.status).toBe(200);
      expect(unlikeRes.body.data.active).toBe(false);

      // Notification must be deleted and unread count reduced
      notif = await Notification.findOne({ recipient: authorUser._id, type: 'post_like' });
      expect(notif).toBeNull();

      apiRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(apiRes.body.data.unreadCount).toBe(0);

      // commenterUser likes testPost again -> fresh notification created
      const relikeRes = await request(app)
        .post(`/api/posts/${testPost._id}/reactions`)
        .set('Cookie', [commenterCookie])
        .send({ type: 'like' });
      expect(relikeRes.status).toBe(200);
      expect(relikeRes.body.data.active).toBe(true);

      notif = await Notification.findOne({ recipient: authorUser._id, type: 'post_like' });
      expect(notif).toBeDefined();
      expect(notif?.isRead).toBe(false);

      apiRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(apiRes.body.data.unreadCount).toBe(1);
    });

    it('6. Removing a comment reaction removes only the notification associated with that reaction', async () => {
      await Notification.deleteMany({});

      const comment = await Comment.create({
        postId: testPost._id,
        author: thirdUser._id,
        content: 'notiftest: Comment to test comment reaction removal',
      });

      // commenterUser likes the comment
      const likeRes = await request(app)
        .post(`/api/posts/${testPost._id}/comments/${comment._id}/like`)
        .set('Cookie', [commenterCookie]);
      expect(likeRes.status).toBe(200);
      expect(likeRes.body.data.active).toBe(true);

      let notif = await Notification.findOne({ recipient: thirdUser._id, type: 'comment_like' });
      expect(notif).toBeDefined();

      let apiRes = await request(app).get('/api/notifications').set('Cookie', [thirdCookie]);
      expect(apiRes.body.data.unreadCount).toBe(1);

      // commenterUser unlikes the comment
      const unlikeRes = await request(app)
        .post(`/api/posts/${testPost._id}/comments/${comment._id}/like`)
        .set('Cookie', [commenterCookie]);
      expect(unlikeRes.status).toBe(200);
      expect(unlikeRes.body.data.active).toBe(false);

      notif = await Notification.findOne({ recipient: thirdUser._id, type: 'comment_like' });
      expect(notif).toBeNull();

      apiRes = await request(app).get('/api/notifications').set('Cookie', [thirdCookie]);
      expect(apiRes.body.data.unreadCount).toBe(0);
    });

    it('7. Unrelated notifications remain untouched during cleanup', async () => {
      await Notification.deleteMany({});

      // Set up unrelated message notification for authorUser
      await createInAppNotification({
        recipientId: authorUser._id,
        actorId: thirdUser._id,
        type: 'message_received',
        entityId: '660000000000000000000088',
        entityType: 'conversation',
        content: 'Unrelated message notification',
      });

      // Create a comment on testPost by commenterUser
      const cRes = await request(app)
        .post(`/api/posts/${testPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Disposable comment', isAnonymous: false });
      const commentId = cRes.body.data.comment.id;

      // authorUser has 2 notifications (1 message, 1 comment)
      let apiRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(apiRes.body.data.notifications.length).toBe(2);

      // Delete the disposable comment
      await request(app)
        .delete(`/api/posts/${testPost._id}/comments/${commentId}`)
        .set('Cookie', [commenterCookie]);

      // Message notification must remain completely untouched
      apiRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(apiRes.body.data.notifications.length).toBe(1);
      expect(apiRes.body.data.notifications[0].type).toBe('message_received');
    });

    it('8. Unread counts update correctly after cleanup (decrements if unread, stays same if read)', async () => {
      await Notification.deleteMany({});

      const cRes = await request(app)
        .post(`/api/posts/${testPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Comment to test read status during deletion', isAnonymous: false });
      const commentId = cRes.body.data.comment.id;

      const notif = await Notification.findOne({ recipient: authorUser._id, type: 'post_comment' });
      expect(notif).toBeDefined();

      // authorUser marks this notification as read
      await request(app)
        .patch(`/api/notifications/${notif!._id}/read`)
        .set('Cookie', [authorCookie]);

      let apiRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(apiRes.body.data.unreadCount).toBe(0);

      // Now commenterUser deletes the comment
      await request(app)
        .delete(`/api/posts/${testPost._id}/comments/${commentId}`)
        .set('Cookie', [commenterCookie]);

      // Unread count must stay 0 (must not become negative)
      apiRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(apiRes.body.data.unreadCount).toBe(0);
      expect(apiRes.body.data.notifications.length).toBe(0);
    });

    it('9. Super Admin deletion of comment cleans up notifications', async () => {
      await Notification.deleteMany({});

      const cRes = await request(app)
        .post(`/api/posts/${testPost._id}/comments`)
        .set('Cookie', [commenterCookie])
        .send({ content: 'notiftest: Comment to be removed by superadmin', isAnonymous: false });
      const commentId = cRes.body.data.comment.id;

      let notif = await Notification.findOne({ recipient: authorUser._id, type: 'post_comment' });
      expect(notif).toBeDefined();

      // Super Admin deletes the comment
      const delRes = await request(app)
        .delete(`/api/posts/${testPost._id}/comments/${commentId}`)
        .set('Cookie', [superAdminCookie])
        .send({ reason: 'Admin moderation cleanup test' });
      expect(delRes.status).toBe(200);

      notif = await Notification.findOne({ recipient: authorUser._id, type: 'post_comment' });
      expect(notif).toBeNull();
    });

    it('10. Historical orphaned notification cleanup safely prunes orphaned records', async () => {
      await Notification.deleteMany({});

      // Manually create an orphaned notification pointing to a non-existent post
      const nonExistentPostId = '660000000000000000000077';
      await Notification.create({
        recipient: authorUser._id,
        actor: commenterUser._id,
        type: 'post_like',
        entityId: nonExistentPostId,
        entityType: 'post',
        postId: nonExistentPostId,
        content: 'liked your non-existent post',
        isRead: false,
      });

      // Valid notification on existing post
      await createInAppNotification({
        recipientId: authorUser._id,
        actorId: commenterUser._id,
        type: 'post_comment',
        entityId: '660000000000000000000033',
        entityType: 'comment',
        postId: testPost._id.toString(),
        commentId: '660000000000000000000033',
        content: 'Valid notification comment',
      });

      // Cleanup via API endpoint POST /api/notifications/cleanup
      const cleanupRes = await request(app)
        .post('/api/notifications/cleanup')
        .set('Cookie', [authorCookie]);
      expect(cleanupRes.status).toBe(200);
      expect(cleanupRes.body.data.deletedCount).toBeGreaterThanOrEqual(1);

      // The orphaned notification should be removed
      const orphaned = await Notification.findOne({ postId: nonExistentPostId });
      expect(orphaned).toBeNull();
    });

    it('11. Comment reaction notifications store postId and commentId for reliable deep navigation', async () => {
      await Notification.deleteMany({});

      const comment = await Comment.create({
        postId: testPost._id,
        author: authorUser._id,
        content: 'notiftest: Top-level comment to receive like',
      });

      // commenterUser likes authorUser's comment
      await request(app)
        .post(`/api/posts/${testPost._id}/comments/${comment._id}/like`)
        .set('Cookie', [commenterCookie]);

      const apiRes = await request(app).get('/api/notifications').set('Cookie', [authorCookie]);
      expect(apiRes.status).toBe(200);

      const notifItem = apiRes.body.data.notifications[0];
      expect(notifItem).toBeDefined();
      expect(notifItem.type).toBe('comment_like');
      expect(notifItem.postId).toBe(testPost._id.toString());
      expect(notifItem.commentId).toBe(comment._id.toString());
    });
  });
});
