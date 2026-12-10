import mongoose, { Schema, Document, Model } from 'mongoose';
import { OTP_CONFIG } from '@ruet/shared';

export interface IEmailOtp extends Document {
  email: string;
  hashedOtp: string;
  expiresAt: Date;
  attempts: number;
  isUsed: boolean;
  purpose: string;
  createdAt: Date;
  updatedAt: Date;
}

const emailOtpSchema = new Schema<IEmailOtp>(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    hashedOtp: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      max: OTP_CONFIG.MAX_ATTEMPTS,
    },
    isUsed: {
      type: Boolean,
      default: false,
      index: true,
    },
    purpose: {
      type: String,
      default: 'login_registration',
    },
  },
  {
    timestamps: true,
  }
);

// TTL index to automatically prune expired OTP records after 1 hour
emailOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });
emailOtpSchema.index({ email: 1, isUsed: 1, expiresAt: -1 });

export const EmailOtp: Model<IEmailOtp> =
  mongoose.models.EmailOtp || mongoose.model<IEmailOtp>('EmailOtp', emailOtpSchema);
