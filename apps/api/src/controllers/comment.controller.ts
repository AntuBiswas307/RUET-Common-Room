import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Comment } from '../models/Comment';
import { CommentReaction } from '../models/CommentReaction';
import {
  createInAppNotification,
  deleteReactionNotification,
  deleteNotificationsForComments,
} from '../services/notification.service';
import { Post } from '../models/Post';
import { ModerationAudit } from '../models/ModerationAudit';
import { AuthRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { CreateCommentInput, UpdateCommentInput } from '@ruet/shared';

function formatComment(
  comment: any,
  currentUserId?: string,
  userLikedSet?: Set<string>,
  replies: any[] = []
) {
  const isAnonymous = Boolean(comment.isAnonymous);
  const isAuthor = currentUserId && comment.author?._id?.toString() === currentUserId;

  let authorData = {
    id: comment.author?._id?.toString() || 'unknown',
    displayName: comment.author?.displayName || 'RUET Student',
    profilePictureUrl: comment.author?.profilePictureUrl,
    department: comment.author?.department,
    series: comment.author?.series,
    role: comment.author?.role || 'student',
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

  const commentIdStr = comment._id.toString();
  const hasLiked = userLikedSet ? userLikedSet.has(commentIdStr) : false;

  return {
    id: commentIdStr,
    postId: comment.postId.toString(),
    author: authorData,
    content: comment.content,
    isAnonymous: comment.isAnonymous,
    moderationStatus: comment.moderationStatus,
    isEdited: comment.isEdited,
    parentCommentId: comment.parentCommentId ? comment.parentCommentId.toString() : null,
    likesCount: comment.likesCount || 0,
    hasLiked,
    repliesCount: comment.repliesCount ?? replies.length,
    replies,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
  };
}

/**
 * Add a comment or reply to a post
 */
export async function createComment(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { id: postId } = req.params;
    const input = req.body as CreateCommentInput;

    if (!postId || !mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format.', 400, 'INVALID_POST_ID');
    }

    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('Post not found.', 404, 'POST_NOT_FOUND');
    }

    const trimmedContent = (input.content || '').trim();
    if (!trimmedContent) {
      throw new AppError('Comment content cannot be empty.', 400, 'VALIDATION_ERROR');
    }

    // Determine if this is a reply to a parent comment
    const parentCommentId = input.parentCommentId || req.params.commentId;
    let parentDoc: any = null;

    if (parentCommentId) {
      if (!mongoose.Types.ObjectId.isValid(parentCommentId)) {
        throw new AppError('Invalid parent comment ID format.', 400, 'INVALID_COMMENT_ID');
      }

      parentDoc = await Comment.findById(parentCommentId);
      if (!parentDoc) {
        throw new AppError('Parent comment not found.', 404, 'PARENT_COMMENT_NOT_FOUND');
      }

      // Ensure parent comment belongs to the same post
      if (parentDoc.postId.toString() !== post._id.toString()) {
        throw new AppError(
          'Parent comment does not belong to the specified post.',
          400,
          'CROSS_POST_REPLY_NOT_ALLOWED'
        );
      }

      // Enforce 1-level deep replies: replies to a reply are not allowed
      if (parentDoc.parentCommentId) {
        throw new AppError(
          'Replies can only be made to top-level comments (nested replies to replies are not allowed).',
          400,
          'NESTED_REPLY_NOT_ALLOWED'
        );
      }
    }

    const comment = await Comment.create({
      postId: post._id,
      author: req.user._id,
      content: trimmedContent,
      isAnonymous: Boolean(input.isAnonymous),
      moderationStatus: 'approved',
      isEdited: false,
      parentCommentId: parentDoc ? parentDoc._id : null,
      likesCount: 0,
      repliesCount: 0,
    });

    // If reply, increment parent's repliesCount
    if (parentDoc) {
      await Comment.findByIdAndUpdate(parentDoc._id, { $inc: { repliesCount: 1 } });
    }

    // Atomically increment total comments count on post
    await Post.findByIdAndUpdate(post._id, { $inc: { commentsCount: 1 } });
    await comment.populate('author', 'displayName profilePictureUrl department series role');

    // In-App Notification dispatch
    const isAnonymousComment = Boolean(input.isAnonymous);
    if (parentDoc && parentDoc.author) {
      await createInAppNotification({
        recipientId: parentDoc.author.toString(),
        actorId: req.user._id.toString(),
        type: 'comment_reply',
        entityId: comment._id.toString(),
        entityType: 'comment',
        postId: post._id.toString(),
        commentId: parentDoc._id.toString(),
        replyId: comment._id.toString(),
        parentCommentId: parentDoc._id.toString(),
        content: isAnonymousComment
          ? 'replied to your comment.'
          : `replied to your comment: "${trimmedContent.slice(0, 50)}${trimmedContent.length > 50 ? '...' : ''}"`,
        isAnonymous: isAnonymousComment,
      });
    } else if (post.author) {
      await createInAppNotification({
        recipientId: post.author.toString(),
        actorId: req.user._id.toString(),
        type: 'post_comment',
        entityId: comment._id.toString(),
        entityType: 'comment',
        postId: post._id.toString(),
        commentId: comment._id.toString(),
        content: isAnonymousComment
          ? 'commented on your post.'
          : `commented on your post: "${trimmedContent.slice(0, 50)}${trimmedContent.length > 50 ? '...' : ''}"`,
        isAnonymous: isAnonymousComment,
      });
    }

    res.status(201).json({
      success: true,
      data: {
        comment: formatComment(comment, req.user._id.toString()),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get comments and nested 1-level replies for a post
 */
export async function getComments(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id: postId } = req.params;

    if (!postId || !mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format.', 400, 'INVALID_POST_ID');
    }

    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('Post not found.', 404, 'POST_NOT_FOUND');
    }

    // Fetch all comments and replies for this post in a single indexed query
    const allComments = await Comment.find({
      postId,
      moderationStatus: 'approved',
    })
      .sort({ createdAt: 1 })
      .populate('author', 'displayName profilePictureUrl department series role');

    const currentUserId = req.user?._id?.toString();

    // Query comment likes for current authenticated user in one batch
    let userLikedSet = new Set<string>();
    if (currentUserId && allComments.length > 0) {
      const commentIds = allComments.map((c) => c._id);
      const userLikes = await CommentReaction.find({
        userId: req.user!._id,
        commentId: { $in: commentIds },
      }).select('commentId');
      userLikedSet = new Set(userLikes.map((l) => l.commentId.toString()));
    }

    // Group into top-level comments and replies
    const repliesMap: Record<string, any[]> = {};
    const topLevelComments: any[] = [];

    for (const c of allComments) {
      if (c.parentCommentId) {
        const pId = c.parentCommentId.toString();
        if (!repliesMap[pId]) repliesMap[pId] = [];
        repliesMap[pId].push(formatComment(c, currentUserId, userLikedSet));
      } else {
        topLevelComments.push(c);
      }
    }

    const formattedComments = topLevelComments.map((top) => {
      const topId = top._id.toString();
      const replies = repliesMap[topId] || [];
      return formatComment(top, currentUserId, userLikedSet, replies);
    });

    res.status(200).json({
      success: true,
      data: {
        comments: formattedComments,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Toggle like/unlike on a comment or reply
 */
export async function toggleCommentLike(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const commentId = req.params.commentId || req.params.id;

    if (!commentId || !mongoose.Types.ObjectId.isValid(commentId)) {
      throw new AppError('Invalid comment ID format.', 400, 'INVALID_COMMENT_ID');
    }

    const comment = await Comment.findById(commentId);
    if (!comment) {
      throw new AppError('Comment not found.', 404, 'COMMENT_NOT_FOUND');
    }

    if (req.params.id && req.params.commentId && comment.postId.toString() !== req.params.id) {
      throw new AppError('Comment does not belong to the specified post.', 404, 'COMMENT_NOT_FOUND');
    }

    const existingLike = await CommentReaction.findOne({
      userId: req.user._id,
      commentId: comment._id,
    });

    if (existingLike) {
      // Unlike
      await CommentReaction.deleteOne({ _id: existingLike._id });
      const updated = await Comment.findByIdAndUpdate(
        comment._id,
        { $inc: { likesCount: -1 } },
        { new: true }
      );
      let currentCount = updated?.likesCount ?? 0;
      if (currentCount < 0) {
        await Comment.findByIdAndUpdate(comment._id, { likesCount: 0 });
        currentCount = 0;
      }

      if (comment.author) {
        await deleteReactionNotification({
          recipientId: comment.author.toString(),
          actorId: req.user._id.toString(),
          type: 'comment_like',
          entityId: comment._id.toString(),
        });
      }

      res.status(200).json({
        success: true,
        data: {
          active: false,
          hasLiked: false,
          likesCount: currentCount,
        },
      });
    } else {
      // Like
      try {
        await CommentReaction.create({
          userId: req.user._id,
          commentId: comment._id,
        });
      } catch (err: any) {
        // Handle concurrent duplicate-key error (E11000) gracefully
        if (err.code !== 11000) throw err;
      }

      const updated = await Comment.findByIdAndUpdate(
        comment._id,
        { $inc: { likesCount: 1 } },
        { new: true }
      );
      const currentCount = updated?.likesCount ?? 1;

      if (comment.author) {
        await createInAppNotification({
          recipientId: comment.author.toString(),
          actorId: req.user._id.toString(),
          type: 'comment_like',
          entityId: comment._id.toString(),
          entityType: 'comment',
          postId: comment.postId?.toString(),
          commentId: comment.parentCommentId ? comment.parentCommentId.toString() : comment._id.toString(),
          replyId: comment.parentCommentId ? comment._id.toString() : undefined,
          parentCommentId: comment.parentCommentId ? comment.parentCommentId.toString() : undefined,
          content: `liked your comment: "${comment.content.slice(0, 50)}${comment.content.length > 50 ? '...' : ''}"`,
        });
      }

      res.status(200).json({
        success: true,
        data: {
          active: true,
          hasLiked: true,
          likesCount: currentCount,
        },
      });
    }
  } catch (error) {
    next(error);
  }
}

/**
 * Edit a comment or reply (author only)
 */
export async function updateComment(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const commentId = req.params.commentId || req.params.id;
    const input = req.body as UpdateCommentInput;

    if (!commentId || !mongoose.Types.ObjectId.isValid(commentId)) {
      throw new AppError('Invalid comment ID format.', 400, 'INVALID_COMMENT_ID');
    }

    const comment = await Comment.findById(commentId);
    if (!comment) {
      throw new AppError('Comment not found.', 404, 'COMMENT_NOT_FOUND');
    }

    if (req.params.id && req.params.commentId && comment.postId.toString() !== req.params.id) {
      throw new AppError('Comment does not belong to the specified post.', 404, 'COMMENT_NOT_FOUND');
    }

    // Only the original author can edit their own comments or replies.
    // Super admins cannot edit comments or replies; they can only delete them.
    const isAuthor = comment.author.equals(req.user._id);

    if (!isAuthor) {
      throw new AppError(
        'Forbidden. Super admins cannot edit comments or replies; they can only delete them. Only the original author can edit this comment.',
        403,
        'FORBIDDEN'
      );
    }

    const trimmedContent = (input.content || '').trim();
    if (!trimmedContent) {
      throw new AppError('Comment content cannot be empty.', 400, 'VALIDATION_ERROR');
    }

    comment.content = trimmedContent;
    comment.isEdited = true;
    await comment.save();

    await comment.populate('author', 'displayName profilePictureUrl department series role');

    res.status(200).json({
      success: true,
      data: {
        comment: formatComment(comment, req.user._id.toString()),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Delete a comment or reply (author or superadmin)
 * Enforces cascading deletion: when a parent comment is deleted, all its replies and their reactions are cleaned up.
 */
export async function deleteComment(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const commentId = req.params.commentId || req.params.id;

    if (!commentId || !mongoose.Types.ObjectId.isValid(commentId)) {
      throw new AppError('Invalid comment ID format.', 400, 'INVALID_COMMENT_ID');
    }

    const comment = await Comment.findById(commentId);
    if (!comment) {
      throw new AppError('Comment not found.', 404, 'COMMENT_NOT_FOUND');
    }

    if (req.params.id && req.params.commentId && comment.postId.toString() !== req.params.id) {
      throw new AppError('Comment does not belong to the specified post.', 404, 'COMMENT_NOT_FOUND');
    }

    const isAuthor = comment.author.equals(req.user._id);
    const isSuperAdmin = req.user.role === 'superadmin';

    if (!isAuthor && !isSuperAdmin) {
      throw new AppError('Forbidden. You do not have permission to delete this comment.', 403, 'FORBIDDEN');
    }

    // If deleted by superadmin, log to ModerationAudit
    if (isSuperAdmin && !isAuthor) {
      await ModerationAudit.create({
        admin: req.user._id,
        action: 'delete_comment',
        targetType: 'comment',
        targetId: comment._id,
        reason: (req.body?.reason as string) || 'Admin comment removal',
      }).catch((err) => console.warn('[ModerationAudit Error]:', err.message));
    }

    if (comment.parentCommentId) {
      // Deleting a reply:
      // 1. Decrement parent comment's repliesCount
      await Comment.findByIdAndUpdate(comment.parentCommentId, { $inc: { repliesCount: -1 } });
      // 2. Remove associated likes on this reply
      await CommentReaction.deleteMany({ commentId: comment._id });
      // 3. Remove reply
      await Comment.findByIdAndDelete(comment._id);
      // 4. Decrement post commentsCount
      const post = await Post.findById(comment.postId).select('commentsCount');
      if (post && post.commentsCount > 0) {
        await Post.findByIdAndUpdate(comment.postId, { $inc: { commentsCount: -1 } });
      }
      // 5. Clean up all notifications generated for or targeting this reply
      await deleteNotificationsForComments([comment._id]);
    } else {
      // Deleting a top-level comment:
      // Cascading deletion of direct replies and their likes
      const replies = await Comment.find({ parentCommentId: comment._id }).select('_id');
      const allCommentIds = [comment._id, ...replies.map((r) => r._id)];

      // 1. Clean up likes for top-level comment AND all its replies
      await CommentReaction.deleteMany({ commentId: { $in: allCommentIds } });
      // 2. Delete all replies
      await Comment.deleteMany({ parentCommentId: comment._id });
      // 3. Delete top-level comment
      await Comment.findByIdAndDelete(comment._id);
      // 4. Decrement post commentsCount by total number of deleted items (comment + replies)
      const post = await Post.findById(comment.postId).select('commentsCount');
      if (post) {
        await Post.findByIdAndUpdate(comment.postId, {
          commentsCount: Math.max(0, post.commentsCount - allCommentIds.length),
        });
      }
      // 5. Clean up all notifications for the deleted top-level comment AND all its direct replies
      await deleteNotificationsForComments(allCommentIds);
    }

    res.status(200).json({
      success: true,
      message: 'Comment deleted successfully.',
    });
  } catch (error) {
    next(error);
  }
}
