import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import { REPORT_REASONS, REPORT_STATUS, ReportReason, ReportStatus } from '@ruet/shared';

export interface IContentReport extends Document {
  reporter: Types.ObjectId;
  targetType: 'post' | 'comment';
  targetId: Types.ObjectId;
  reason: ReportReason;
  description?: string;
  status: ReportStatus;
  actionTaken?: 'none' | 'deleted' | 'dismissed' | 'reviewed' | string;
  resolutionNotes?: string;
  resolvedBy?: Types.ObjectId;
  resolvedAt?: Date;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const contentReportSchema = new Schema<IContentReport>(
  {
    reporter: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    targetType: {
      type: String,
      enum: ['post', 'comment'],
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
      enum: REPORT_REASONS,
      required: true,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    status: {
      type: String,
      enum: Object.values(REPORT_STATUS),
      default: REPORT_STATUS.PENDING,
      index: true,
    },
    actionTaken: {
      type: String,
      trim: true,
      default: 'none',
    },
    resolutionNotes: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    resolvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    resolvedAt: {
      type: Date,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewedAt: {
      type: Date,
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

// Prevent abuse: One student cannot submit duplicate pending reports for the same target
contentReportSchema.index(
  { reporter: 1, targetType: 1, targetId: 1 },
  { unique: true, partialFilterExpression: { status: REPORT_STATUS.PENDING } }
);
contentReportSchema.index({ status: 1, createdAt: -1 });

export const ContentReport: Model<IContentReport> =
  mongoose.models.ContentReport ||
  mongoose.model<IContentReport>('ContentReport', contentReportSchema);
