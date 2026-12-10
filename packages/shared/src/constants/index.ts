/**
 * University email regular expression.
 * Strictly requires 7-digit roll number followed by @student.ruet.ac.bd.
 * Example: 1803001@student.ruet.ac.bd
 */
export const RUET_EMAIL_REGEX = /^[0-9]{7}@student\.ruet\.ac\.bd$/;

/**
 * Normalizes email address to lower case and trims surrounding whitespace.
 */
export function normalizeRuetEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Validates whether an email strictly complies with the RUET student email standard.
 */
export function isValidRuetEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  return RUET_EMAIL_REGEX.test(normalizeRuetEmail(email));
}

/**
 * Platform user roles.
 * Exactly one superadmin exists in the system and is manually designated.
 */
export const USER_ROLES = {
  STUDENT: 'student',
  SUPERADMIN: 'superadmin',
} as const;

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES];

/**
 * Post & Community Categories
 */
export interface CategoryDefinition {
  slug: string;
  name: string;
  description: string;
  requiresSensitivityWarning?: boolean;
  isAnonymousAllowed?: boolean;
}

export const POST_CATEGORIES: CategoryDefinition[] = [
  {
    slug: 'general-discussion',
    name: 'General Discussion',
    description: 'General student discussions, daily campus life, and open chats.',
  },
  {
    slug: 'lost-and-found',
    name: 'Lost & Found',
    description: 'Report lost campus items or list found belongings.',
  },
  {
    slug: 'complaints-suggestions',
    name: 'Complaints & Suggestions',
    description: 'Constructive feedback, infrastructure issues, and hall suggestions.',
    requiresSensitivityWarning: true,
  },
  {
    slug: 'teacher-reviews',
    name: 'Teacher Reviews',
    description: 'Constructive academic course & teaching evaluations with community guidelines.',
    requiresSensitivityWarning: true,
  },
  {
    slug: 'academic-help',
    name: 'Academic Help',
    description: 'Ask questions about courses, labs, exams, and syllabus.',
  },
  {
    slug: 'course-materials',
    name: 'Course Materials & Resources',
    description: 'Lecture slides, notes, question banks, and learning references.',
  },
  {
    slug: 'events-announcements',
    name: 'Events & Announcements',
    description: 'Campus festivals, club contests, university notices, and talks.',
  },
  {
    slug: 'buy-sell-exchange',
    name: 'Buy, Sell & Exchange',
    description: 'Textbooks, lab instruments, bicycles, and student essentials.',
  },
  {
    slug: 'housing-roommates',
    name: 'Housing & Roommates',
    description: 'Mess seats, flats, sublets, and roommate finder around Kazla/Talaimari.',
  },
  {
    slug: 'clubs-activities',
    name: 'Clubs & Campus Activities',
    description: 'IEEE, Rover, Cultural, Sports, Coding, and Robotics club updates.',
  },
  {
    slug: 'career-internships',
    name: 'Career & Internship Opportunities',
    description: 'Job postings, internship circulars, mock interviews, and alumni advice.',
  },
  {
    slug: 'anonymous-confessions',
    name: 'Anonymous Confessions',
    description: 'Anonymous student thoughts with strict community moderation against harassment.',
    isAnonymousAllowed: true,
    requiresSensitivityWarning: true,
  },
];

export const CATEGORY_SLUGS = POST_CATEGORIES.map((c) => c.slug) as [string, ...string[]];

/**
 * OTP Configuration Constants
 */
export const OTP_CONFIG = {
  DIGITS: 4,
  EXPIRATION_SECONDS: 300, // 5 minutes
  RESEND_COOLDOWN_SECONDS: 60, // 1 minute
  MAX_ATTEMPTS: 5,
};

/**
 * Image Upload Constraints
 */
export const IMAGE_UPLOAD_LIMITS = {
  MAX_FILE_SIZE_BYTES: 4 * 1024 * 1024, // 4MB per image
  MAX_POST_IMAGES: 4,
  MAX_AVATAR_SIZE_BYTES: 2 * 1024 * 1024, // 2MB
  SUPPORTED_MIME_TYPES: ['image/jpeg', 'image/png', 'image/webp'],
};

/**
 * Content limits
 */
export const CONTENT_LIMITS = {
  POST_MAX_LENGTH: 5000,
  POST_MIN_LENGTH: 10, // Initial minimum 10 meaningful text characters
  COMMENT_MAX_LENGTH: 1000,
  COMMENT_MIN_LENGTH: 1,
  MESSAGE_MAX_LENGTH: 2000,
  MESSAGE_MIN_LENGTH: 1,
  BIO_MAX_LENGTH: 300,
  DISPLAY_NAME_MAX_LENGTH: 60,
  DISPLAY_NAME_MIN_LENGTH: 2,
};

/**
 * Moderation statuses
 */
export const MODERATION_STATUS = {
  APPROVED: 'approved',
  FLAGGED: 'flagged',
  REMOVED: 'removed',
} as const;

export type ModerationStatus = (typeof MODERATION_STATUS)[keyof typeof MODERATION_STATUS];

/**
 * Content report reasons
 */
export const REPORT_REASONS = [
  'harassment_bullying',
  'hate_speech',
  'inappropriate_content',
  'spam_commercial',
  'personal_information_disclosure',
  'misinformation',
  'other',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUS = {
  PENDING: 'pending',
  REVIEWED: 'reviewed',
  DISMISSED: 'dismissed',
  ACTION_TAKEN: 'action_taken',
  RESOLVED: 'resolved',
} as const;

export type ReportStatus = (typeof REPORT_STATUS)[keyof typeof REPORT_STATUS];

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  harassment_bullying: 'Harassment or bullying',
  hate_speech: 'Hate or abusive content',
  inappropriate_content: 'Inappropriate or explicit content',
  spam_commercial: 'Spam or unwanted promotion',
  personal_information_disclosure: 'Personal information disclosure',
  misinformation: 'Misinformation',
  other: 'Other',
};

/**
 * Sentiment analysis outcomes
 */
export const SENTIMENT_OUTCOMES = {
  POSITIVE: 'positive',
  NEUTRAL: 'neutral',
  NEGATIVE: 'negative',
  MIXED: 'mixed',
} as const;

export type SentimentOutcome = (typeof SENTIMENT_OUTCOMES)[keyof typeof SENTIMENT_OUTCOMES];

export const SENTIMENT_STATUS = {
  PENDING: 'pending',
  COMPLETED: 'completed',
  FAILED: 'failed',
  NOT_APPLICABLE: 'not_applicable',
} as const;

export type SentimentStatus = (typeof SENTIMENT_STATUS)[keyof typeof SENTIMENT_STATUS];

/**
 * Password Policy Constants
 * Every newly created or changed password must meet all of these requirements:
 * - At least 6 characters.
 * - At least one uppercase English letter.
 * - At least one lowercase English letter.
 * - At least one number.
 * - At least one symbol.
 */
export const PASSWORD_RULES = {
  MIN_LENGTH: 6,
  EXAMPLE_VALID: 'Aa123@',
} as const;

/**
 * Standard RUET Departments & Academic Series
 */
export const RUET_DEPARTMENTS = [
  'CSE',
  'EEE',
  'ME',
  'CE',
  'ECE',
  'ETE',
  'IPE',
  'GCE',
  'MTE',
  'MSE',
  'ChE',
  'URP',
  'Arch',
  'CFPE',
] as const;

export const RUET_SERIES = ['19', '20', '21', '22', '23', '24', '25', '26'] as const;
export const RUET_SECTIONS = ['A', 'B', 'C'] as const;

