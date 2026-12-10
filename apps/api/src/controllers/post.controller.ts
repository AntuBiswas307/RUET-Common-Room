import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { Post, IPost } from '../models/Post';
import { Comment } from '../models/Comment';
import { CommentReaction } from '../models/CommentReaction';
import { Reaction } from '../models/Reaction';
import { Media } from '../models/Media';
import { User } from '../models/User';
import { ModerationAudit } from '../models/ModerationAudit';
import { AuthRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { processPostSentiment, hasMeaningfulText } from '../services/sentiment';
import { deleteImageFromBlob } from '../services/blob';
import { deleteNotificationsForPost } from '../services/notification.service';
import {
  CreatePostInput,
  UpdatePostInput,
  POST_CATEGORIES,
  CONTENT_LIMITS,
  IMAGE_UPLOAD_LIMITS,
  SENTIMENT_STATUS,
} from '@ruet/shared';

/**
 * Format post document for safe public response, handling anonymous posts.
 */
function formatPost(post: any, currentUserId?: string, userReactions: string[] = []) {
  const isAnonymous = Boolean(post.isAnonymous);
  const isAuthor = currentUserId && post.author?._id?.toString() === currentUserId;

  let authorData = {
    id: post.author?._id?.toString() || 'unknown',
    displayName: post.author?.displayName || 'RUET Student',
    profilePictureUrl: post.author?.profilePictureUrl,
    department: post.author?.department,
    series: post.author?.series,
    role: post.author?.role || 'student',
    isAnonymous,
  };

  if (isAnonymous && !isAuthor) {
    authorData = {
      id: 'anonymous',
      displayName: 'Anonymous RUETian',
      profilePictureUrl: undefined,
      department: undefined,
      series: undefined,
      role: 'student',
      isAnonymous: true,
    };
  }

  return {
    id: post._id.toString(),
    author: authorData,
    category: post.category,
    content: post.content,
    images: post.images || [],
    isAnonymous: post.isAnonymous,
    reactionsCount: post.reactionsCount || { like: 0, insightful: 0, support: 0 },
    userReactions,
    commentsCount: post.commentsCount || 0,
    moderationStatus: post.moderationStatus,
    sentimentReport: post.sentimentReport,
    isEdited: post.isEdited,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  };
}

/**
 * Create a new post.
 * Launches background Gemini sentiment analysis worker without blocking response.
 */
export async function createPost(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required to create a post.', 401, 'UNAUTHENTICATED');
    }

    const input = req.body as CreatePostInput;

    // Check if category allows anonymity
    if (input.isAnonymous) {
      const catDef = POST_CATEGORIES.find((c) => c.slug === input.category);
      if (!catDef?.isAnonymousAllowed) {
        throw new AppError(
          'Anonymous posting is only permitted in designated categories (e.g. Anonymous Confessions).',
          400,
          'ANONYMOUS_NOT_ALLOWED'
        );
      }
    }

    // Verify that the authenticated student owns each attached uploaded image
    if (input.images && input.images.length > 0) {
      const pathnames = input.images.map((img) => img.pathname).filter(Boolean);
      const ownedMedia = await Media.find({
        pathname: { $in: pathnames },
        uploaderId: req.user._id,
      });

      if (ownedMedia.length !== pathnames.length) {
        throw new AppError(
          'Unauthorized media attachment: You can only attach media files that you have uploaded.',
          403,
          'UNAUTHORIZED_MEDIA_ATTACHMENT'
        );
      }
    }

    const initialText = input.content.trim();
    const initialJobId = crypto.randomUUID();
    const isImageOnly = !initialText || initialText.length === 0;

    let initialSentimentReport: any;
    if (hasMeaningfulText(initialText)) {
      initialSentimentReport = {
        status: SENTIMENT_STATUS.PENDING,
        jobId: initialJobId,
      };
    } else {
      initialSentimentReport = {
        status: SENTIMENT_STATUS.NOT_APPLICABLE,
        explanation: isImageOnly
          ? 'No text content provided to analyze (image attachment only).'
          : 'Post text does not contain enough meaningful characters to analyze sentiment.',
        modelUsed: 'none',
        generatedAt: new Date(),
        jobId: initialJobId,
      };
    }

    const post = await Post.create({
      author: req.user._id,
      category: input.category,
      content: initialText,
      images: input.images || [],
      isAnonymous: Boolean(input.isAnonymous),
      moderationStatus: 'approved',
      sentimentReport: initialSentimentReport,
      reactionsCount: { like: 0, insightful: 0, support: 0 },
      commentsCount: 0,
      isEdited: false,
    });

    // Associate uploaded media with this published post and grant public_student access
    if (input.images && input.images.length > 0) {
      const pathnames = input.images.map((img) => img.pathname).filter(Boolean);
      if (pathnames.length > 0) {
        await Media.updateMany(
          { pathname: { $in: pathnames }, uploaderId: req.user._id },
          { $set: { associatedPostId: post._id, accessScope: 'public_student' } }
        );
      }
    }

    // Launch background sentiment analysis worker if meaningful text (non-blocking)
    if (hasMeaningfulText(initialText)) {
      processPostSentiment(post._id.toString(), post.content, initialJobId).catch((err) =>
        console.warn(`[Post Worker] Sentiment analysis task error for post ${post._id}:`, err)
      );
    }

    await post.populate('author', 'displayName profilePictureUrl department series role');

    res.status(201).json({
      success: true,
      data: {
        post: formatPost(post, req.user._id.toString()),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get feed posts with cursor pagination, category filtering, and search.
 */
export async function getFeedPosts(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { category, cursor, limit = '12', q } = req.query as {
      category?: string;
      cursor?: string;
      limit?: string;
      q?: string;
    };

    // Strict requirement: backend strictly enforces limit <= 12 per page
    const parsedLimit = parseInt(limit, 10);
    const pageSize = Math.min(Math.max(!isNaN(parsedLimit) ? parsedLimit : 12, 1), 12);

    const query: Record<string, any> = {
      moderationStatus: 'approved',
    };

    if (category && category !== 'all') {
      query.category = category;
    }

    if (cursor) {
      query.createdAt = { $lt: new Date(cursor) };
    }

    if (q && q.trim()) {
      query.content = { $regex: q.trim(), $options: 'i' };
    }

    const posts = await Post.find(query)
      .sort({ createdAt: -1 })
      .limit(pageSize + 1)
      .populate('author', 'displayName profilePictureUrl department series role');

    const hasNextPage = posts.length > pageSize;
    const returnPosts = hasNextPage ? posts.slice(0, pageSize) : posts;

    // Fetch current user's reactions for returned posts if authenticated
    let userReactionMap: Record<string, string[]> = {};
    const currentUserId = req.user?._id?.toString();

    if (currentUserId && returnPosts.length > 0) {
      const postIds = returnPosts.map((p) => p._id);
      const reactions = await Reaction.find({
        userId: req.user!._id,
        postId: { $in: postIds },
      });

      for (const r of reactions) {
        const pId = r.postId.toString();
        if (!userReactionMap[pId]) userReactionMap[pId] = [];
        userReactionMap[pId].push(r.type);
      }
    }

    const formattedPosts = returnPosts.map((p) =>
      formatPost(p, currentUserId, userReactionMap[p._id.toString()] || [])
    );

    const nextCursor = hasNextPage
      ? returnPosts[returnPosts.length - 1].createdAt.toISOString()
      : null;

    res.status(200).json({
      success: true,
      data: {
        posts: formattedPosts,
        hasMore: hasNextPage,
        nextCursor,
      },
      meta: {
        limit: pageSize,
        hasMore: hasNextPage,
        nextCursor,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get a single post with full details.
 */
export async function getPostById(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid post ID.', 400, 'INVALID_ID');
    }

    const post = await Post.findById(id).populate(
      'author',
      'displayName profilePictureUrl department series role'
    );

    if (!post) {
      throw new AppError('Post not found.', 404, 'POST_NOT_FOUND');
    }

    if (post.moderationStatus === 'removed') {
      throw new AppError('This post was removed by community moderators.', 410, 'POST_REMOVED');
    }

    let userReactions: string[] = [];
    const currentUserId = req.user?._id?.toString();

    if (currentUserId) {
      const reactions = await Reaction.find({ userId: req.user!._id, postId: post._id });
      userReactions = reactions.map((r) => r.type);
    }

    res.status(200).json({
      success: true,
      data: {
        post: formatPost(post, currentUserId, userReactions),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Edit own post (or superadmin moderation).
 */
export async function updatePost(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { id } = req.params;
    const input = req.body as UpdatePostInput;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid post ID format.', 400, 'INVALID_POST_ID');
    }

    const post = await Post.findById(id);
    if (!post) {
      throw new AppError('Post not found.', 404, 'POST_NOT_FOUND');
    }

    // Server-side ownership authorization:
    // Only the original author can edit their own post.
    // Super admins cannot edit posts; they can only delete them.
    const isAuthor = post.author.equals(req.user._id);
    if (!isAuthor) {
      throw new AppError(
        'Forbidden. Super admins cannot edit posts; they can only delete them. Only the original author can edit this post.',
        403,
        'FORBIDDEN'
      );
    }

    // 1. Update and validate category if provided
    if (input.category !== undefined) {
      const catDef = POST_CATEGORIES.find((c) => c.slug === input.category);
      if (!catDef) {
        throw new AppError('Invalid category selected.', 400, 'VALIDATION_ERROR');
      }
      if (post.isAnonymous && !catDef.isAnonymousAllowed) {
        throw new AppError(
          'Anonymous posting is only permitted in designated categories.',
          400,
          'ANONYMOUS_NOT_ALLOWED'
        );
      }
      post.category = input.category;
    }

    // 2. Validate content & images combination
    const incomingContent = input.content !== undefined ? input.content.trim() : post.content;
    const incomingImages = input.images !== undefined ? input.images : (post.images || []);
    const hasImages = Array.isArray(incomingImages) && incomingImages.length > 0;

    // Preserve 10-character minimum for text-only posts (ignoring leading/trailing whitespace)
    if (!hasImages && incomingContent.length < CONTENT_LIMITS.POST_MIN_LENGTH) {
      throw new AppError(
        `Post text must contain at least ${CONTENT_LIMITS.POST_MIN_LENGTH} characters.`,
        400,
        'VALIDATION_ERROR'
      );
    }

    if (incomingContent.length > CONTENT_LIMITS.POST_MAX_LENGTH) {
      throw new AppError(
        `Post content cannot exceed ${CONTENT_LIMITS.POST_MAX_LENGTH} characters.`,
        400,
        'VALIDATION_ERROR'
      );
    }

    if (incomingImages.length > IMAGE_UPLOAD_LIMITS.MAX_POST_IMAGES) {
      throw new AppError(
        `Maximum ${IMAGE_UPLOAD_LIMITS.MAX_POST_IMAGES} images per post.`,
        400,
        'VALIDATION_ERROR'
      );
    }

    // 3. Media ownership verification and Blob cleanup when images change
    if (input.images !== undefined) {
      const existingPathnames = (post.images || []).map((img) => img.pathname).filter(Boolean);
      const incomingPathnames = input.images.map((img) => img.pathname).filter(Boolean);
      const newPathnames = incomingPathnames.filter((p) => !existingPathnames.includes(p));

      // Check ownership of new attachments
      if (newPathnames.length > 0) {
        const ownedMedia = await Media.find({
          pathname: { $in: newPathnames },
          uploaderId: req.user._id,
        });

        if (ownedMedia.length !== newPathnames.length) {
          throw new AppError(
            'Unauthorized media attachment: You can only attach media files that you have uploaded.',
            403,
            'UNAUTHORIZED_MEDIA_ATTACHMENT'
          );
        }

        // Associate new media with this post and grant public_student access
        await Media.updateMany(
          { pathname: { $in: newPathnames }, uploaderId: req.user._id },
          { $set: { associatedPostId: post._id, accessScope: 'public_student' } }
        );
      }

      // Cleanup removed images only if no longer referenced by any other post or profile avatar
      const removedPathnames = existingPathnames.filter((p) => !incomingPathnames.includes(p));
      for (const pName of removedPathnames) {
        const otherPostRef = await Post.findOne({ _id: { $ne: post._id }, 'images.pathname': pName });
        const userAvatarRef = await User.findOne({ profilePictureUrl: { $regex: pName } });
        if (!otherPostRef && !userAvatarRef) {
          deleteImageFromBlob(pName).catch(() => {});
          await Media.deleteOne({ pathname: pName });
        }
      }

      post.images = input.images as any;
    }

    // 4. Rerun sentiment analysis after EVERY post edit (text, category, or image attachments)
    post.content = incomingContent;
    post.isEdited = true;

    const currentText = post.content ? post.content.trim() : '';
    const newJobId = crypto.randomUUID();

    if (hasMeaningfulText(currentText)) {
      post.sentimentReport = {
        status: SENTIMENT_STATUS.PENDING,
        jobId: newJobId,
      };
      processPostSentiment(post._id.toString(), currentText, newJobId).catch((err) =>
        console.warn(`[Post Worker] Sentiment rerun error for post ${post._id}:`, err)
      );
    } else {
      const isImageOnly = !currentText || currentText.length === 0;
      post.sentimentReport = {
        status: SENTIMENT_STATUS.NOT_APPLICABLE,
        explanation: isImageOnly
          ? 'No text content provided to analyze (image attachment only).'
          : 'Post text does not contain enough meaningful characters to analyze sentiment.',
        modelUsed: 'none',
        generatedAt: new Date(),
        jobId: newJobId,
      };
    }

    await post.save();
    await post.populate('author', 'displayName profilePictureUrl department series role');

    res.status(200).json({
      success: true,
      data: {
        post: formatPost(post, req.user._id.toString()),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Delete own post (or superadmin deletion).
 */
export async function deletePost(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { id } = req.params;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid post ID format.', 400, 'INVALID_POST_ID');
    }

    const post = await Post.findById(id);

    if (!post) {
      throw new AppError('Post not found.', 404, 'POST_NOT_FOUND');
    }

    const isAuthor = post.author.equals(req.user._id);
    const isSuperAdmin = req.user.role === 'superadmin';

    if (!isAuthor && !isSuperAdmin) {
      throw new AppError('Forbidden. You do not have permission to delete this post.', 403, 'FORBIDDEN');
    }

    // Log super-admin moderation audit action if applicable
    if (isSuperAdmin && !isAuthor) {
      await ModerationAudit.create({
        admin: req.user._id,
        action: 'delete_post',
        targetType: 'post',
        targetId: post._id,
        reason: (req.body?.reason as string) || 'Admin post deletion',
      }).catch((err) => console.warn('[ModerationAudit Error]:', err.message));
    }

    // Clean up attached images from private Blob store & MongoDB safely
    // Never delete a media object still referenced by another post or avatar record
    if (post.images && post.images.length > 0) {
      for (const img of post.images) {
        if (img.pathname) {
          const otherPostRef = await Post.findOne({ _id: { $ne: post._id }, 'images.pathname': img.pathname });
          const userAvatarRef = await User.findOne({ profilePictureUrl: { $regex: img.pathname } });
          if (!otherPostRef && !userAvatarRef) {
            deleteImageFromBlob(img.pathname).catch(() => {});
            await Media.deleteOne({ pathname: img.pathname });
          }
        }
      }
    }

    // Clean up associated comments, replies, comment likes & post reactions
    const postComments = await Comment.find({ postId: post._id }).select('_id');
    const commentIds = postComments.map((c) => c._id);
    if (commentIds.length > 0) {
      await CommentReaction.deleteMany({ commentId: { $in: commentIds } });
    }
    await Comment.deleteMany({ postId: post._id });
    await Reaction.deleteMany({ postId: post._id });
    await Post.findByIdAndDelete(post._id);

    // Clean up all notifications targeting this post and its deleted comments/reactions
    await deleteNotificationsForPost(post._id);

    res.status(200).json({
      success: true,
      message: 'Post and associated content deleted successfully.',
    });
  } catch (error) {
    next(error);
  }
}

