import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import { MODERATION_STATUS, ModerationStatus, CONTENT_LIMITS } from '@ruet/shared';

export interface IComment extends Document {
  postId: Types.ObjectId;
  author: Types.ObjectId;
  content: string;
  isAnonymous: boolean;
  moderationStatus: ModerationStatus;
  isEdited: boolean;
  parentCommentId?: Types.ObjectId | null;
  likesCount: number;
  repliesCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const commentSchema = new Schema<IComment>(
  {
    postId: {
      type: Schema.Types.ObjectId,
      ref: 'Post',
      required: true,
      index: true,
    },
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    content: {
      type: String,
      required: [true, 'Comment content is required'],
      trim: true,
      minlength: [CONTENT_LIMITS.COMMENT_MIN_LENGTH, 'Comment cannot be empty'],
      maxlength: [CONTENT_LIMITS.COMMENT_MAX_LENGTH, 'Comment cannot exceed 1000 characters'],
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
    isEdited: {
      type: Boolean,
      default: false,
    },
    parentCommentId: {
      type: Schema.Types.ObjectId,
      ref: 'Comment',
      default: null,
      index: true,
    },
    likesCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    repliesCount: {
      type: Number,
      default: 0,
      min: 0,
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

commentSchema.index({ postId: 1, createdAt: 1 });
commentSchema.index({ postId: 1, parentCommentId: 1, createdAt: 1 });

export const Comment: Model<IComment> =
  mongoose.models.Comment || mongoose.model<IComment>('Comment', commentSchema);
