import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/index';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { User, IUser } from '../src/models/User';
import { Media } from '../src/models/Media';
import { Post } from '../src/models/Post';
import * as blobService from '../src/services/blob';

const PROFILE_TEST_EMAIL = '2003888@student.ruet.ac.bd';
const OTHER_TEST_EMAIL = '2003777@student.ruet.ac.bd';

describe('Profile API — Student Identity & Persistence', () => {
  let testUser: IUser;
  let otherUser: IUser;
  let authCookie: string;
  let otherCookie: string;

  beforeAll(async () => {
    await connectDatabase();
    await User.deleteMany({ email: { $in: [PROFILE_TEST_EMAIL, OTHER_TEST_EMAIL] } });

    // Create primary test user with default OTP placeholder name
    testUser = await User.create({
      email: PROFILE_TEST_EMAIL,
      displayName: 'Student 2003888',
      role: 'student',
      isProfileComplete: false,
      authProvider: 'email_otp',
    });

    otherUser = await User.create({
      email: OTHER_TEST_EMAIL,
      displayName: 'Tanvir Ahmed',
      department: 'EEE',
      series: '20',
      role: 'student',
      isProfileComplete: true,
      authProvider: 'google',
    });

    const secret = process.env.JWT_SECRET || 'test_secret_32_characters_long_for_tests!';
    const token = jwt.sign(
      { id: testUser._id.toString(), email: testUser.email, role: testUser.role },
      secret,
      { expiresIn: '7d' }
    );
    authCookie = `ruet_session=${token}`;

    const otherToken = jwt.sign(
      { id: otherUser._id.toString(), email: otherUser.email, role: otherUser.role },
      secret,
      { expiresIn: '7d' }
    );
    otherCookie = `ruet_session=${otherToken}`;
  });

  afterAll(async () => {
    await User.deleteMany({ email: { $in: [PROFILE_TEST_EMAIL, OTHER_TEST_EMAIL] } });
    await disconnectDatabase();
  });

  describe('GET /api/profiles/me', () => {
    it('should return 401 when not authenticated', async () => {
      const res = await request(app).get('/api/profiles/me');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('should return current student profile with placeholder name initially', async () => {
      const res = await request(app)
        .get('/api/profiles/me')
        .set('Cookie', [authCookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.displayName).toBe('Student 2003888');
      expect(res.body.data.user.email).toBe(PROFILE_TEST_EMAIL);
      expect(res.body.data.user.isProfileComplete).toBe(false);
    });
  });

  describe('PATCH /api/profiles/me', () => {
    it('should reject display names that are shorter than 2 characters with 400', async () => {
      const res = await request(app)
        .patch('/api/profiles/me')
        .set('Cookie', [authCookie])
        .send({ displayName: 'A' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should update display name and academic fields, marking profile complete', async () => {
      const res = await request(app)
        .patch('/api/profiles/me')
        .set('Cookie', [authCookie])
        .send({
          displayName: 'Mahmudur Rahman',
          department: 'Computer Science & Engineering',
          series: '2020',
          section: 'A',
          bio: 'Passionate competitive programmer and tech enthusiast.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.displayName).toBe('Mahmudur Rahman');
      expect(res.body.data.user.department).toBe('Computer Science & Engineering');
      expect(res.body.data.user.series).toBe('2020');
      expect(res.body.data.user.isProfileComplete).toBe(true);
    });

    it('should reject non-4-digit series with 400 validation error', async () => {
      const res = await request(app)
        .patch('/api/profiles/me')
        .set('Cookie', [authCookie])
        .send({
          series: '123',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should strictly keep university email and user role immutable', async () => {
      // Malicious attempt to change email or elevate role to superadmin
      const res = await request(app)
        .patch('/api/profiles/me')
        .set('Cookie', [authCookie])
        .send({
          displayName: 'Mahmudur Rahman',
          email: 'hacked@ruet.ac.bd',
          role: 'superadmin',
        });

      expect(res.status).toBe(200);

      // Verify in DB that email and role did not change
      const userInDb = await User.findById(testUser._id);
      expect(userInDb?.email).toBe(PROFILE_TEST_EMAIL);
      expect(userInDb?.role).toBe('student');
    });

    it('should persist changes across subsequent requests (simulating page reload)', async () => {
      const res = await request(app)
        .get('/api/profiles/me')
        .set('Cookie', [authCookie]);

      expect(res.status).toBe(200);
      expect(res.body.data.user.displayName).toBe('Mahmudur Rahman');
      expect(res.body.data.user.department).toBe('Computer Science & Engineering');
      expect(res.body.data.user.isProfileComplete).toBe(true);
    });
  });

  describe('GET /api/profiles/:id', () => {
    it('should return public profile of another student omitting private fields', async () => {
      const res = await request(app)
        .get(`/api/profiles/${otherUser._id.toString()}`)
        .set('Cookie', [authCookie]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.profile.displayName).toBe('Tanvir Ahmed');
      expect(res.body.data.profile.department).toBe('EEE');
      // Must NOT expose other student's email, authProvider, or internal tokens
      expect(res.body.data.profile.email).toBeUndefined();
      expect(res.body.data.profile.authProvider).toBeUndefined();
    });

    it('should return 404 for a non-existent student ID', async () => {
      const fakeId = '660e1b2f3898940d14c5d899';
      const res = await request(app)
        .get(`/api/profiles/${fakeId}`)
        .set('Cookie', [authCookie]);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('PROFILE_NOT_FOUND');
    });
  });

  describe('Profile Picture Upload & Safe Replacement', () => {
    const avatar1Path = 'ruet-common-room/avatars/test-avatar-1.png';
    const avatar1Url = `http://localhost:4000/api/media/file?pathname=${encodeURIComponent(avatar1Path)}`;
    const avatar2Path = 'ruet-common-room/avatars/test-avatar-2.png';
    const avatar2Url = `http://localhost:4000/api/media/file?pathname=${encodeURIComponent(avatar2Path)}`;
    const otherAvatarPath = 'ruet-common-room/avatars/other-avatar.png';
    const otherAvatarUrl = `http://localhost:4000/api/media/file?pathname=${encodeURIComponent(otherAvatarPath)}`;

    beforeAll(async () => {
      await Media.deleteMany({ pathname: { $in: [avatar1Path, avatar2Path, otherAvatarPath] } });
    });

    afterAll(async () => {
      await Media.deleteMany({ pathname: { $in: [avatar1Path, avatar2Path, otherAvatarPath] } });
      await Post.deleteMany({ content: { $regex: 'Avatar Post Test' } });
    });

    it('should upload an avatar image through POST /api/media/upload using avatars folder', async () => {
      vi.spyOn(blobService, 'uploadImageToBlob').mockResolvedValueOnce({
        url: avatar1Url,
        rawUrl: 'https://vercel.blob.example.com/' + avatar1Path,
        pathname: avatar1Path,
        contentType: 'image/png',
        sizeBytes: 1024,
      });

      const fakeImage = Buffer.from('fake-png-binary-data');

      const res = await request(app)
        .post('/api/media/upload')
        .set('Cookie', [authCookie])
        .field('folder', 'avatars')
        .attach('image', fakeImage, 'avatar.png');

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.pathname).toBe(avatar1Path);
      expect(res.body.data.url).toBe(avatar1Url);

      // Verify Media record created in MongoDB with accessScope: public_student
      const media = await Media.findOne({ pathname: avatar1Path });
      expect(media).not.toBeNull();
      expect(media?.accessScope).toBe('public_student');
      expect(media?.folder).toBe('avatars');
      expect(media?.uploaderId.toString()).toBe(testUser._id.toString());
    });

    it('should save the returned avatar URL to user profile via PATCH /api/profiles/me', async () => {
      const res = await request(app)
        .patch('/api/profiles/me')
        .set('Cookie', [authCookie])
        .send({
          profilePictureUrl: avatar1Url,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.profilePictureUrl).toBe(avatar1Url);

      // Verify in DB
      const userInDb = await User.findById(testUser._id);
      expect(userInDb?.profilePictureUrl).toBe(avatar1Url);
    });

    it('should prevent setting an avatar uploaded by another student (ownership check)', async () => {
      // Create media owned by otherUser
      await Media.create({
        uploaderId: otherUser._id,
        pathname: otherAvatarPath,
        rawUrl: 'https://vercel.blob.example.com/' + otherAvatarPath,
        contentType: 'image/png',
        sizeBytes: 2048,
        folder: 'avatars',
        accessScope: 'public_student',
      });

      // testUser attempts to use otherUser's media as their avatar
      const res = await request(app)
        .patch('/api/profiles/me')
        .set('Cookie', [authCookie])
        .send({
          profilePictureUrl: otherAvatarUrl,
        });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('should safely delete old unreferenced avatar when replaced with a new avatar', async () => {
      // Create avatar2 owned by testUser
      await Media.create({
        uploaderId: testUser._id,
        pathname: avatar2Path,
        rawUrl: 'https://vercel.blob.example.com/' + avatar2Path,
        contentType: 'image/png',
        sizeBytes: 2048,
        folder: 'avatars',
        accessScope: 'public_student',
      });

      const deleteBlobSpy = vi.spyOn(blobService, 'deleteImageFromBlob').mockResolvedValue();

      // Replace avatar1 with avatar2
      const res = await request(app)
        .patch('/api/profiles/me')
        .set('Cookie', [authCookie])
        .send({
          profilePictureUrl: avatar2Url,
        });

      expect(res.status).toBe(200);
      expect(res.body.data.user.profilePictureUrl).toBe(avatar2Url);

      // Verify old avatar1 was deleted from blob and MongoDB
      expect(deleteBlobSpy).toHaveBeenCalledWith(avatar1Path);
      const oldMedia = await Media.findOne({ pathname: avatar1Path });
      expect(oldMedia).toBeNull();
    });

    it('should NOT delete old avatar if it is still referenced by another post', async () => {
      // Create a post referencing avatar2Path in images
      await Post.create({
        author: testUser._id,
        category: 'academic-help',
        content: 'Avatar Post Test with referenced image',
        images: [
          {
            url: avatar2Url,
            pathname: avatar2Path,
            contentType: 'image/png',
            sizeBytes: 2048,
          },
        ],
        moderationStatus: 'approved',
      });

      const deleteBlobSpy = vi.spyOn(blobService, 'deleteImageFromBlob').mockResolvedValue();

      // Student removes profile picture or sets it to empty string
      const res = await request(app)
        .patch('/api/profiles/me')
        .set('Cookie', [authCookie])
        .send({
          profilePictureUrl: '',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.user.profilePictureUrl).toBeUndefined();

      // Because avatar2Path is still referenced in a post, deleteImageFromBlob must NOT be called for it
      expect(deleteBlobSpy).not.toHaveBeenCalledWith(avatar2Path);

      // Media record must still exist in MongoDB
      const preservedMedia = await Media.findOne({ pathname: avatar2Path });
      expect(preservedMedia).not.toBeNull();
    });
  });
});
