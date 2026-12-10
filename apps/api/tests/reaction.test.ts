import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { app } from '../src/index';
import { User } from '../src/models/User';
import { Post } from '../src/models/Post';
import { Reaction } from '../src/models/Reaction';
import { AUTH_COOKIE_NAME } from '../src/middleware/auth';

describe('Post Reactions API (Like/Unlike & Concurrency)', () => {
  const secret = 'test-jwt-secret-for-reaction-tests';
  const studentId = '65e000000000000000000001';
  const postId = '65e000000000000000000088';

  let studentCookie: string;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.JWT_SECRET = secret;

    const token = jwt.sign(
      { id: studentId, email: '2203001@student.ruet.ac.bd', role: 'student' },
      secret,
      { expiresIn: '1h' }
    );
    studentCookie = `${AUTH_COOKIE_NAME}=${token}`;

    vi.spyOn(User, 'findById').mockImplementation(((id: string) => ({
      select: vi.fn().mockImplementation(() => {
        if (id === studentId) {
          return Promise.resolve({
            _id: studentId,
            email: '2203001@student.ruet.ac.bd',
            role: 'student',
            displayName: 'RUET Student',
          });
        }
        return Promise.resolve(null);
      }),
    })) as any);
  });

  it('should reject unauthenticated reaction request with 401 UNAUTHENTICATED', async () => {
    const res = await request(app)
      .post(`/api/posts/${postId}/reactions`)
      .send({ type: 'like' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('should reject reaction request with invalid ObjectId format with 400 INVALID_POST_ID', async () => {
    const res = await request(app)
      .post('/api/posts/not-a-valid-id/reactions')
      .set('Cookie', [studentCookie])
      .send({ type: 'like' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_POST_ID');
  });

  it('should reject reaction request on non-existent post with 404 POST_NOT_FOUND', async () => {
    vi.spyOn(Post, 'findById').mockResolvedValue(null);

    const res = await request(app)
      .post(`/api/posts/${postId}/reactions`)
      .set('Cookie', [studentCookie])
      .send({ type: 'like' });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('POST_NOT_FOUND');
  });

  it('should reject invalid reaction type with 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post(`/api/posts/${postId}/reactions`)
      .set('Cookie', [studentCookie])
      .send({ type: 'dislike' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('should successfully add a Like reaction when student has not yet reacted', async () => {
    const mockPost = {
      _id: new mongoose.Types.ObjectId(postId),
      reactionsCount: { like: 0, insightful: 0, support: 0 },
    };

    vi.spyOn(Post, 'findById').mockImplementation(((id: any) => {
      return {
        select: vi.fn().mockResolvedValue({
          reactionsCount: { like: 1, insightful: 0, support: 0 },
        }),
        then: (resolve: any) => resolve(mockPost),
      } as any;
    }) as any);

    vi.spyOn(Reaction, 'findOne').mockResolvedValue(null);
    const reactionCreateSpy = vi.spyOn(Reaction, 'create').mockResolvedValue({} as any);
    const postUpdateSpy = vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);

    vi.spyOn(Reaction, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([{ type: 'like' }]),
    } as any);

    const res = await request(app)
      .post(`/api/posts/${postId}/reactions`)
      .set('Cookie', [studentCookie])
      .send({ type: 'like' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.active).toBe(true);
    expect(res.body.data.type).toBe('like');
    expect(res.body.data.userReactions).toEqual(['like']);
    expect(reactionCreateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: studentId,
        postId: mockPost._id,
        type: 'like',
      })
    );
    expect(postUpdateSpy).toHaveBeenCalledWith(
      mockPost._id,
      { $inc: { 'reactionsCount.like': 1 } }
    );
  });

  it('should successfully remove Like reaction (toggle off) when student reacts again', async () => {
    const mockPost = {
      _id: new mongoose.Types.ObjectId(postId),
      reactionsCount: { like: 1, insightful: 0, support: 0 },
    };

    const existingReaction = {
      _id: new mongoose.Types.ObjectId('65e000000000000000000099'),
      userId: studentId,
      postId: mockPost._id,
      type: 'like',
    };

    vi.spyOn(Post, 'findById').mockImplementation(((id: any) => {
      return {
        select: vi.fn().mockResolvedValue({
          reactionsCount: { like: 0, insightful: 0, support: 0 },
        }),
        then: (resolve: any) => resolve(mockPost),
      } as any;
    }) as any);

    vi.spyOn(Reaction, 'findOne').mockResolvedValue(existingReaction as any);
    const reactionDeleteSpy = vi.spyOn(Reaction, 'findByIdAndDelete').mockResolvedValue({} as any);
    const postUpdateSpy = vi.spyOn(Post, 'findByIdAndUpdate').mockResolvedValue({} as any);

    vi.spyOn(Reaction, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([]),
    } as any);

    const res = await request(app)
      .post(`/api/posts/${postId}/reactions`)
      .set('Cookie', [studentCookie])
      .send({ type: 'like' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.active).toBe(false);
    expect(res.body.data.type).toBe('like');
    expect(res.body.data.userReactions).toEqual([]);
    expect(reactionDeleteSpy).toHaveBeenCalledWith(existingReaction._id);
    expect(postUpdateSpy).toHaveBeenCalledWith(
      mockPost._id,
      { $inc: { 'reactionsCount.like': -1 } }
    );
  });

  it('should safely handle duplicate key collision (race condition) on concurrent reaction creation', async () => {
    const mockPost = {
      _id: new mongoose.Types.ObjectId(postId),
      reactionsCount: { like: 0, insightful: 0, support: 0 },
    };

    vi.spyOn(Post, 'findById').mockImplementation(((id: any) => {
      return {
        select: vi.fn().mockResolvedValue({
          reactionsCount: { like: 1, insightful: 0, support: 0 },
        }),
        then: (resolve: any) => resolve(mockPost),
      } as any;
    }) as any);

    vi.spyOn(Reaction, 'findOne').mockResolvedValue(null);

    // Simulate duplicate key collision E11000 from MongoDB unique index
    const duplicateError: any = new Error('E11000 duplicate key error');
    duplicateError.code = 11000;
    vi.spyOn(Reaction, 'create').mockRejectedValue(duplicateError);

    vi.spyOn(Reaction, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([{ type: 'like' }]),
    } as any);

    const res = await request(app)
      .post(`/api/posts/${postId}/reactions`)
      .set('Cookie', [studentCookie])
      .send({ type: 'like' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.active).toBe(true);
    expect(res.body.data.userReactions).toEqual(['like']);
  });
});
