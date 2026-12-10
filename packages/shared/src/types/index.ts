import type {
  UserRole,
  ModerationStatus,
  ReportReason,
  ReportStatus,
  SentimentOutcome,
  SentimentStatus,
} from '../constants';

/**
 * Public User profile
 */
export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  profilePictureUrl?: string;
  department?: string;
  section?: string;
  series?: string;
  bio?: string;
  role: UserRole;
  isProfileComplete: boolean;
  hasPassword?: boolean;
  passwordSetupRequired?: boolean;
  authProvider?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Safe author presentation in feeds & comments
 */
export interface AuthorSummary {
  id: string;
  displayName: string;
  profilePictureUrl?: string;
  department?: string;
  series?: string;
  role: UserRole;
  isAnonymous?: boolean;
}

/**
 * Image attachment reference
 */
export interface ImageAttachment {
  url: string;
  pathname: string;
  contentType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
}

/**
 * Sentiment analysis report
 */
export interface SentimentAnalysisReport {
  status: SentimentStatus;
  sentiment?: SentimentOutcome;
  confidence?: number;
  explanation?: string;
  emotions?: string[];
  modelUsed?: string;
  generatedAt?: string;
  error?: string;
  jobId?: string;
}

/**
 * Post structure
 */
export interface PostItem {
  id: string;
  author: AuthorSummary;
  category: string;
  content: string;
  images: ImageAttachment[];
  isAnonymous: boolean;
  reactionsCount: {
    like: number;
    insightful: number;
    support: number;
  };
  userReactions?: string[]; // current user's reaction types
  commentsCount: number;
  moderationStatus: ModerationStatus;
  sentimentReport?: SentimentAnalysisReport;
  isEdited: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Comment structure (supporting 1-level deep replies and likes)
 */
export interface CommentItem {
  id: string;
  postId: string;
  author: AuthorSummary;
  content: string;
  isAnonymous: boolean;
  moderationStatus: ModerationStatus;
  isEdited: boolean;
  parentCommentId?: string | null;
  likesCount: number;
  hasLiked?: boolean;
  repliesCount?: number;
  replies?: CommentItem[];
  createdAt: string;
  updatedAt: string;
}

export interface CommentLikeResult {
  active: boolean;
  hasLiked: boolean;
  likesCount: number;
}

/**
 * Reaction types
 */
export type ReactionType = 'like' | 'insightful' | 'support';

/**
 * 1-to-1 Conversation
 */
export interface ConversationItem {
  id: string;
  participants: AuthorSummary[];
  lastMessage?: {
    id: string;
    senderId: string;
    content: string;
    createdAt: string;
  };
  unreadCount: number;
  isMuted?: boolean;
  updatedAt: string;
  createdAt: string;
}

/**
 * Chat Message
 */
export interface ChatMessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  sender?: AuthorSummary;
  content: string;
  readBy?: string[];
  readAt?: string;
  status?: 'sent' | 'seen';
  createdAt: string;
}

/**
 * In-App Notification Types
 */
export type NotificationType =
  | 'post_like'
  | 'post_comment'
  | 'comment_reply'
  | 'message_received'
  | 'comment_like';

export interface NotificationItem {
  id: string;
  recipientId: string;
  actor: AuthorSummary;
  type: NotificationType;
  entityId: string;
  entityType: 'post' | 'comment' | 'conversation';
  content: string;
  isAnonymous?: boolean;
  isRead: boolean;
  postId?: string;
  commentId?: string;
  replyId?: string;
  parentCommentId?: string;
  createdAt: string;
}

/**
 * Content Report (Admin & Moderation)
 */
export interface ContentReportItem {
  id: string;
  reporterId: string;
  reporter?: {
    id: string;
    email: string;
    displayName: string;
  };
  targetType: 'post' | 'comment';
  targetId: string;
  reason: ReportReason;
  description?: string;
  status: ReportStatus;
  resolutionNotes?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Standard API Response envelope
 */
export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    nextCursor?: string | null;
  };
}
