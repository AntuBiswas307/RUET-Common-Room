import mongoose, { Schema, Document, Model, Types } from 'mongoose';

export type MediaFolder = 'posts' | 'avatars' | 'chat';
export type MediaAccessScope = 'public_student' | 'owner_only' | 'conversation';

export interface IMedia extends Document {
  uploaderId: Types.ObjectId;
  pathname: string;
  rawUrl: string;
  contentType: string;
  sizeBytes: number;
  folder: MediaFolder;
  accessScope: MediaAccessScope;
  associatedPostId?: Types.ObjectId;
  associatedConversationId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const mediaSchema = new Schema<IMedia>(
  {
    uploaderId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    pathname: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    rawUrl: {
      type: String,
      required: true,
      trim: true,
    },
    contentType: {
      type: String,
      required: true,
      trim: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
    },
    folder: {
      type: String,
      enum: ['posts', 'avatars', 'chat'],
      required: true,
      index: true,
    },
    accessScope: {
      type: String,
      enum: ['public_student', 'owner_only', 'conversation'],
      default: 'owner_only',
      required: true,
      index: true,
    },
    associatedPostId: {
      type: Schema.Types.ObjectId,
      ref: 'Post',
      index: true,
    },
    associatedConversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const Media: Model<IMedia> = mongoose.models.Media || mongoose.model<IMedia>('Media', mediaSchema);
