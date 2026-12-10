import { z } from 'zod';
import {
  RUET_EMAIL_REGEX,
  normalizeRuetEmail,
  POST_CATEGORIES,
  REPORT_REASONS,
  CONTENT_LIMITS,
  IMAGE_UPLOAD_LIMITS,
} from '../constants';

const categorySlugs = POST_CATEGORIES.map((c) => c.slug);

/**
 * Strict RUET email schema
 */
export const ruetEmailSchema = z
  .string({ required_error: 'University email is required' })
  .trim()
  .transform(normalizeRuetEmail)
  .refine((email) => RUET_EMAIL_REGEX.test(email), {
    message:
      'Must be a valid 7-digit RUET student email address (e.g. 1803001@student.ruet.ac.bd)',
  });

/**
 * Authentication schemas
 */
export const requestOtpSchema = z.object({
  email: ruetEmailSchema,
});

export const verifyOtpSchema = z.object({
  email: ruetEmailSchema,
  code: z
    .string({ required_error: 'Verification code is required' })
    .trim()
    .regex(/^[0-9]{4}$/, 'Verification code must be exactly 4 digits'),
});

/**
 * Four-digit series schema:
 * When supplied, must contain exactly four numerical digits.
 */
export const seriesSchema = z
  .string()
  .trim()
  .refine((val) => !val || /^[0-9]{4}$/.test(val), {
    message: 'Series must contain exactly four digits (e.g. 2024, 2201).',
  })
  .optional();

/**
 * Profile editing schema
 */
export const updateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(CONTENT_LIMITS.DISPLAY_NAME_MIN_LENGTH, 'Display name must be at least 2 characters')
    .max(CONTENT_LIMITS.DISPLAY_NAME_MAX_LENGTH, 'Display name cannot exceed 60 characters')
    .optional(),
  department: z.string().trim().max(60).optional().or(z.literal('')),
  section: z.string().trim().max(10).optional().or(z.literal('')),
  series: seriesSchema.or(z.literal('')),
  bio: z.string().trim().max(CONTENT_LIMITS.BIO_MAX_LENGTH, 'Bio cannot exceed 300 characters').optional().or(z.literal('')),
  profilePictureUrl: z.string().trim().max(1000).optional().or(z.literal('')),
});

/**
 * Image attachment schema
 */
export const imageAttachmentSchema = z.object({
  url: z.string().url(),
  pathname: z.string().min(1),
  contentType: z.string().refine((ct) => IMAGE_UPLOAD_LIMITS.SUPPORTED_MIME_TYPES.includes(ct), {
    message: 'Unsupported image format. Use JPEG, PNG, or WebP.',
  }),
  sizeBytes: z.number().max(IMAGE_UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES, 'Image exceeds 5MB limit'),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  altText: z.string().max(200).optional(),
});

/**
 * Post creation and updating schemas
 */
export const createPostSchema = z
  .object({
    category: z.string().refine((cat) => categorySlugs.includes(cat), {
      message: 'Invalid category selected',
    }),
    content: z
      .string()
      .trim()
      .max(CONTENT_LIMITS.POST_MAX_LENGTH, 'Post content cannot exceed 5000 characters')
      .default(''),
    images: z.array(imageAttachmentSchema).max(IMAGE_UPLOAD_LIMITS.MAX_POST_IMAGES, 'Maximum 4 images per post').default([]),
    isAnonymous: z.boolean().default(false),
  })
  .refine(
    (data) => {
      const trimmed = data.content ? data.content.trim() : '';
      const hasImages = Array.isArray(data.images) && data.images.length > 0;
      // Text-only posts must contain at least 10 meaningful characters (ignoring leading/trailing whitespace)
      if (!hasImages) {
        return trimmed.length >= CONTENT_LIMITS.POST_MIN_LENGTH;
      }
      return true;
    },
    {
      message: `Post text must contain at least ${CONTENT_LIMITS.POST_MIN_LENGTH} characters.`,
      path: ['content'],
    }
  );

