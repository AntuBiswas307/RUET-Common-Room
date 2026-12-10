import { describe, it, expect } from 'vitest';
import {
  isValidRuetEmail,
  normalizeRuetEmail,
  ruetEmailSchema,
  verifyOtpSchema,
  createPostSchema,
  POST_CATEGORIES,
} from '@ruet/shared';

describe('RUET Email Policy & Validation', () => {
  it('should accept valid 7-digit student roll emails', () => {
    expect(isValidRuetEmail('1803001@student.ruet.ac.bd')).toBe(true);
    expect(isValidRuetEmail('2004050@student.ruet.ac.bd')).toBe(true);
    expect(isValidRuetEmail('2301099@student.ruet.ac.bd')).toBe(true);
  });

  it('should normalize uppercase letters and surrounding whitespace', () => {
    const raw = '  1803001@STUDENT.RUET.AC.BD  ';
    expect(normalizeRuetEmail(raw)).toBe('1803001@student.ruet.ac.bd');
    expect(isValidRuetEmail(raw)).toBe(true);
  });

  it('should reject personal Gmail and Yahoo email addresses', () => {
    expect(isValidRuetEmail('student1803001@gmail.com')).toBe(false);
    expect(isValidRuetEmail('ruet.student@yahoo.com')).toBe(false);
  });

  it('should reject roll numbers with fewer or more than 7 digits', () => {
    expect(isValidRuetEmail('180301@student.ruet.ac.bd')).toBe(false); // 6 digits
    expect(isValidRuetEmail('18030001@student.ruet.ac.bd')).toBe(false); // 8 digits
    expect(isValidRuetEmail('abcdefg@student.ruet.ac.bd')).toBe(false); // alphabetic
  });

  it('should reject non-student or alternative university domains', () => {
    expect(isValidRuetEmail('1803001@ruet.ac.bd')).toBe(false); // faculty/admin domain
    expect(isValidRuetEmail('1803001@student.buet.ac.bd')).toBe(false);
    expect(isValidRuetEmail('1803001@student.kuet.ac.bd')).toBe(false);
    expect(isValidRuetEmail('1803001@student.cuet.ac.bd')).toBe(false);
  });

  it('should validate emails via Zod schema', () => {
    const valid = ruetEmailSchema.safeParse('1901001@student.ruet.ac.bd');
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data).toBe('1901001@student.ruet.ac.bd');
    }

    const invalid = ruetEmailSchema.safeParse('john@gmail.com');
    expect(invalid.success).toBe(false);
  });
});

describe('OTP Validation Schema', () => {
  it('should accept valid 4-digit numeric OTPs', () => {
    const result = verifyOtpSchema.safeParse({
      email: '1803001@student.ruet.ac.bd',
      code: '4829',
    });
    expect(result.success).toBe(true);
  });

  it('should reject non-4-digit codes', () => {
    expect(
      verifyOtpSchema.safeParse({
        email: '1803001@student.ruet.ac.bd',
        code: '123',
      }).success
    ).toBe(false);

    expect(
      verifyOtpSchema.safeParse({
        email: '1803001@student.ruet.ac.bd',
        code: '12345',
      }).success
    ).toBe(false);

    expect(
      verifyOtpSchema.safeParse({
        email: '1803001@student.ruet.ac.bd',
        code: 'abcd',
      }).success
    ).toBe(false);
  });
});

describe('Post Creation Schema & Categories', () => {
  it('should validate correct post creation payload', () => {
    const valid = createPostSchema.safeParse({
      category: 'general-discussion',
      content: 'This is a test post about RUET campus events and updates.',
      images: [],
      isAnonymous: false,
    });
    expect(valid.success).toBe(true);
  });

  it('should reject invalid or non-existent categories', () => {
    const invalid = createPostSchema.safeParse({
      category: 'random-unknown-category',
      content: 'This is a test post.',
    });
    expect(invalid.success).toBe(false);
  });

  it('should reject posts that are too short', () => {
    const invalid = createPostSchema.safeParse({
      category: 'general-discussion',
      content: 'Hi',
    });
    expect(invalid.success).toBe(false);
  });

  it('should verify all required initial categories exist', () => {
    const slugs = POST_CATEGORIES.map((c) => c.slug);
    expect(slugs).toContain('general-discussion');
    expect(slugs).toContain('lost-and-found');
    expect(slugs).toContain('complaints-suggestions');
    expect(slugs).toContain('teacher-reviews');
    expect(slugs).toContain('academic-help');
    expect(slugs).toContain('course-materials');
    expect(slugs).toContain('events-announcements');
    expect(slugs).toContain('buy-sell-exchange');
    expect(slugs).toContain('housing-roommates');
    expect(slugs).toContain('clubs-activities');
    expect(slugs).toContain('career-internships');
    expect(slugs).toContain('anonymous-confessions');
  });
});
