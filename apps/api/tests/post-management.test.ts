import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../src/index';
import { User } from '../src/models/User';
import { Post } from '../src/models/Post';
import { Comment } from '../src/models/Comment';
import { CommentReaction } from '../src/models/CommentReaction';
import { Reaction } from '../src/models/Reaction';
import { Media } from '../src/models/Media';
import { ModerationAudit } from '../src/models/ModerationAudit';
import { AUTH_COOKIE_NAME } from '../src/middleware/auth';
import { createPostSchema, CONTENT_LIMITS } from '@ruet/shared';
import * as blobService from '../src/services/blob';
import * as sentimentService from '../src/services/sentiment';

describe('Post Management, Comments, Likes & Replies API', () => {
  const secret = 'test-jwt-secret-for-post-management';
  const student1Id = '65e000000000000000000001';
  const student2Id = '65e000000000000000000002';
  const adminId = '65e000000000000000000003';
  const postId = '65e000000000000000000010';
  const commentId = '65e000000000000000000020';
  const replyId = '65e000000000000000000030';

  let student1Cookie: string;
  let student2Cookie: string;
  let adminCookie: string;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.JWT_SECRET = secret;

    const token1 = jwt.sign(
      { id: student1Id, email: '2203001@student.ruet.ac.bd', role: 'student' },
      secret,
      { expiresIn: '1h' }
    );
    student1Cookie = `${AUTH_COOKIE_NAME}=${token1}`;

    const token2 = jwt.sign(
      { id: student2Id, email: '2203002@student.ruet.ac.bd', role: 'student' },
      secret,
      { expiresIn: '1h' }
    );
    student2Cookie = `${AUTH_COOKIE_NAME}=${token2}`;

    const adminToken = jwt.sign(
      { id: adminId, email: '2203999@student.ruet.ac.bd', role: 'superadmin' },
      secret,
      { expiresIn: '1h' }
    );
    adminCookie = `${AUTH_COOKIE_NAME}=${adminToken}`;

    vi.spyOn(User, 'findById').mockImplementation(((id: string) => ({
      select: vi.fn().mockImplementation(() => {
        if (id === student1Id) {
          return Promise.resolve({
            _id: new mongoose.Types.ObjectId(student1Id),
            email: '2203001@student.ruet.ac.bd',
            role: 'student',
            displayName: 'Student One',
            department: 'CSE',
            series: '22',
          });
        }
        if (id === student2Id) {
          return Promise.resolve({
            _id: new mongoose.Types.ObjectId(student2Id),
            email: '2203002@student.ruet.ac.bd',
            role: 'student',
            displayName: 'Student Two',
            department: 'EEE',
            series: '22',
          });
        }
        if (id === adminId) {
          return Promise.resolve({
            _id: new mongoose.Types.ObjectId(adminId),
            email: '2203999@student.ruet.ac.bd',
            role: 'superadmin',
            displayName: 'RUET SuperAdmin',
          });
        }
        return Promise.resolve(null);
      }),
    })) as any);
  });

  // ==========================================
  // 1. Post Deletion Workflow
  // ==========================================
  describe('Post Deletion (DELETE /api/posts/:id)', () => {
    it('should reject unauthenticated request with 401', async () => {
      const res = await request(app).delete(`/api/posts/${postId}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('should reject invalid ObjectId with 400', async () => {
      const res = await request(app)
        .delete('/api/posts/not-valid-id')
        .set('Cookie', [student1Cookie]);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_POST_ID');
    });

    it('should return 404 when post does not exist', async () => {
      vi.spyOn(Post, 'findById').mockResolvedValue(null);

      const res = await request(app)
        .delete(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie]);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('POST_NOT_FOUND');
    });

    it('should reject deletion when student is not the post author with 403', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
        },
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);

      // Student 2 attempts to delete Student 1's post
      const res = await request(app)
        .delete(`/api/posts/${postId}`)
        .set('Cookie', [student2Cookie]);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should allow student to delete their own post and clean up associated records including comment likes', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
        },
        images: [{ pathname: 'posts/test-img.jpg', url: 'https://test/1.jpg' }],
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      vi.spyOn(Post, 'findOne').mockResolvedValue(null); // No other post uses this image
      vi.spyOn(User, 'findOne').mockResolvedValue(null); // No user avatar uses this image
      const deleteBlobSpy = vi.spyOn(blobService, 'deleteImageFromBlob').mockResolvedValue();
      const deleteMediaSpy = vi.spyOn(Media, 'deleteOne').mockResolvedValue({} as any);

      const mockComments = [{ _id: new mongoose.Types.ObjectId(commentId) }];
      vi.spyOn(Comment, 'find').mockImplementation((() => ({
        select: vi.fn().mockResolvedValue(mockComments),
      })) as any);
      const deleteCommentReactionsSpy = vi.spyOn(CommentReaction, 'deleteMany').mockResolvedValue({} as any);
      const deleteCommentsSpy = vi.spyOn(Comment, 'deleteMany').mockResolvedValue({} as any);
      const deleteReactionsSpy = vi.spyOn(Reaction, 'deleteMany').mockResolvedValue({} as any);
      const deletePostSpy = vi.spyOn(Post, 'findByIdAndDelete').mockResolvedValue(mockPost as any);

      const res = await request(app)
        .delete(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(deleteBlobSpy).toHaveBeenCalledWith('posts/test-img.jpg');
      expect(deleteMediaSpy).toHaveBeenCalledWith({ pathname: 'posts/test-img.jpg' });
      expect(deleteCommentReactionsSpy).toHaveBeenCalled();
      expect(deleteCommentsSpy).toHaveBeenCalledWith({ postId: mockPost._id });
      expect(deleteReactionsSpy).toHaveBeenCalledWith({ postId: mockPost._id });
      expect(deletePostSpy).toHaveBeenCalledWith(mockPost._id);
    });

    it('should allow superadmin to moderate/delete posts with audit log creation', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id, // Authored by student 1
        },
        images: [],
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      vi.spyOn(Comment, 'find').mockImplementation((() => ({
        select: vi.fn().mockResolvedValue([]),
      })) as any);
      vi.spyOn(CommentReaction, 'deleteMany').mockResolvedValue({} as any);
      vi.spyOn(Comment, 'deleteMany').mockResolvedValue({} as any);
      vi.spyOn(Reaction, 'deleteMany').mockResolvedValue({} as any);
      vi.spyOn(Post, 'findByIdAndDelete').mockResolvedValue(mockPost as any);
      const auditSpy = vi.spyOn(ModerationAudit, 'create').mockResolvedValue({} as any);

      const res = await request(app)
        .delete(`/api/posts/${postId}`)
        .set('Cookie', [adminCookie])
        .send({ reason: 'Inappropriate content' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(auditSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'delete_post',
          targetType: 'post',
          targetId: mockPost._id,
        })
      );
    });
  });

  // ==========================================
  // 2. Comments System (CRUD)
  // ==========================================
  describe('Comments System (POST, GET, PATCH, DELETE /api/posts/:id/comments)', () => {
    it('should reject unauthenticated comment creation with 401', async () => {
      const res = await request(app)
        .post(`/api/posts/${postId}/comments`)
        .send({ content: 'Nice post!' });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('should reject empty or whitespace-only comments with 400', async () => {
      const res = await request(app)
        .post(`/api/posts/${postId}/comments`)
        .set('Cookie', [student1Cookie])
        .send({ content: '   ' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should reject comment on non-existent post with 404', async () => {
      vi.spyOn(Post, 'findById').mockResolvedValue(null);

      const res = await request(app)
        .post(`/api/posts/${postId}/comments`)
        .set('Cookie', [student1Cookie])
        .send({ content: 'Great insights!' });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('POST_NOT_FOUND');
    });

    it('should allow authenticated student to create a comment and increment commentsCount', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        commentsCount: 2,
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      const updatePostSpy = vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);

      const mockCreatedComment = {
        _id: new mongoose.Types.ObjectId(commentId),
        postId: mockPost._id,
        content: 'This is a genuine academic response.',
        isAnonymous: false,
        moderationStatus: 'approved',
        isEdited: false,
        parentCommentId: null,
        likesCount: 0,
        repliesCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        populate: vi.fn().mockImplementation(() => {
          (mockCreatedComment as any).author = {
            _id: new mongoose.Types.ObjectId(student1Id),
            displayName: 'Student One',
            department: 'CSE',
            series: '22',
            role: 'student',
          };
          return Promise.resolve(mockCreatedComment);
        }),
      };

      vi.spyOn(Comment, 'create').mockResolvedValue(mockCreatedComment as any);

      const res = await request(app)
        .post(`/api/posts/${postId}/comments`)
        .set('Cookie', [student1Cookie])
        .send({ content: 'This is a genuine academic response.' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.comment.content).toBe('This is a genuine academic response.');
      expect(res.body.data.comment.author.displayName).toBe('Student One');
      expect(updatePostSpy).toHaveBeenCalledWith(mockPost._id, { $inc: { commentsCount: 1 } });
    });

    it('should list comments and attach replies for a post', async () => {
      const mockPost = { _id: new mongoose.Types.ObjectId(postId) };
      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);

      const parentDocId = new mongoose.Types.ObjectId(commentId);
      const replyDocId = new mongoose.Types.ObjectId(replyId);

      const mockComments = [
        {
          _id: parentDocId,
          postId: mockPost._id,
          content: 'Parent top-level comment',
          author: {
            _id: new mongoose.Types.ObjectId(student1Id),
            displayName: 'Student One',
            role: 'student',
          },
          isAnonymous: false,
          moderationStatus: 'approved',
          isEdited: false,
          parentCommentId: null,
          likesCount: 2,
          repliesCount: 1,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          _id: replyDocId,
          postId: mockPost._id,
          content: 'Nested reply to parent',
          author: {
            _id: new mongoose.Types.ObjectId(student2Id),
            displayName: 'Student Two',
            role: 'student',
          },
          isAnonymous: false,
          moderationStatus: 'approved',
          isEdited: false,
          parentCommentId: parentDocId,
          likesCount: 0,
          repliesCount: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      vi.spyOn(Comment, 'find').mockImplementation((() => ({
        sort: vi.fn().mockReturnValue({
          populate: vi.fn().mockResolvedValue(mockComments),
        }),
      })) as any);

      vi.spyOn(CommentReaction, 'find').mockImplementation((() => ({
        select: vi.fn().mockResolvedValue([
          { commentId: parentDocId }, // Student 1 liked parent comment
        ]),
      })) as any);

      const res = await request(app)
        .get(`/api/posts/${postId}/comments`)
        .set('Cookie', [student1Cookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.comments).toHaveLength(1); // 1 top-level comment
      const topComment = res.body.data.comments[0];
      expect(topComment.content).toBe('Parent top-level comment');
      expect(topComment.hasLiked).toBe(true);
      expect(topComment.replies).toHaveLength(1); // 1 nested reply
      expect(topComment.replies[0].content).toBe('Nested reply to parent');
      expect(topComment.replies[0].hasLiked).toBe(false);
    });

    it('should allow student to edit their own comment and mark isEdited', async () => {
      const mockComment = {
        _id: new mongoose.Types.ObjectId(commentId),
        postId: new mongoose.Types.ObjectId(postId),
        content: 'Original comment',
        author: {
          equals: (id: any) => id.toString() === student1Id,
          _id: new mongoose.Types.ObjectId(student1Id),
          displayName: 'Student One',
          role: 'student',
        },
        isEdited: false,
        save: vi.fn().mockResolvedValue(true),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Comment, 'findById').mockResolvedValue(mockComment as any);

      const res = await request(app)
        .patch(`/api/posts/${postId}/comments/${commentId}`)
        .set('Cookie', [student1Cookie])
        .send({ content: 'Updated comment text.' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockComment.content).toBe('Updated comment text.');
      expect(mockComment.isEdited).toBe(true);
      expect(mockComment.save).toHaveBeenCalled();
    });

    it('should reject student editing another student comment with 403', async () => {
      const mockComment = {
        _id: new mongoose.Types.ObjectId(commentId),
        postId: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
        },
      };

      vi.spyOn(Comment, 'findById').mockResolvedValue(mockComment as any);

      const res = await request(app)
        .patch(`/api/posts/${postId}/comments/${commentId}`)
        .set('Cookie', [student2Cookie])
        .send({ content: 'Attempted unauthorized edit' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should forbid superadmin from editing student comments or replies (can only delete)', async () => {
      const mockComment = {
        _id: new mongoose.Types.ObjectId(commentId),
        postId: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
        },
      };

      vi.spyOn(Comment, 'findById').mockResolvedValue(mockComment as any);

      const res = await request(app)
        .patch(`/api/posts/${postId}/comments/${commentId}`)
        .set('Cookie', [adminCookie])
        .send({ content: 'Attempted admin edit on comment' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should allow student to delete their own comment with cascading cleanup of replies and likes', async () => {
      const parentId = new mongoose.Types.ObjectId(commentId);
      const mockComment = {
        _id: parentId,
        postId: new mongoose.Types.ObjectId(postId),
        parentCommentId: null, // Top-level comment
        author: {
          equals: (id: any) => id.toString() === student1Id,
        },
      };

      vi.spyOn(Comment, 'findById').mockResolvedValue(mockComment as any);
      const mockReplies = [{ _id: new mongoose.Types.ObjectId(replyId) }];
      vi.spyOn(Comment, 'find').mockImplementation((() => ({
        select: vi.fn().mockResolvedValue(mockReplies),
      })) as any);

      const deleteLikesSpy = vi.spyOn(CommentReaction, 'deleteMany').mockResolvedValue({} as any);
      const deleteRepliesSpy = vi.spyOn(Comment, 'deleteMany').mockResolvedValue({} as any);
      const deleteParentSpy = vi.spyOn(Comment, 'findByIdAndDelete').mockResolvedValue(mockComment as any);

      vi.spyOn(Post, 'findById').mockImplementation((() => ({
        select: vi.fn().mockResolvedValue({ commentsCount: 5 }),
      })) as any);
      const updatePostSpy = vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);

      const res = await request(app)
        .delete(`/api/posts/${postId}/comments/${commentId}`)
        .set('Cookie', [student1Cookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(deleteLikesSpy).toHaveBeenCalledWith({
        commentId: { $in: [parentId, mockReplies[0]._id] },
      });
      expect(deleteRepliesSpy).toHaveBeenCalledWith({ parentCommentId: parentId });
      expect(deleteParentSpy).toHaveBeenCalledWith(parentId);
      // Decrement post commentsCount by 1 (parent) + 1 (reply) = 2
      expect(updatePostSpy).toHaveBeenCalledWith(mockComment.postId, {
        commentsCount: 3,
      });
    });

    it('should allow superadmin to moderate comments with ModerationAudit record', async () => {
      const mockComment = {
        _id: new mongoose.Types.ObjectId(commentId),
        postId: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
        },
      };

      vi.spyOn(Comment, 'findById').mockResolvedValue(mockComment as any);
      vi.spyOn(Comment, 'find').mockImplementation((() => ({
        select: vi.fn().mockResolvedValue([]),
      })) as any);
      vi.spyOn(CommentReaction, 'deleteMany').mockResolvedValue({} as any);
      vi.spyOn(Comment, 'deleteMany').mockResolvedValue({} as any);
      vi.spyOn(Comment, 'findByIdAndDelete').mockResolvedValue(mockComment as any);
      vi.spyOn(Post, 'findById').mockImplementation((() => ({
        select: vi.fn().mockResolvedValue({ commentsCount: 1 }),
      })) as any);
      vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);
      const auditSpy = vi.spyOn(ModerationAudit, 'create').mockResolvedValue({} as any);

      const res = await request(app)
        .delete(`/api/posts/${postId}/comments/${commentId}`)
        .set('Cookie', [adminCookie])
        .send({ reason: 'Off-topic spam comment' });

      expect(res.status).toBe(200);
      expect(auditSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'delete_comment',
          targetType: 'comment',
          targetId: mockComment._id,
        })
      );
    });
  });

  // ==========================================
  // 3. Comment Likes API (Like / Unlike)
  // ==========================================
  describe('Comment Likes API (POST /api/posts/:id/comments/:commentId/like)', () => {
    it('should reject unauthenticated comment like with 401', async () => {
      const res = await request(app).post(`/api/posts/${postId}/comments/${commentId}/like`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('should reject like for non-existent comment with 404', async () => {
      vi.spyOn(Comment, 'findById').mockResolvedValue(null);

      const res = await request(app)
        .post(`/api/posts/${postId}/comments/${commentId}/like`)
        .set('Cookie', [student1Cookie]);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('COMMENT_NOT_FOUND');
    });

    it('should allow student to like a comment and increment likesCount', async () => {
      const mockComment = {
        _id: new mongoose.Types.ObjectId(commentId),
        postId: new mongoose.Types.ObjectId(postId),
        likesCount: 0,
      };

      vi.spyOn(Comment, 'findById').mockResolvedValue(mockComment as any);
      vi.spyOn(CommentReaction, 'findOne').mockResolvedValue(null); // Not currently liked
      const createReactionSpy = vi.spyOn(CommentReaction, 'create').mockResolvedValue({} as any);
      vi.spyOn(Comment, 'findByIdAndUpdate').mockResolvedValue({ likesCount: 1 } as any);

      const res = await request(app)
        .post(`/api/posts/${postId}/comments/${commentId}/like`)
        .set('Cookie', [student1Cookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.active).toBe(true);
      expect(res.body.data.hasLiked).toBe(true);
      expect(res.body.data.likesCount).toBe(1);
      expect(createReactionSpy).toHaveBeenCalledWith({
        userId: new mongoose.Types.ObjectId(student1Id),
        commentId: mockComment._id,
      });
    });

    it('should allow student to unlike an already-liked comment and decrement likesCount', async () => {
      const mockComment = {
        _id: new mongoose.Types.ObjectId(commentId),
        postId: new mongoose.Types.ObjectId(postId),
        likesCount: 1,
      };

      const existingReaction = {
        _id: new mongoose.Types.ObjectId(),
        userId: new mongoose.Types.ObjectId(student1Id),
        commentId: mockComment._id,
      };

      vi.spyOn(Comment, 'findById').mockResolvedValue(mockComment as any);
      vi.spyOn(CommentReaction, 'findOne').mockResolvedValue(existingReaction as any);
      const deleteReactionSpy = vi.spyOn(CommentReaction, 'deleteOne').mockResolvedValue({} as any);
      vi.spyOn(Comment, 'findByIdAndUpdate').mockResolvedValue({ likesCount: 0 } as any);

      const res = await request(app)
        .post(`/api/posts/${postId}/comments/${commentId}/like`)
        .set('Cookie', [student1Cookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.active).toBe(false);
      expect(res.body.data.hasLiked).toBe(false);
      expect(res.body.data.likesCount).toBe(0);
      expect(deleteReactionSpy).toHaveBeenCalledWith({ _id: existingReaction._id });
    });

    it('should safely handle concurrent like race conditions (duplicate key E11000)', async () => {
      const mockComment = {
        _id: new mongoose.Types.ObjectId(commentId),
        postId: new mongoose.Types.ObjectId(postId),
        likesCount: 0,
      };

      vi.spyOn(Comment, 'findById').mockResolvedValue(mockComment as any);
      vi.spyOn(CommentReaction, 'findOne').mockResolvedValue(null);
      // Simulate mongo duplicate key error on concurrent insert
      const err = new Error('E11000 duplicate key error');
      (err as any).code = 11000;
      vi.spyOn(CommentReaction, 'create').mockRejectedValue(err);
      vi.spyOn(Comment, 'findByIdAndUpdate').mockResolvedValue({ likesCount: 1 } as any);

      const res = await request(app)
        .post(`/api/posts/${postId}/comments/${commentId}/like`)
        .set('Cookie', [student1Cookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.active).toBe(true);
      expect(res.body.data.likesCount).toBe(1);
    });

    it('should allow liking a reply independently of its parent comment', async () => {
      const mockReply = {
        _id: new mongoose.Types.ObjectId(replyId),
        postId: new mongoose.Types.ObjectId(postId),
        parentCommentId: new mongoose.Types.ObjectId(commentId),
        likesCount: 0,
      };

      vi.spyOn(Comment, 'findById').mockResolvedValue(mockReply as any);
      vi.spyOn(CommentReaction, 'findOne').mockResolvedValue(null);
      vi.spyOn(CommentReaction, 'create').mockResolvedValue({} as any);
      vi.spyOn(Comment, 'findByIdAndUpdate').mockResolvedValue({ likesCount: 1 } as any);

      const res = await request(app)
        .post(`/api/posts/${postId}/comments/${replyId}/like`)
        .set('Cookie', [student1Cookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.active).toBe(true);
      expect(res.body.data.likesCount).toBe(1);
    });
  });

  // ==========================================
  // 4. Comment Replies (1-Level Deep Threading)
  // ==========================================
  describe('Comment Replies (1-Level Deep Threading)', () => {
    it('should allow student to reply to a top-level comment', async () => {
      const mockPost = { _id: new mongoose.Types.ObjectId(postId) };
      const parentDocId = new mongoose.Types.ObjectId(commentId);
      const mockParent = {
        _id: parentDocId,
        postId: mockPost._id,
        parentCommentId: null, // Top-level
        repliesCount: 0,
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      vi.spyOn(Comment, 'findById').mockResolvedValue(mockParent as any);

      const mockReply = {
        _id: new mongoose.Types.ObjectId(replyId),
        postId: mockPost._id,
        content: 'This is a direct reply to the parent comment.',
        parentCommentId: parentDocId,
        author: reqUser(student2Id),
        likesCount: 0,
        repliesCount: 0,
        isEdited: false,
        isAnonymous: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        populate: vi.fn().mockImplementation(() => {
          (mockReply as any).author = {
            _id: new mongoose.Types.ObjectId(student2Id),
            displayName: 'Student Two',
            role: 'student',
          };
          return Promise.resolve(mockReply);
        }),
      };

      vi.spyOn(Comment, 'create').mockResolvedValue(mockReply as any);
      const updateParentSpy = vi.spyOn(Comment, 'findByIdAndUpdate').mockResolvedValue({} as any);
      const updatePostSpy = vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);

      const res = await request(app)
        .post(`/api/posts/${postId}/comments/${commentId}/replies`)
        .set('Cookie', [student2Cookie])
        .send({ content: 'This is a direct reply to the parent comment.' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.comment.parentCommentId).toBe(parentDocId.toString());
      expect(updateParentSpy).toHaveBeenCalledWith(parentDocId, { $inc: { repliesCount: 1 } });
      expect(updatePostSpy).toHaveBeenCalledWith(mockPost._id, { $inc: { commentsCount: 1 } });
    });

    it('should strictly reject replies to replies (nested replies > 1 level) with 400', async () => {
      const mockPost = { _id: new mongoose.Types.ObjectId(postId) };
      const replyParentDoc = {
        _id: new mongoose.Types.ObjectId(replyId),
        postId: mockPost._id,
        parentCommentId: new mongoose.Types.ObjectId(commentId), // Already a reply!
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      vi.spyOn(Comment, 'findById').mockResolvedValue(replyParentDoc as any);

      const res = await request(app)
        .post(`/api/posts/${postId}/comments/${replyId}/replies`)
        .set('Cookie', [student1Cookie])
        .send({ content: 'Attempting to reply to a reply' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('NESTED_REPLY_NOT_ALLOWED');
    });

    it('should reject reply when parent comment belongs to a different post with 400', async () => {
      const mockPost = { _id: new mongoose.Types.ObjectId(postId) };
      const otherPostId = new mongoose.Types.ObjectId();
      const crossPostParent = {
        _id: new mongoose.Types.ObjectId(commentId),
        postId: otherPostId, // Belongs to different post!
        parentCommentId: null,
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      vi.spyOn(Comment, 'findById').mockResolvedValue(crossPostParent as any);

      const res = await request(app)
        .post(`/api/posts/${postId}/comments/${commentId}/replies`)
        .set('Cookie', [student1Cookie])
        .send({ content: 'Cross-post reply attempt' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('CROSS_POST_REPLY_NOT_ALLOWED');
    });

    it('should allow student to delete their own reply and update parent repliesCount & post commentsCount', async () => {
      const parentDocId = new mongoose.Types.ObjectId(commentId);
      const replyDocId = new mongoose.Types.ObjectId(replyId);

      const mockReply = {
        _id: replyDocId,
        postId: new mongoose.Types.ObjectId(postId),
        parentCommentId: parentDocId,
        author: {
          equals: (id: any) => id.toString() === student2Id,
        },
      };

      vi.spyOn(Comment, 'findById').mockResolvedValue(mockReply as any);
      const updateParentSpy = vi.spyOn(Comment, 'findByIdAndUpdate').mockResolvedValue({} as any);
      const deleteReactionSpy = vi.spyOn(CommentReaction, 'deleteMany').mockResolvedValue({} as any);
      const deleteReplySpy = vi.spyOn(Comment, 'findByIdAndDelete').mockResolvedValue(mockReply as any);
      vi.spyOn(Post, 'findById').mockImplementation((() => ({
        select: vi.fn().mockResolvedValue({ commentsCount: 3 }),
      })) as any);
      const updatePostSpy = vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);

      const res = await request(app)
        .delete(`/api/posts/${postId}/comments/${replyId}`)
        .set('Cookie', [student2Cookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(updateParentSpy).toHaveBeenCalledWith(parentDocId, { $inc: { repliesCount: -1 } });
      expect(deleteReactionSpy).toHaveBeenCalledWith({ commentId: replyDocId });
      expect(deleteReplySpy).toHaveBeenCalledWith(replyDocId);
      expect(updatePostSpy).toHaveBeenCalledWith(mockReply.postId, { $inc: { commentsCount: -1 } });
    });
  });

  // ==========================================
  // 5. Minimum Character Validation Rule
  // ==========================================
  describe('Minimum Character Requirement (Shared & Controller)', () => {
    it(`should define CONTENT_LIMITS.POST_MIN_LENGTH as 10`, () => {
      expect(CONTENT_LIMITS.POST_MIN_LENGTH).toBe(10);
    });

    it('should reject text-only post with 9 characters', () => {
      const result = createPostSchema.safeParse({
        category: 'general-discussion',
        content: '123456789', // 9 characters
        images: [],
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.errors[0].message).toContain('at least 10 characters');
      }
    });

    it('should accept text-only post with exactly 10 characters', () => {
      const result = createPostSchema.safeParse({
        category: 'general-discussion',
        content: '1234567890', // 10 characters
        images: [],
      });

      expect(result.success).toBe(true);
    });

    it('should ignore leading and trailing whitespace when checking minimum length', () => {
      // 9 meaningful characters with leading/trailing spaces
      const result = createPostSchema.safeParse({
        category: 'general-discussion',
        content: '   123456789   ',
        images: [],
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.errors[0].message).toContain('at least 10 characters');
      }
    });

    it('should allow image-only post with empty text if valid image is attached', () => {
      const result = createPostSchema.safeParse({
        category: 'general-discussion',
        content: '',
        images: [
          {
            url: 'https://test-blob.com/img1.png',
            pathname: 'posts/img1.png',
            contentType: 'image/png',
            sizeBytes: 1024,
          },
        ],
      });

      expect(result.success).toBe(true);
    });

    it('should allow image post with short caption (< 10 chars)', () => {
      const result = createPostSchema.safeParse({
        category: 'general-discussion',
        content: 'Notice!', // 7 characters
        images: [
          {
            url: 'https://test-blob.com/img2.png',
            pathname: 'posts/img2.png',
            contentType: 'image/png',
            sizeBytes: 2048,
          },
        ],
      });

      expect(result.success).toBe(true);
    });
  });

  // ==========================================
  // 6. Post Editing (PATCH /api/posts/:id)
  // ==========================================
  describe('Post Editing (PATCH /api/posts/:id)', () => {
    it('should reject unauthenticated edit with 401', async () => {
      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .send({ content: 'Updated content here!' });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('should reject invalid ObjectId format with 400', async () => {
      const res = await request(app)
        .patch('/api/posts/invalid-id')
        .set('Cookie', [student1Cookie])
        .send({ content: 'Updated content here!' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_POST_ID');
    });

    it('should reject editing a nonexistent post with 404', async () => {
      vi.spyOn(Post, 'findById').mockResolvedValue(null);

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({ content: 'Updated content here!' });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('POST_NOT_FOUND');
    });

    it('should reject unauthorized student editing another student\'s post with 403', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id, // Authored by student 1
        },
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);

      // Student 2 attempts to edit Student 1's post
      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student2Cookie])
        .send({ content: 'Malicious modification attempt!' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should allow author to edit their own post content and category', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
          _id: new mongoose.Types.ObjectId(student1Id),
          displayName: 'Student One',
        },
        category: 'general-discussion',
        content: 'Original post content that is long enough',
        images: [],
        isAnonymous: false,
        isEdited: false,
        save: vi.fn().mockResolvedValue(true),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      const sentimentSpy = vi.spyOn(sentimentService, 'processPostSentiment').mockResolvedValue();

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          category: 'academic-help',
          content: 'Updated post content for RUET students with useful resources',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockPost.content).toBe('Updated post content for RUET students with useful resources');
      expect(mockPost.category).toBe('academic-help');
      expect(mockPost.isEdited).toBe(true);
      expect(mockPost.save).toHaveBeenCalled();
      expect(sentimentSpy).toHaveBeenCalledWith(postId, mockPost.content, expect.any(String));
    });

    it('should forbid superadmin from editing other users posts (can only delete)', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id, // Authored by student 1
          _id: new mongoose.Types.ObjectId(student1Id),
          displayName: 'Student One',
        },
        category: 'general-discussion',
        content: 'Original content by student 1',
        images: [],
        isAnonymous: false,
        isEdited: false,
        save: vi.fn().mockResolvedValue(true),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [adminCookie])
        .send({
          content: 'Moderated post content complying with community guidelines',
          reason: 'Removed inappropriate phrasing',
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should reject text-only post edit with less than 10 characters', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
        },
        content: 'Original content with plenty of characters',
        images: [],
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          content: 'Too short',
          images: [],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('at least 10 characters');
    });

    it('should reject invalid category selection during edit', async () => {
      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          category: 'invalid-nonexistent-category',
          content: 'Valid content of sufficient length',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('Invalid category');
    });

    it('should allow image-only edit when at least one image attachment is provided', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
          _id: new mongoose.Types.ObjectId(student1Id),
          displayName: 'Student One',
        },
        category: 'general-discussion',
        content: 'Original long content',
        images: [],
        isEdited: false,
        save: vi.fn().mockResolvedValue(true),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      vi.spyOn(Media, 'find').mockResolvedValue([{ pathname: 'posts/test-pic.jpg' }] as any);
      vi.spyOn(Media, 'updateMany').mockResolvedValue({} as any);

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          content: '', // Empty text
          images: [
            {
              url: 'https://blob/test-pic.jpg',
              pathname: 'posts/test-pic.jpg',
              contentType: 'image/jpeg',
              sizeBytes: 2048,
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockPost.content).toBe('');
      expect(mockPost.images.length).toBe(1);
    });

    it('should preserve existing images when images field is not provided', async () => {
      const existingImages = [
        {
          url: 'https://blob/pic1.jpg',
          pathname: 'posts/pic1.jpg',
          contentType: 'image/jpeg',
          sizeBytes: 1024,
        },
      ];

      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
          _id: new mongoose.Types.ObjectId(student1Id),
          displayName: 'Student One',
        },
        category: 'general-discussion',
        content: 'Original text that gets changed',
        images: existingImages,
        isEdited: false,
        save: vi.fn().mockResolvedValue(true),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          content: 'Updated text content without specifying images',
        });

      expect(res.status).toBe(200);
      expect(mockPost.images).toEqual(existingImages);
    });

    it('should reject attaching media uploaded by another student with 403', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
        },
        content: 'Original content',
        images: [],
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      // Media search returns empty, meaning Student 1 does not own posts/stolen.jpg
      vi.spyOn(Media, 'find').mockResolvedValue([]);

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          content: 'Valid content text with stolen image',
          images: [
            {
              url: 'https://blob/stolen.jpg',
              pathname: 'posts/stolen.jpg',
              contentType: 'image/jpeg',
              sizeBytes: 1024,
            },
          ],
        });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('UNAUTHORIZED_MEDIA_ATTACHMENT');
    });

    it('should cleanup removed image from Blob when image is removed during edit', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
          _id: new mongoose.Types.ObjectId(student1Id),
          displayName: 'Student One',
        },
        category: 'general-discussion',
        content: 'Post with image originally',
        images: [{ pathname: 'posts/removable.jpg', url: 'https://blob/removable.jpg' }],
        isEdited: false,
        save: vi.fn().mockResolvedValue(true),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      vi.spyOn(Post, 'findOne').mockResolvedValue(null); // No other post uses it
      vi.spyOn(User, 'findOne').mockResolvedValue(null); // No avatar uses it
      const deleteBlobSpy = vi.spyOn(blobService, 'deleteImageFromBlob').mockResolvedValue();
      const deleteMediaSpy = vi.spyOn(Media, 'deleteOne').mockResolvedValue({} as any);

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          content: 'Now this is a text-only post with more than 10 characters',
          images: [], // Images removed
        });

      expect(res.status).toBe(200);
      expect(deleteBlobSpy).toHaveBeenCalledWith('posts/removable.jpg');
      expect(deleteMediaSpy).toHaveBeenCalledWith({ pathname: 'posts/removable.jpg' });
      expect(mockPost.images.length).toBe(0);
    });

    it('should reset sentiment report and trigger fresh evaluation when post text is edited', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
          _id: new mongoose.Types.ObjectId(student1Id),
          displayName: 'Student One',
        },
        category: 'general-discussion',
        content: 'Original post content that is now changing',
        images: [],
        sentimentReport: { status: 'completed', sentiment: 'neutral' },
        isEdited: false,
        save: vi.fn().mockResolvedValue(true),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      const sentimentSpy = vi.spyOn(sentimentService, 'processPostSentiment');

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          content: 'Brand new edited post text with meaningful characters',
        });

      expect(res.status).toBe(200);
      expect(mockPost.sentimentReport.status).toBe('pending');
      expect(mockPost.sentimentReport.jobId).toBeDefined();
      expect(sentimentSpy).toHaveBeenCalledWith(
        postId,
        'Brand new edited post text with meaningful characters',
        mockPost.sentimentReport.jobId
      );
    });

    it('should reset sentiment report and trigger fresh evaluation when only category is edited', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
          _id: new mongoose.Types.ObjectId(student1Id),
          displayName: 'Student One',
        },
        category: 'general-discussion',
        content: 'Existing post text of sufficient meaningful length',
        images: [],
        sentimentReport: { status: 'completed', sentiment: 'positive' },
        isEdited: false,
        save: vi.fn().mockResolvedValue(true),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      const sentimentSpy = vi.spyOn(sentimentService, 'processPostSentiment');

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          category: 'academic-help',
        });

      expect(res.status).toBe(200);
      expect(mockPost.category).toBe('academic-help');
      expect(mockPost.sentimentReport.status).toBe('pending');
      expect(mockPost.sentimentReport.jobId).toBeDefined();
      expect(sentimentSpy).toHaveBeenCalledWith(
        postId,
        'Existing post text of sufficient meaningful length',
        mockPost.sentimentReport.jobId
      );
    });

    it('should reset sentiment report and trigger fresh evaluation when only images are edited', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
          _id: new mongoose.Types.ObjectId(student1Id),
          displayName: 'Student One',
        },
        category: 'general-discussion',
        content: 'Existing post text of sufficient meaningful length',
        images: [],
        sentimentReport: { status: 'completed', sentiment: 'positive' },
        isEdited: false,
        save: vi.fn().mockResolvedValue(true),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      vi.spyOn(Media, 'find').mockResolvedValue([{ pathname: 'posts/new-img.jpg' }] as any);
      vi.spyOn(Media, 'updateMany').mockResolvedValue({} as any);
      const sentimentSpy = vi.spyOn(sentimentService, 'processPostSentiment');

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          images: [
            {
              url: 'https://blob/new-img.jpg',
              pathname: 'posts/new-img.jpg',
              contentType: 'image/jpeg',
              sizeBytes: 1024,
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(mockPost.sentimentReport.status).toBe('pending');
      expect(mockPost.sentimentReport.jobId).toBeDefined();
      expect(sentimentSpy).toHaveBeenCalledWith(
        postId,
        'Existing post text of sufficient meaningful length',
        mockPost.sentimentReport.jobId
      );
    });

    it('should set sentiment to not_applicable (Image Only) without calling Gemini when edited to be image-only', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
          _id: new mongoose.Types.ObjectId(student1Id),
          displayName: 'Student One',
        },
        category: 'general-discussion',
        content: 'Original text that gets completely emptied',
        images: [{ pathname: 'posts/original.jpg', url: 'https://blob/original.jpg' }],
        sentimentReport: { status: 'completed', sentiment: 'positive' },
        isEdited: false,
        save: vi.fn().mockResolvedValue(true),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      const sentimentSpy = vi.spyOn(sentimentService, 'processPostSentiment');

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          content: '',
        });

      expect(res.status).toBe(200);
      expect(mockPost.sentimentReport.status).toBe('not_applicable');
      expect(mockPost.sentimentReport.explanation).toContain('image attachment only');
      expect(sentimentSpy).not.toHaveBeenCalled();
    });

    it('should set sentiment to not_applicable (Not Enough Text) without calling Gemini when edited text is insufficient', async () => {
      const mockPost = {
        _id: new mongoose.Types.ObjectId(postId),
        author: {
          equals: (id: any) => id.toString() === student1Id,
          _id: new mongoose.Types.ObjectId(student1Id),
          displayName: 'Student One',
        },
        category: 'general-discussion',
        content: 'Original long text',
        images: [{ pathname: 'posts/pic.jpg', url: 'https://blob/pic.jpg' }],
        sentimentReport: { status: 'completed', sentiment: 'positive' },
        isEdited: false,
        save: vi.fn().mockResolvedValue(true),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Post, 'findById').mockResolvedValue(mockPost as any);
      const sentimentSpy = vi.spyOn(sentimentService, 'processPostSentiment');

      const res = await request(app)
        .patch(`/api/posts/${postId}`)
        .set('Cookie', [student1Cookie])
        .send({
          content: 'hi :)', // < 5 alphanumeric characters
        });

      expect(res.status).toBe(200);
      expect(mockPost.sentimentReport.status).toBe('not_applicable');
      expect(mockPost.sentimentReport.explanation).toContain('not contain enough meaningful characters');
      expect(sentimentSpy).not.toHaveBeenCalled();
    });
  });
});


function reqUser(userId: string) {
  return {
    _id: new mongoose.Types.ObjectId(userId),
    displayName: 'Student',
    role: 'student',
  };
}