export const updatePostSchema = z
  .object({
    category: z
      .string()
      .refine((cat) => categorySlugs.includes(cat), {
        message: 'Invalid category selected',
      })
      .optional(),
    content: z
      .string()
      .trim()
      .max(CONTENT_LIMITS.POST_MAX_LENGTH, 'Post content cannot exceed 5000 characters')
      .optional(),
    images: z
      .array(imageAttachmentSchema)
      .max(IMAGE_UPLOAD_LIMITS.MAX_POST_IMAGES, `Maximum ${IMAGE_UPLOAD_LIMITS.MAX_POST_IMAGES} images per post`)
      .optional(),
  })
  .refine(
    (data) => {
      // If both content and images are explicitly provided, validate the text-only rule
      if (data.content !== undefined && data.images !== undefined) {
        const hasImages = Array.isArray(data.images) && data.images.length > 0;
        const trimmed = data.content.trim();
        if (!hasImages && trimmed.length < CONTENT_LIMITS.POST_MIN_LENGTH) {
          return false;
        }
      }
      return true;
    },
    {
      message: `Post text must contain at least ${CONTENT_LIMITS.POST_MIN_LENGTH} characters.`,
      path: ['content'],
    }
  );

/**
 * Comment schemas
 */
export const createCommentSchema = z.object({
  content: z
    .string({ required_error: 'Comment cannot be empty' })
    .trim()
    .min(CONTENT_LIMITS.COMMENT_MIN_LENGTH, 'Comment cannot be empty')
    .max(CONTENT_LIMITS.COMMENT_MAX_LENGTH, 'Comment cannot exceed 1000 characters'),
  isAnonymous: z.boolean().default(false),
  parentCommentId: z.string().optional().nullable(),
});

export const updateCommentSchema = z.object({
  content: z
    .string({ required_error: 'Comment cannot be empty' })
    .trim()
    .min(CONTENT_LIMITS.COMMENT_MIN_LENGTH, 'Comment cannot be empty')
    .max(CONTENT_LIMITS.COMMENT_MAX_LENGTH, 'Comment cannot exceed 1000 characters'),
});

/**
 * Reaction schema
 */
export const toggleReactionSchema = z.object({
  type: z.enum(['like', 'insightful', 'support'], {
    required_error: 'Reaction type must be like, insightful, or support',
  }),
});

/**
 * Content reporting schemas
 */
export const createReportSchema = z.object({
  targetType: z.enum(['post', 'comment']),
  targetId: z.string().min(1, 'Target ID is required'),
  reason: z.enum(REPORT_REASONS, {
    required_error: 'Please select a report reason',
  }),
  description: z.string().trim().max(500, 'Description cannot exceed 500 characters').optional().or(z.literal('')),
});

export const resolveReportSchema = z.object({
  action: z.enum(['dismiss', 'delete_content', 'remove_content', 'mark_reviewed']),
  resolutionNotes: z.string().trim().max(500).optional().or(z.literal('')),
});

/**
 * Messaging schemas
 */
export const sendMessageSchema = z.object({
  conversationId: z.string().optional(),
  recipientId: z.string().optional(),
  content: z
    .string({ required_error: 'Message content cannot be empty' })
    .trim()
    .min(CONTENT_LIMITS.MESSAGE_MIN_LENGTH, 'Message content cannot be empty')
    .max(CONTENT_LIMITS.MESSAGE_MAX_LENGTH, 'Message cannot exceed 2000 characters'),
}).refine((data) => data.conversationId || data.recipientId, {
  message: 'Either conversationId or recipientId must be provided',
});

/**
 * Password Policy Schemas & Validation
 */
export const PASSWORD_REGEX = {
  UPPERCASE: /[A-Z]/,
  LOWERCASE: /[a-z]/,
  NUMBER: /[0-9]/,
  SYMBOL: /[^A-Za-z0-9]/,
};

