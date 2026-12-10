import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import { ReactionType } from '@ruet/shared';

export interface IReaction extends Document {
  userId: Types.ObjectId;
  postId: Types.ObjectId;
  type: ReactionType;
  createdAt: Date;
  updatedAt: Date;
}

const reactionSchema = new Schema<IReaction>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    postId: {
      type: Schema.Types.ObjectId,
      ref: 'Post',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['like', 'insightful', 'support'],
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate reactions of the same type by the same student on a post
reactionSchema.index({ userId: 1, postId: 1, type: 1 }, { unique: true });
reactionSchema.index({ postId: 1, type: 1 });

export const Reaction: Model<IReaction> =
  mongoose.models.Reaction || mongoose.model<IReaction>('Reaction', reactionSchema);
