import { Response, NextFunction } from 'express';
import { User } from '../models/User';
import { Media } from '../models/Media';
import { Post } from '../models/Post';
import { deleteImageFromBlob } from '../services/blob';
import { AuthRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { UpdateProfileInput } from '@ruet/shared';

/**
 * Extracts the canonical blob pathname (e.g. ruet-common-room/avatars/...) from a media proxy URL,
 * raw URL, or relative path.
 */
export function extractMediaBlobPathname(urlOrPath: string): string | null {
  if (!urlOrPath || typeof urlOrPath !== 'string') return null;

  try {
    const urlObj = new URL(urlOrPath, 'http://localhost');
    const pathnameParam = urlObj.searchParams.get('pathname');
    if (pathnameParam) return decodeURIComponent(pathnameParam);
  } catch {}

  const match = urlOrPath.match(/(ruet-common-room\/[a-zA-Z0-9_\-\/.]+\.[a-zA-Z0-9]+)/);
  if (match) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }

  if (urlOrPath.startsWith('ruet-common-room/')) {
    return urlOrPath;
  }

  return null;
}

/**
 * Get current student's full profile
 */
export async function getMyProfile(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const userRecord = await User.findById(req.user._id).select('+passwordHash');
    const hasPassword = !!userRecord?.passwordHash;

    res.status(200).json({
      success: true,
      data: {
        user: {
          id: req.user._id.toString(),
          email: req.user.email,
          displayName: req.user.displayName,
          profilePictureUrl: req.user.profilePictureUrl,
          department: req.user.department,
          section: req.user.section,
          series: req.user.series,
          bio: req.user.bio,
          role: req.user.role,
          isProfileComplete: req.user.isProfileComplete,
          authProvider: req.user.authProvider,
          hasPassword,
          passwordSetupRequired: !hasPassword,
          createdAt: req.user.createdAt,
          updatedAt: req.user.updatedAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Update current student's permitted profile fields.
 * The university email and user role are strictly immutable.
 */
export async function updateMyProfile(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const input = req.body as UpdateProfileInput;

    const user = await User.findById(req.user._id);
    if (!user) {
      throw new AppError('User profile not found.', 404, 'USER_NOT_FOUND');
    }

    // Update permitted fields
    if (input.displayName !== undefined) {
      user.displayName = input.displayName.trim();
    }
    if (input.department !== undefined) {
      user.department = input.department.trim();
    }
    if (input.section !== undefined) {
      user.section = input.section.trim();
    }
    if (input.series !== undefined) {
      const cleanSeries = input.series.trim();
      if (cleanSeries && !/^[0-9]{4}$/.test(cleanSeries)) {
        throw new AppError(
          'Series must contain exactly four digits (e.g. 2024, 2201).',
          400,
          'INVALID_SERIES'
        );
      }
      user.series = cleanSeries;
    }
    if (input.bio !== undefined) {
      user.bio = input.bio.trim();
    }
    if (input.profilePictureUrl !== undefined) {
      const incomingAvatarUrl = input.profilePictureUrl.trim();
      const incomingPathname = incomingAvatarUrl ? extractMediaBlobPathname(incomingAvatarUrl) : null;

      // 1. Media ownership verification: ensure student owns the media record
      if (incomingPathname) {
        const mediaRecord = await Media.findOne({ pathname: incomingPathname });
        if (mediaRecord) {
          if (!mediaRecord.uploaderId.equals(req.user._id)) {
            throw new AppError('Forbidden. You do not have permission to use this media file.', 403, 'FORBIDDEN');
          }
          // Ensure access scope is public_student and folder is avatars
          if (mediaRecord.accessScope !== 'public_student' || mediaRecord.folder !== 'avatars') {
            mediaRecord.accessScope = 'public_student';
            mediaRecord.folder = 'avatars';
            await mediaRecord.save();
          }
        }
      }

      // 2. Safe old avatar cleanup: do not delete media if still referenced elsewhere
      const oldAvatarUrl = user.profilePictureUrl;
      const oldPathname = oldAvatarUrl ? extractMediaBlobPathname(oldAvatarUrl) : null;

      if (oldPathname && oldPathname !== incomingPathname) {
        const otherPostRef = await Post.findOne({ 'images.pathname': oldPathname });
        const otherUserRef = await User.findOne({
          _id: { $ne: user._id },
          profilePictureUrl: { $regex: oldPathname },
        });

        if (!otherPostRef && !otherUserRef) {
          deleteImageFromBlob(oldPathname).catch(() => {});
          await Media.deleteOne({ pathname: oldPathname });
        }
      }

      user.profilePictureUrl = incomingAvatarUrl || undefined;
    }

    // Determine profile completion state: display name must not be the default placeholder
    const isPlaceholder = /^Student\s+[0-9]{7}$/i.test(user.displayName);
    user.isProfileComplete = !isPlaceholder && user.displayName.length >= 2;

    await user.save();

    const hasPassword = !!(await User.findById(user._id).select('+passwordHash'))?.passwordHash;

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      data: {
        user: {
          id: user._id.toString(),
          email: user.email,
          displayName: user.displayName,
          profilePictureUrl: user.profilePictureUrl,
          department: user.department,
          section: user.section,
          series: user.series,
          bio: user.bio,
          role: user.role,
          isProfileComplete: user.isProfileComplete,
          hasPassword,
          passwordSetupRequired: !hasPassword,
          updatedAt: user.updatedAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * View another student's permitted public profile
 */
export async function getPublicProfile(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;

    const user = await User.findById(id).select(
      '_id displayName profilePictureUrl department section series bio role isProfileComplete createdAt'
    );

    if (!user) {
      throw new AppError('Student profile not found.', 404, 'PROFILE_NOT_FOUND');
    }

    res.status(200).json({
      success: true,
      data: {
        profile: {
          id: user._id.toString(),
          displayName: user.displayName,
          profilePictureUrl: user.profilePictureUrl,
          department: user.department,
          section: user.section,
          series: user.series,
          bio: user.bio,
          role: user.role,
          createdAt: user.createdAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}
