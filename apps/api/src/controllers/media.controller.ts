import { Response, NextFunction } from 'express';
import multer from 'multer';
import { AuthRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { uploadImageToBlob, getPrivateBlobData } from '../services/blob';
import { Media, MediaAccessScope } from '../models/Media';
import { Post } from '../models/Post';
import { Conversation } from '../models/Conversation';
import { IMAGE_UPLOAD_LIMITS } from '@ruet/shared';

// Multer memory storage configuration with 5MB limit and MIME validation
const storage = multer.memoryStorage();

export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: IMAGE_UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES, // 5 MB
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (IMAGE_UPLOAD_LIMITS.SUPPORTED_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new AppError('Unsupported image format. Allowed formats: JPEG, PNG, WebP.', 400, 'UNSUPPORTED_MEDIA_TYPE'));
    }
  },
}).single('image');

/**
 * Controller to upload an image from either multipart/form-data or base64 JSON.
 * Authenticated endpoint that persists to private Vercel Blob store and logs ownership in MongoDB.
 */
export async function uploadMedia(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required to upload media.', 401, 'UNAUTHENTICATED');
    }

    let buffer: Buffer | undefined;
    let contentType: string | undefined;
    let originalFilename: string | undefined;
    const folder = req.body?.folder === 'avatars' ? 'avatars' : req.body?.folder === 'chat' ? 'chat' : 'posts';

    // 1. Check if uploaded via multipart/form-data
    if (req.file) {
      buffer = req.file.buffer;
      contentType = req.file.mimetype;
      originalFilename = req.file.originalname;
    }
    // 2. Check if sent as base64 JSON payload
    else if (req.body?.base64Data && req.body?.contentType) {
      const cleanBase64 = req.body.base64Data.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
      buffer = Buffer.from(cleanBase64, 'base64');
      contentType = req.body.contentType;
      originalFilename = req.body.filename || 'upload.jpg';
    }

    if (!buffer || !contentType) {
      throw new AppError('No image file or data provided. Please attach an image.', 400, 'MISSING_MEDIA_DATA');
    }

    const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const protocol = forwardedProto || req.protocol || 'http';
    const host = req.get('x-forwarded-host')?.split(',')[0]?.trim() || req.get('host');
    const requestOrigin = host ? `${protocol}://${host}` : undefined;

    const result = await uploadImageToBlob({
      buffer,
      contentType,
      originalFilename,
      folder,
      requestOrigin,
    });

    // Create MongoDB Media ownership record
    const initialScope: MediaAccessScope =
      folder === 'avatars' ? 'public_student' : folder === 'chat' ? 'conversation' : 'owner_only';

    await Media.create({
      uploaderId: req.user._id,
      pathname: result.pathname,
      rawUrl: result.rawUrl,
      contentType: result.contentType,
      sizeBytes: result.sizeBytes,
      folder,
      accessScope: initialScope,
    });

    res.status(201).json({
      success: true,
      data: {
        image: result,
        url: result.url,
        pathname: result.pathname,
        contentType: result.contentType,
        sizeBytes: result.sizeBytes,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Controller to stream private blob images with strict object-level authorization.
 * Verifies authenticated student session, looks up media ownership in MongoDB,
 * and sets private cache headers so shared caches cannot bypass access control.
 */
export async function serveMediaFile(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const pathname = (req.query.pathname as string) || '';

    // Security check: only allow safe paths within ruet-common-room/ namespace
    if (!pathname || !pathname.startsWith('ruet-common-room/') || pathname.includes('..')) {
      throw new AppError('Invalid or disallowed media path.', 400, 'INVALID_PATH');
    }

    // 1. Look up media record in MongoDB
    const mediaRecord = await Media.findOne({ pathname });
    let postRecord = null;

    if (!mediaRecord) {
      // Fallback check if media was attached to a post directly
      postRecord = await Post.findOne({ 'images.pathname': pathname });
      if (!postRecord) {
        throw new AppError('Media object not found.', 404, 'NOT_FOUND');
      }
    }

    const isChatMedia = mediaRecord?.folder === 'chat' || mediaRecord?.accessScope === 'conversation';

    // Strictly enforce authentication for private chat attachments
    if (isChatMedia && !req.user) {
      throw new AppError(
        'Authentication required to access private chat attachments.',
        401,
        'UNAUTHENTICATED'
      );
    }

    // 2. Perform object-level authorization
    const isUploader = req.user
      ? mediaRecord
        ? mediaRecord.uploaderId.equals(req.user._id)
        : postRecord?.author.equals(req.user._id)
      : false;

    const isSuperAdmin = req.user?.role === 'superadmin';

    let isAuthorized = false;
    let isSensitive = false;

    // RULE 1: Private Chat Media
    // Being a super-admin does NOT automatically grant access to private chat attachments.
    // Strictly limited to conversation participants (or uploader).
    if (isChatMedia) {
      isSensitive = true;
      if (isUploader) {
        isAuthorized = true;
      } else if (mediaRecord?.associatedConversationId && req.user) {
        const conversation = await Conversation.findById(mediaRecord.associatedConversationId);
        const isParticipant = conversation?.participants.some(
          (p) => p.toString() === req.user!._id.toString()
        );
        if (isParticipant) {
          isAuthorized = true;
        }
      }
      // If neither uploader nor participant, remains unauthorized (even for superadmins)
    }
    // RULE 2: Non-Chat Media
    else if (isUploader || isSuperAdmin) {
      isAuthorized = true;
      if (mediaRecord?.accessScope === 'owner_only') {
        isSensitive = true;
      }
    } else if (mediaRecord?.folder === 'avatars' || mediaRecord?.accessScope === 'public_student') {
      // Profile pictures and public avatars are accessible to all, including guests
      isAuthorized = true;
    } else if (mediaRecord?.folder === 'posts' || postRecord) {
      // For post attachments, verify that the post is published and approved (accessible to guests and students)
      const targetPost =
        postRecord ||
        (mediaRecord?.associatedPostId ? await Post.findById(mediaRecord.associatedPostId) : null);

      if (targetPost && targetPost.moderationStatus === 'approved') {
        isAuthorized = true;
      } else {
        // Draft / unassociated post image or removed post: forbidden for non-authors
        isAuthorized = false;
      }
    }

    if (!isAuthorized) {
      const message = isChatMedia
        ? 'Forbidden. Private chat attachments are restricted to conversation participants.'
        : req.user
        ? 'Forbidden. You do not have permission to view this media.'
        : 'Authentication required to view this media.';
      const statusCode = req.user ? 403 : 401;
      throw new AppError(message, statusCode, req.user ? 'FORBIDDEN' : 'UNAUTHENTICATED');
    }

    // 3. Set strict private Cache-Control headers to prevent shared cache bypass
    if (isSensitive) {
      res.setHeader('Cache-Control', 'private, no-store, must-revalidate');
    } else {
      res.setHeader('Cache-Control', 'private, no-cache');
    }
    res.setHeader('Pragma', 'no-cache');

    // 4. Retrieve and stream the private blob data
    const file = await getPrivateBlobData(pathname);
    res.setHeader('Content-Type', file.contentType);
    res.send(file.buffer);
  } catch (error) {
    next(error);
  }
}
