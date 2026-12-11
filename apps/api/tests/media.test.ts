import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/index';
import { User } from '../src/models/User';
import { Media } from '../src/models/Media';
import { Post } from '../src/models/Post';
import { Conversation } from '../src/models/Conversation';
import * as blobService from '../src/services/blob';
import * as sentimentService from '../src/services/sentiment';
import { AUTH_COOKIE_NAME } from '../src/middleware/auth';

describe('Media Upload & Private Blob API', () => {
  const secret = 'test-jwt-secret-for-media-tests-only';
  const uploaderId = '65e000000000000000000001';
  const otherStudentId = '65e000000000000000000002';
  const superadminId = '65e000000000000000000003';

  let uploaderCookie: string;
  let otherStudentCookie: string;
  let superadminCookie: string;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(sentimentService, 'processPostSentiment').mockResolvedValue();
    vi.spyOn(Media, 'findOne').mockResolvedValue(null);
    vi.spyOn(Post, 'findOne').mockResolvedValue(null);
    process.env.JWT_SECRET = secret;
    process.env.BLOB_READ_WRITE_TOKEN = 'test-blob-token';

    const uploaderToken = jwt.sign(
      { id: uploaderId, email: '2203001@student.ruet.ac.bd', role: 'student' },
      secret,
      { expiresIn: '1h' }
    );
    uploaderCookie = `${AUTH_COOKIE_NAME}=${uploaderToken}`;

    const otherToken = jwt.sign(
      { id: otherStudentId, email: '2203002@student.ruet.ac.bd', role: 'student' },
      secret,
      { expiresIn: '1h' }
    );
    otherStudentCookie = `${AUTH_COOKIE_NAME}=${otherToken}`;

    const adminToken = jwt.sign(
      { id: superadminId, email: '2203003@student.ruet.ac.bd', role: 'superadmin' },
      secret,
      { expiresIn: '1h' }
    );
    superadminCookie = `${AUTH_COOKIE_NAME}=${adminToken}`;

    // Mock User.findById
    vi.spyOn(User, 'findById').mockImplementation(((id: string) => ({
      select: vi.fn().mockImplementation(() => {
        if (id === uploaderId) {
          return Promise.resolve({
            _id: uploaderId,
            email: '2203001@student.ruet.ac.bd',
            role: 'student',
            displayName: 'Student One',
          });
        }
        if (id === otherStudentId) {
          return Promise.resolve({
            _id: otherStudentId,
            email: '2203002@student.ruet.ac.bd',
            role: 'student',
            displayName: 'Student Two',
          });
        }
        if (id === superadminId) {
          return Promise.resolve({
            _id: superadminId,
            email: '2203003@student.ruet.ac.bd',
            role: 'superadmin',
            displayName: 'Super Admin',
          });
        }
        return Promise.resolve(null);
      }),
    })) as any);
  });

  describe('POST /api/media/upload', () => {
    it('should reject unauthenticated upload with 401', async () => {
      const res = await request(app)
        .post('/api/media/upload')
        .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'test.png');

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('should upload a valid PNG file via multipart/form-data and persist Media record in MongoDB', async () => {
      vi.spyOn(blobService, 'uploadImageToBlob').mockResolvedValue({
        url: 'http://localhost:4000/api/media/file?pathname=ruet-common-room%2Fposts%2Fmock-uuid.png',
        rawUrl: 'https://test.private.blob.vercel-storage.com/ruet-common-room/posts/mock-uuid.png',
        pathname: 'ruet-common-room/posts/mock-uuid.png',
        contentType: 'image/png',
        sizeBytes: 8,
      });

      const mediaCreateSpy = vi.spyOn(Media, 'create').mockResolvedValue({} as any);

      const res = await request(app)
        .post('/api/media/upload')
        .set('Cookie', [uploaderCookie])
        .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'test.png')
        .field('folder', 'posts');

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.image.url).toContain('/api/media/file?pathname=');
      expect(res.body.data.url).toBe(res.body.data.image.url);
      expect(res.body.data.pathname).toBe('ruet-common-room/posts/mock-uuid.png');
      expect(mediaCreateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          pathname: 'ruet-common-room/posts/mock-uuid.png',
          folder: 'posts',
          accessScope: 'owner_only',
        })
      );
    });

    it('should reject file exceeding 5MB limit with 400 UPLOAD_ERROR', async () => {
      const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1024);

      const res = await request(app)
        .post('/api/media/upload')
        .set('Cookie', [uploaderCookie])
        .attach('image', oversizedBuffer, 'oversized.png');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('UPLOAD_ERROR');
      expect(res.body.error.message).toContain('exceeds 5MB');
    });

    it('should reject unsupported MIME type with 400 UNSUPPORTED_MEDIA_TYPE', async () => {
      const res = await request(app)
        .post('/api/media/upload')
        .set('Cookie', [uploaderCookie])
        .attach('image', Buffer.from('hello plain text'), {
          filename: 'doc.txt',
          contentType: 'text/plain',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
      expect(res.body.error.message).toContain('Allowed formats: JPEG, PNG, WebP');
    });

    it('should reject request when no file or base64Data is attached', async () => {
      const res = await request(app)
        .post('/api/media/upload')
        .set('Cookie', [uploaderCookie])
        .send({ folder: 'posts' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('MISSING_MEDIA_DATA');
      expect(res.body.error.message).toContain('No image file or data provided');
    });
  });

  describe('GET /api/media/file (Authentication & Object-Level Authorization)', () => {
    it('should reject unauthenticated request for private media with 401 UNAUTHENTICATED', async () => {
      vi.spyOn(Media, 'findOne').mockResolvedValue({
        uploaderId: { equals: () => false },
        pathname: 'ruet-common-room/chat/secret.png',
        folder: 'chat',
        accessScope: 'conversation',
      } as any);

      const res = await request(app)
        .get('/api/media/file')
        .query({ pathname: 'ruet-common-room/chat/secret.png' });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('should reject request with missing pathname parameter with 400', async () => {
      const res = await request(app)
        .get('/api/media/file')
        .set('Cookie', [uploaderCookie]);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_PATH');
    });

    it('should reject path traversal or disallowed namespaces with 400', async () => {
      const res = await request(app)
        .get('/api/media/file')
        .set('Cookie', [uploaderCookie])
        .query({ pathname: '../etc/passwd' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_PATH');
    });

    it('should return 404 if media is not found in MongoDB', async () => {
      vi.spyOn(Media, 'findOne').mockResolvedValue(null);
      vi.spyOn(Post, 'findOne').mockResolvedValue(null);

      const res = await request(app)
        .get('/api/media/file')
        .set('Cookie', [uploaderCookie])
        .query({ pathname: 'ruet-common-room/posts/nonexistent.png' });

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('should reject unauthorized user trying to view another student’s draft / owner_only media with 403', async () => {
      vi.spyOn(Media, 'findOne').mockResolvedValue({
        uploaderId: { equals: (id: any) => id.toString() === uploaderId },
        pathname: 'ruet-common-room/posts/draft-secret.png',
        folder: 'posts',
        accessScope: 'owner_only',
        associatedPostId: undefined,
      } as any);

      // Student 2 tries to view Student 1's draft media
      const res = await request(app)
        .get('/api/media/file')
        .set('Cookie', [otherStudentCookie])
        .query({ pathname: 'ruet-common-room/posts/draft-secret.png' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(res.body.error.message).toContain('do not have permission');
    });

    it('should allow the owner to view their own draft media with private, no-store Cache-Control', async () => {
      vi.spyOn(Media, 'findOne').mockResolvedValue({
        uploaderId: { equals: (id: any) => id.toString() === uploaderId },
        pathname: 'ruet-common-room/posts/draft-secret.png',
        folder: 'posts',
        accessScope: 'owner_only',
        associatedPostId: undefined,
      } as any);

      vi.spyOn(blobService, 'getPrivateBlobData').mockResolvedValue({
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
        contentType: 'image/png',
      });

      const res = await request(app)
        .get('/api/media/file')
        .set('Cookie', [uploaderCookie])
        .query({ pathname: 'ruet-common-room/posts/draft-secret.png' });

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('private, no-store, must-revalidate');
      expect(res.headers['pragma']).toBe('no-cache');
      expect(res.headers['content-type']).toContain('image/png');
    });

    it('should allow authenticated students to view published post attachments with private, no-cache', async () => {
      vi.spyOn(Media, 'findOne').mockResolvedValue({
        uploaderId: { equals: (id: any) => id.toString() === uploaderId },
        pathname: 'ruet-common-room/posts/published-photo.jpg',
        folder: 'posts',
        accessScope: 'public_student',
        associatedPostId: '65e000000000000000000099' as any,
      } as any);

      vi.spyOn(Post, 'findById').mockResolvedValue({
        moderationStatus: 'approved',
      } as any);

      vi.spyOn(blobService, 'getPrivateBlobData').mockResolvedValue({
        buffer: Buffer.from([0xff, 0xd8, 0xff]),
        contentType: 'image/jpeg',
      });

      // Other student views published post photo
      const res = await request(app)
        .get('/api/media/file')
        .set('Cookie', [otherStudentCookie])
        .query({ pathname: 'ruet-common-room/posts/published-photo.jpg' });

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('private, no-cache');
      expect(res.headers['pragma']).toBe('no-cache');
      expect(res.headers['content-type']).toContain('image/jpeg');
    });

    it('should allow authenticated students to view profile pictures with private, no-cache', async () => {
      vi.spyOn(Media, 'findOne').mockResolvedValue({
        uploaderId: { equals: (id: any) => id.toString() === uploaderId },
        pathname: 'ruet-common-room/avatars/user-avatar.webp',
        folder: 'avatars',
        accessScope: 'public_student',
      } as any);

      vi.spyOn(blobService, 'getPrivateBlobData').mockResolvedValue({
        buffer: Buffer.from([0x52, 0x49, 0x46, 0x46]),
        contentType: 'image/webp',
      });

      const res = await request(app)
        .get('/api/media/file')
        .set('Cookie', [otherStudentCookie])
        .query({ pathname: 'ruet-common-room/avatars/user-avatar.webp' });

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('private, no-cache');
      expect(res.headers['pragma']).toBe('no-cache');
      expect(res.headers['content-type']).toContain('image/webp');
    });

    it('should reject unauthorized student from viewing private chat media with 403', async () => {
      vi.spyOn(Media, 'findOne').mockResolvedValue({
        uploaderId: { equals: (id: any) => id.toString() === uploaderId },
        pathname: 'ruet-common-room/chat/confidential.jpg',
        folder: 'chat',
        accessScope: 'conversation',
        associatedConversationId: '65e000000000000000000077' as any,
      } as any);

      // Student 2 is NOT in the conversation (participants are Student 1 and Student 3)
      vi.spyOn(Conversation, 'findById').mockResolvedValue({
        participants: [uploaderId, superadminId],
      } as any);

      const res = await request(app)
        .get('/api/media/file')
        .set('Cookie', [otherStudentCookie])
        .query({ pathname: 'ruet-common-room/chat/confidential.jpg' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should strictly reject superadmin from viewing private chat media if they are NOT a conversation participant', async () => {
      vi.spyOn(Media, 'findOne').mockResolvedValue({
        uploaderId: { equals: (id: any) => id.toString() === uploaderId },
        pathname: 'ruet-common-room/chat/private-chat-file.jpg',
        folder: 'chat',
        accessScope: 'conversation',
        associatedConversationId: '65e000000000000000000077' as any,
      } as any);

      // Superadmin is NOT in the conversation (participants are Student 1 and Student 2)
      vi.spyOn(Conversation, 'findById').mockResolvedValue({
        participants: [uploaderId, otherStudentId],
      } as any);

      const res = await request(app)
        .get('/api/media/file')
        .set('Cookie', [superadminCookie])
        .query({ pathname: 'ruet-common-room/chat/private-chat-file.jpg' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(res.body.error.message).toContain('Private chat attachments are restricted to conversation participants');
    });

    it('should allow superadmin to view non-chat community media (e.g. post media) for moderation', async () => {
      vi.spyOn(Media, 'findOne').mockResolvedValue({
        uploaderId: { equals: (id: any) => id.toString() === uploaderId },
        pathname: 'ruet-common-room/posts/draft-secret.png',
        folder: 'posts',
        accessScope: 'owner_only',
        associatedPostId: undefined,
      } as any);

      vi.spyOn(blobService, 'getPrivateBlobData').mockResolvedValue({
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
        contentType: 'image/png',
      });

      const res = await request(app)
        .get('/api/media/file')
        .set('Cookie', [superadminCookie])
        .query({ pathname: 'ruet-common-room/posts/draft-secret.png' });

      expect(res.status).toBe(200);
    });

    it('should include cross-origin-resource-policy: cross-origin header for browser preview rendering', async () => {
      vi.spyOn(Media, 'findOne').mockResolvedValue({
        uploaderId: { equals: (id: any) => id.toString() === uploaderId },
        pathname: 'ruet-common-room/posts/draft-corp.png',
        folder: 'posts',
        accessScope: 'owner_only',
      } as any);

      vi.spyOn(blobService, 'getPrivateBlobData').mockResolvedValue({
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
        contentType: 'image/png',
      });

      const res = await request(app)
        .get('/api/media/file')
        .set('Cookie', [uploaderCookie])
        .set('Origin', 'http://localhost:3000')
        .query({ pathname: 'ruet-common-room/posts/draft-corp.png' });

      expect(res.status).toBe(200);
      expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });
  });

  describe('Post Creation with Media Attachments', () => {
    it('should reject post creation if student tries to attach images uploaded by someone else', async () => {
      vi.spyOn(Media, 'find').mockResolvedValue([]);

      const res = await request(app)
        .post('/api/posts')
        .set('Cookie', [otherStudentCookie])
        .send({
          category: 'general-discussion',
          content: 'Trying to use someone else image!',
          images: [
            {
              url: 'http://localhost:4000/api/media/file?pathname=ruet-common-room%2Fposts%2Fvictim.png',
              pathname: 'ruet-common-room/posts/victim.png',
              contentType: 'image/png',
              sizeBytes: 1024,
            },
          ],
        });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('UNAUTHORIZED_MEDIA_ATTACHMENT');
      expect(res.body.error.message).toContain('You can only attach media files that you have uploaded');
    });

    it('should reject post creation with 400 VALIDATION_ERROR if image contentType or sizeBytes is missing', async () => {
      const res = await request(app)
        .post('/api/posts')
        .set('Cookie', [uploaderCookie])
        .send({
          category: 'general-discussion',
          content: 'Post with incomplete image metadata',
          images: [
            {
              url: 'http://localhost:4000/api/media/file?pathname=ruet-common-room%2Fposts%2Fpic.png',
              pathname: 'ruet-common-room/posts/pic.png',
            },
          ],
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should successfully create post with owned images and promote media to public_student', async () => {
      const mockImage = {
        url: 'http://localhost:4000/api/media/file?pathname=ruet-common-room%2Fposts%2Fmy-pic.png',
        pathname: 'ruet-common-room/posts/my-pic.png',
        contentType: 'image/png',
        sizeBytes: 2048,
        altText: 'My project demo',
      };

      vi.spyOn(Media, 'find').mockResolvedValue([
        {
          pathname: 'ruet-common-room/posts/my-pic.png',
          uploaderId: { equals: (id: any) => id.toString() === uploaderId },
        },
      ] as any);

      const mockCreatedPost = {
        _id: '65e000000000000000000088',
        author: {
          _id: uploaderId,
          displayName: 'Student One',
          role: 'student',
        },
        category: 'general-discussion',
        content: 'Check out our new engineering project photo!',
        images: [mockImage],
        isAnonymous: false,
        moderationStatus: 'approved',
        reactionsCount: { like: 0, insightful: 0, support: 0 },
        commentsCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        populate: vi.fn().mockResolvedValue(true),
      };

      vi.spyOn(Post, 'create').mockResolvedValue(mockCreatedPost as any);
      const mediaUpdateSpy = vi.spyOn(Media, 'updateMany').mockResolvedValue({} as any);

      const res = await request(app)
        .post('/api/posts')
        .set('Cookie', [uploaderCookie])
        .send({
          category: 'general-discussion',
          content: 'Check out our new engineering project photo!',
          images: [mockImage],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.post.images).toHaveLength(1);
      expect(mediaUpdateSpy).toHaveBeenCalledWith(
        { pathname: { $in: ['ruet-common-room/posts/my-pic.png'] }, uploaderId: expect.anything() },
        { $set: { associatedPostId: expect.anything(), accessScope: 'public_student' } }
      );
    });
  });

  describe('resolveServerUrl (Production & Local Media Origin Resolution)', () => {
    it('resolves SERVER_URL -> API_URL -> RENDER_EXTERNAL_URL -> requestOrigin -> localhost', () => {
      const prevServerUrl = process.env.SERVER_URL;
      const prevApiUrl = process.env.API_URL;
      const prevRenderUrl = process.env.RENDER_EXTERNAL_URL;

      try {
        delete process.env.SERVER_URL;
        delete process.env.API_URL;
        delete process.env.RENDER_EXTERNAL_URL;

        expect(blobService.resolveServerUrl()).toBe('http://localhost:4000');
        expect(blobService.resolveServerUrl('https://ruet-common-room.onrender.com/')).toBe(
          'https://ruet-common-room.onrender.com'
        );

        process.env.RENDER_EXTERNAL_URL = 'https://ruet-common-room.onrender.com/';
        expect(blobService.resolveServerUrl('http://127.0.0.1:4000')).toBe(
          'https://ruet-common-room.onrender.com'
        );

        process.env.API_URL = 'https://api.ruet.example.com/api/';
        expect(blobService.resolveServerUrl()).toBe('https://api.ruet.example.com');

        process.env.SERVER_URL = 'https://custom-media.ruet.example.com/';
        expect(blobService.resolveServerUrl()).toBe('https://custom-media.ruet.example.com');
      } finally {
        if (prevServerUrl !== undefined) process.env.SERVER_URL = prevServerUrl;
        else delete process.env.SERVER_URL;
        if (prevApiUrl !== undefined) process.env.API_URL = prevApiUrl;
        else delete process.env.API_URL;
        if (prevRenderUrl !== undefined) process.env.RENDER_EXTERNAL_URL = prevRenderUrl;
        else delete process.env.RENDER_EXTERNAL_URL;
      }
    });
  });
});
