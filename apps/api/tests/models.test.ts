import { describe, it, expect } from 'vitest';
import mongoose from 'mongoose';
import { User, Post, Comment, ContentReport, EmailOtp } from '../src/models';

describe('Mongoose Models Schema Validation', () => {
  describe('User Model', () => {
    it('should validate a valid RUET student document', () => {
      const user = new User({
        email: '1803001@student.ruet.ac.bd',
        displayName: 'Arafat Hossain',
        department: 'CSE',
        series: '18',
      });

      const err = user.validateSync();
      expect(err).toBeUndefined();
      expect(user.role).toBe('student');
      expect(user.isProfileComplete).toBe(false);
      expect(user.authProvider).toBe('email_otp');
    });

    it('should normalize email to lowercase', () => {
      const user = new User({
        email: '1904050@STUDENT.RUET.AC.BD',
        displayName: 'Tahmid Rahman',
      });
      expect(user.email).toBe('1904050@student.ruet.ac.bd');
    });

    it('should fail validation on invalid or personal email addresses', () => {
      const user = new User({
        email: 'student@gmail.com',
        displayName: 'Test User',
      });
      const err = user.validateSync();
      expect(err).toBeDefined();
      expect(err?.errors['email']).toBeDefined();
    });

    it('should fail validation if display name is missing or too short', () => {
      const user = new User({
        email: '1803002@student.ruet.ac.bd',
        displayName: 'A',
      });
      const err = user.validateSync();
      expect(err).toBeDefined();
      expect(err?.errors['displayName']).toBeDefined();
    });

    it('should reject invalid roles', () => {
      const user = new User({
        email: '1803003@student.ruet.ac.bd',
        displayName: 'Admin User',
        role: 'god_mode',
      });
      const err = user.validateSync();
      expect(err).toBeDefined();
      expect(err?.errors['role']).toBeDefined();
    });
  });

  describe('Post Model', () => {
    it('should validate a complete post document', () => {
      const post = new Post({
        author: new mongoose.Types.ObjectId(),
        category: 'academic-help',
        content: 'Does anyone have the past year question papers for EEE 3101?',
      });

      const err = post.validateSync();
      expect(err).toBeUndefined();
      expect(post.moderationStatus).toBe('approved');
      expect(post.sentimentReport.status).toBe('pending');
      expect(post.reactionsCount.like).toBe(0);
      expect(post.commentsCount).toBe(0);
      expect(post.isAnonymous).toBe(false);
    });

    it('should reject non-existent categories', () => {
      const post = new Post({
        author: new mongoose.Types.ObjectId(),
        category: 'illegal-gambling',
        content: 'This should fail category validation immediately.',
      });

      const err = post.validateSync();
      expect(err).toBeDefined();
      expect(err?.errors['category']).toBeDefined();
    });

    it('should reject posts exceeding image limits', () => {
      const post = new Post({
        author: new mongoose.Types.ObjectId(),
        category: 'general-discussion',
        content: 'Valid content length here',
        images: [
          { url: 'https://blob/1.jpg', pathname: '1.jpg', contentType: 'image/jpeg', sizeBytes: 100 },
          { url: 'https://blob/2.jpg', pathname: '2.jpg', contentType: 'image/jpeg', sizeBytes: 100 },
          { url: 'https://blob/3.jpg', pathname: '3.jpg', contentType: 'image/jpeg', sizeBytes: 100 },
          { url: 'https://blob/4.jpg', pathname: '4.jpg', contentType: 'image/jpeg', sizeBytes: 100 },
          { url: 'https://blob/5.jpg', pathname: '5.jpg', contentType: 'image/jpeg', sizeBytes: 100 },
        ],
      });

      const err = post.validateSync();
      expect(err).toBeDefined();
      expect(err?.errors['images']).toBeDefined();
    });
  });

  describe('EmailOtp Model', () => {
    it('should validate an OTP record', () => {
      const otp = new EmailOtp({
        email: '1803001@student.ruet.ac.bd',
        hashedOtp: '$2a$10$abcdefghijklmnopqrstuvwxyz123456',
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      });

      const err = otp.validateSync();
      expect(err).toBeUndefined();
      expect(otp.attempts).toBe(0);
      expect(otp.isUsed).toBe(false);
    });
  });

  describe('ContentReport Model', () => {
    it('should validate a report document', () => {
      const report = new ContentReport({
        reporter: new mongoose.Types.ObjectId(),
        targetType: 'post',
        targetId: new mongoose.Types.ObjectId(),
        reason: 'harassment_bullying',
        description: 'Violates student code of conduct',
      });

      const err = report.validateSync();
      expect(err).toBeUndefined();
      expect(report.status).toBe('pending');
    });

    it('should reject unknown report reasons', () => {
      const report = new ContentReport({
        reporter: new mongoose.Types.ObjectId(),
        targetType: 'post',
        targetId: new mongoose.Types.ObjectId(),
        reason: 'i_just_dislike_it',
      });

      const err = report.validateSync();
      expect(err).toBeDefined();
      expect(err?.errors['reason']).toBeDefined();
    });
  });
});