export const passwordSchema = z
  .string({ required_error: 'Password is required' })
  .min(6, 'Password must be at least 6 characters long')
  .refine((val) => PASSWORD_REGEX.UPPERCASE.test(val), {
    message: 'Password must contain at least one uppercase letter (A-Z)',
  })
  .refine((val) => PASSWORD_REGEX.LOWERCASE.test(val), {
    message: 'Password must contain at least one lowercase letter (a-z)',
  })
  .refine((val) => PASSWORD_REGEX.NUMBER.test(val), {
    message: 'Password must contain at least one number (0-9)',
  })
  .refine((val) => PASSWORD_REGEX.SYMBOL.test(val), {
    message: 'Password must contain at least one symbol or special character',
  });

export interface PasswordValidationResult {
  valid: boolean;
  hasMinLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
  hasSymbol: boolean;
  errors: string[];
}

export function checkPasswordRules(password: string): PasswordValidationResult {
  const p = typeof password === 'string' ? password : '';
  const hasMinLength = p.length >= 6;
  const hasUppercase = PASSWORD_REGEX.UPPERCASE.test(p);
  const hasLowercase = PASSWORD_REGEX.LOWERCASE.test(p);
  const hasNumber = PASSWORD_REGEX.NUMBER.test(p);
  const hasSymbol = PASSWORD_REGEX.SYMBOL.test(p);

  const errors: string[] = [];
  if (!hasMinLength) errors.push('At least 6 characters');
  if (!hasUppercase) errors.push('At least one uppercase English letter (A-Z)');
  if (!hasLowercase) errors.push('At least one lowercase English letter (a-z)');
  if (!hasNumber) errors.push('At least one number (0-9)');
  if (!hasSymbol) errors.push('At least one symbol or special character');

  return {
    valid: hasMinLength && hasUppercase && hasLowercase && hasNumber && hasSymbol,
    hasMinLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
    hasSymbol,
    errors,
  };
}

export const loginWithPasswordSchema = z.object({
  email: ruetEmailSchema,
  password: z.string().min(1, 'Password is required'),
});

