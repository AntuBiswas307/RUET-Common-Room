import mongoose, { Document, Schema, Types } from 'mongoose';

export interface INotification extends Document {
  recipient: Types.ObjectId;
  actor: Types.ObjectId;
  type: 'post_like' | 'post_comment' | 'comment_reply' | 'message_received' | 'comment_like';
  entityId: Types.ObjectId | string;
  entityType: 'post' | 'comment' | 'conversation';
  content: string;
  isAnonymous?: boolean;
  isRead: boolean;
  postId?: Types.ObjectId | string;
  commentId?: Types.ObjectId | string;
  replyId?: Types.ObjectId | string;
  parentCommentId?: Types.ObjectId | string;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipient: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    actor: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      required: true,
      enum: ['post_like', 'post_comment', 'comment_reply', 'message_received', 'comment_like'],
    },
    entityId: {
      type: Schema.Types.Mixed,
      required: true,
    },
    entityType: {
      type: String,
      required: true,
      enum: ['post', 'comment', 'conversation'],
    },
    content: {
      type: String,
      default: '',
      maxlength: 300,
    },
    isAnonymous: {
      type: Boolean,
      default: false,
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    postId: {
      type: Schema.Types.Mixed,
      default: null,
      index: true,
    },
    commentId: {
      type: Schema.Types.Mixed,
      default: null,
      index: true,
    },
    replyId: {
      type: Schema.Types.Mixed,
      default: null,
      index: true,
    },
    parentCommentId: {
      type: Schema.Types.Mixed,
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Compound indexes for fast querying of recipient's inbox and de-duplication
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, actor: 1, type: 1, entityId: 1 });
notificationSchema.index({ recipient: 1, type: 1, entityId: 1 });
notificationSchema.index({ recipient: 1, actor: 1, type: 1 });

export const Notification = mongoose.model<INotification>('Notification', notificationSchema);

