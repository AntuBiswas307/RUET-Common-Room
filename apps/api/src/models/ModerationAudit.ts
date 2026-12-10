import mongoose, { Schema, Document, Model, Types } from 'mongoose';

export interface IModerationAudit extends Document {
  admin: Types.ObjectId;
  action: string;
  targetType: 'post' | 'comment' | 'report' | 'user';
  targetId: Types.ObjectId;
  reason?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const moderationAuditSchema = new Schema<IModerationAudit>(
  {
    admin: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    targetType: {
      type: String,
      enum: ['post', 'comment', 'report', 'user'],
      required: true,
      index: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    reason: {
      type: String,
      trim: true,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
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

moderationAuditSchema.index({ createdAt: -1 });

export const ModerationAudit: Model<IModerationAudit> =
  mongoose.models.ModerationAudit ||
  mongoose.model<IModerationAudit>('ModerationAudit', moderationAuditSchema);