export const setPasswordSchema = z
  .object({
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Password confirmation is required'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Password confirmation is required'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const requestPasswordResetSchema = z.object({
  email: ruetEmailSchema,
});

export const verifyPasswordResetCodeSchema = z.object({
  email: ruetEmailSchema,
  code: z
    .string({ required_error: 'Verification code is required' })
    .trim()
    .regex(/^[0-9]{4}$/, 'Verification code must be exactly 4 digits'),
});

export const resetPasswordSchema = z
  .object({
    email: ruetEmailSchema,
    code: z
      .string()
      .trim()
      .regex(/^[0-9]{4}$/, 'Verification code must be exactly 4 digits')
      .optional(),
    resetToken: z.string().optional(),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, 'Password confirmation is required'),
  })
  .refine((data) => data.code || data.resetToken, {
    message: 'Either verification code or reset token is required',
    path: ['code'],
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

/**
 * Registration schemas
 */
export const registerStudentSchema = z
  .object({
    displayName: z
      .string({ required_error: 'Full name is required' })
      .trim()
      .min(CONTENT_LIMITS.DISPLAY_NAME_MIN_LENGTH, `Name must be at least ${CONTENT_LIMITS.DISPLAY_NAME_MIN_LENGTH} characters`)
      .max(CONTENT_LIMITS.DISPLAY_NAME_MAX_LENGTH, `Name cannot exceed ${CONTENT_LIMITS.DISPLAY_NAME_MAX_LENGTH} characters`),
    email: ruetEmailSchema,
    department: z.string().trim().max(60).optional().or(z.literal('')),
    series: seriesSchema.or(z.literal('')),
    section: z.string().trim().max(10).optional().or(z.literal('')),
    password: passwordSchema,
    confirmPassword: z.string({ required_error: 'Password confirmation is required' }).min(1),
    code: z
      .string({ required_error: 'Verification code is required' })
      .trim()
      .regex(/^[0-9]{4}$/, 'Verification code must be exactly 4 digits'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

/**
 * 2-Step Sign Up with 4-Digit Verification on dedicated next page (/signup/verify)
 */
export const signupInitiateSchema = z
  .object({
    displayName: z
      .string({ required_error: 'Full name is required' })
      .trim()
      .min(CONTENT_LIMITS.DISPLAY_NAME_MIN_LENGTH, `Name must be at least ${CONTENT_LIMITS.DISPLAY_NAME_MIN_LENGTH} characters`)
      .max(CONTENT_LIMITS.DISPLAY_NAME_MAX_LENGTH, `Name cannot exceed ${CONTENT_LIMITS.DISPLAY_NAME_MAX_LENGTH} characters`),
    email: ruetEmailSchema,
    department: z.string().trim().max(60).optional().or(z.literal('')),
    series: seriesSchema.or(z.literal('')),
    section: z.string().trim().max(10).optional().or(z.literal('')),
    password: passwordSchema,
    confirmPassword: z.string({ required_error: 'Password confirmation is required' }).min(1),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const signupVerifySchema = z.object({
  email: ruetEmailSchema,
  code: z
    .string({ required_error: 'Verification code is required' })
    .trim()
    .regex(/^[0-9]{4}$/, 'Verification code must be exactly 4 digits'),
});

export const signupResendSchema = z.object({
  email: ruetEmailSchema,
});

export const registerGoogleStudentSchema = z
  .object({
    displayName: z
      .string({ required_error: 'Full name is required' })
      .trim()
      .min(CONTENT_LIMITS.DISPLAY_NAME_MIN_LENGTH, `Name must be at least ${CONTENT_LIMITS.DISPLAY_NAME_MIN_LENGTH} characters`)
      .max(CONTENT_LIMITS.DISPLAY_NAME_MAX_LENGTH, `Name cannot exceed ${CONTENT_LIMITS.DISPLAY_NAME_MAX_LENGTH} characters`),
    department: z
      .string({ required_error: 'Department is required' })
      .trim()
      .min(1, 'Department is required')
      .max(60),
    series: z
      .string({ required_error: 'Series is required' })
      .trim()
      .min(1, 'Series is required')
      .max(10),
    section: z
      .string({ required_error: 'Section is required' })
      .trim()
      .min(1, 'Section is required')
      .max(10),
    password: passwordSchema,
    confirmPassword: z.string({ required_error: 'Password confirmation is required' }).min(1),
    googleToken: z.string({ required_error: 'Google registration token is required' }).min(1),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const deleteAccountSchema = z.object({
  confirmationText: z.literal('DELETE MY ACCOUNT', {
    errorMap: () => ({ message: 'Please type "DELETE MY ACCOUNT" to confirm.' }),
  }),
  password: z.string().optional(),
  otpCode: z.string().optional(),
});

export type RequestOtpInput = z.infer<typeof requestOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreatePostInput = z.infer<typeof createPostSchema>;
export type UpdatePostInput = z.infer<typeof updatePostSchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;
export type ToggleReactionInput = z.infer<typeof toggleReactionSchema>;
export type CreateReportInput = z.infer<typeof createReportSchema>;
export type ResolveReportInput = z.infer<typeof resolveReportSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type LoginWithPasswordInput = z.infer<typeof loginWithPasswordSchema>;
export type SetPasswordInput = z.infer<typeof setPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetSchema>;
export type VerifyPasswordResetCodeInput = z.infer<typeof verifyPasswordResetCodeSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type RegisterStudentInput = z.infer<typeof registerStudentSchema>;
export type SignupInitiateInput = z.infer<typeof signupInitiateSchema>;
export type SignupVerifyInput = z.infer<typeof signupVerifySchema>;
export type SignupResendInput = z.infer<typeof signupResendSchema>;
export type RegisterGoogleStudentInput = z.infer<typeof registerGoogleStudentSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
