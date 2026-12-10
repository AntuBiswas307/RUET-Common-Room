import mongoose, { Schema, Document, Model, Types } from 'mongoose';

export interface ICommentReaction extends Document {
  userId: Types.ObjectId;
  commentId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const commentReactionSchema = new Schema<ICommentReaction>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    commentId: {
      type: Schema.Types.ObjectId,
      ref: 'Comment',
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

// Enforce unique index for the combination of user ID and comment ID to prevent duplicate likes
commentReactionSchema.index({ userId: 1, commentId: 1 }, { unique: true });

export const CommentReaction: Model<ICommentReaction> =
  mongoose.models.CommentReaction ||
  mongoose.model<ICommentReaction>('CommentReaction', commentReactionSchema);
