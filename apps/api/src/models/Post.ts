import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import {
  POST_CATEGORIES,
  MODERATION_STATUS,
  ModerationStatus,
  SENTIMENT_STATUS,
  SentimentStatus,
  SentimentOutcome,
  CONTENT_LIMITS,
  IMAGE_UPLOAD_LIMITS,
} from '@ruet/shared';

const categorySlugs = POST_CATEGORIES.map((c) => c.slug);

export interface IPostImage {
  url: string;
  pathname: string;
  contentType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
}

export interface IPostSentiment {
  status: SentimentStatus;
  sentiment?: SentimentOutcome;
  confidence?: number;
  explanation?: string;
  emotions?: string[];
  modelUsed?: string;
  generatedAt?: Date;
  error?: string;
  jobId?: string;
}

export interface IPost extends Document {
  author: Types.ObjectId;
  category: string;
  content: string;
  images: IPostImage[];
  isAnonymous: boolean;
  moderationStatus: ModerationStatus;
  sentimentReport: IPostSentiment;
  reactionsCount: {
    like: number;
    insightful: number;
    support: number;
  };
  commentsCount: number;
  isEdited: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const postImageSchema = new Schema<IPostImage>(
  {
    url: { type: String, required: true },
    pathname: { type: String, required: true },
    contentType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    width: { type: Number },
    height: { type: Number },
  },
  { _id: false }
);

const postSentimentSchema = new Schema<IPostSentiment>(
  {
    status: {
      type: String,
      enum: Object.values(SENTIMENT_STATUS),
      default: SENTIMENT_STATUS.PENDING,
    },
    sentiment: {
      type: String,
      enum: ['positive', 'neutral', 'negative', 'mixed'],
    },
    confidence: { type: Number, min: 0, max: 1 },
    explanation: { type: String },
    emotions: [{ type: String }],
    modelUsed: { type: String },
    generatedAt: { type: Date },
    error: { type: String },
    jobId: { type: String },
  },
  { _id: false }
);

const postSchema = new Schema<IPost>(
  {
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    category: {
      type: String,
      required: true,
      enum: categorySlugs,
      index: true,
    },
    content: {
      type: String,
      default: '',
      trim: true,
      maxlength: [CONTENT_LIMITS.POST_MAX_LENGTH, 'Post content cannot exceed 5000 characters'],
    },
    images: {
      type: [postImageSchema],
      default: [],
      validate: [
        (val: IPostImage[]) => val.length <= IMAGE_UPLOAD_LIMITS.MAX_POST_IMAGES,
        `Exceeds maximum of ${IMAGE_UPLOAD_LIMITS.MAX_POST_IMAGES} images per post`,
      ],
    },
    isAnonymous: {
      type: Boolean,
      default: false,
    },
    moderationStatus: {
      type: String,
      enum: Object.values(MODERATION_STATUS),
      default: MODERATION_STATUS.APPROVED,
      index: true,
    },
    sentimentReport: {
      type: postSentimentSchema,
      default: () => ({ status: SENTIMENT_STATUS.PENDING }),
    },
    reactionsCount: {
      like: { type: Number, default: 0, min: 0 },
      insightful: { type: Number, default: 0, min: 0 },
      support: { type: Number, default: 0, min: 0 },
    },
    commentsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isEdited: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Validate that post has either sufficient text (>= 10 chars) or at least one image attachment
postSchema.pre('validate', function (next) {
  const trimmed = this.content ? this.content.trim() : '';
  const hasImages = Array.isArray(this.images) && this.images.length > 0;
  if (!hasImages && trimmed.length < CONTENT_LIMITS.POST_MIN_LENGTH) {
    this.invalidate('content', `Post text must contain at least ${CONTENT_LIMITS.POST_MIN_LENGTH} characters.`);
  }
  next();
});

// Indexes for feeds, category filtering, and pagination
postSchema.index({ category: 1, createdAt: -1 });
postSchema.index({ createdAt: -1 });
postSchema.index({ author: 1, createdAt: -1 });
postSchema.index({ moderationStatus: 1, createdAt: -1 });

export const Post: Model<IPost> = mongoose.models.Post || mongoose.model<IPost>('Post', postSchema);
