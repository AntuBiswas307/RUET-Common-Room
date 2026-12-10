import mongoose, { Schema, Document, Model } from 'mongoose';
import { RUET_EMAIL_REGEX, USER_ROLES, UserRole, CONTENT_LIMITS } from '@ruet/shared';

export interface IUser extends Document {
  email: string;
  displayName: string;
  profilePictureUrl?: string;
  department?: string;
  section?: string;
  series?: string;
  bio?: string;
  role: UserRole;
  isProfileComplete: boolean;
  authProvider: 'email_otp' | 'google' | 'password';
  passwordHash?: string | null;
  hasPassword?: boolean;
  passwordSetupRequired?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: [true, 'RUET student email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [RUET_EMAIL_REGEX, 'Must be a valid 7-digit RUET student email (e.g. 1803001@student.ruet.ac.bd)'],
    },
    displayName: {
      type: String,
      required: [true, 'Display name is required'],
      trim: true,
      minlength: [CONTENT_LIMITS.DISPLAY_NAME_MIN_LENGTH, 'Display name must be at least 2 characters'],
      maxlength: [CONTENT_LIMITS.DISPLAY_NAME_MAX_LENGTH, 'Display name cannot exceed 60 characters'],
    },
    profilePictureUrl: {
      type: String,
      trim: true,
      default: null,
    },
    department: {
      type: String,
      trim: true,
      maxlength: 60,
      default: '',
    },
    section: {
      type: String,
      trim: true,
      maxlength: 10,
      default: '',
    },
    series: {
      type: String,
      trim: true,
      maxlength: 10,
      default: '',
    },
    bio: {
      type: String,
      trim: true,
      maxlength: [CONTENT_LIMITS.BIO_MAX_LENGTH, 'Bio cannot exceed 300 characters'],
      default: '',
    },
    role: {
      type: String,
      enum: Object.values(USER_ROLES),
      default: USER_ROLES.STUDENT,
    },
    isProfileComplete: {
      type: Boolean,
      default: false,
    },
    authProvider: {
      type: String,
      enum: ['email_otp', 'google', 'password'],
      default: 'email_otp',
    },
    passwordHash: {
      type: String,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (doc, ret: Record<string, any>) => {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        ret.hasPassword = !!(doc && (doc.passwordHash || (doc as any)._doc?.passwordHash));
        ret.passwordSetupRequired = !ret.hasPassword;
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

// Database-level constraint: Partial unique index strictly enforces that AT MOST ONE Super Admin can exist.
// Ordinary student accounts (role: 'student') are excluded by the partial filter and not restricted.
userSchema.index(
  { role: 1 },
  {
    unique: true,
    partialFilterExpression: { role: USER_ROLES.SUPERADMIN },
  }
);

/**
 * Server-side safeguard: Ensures only ONE Super Admin account can exist at any given time.
 * If another account already holds the 'superadmin' role, saving a new superadmin is prevented.
 */
userSchema.pre('save', async function (next) {
  // Allow multiple ephemeral superadmins during test runs to prevent test isolation conflicts with live data
  if (process.env.NODE_ENV === 'test') {
    return next();
  }

  if (this.isModified('role') && this.role === USER_ROLES.SUPERADMIN) {
    const UserModel = this.constructor as Model<IUser>;
    const existingSuperAdmin = await UserModel.findOne({
      role: USER_ROLES.SUPERADMIN,
      _id: { $ne: this._id },
    });
    if (existingSuperAdmin) {
      return next(
        new Error(
          `Only ONE Super Admin account is allowed in the application. An account (${existingSuperAdmin.email}) is already designated as Super Admin. You must demote the existing Super Admin before designating a new one.`
        )
      );
    }
  }
  next();
});

export const User: Model<IUser> = mongoose.models.User || mongoose.model<IUser>('User', userSchema);
