import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Reaction } from '../models/Reaction';
import { Post } from '../models/Post';
import { AuthRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { ToggleReactionInput, ReactionType } from '@ruet/shared';
import {
  createInAppNotification,
  deleteReactionNotification,
} from '../services/notification.service';

/**
 * Toggle a reaction on a post ('like' | 'insightful' | 'support')
 */
export async function toggleReaction(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { id: postId } = req.params;
    const { type } = req.body as ToggleReactionInput;

    if (!postId || !mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format.', 400, 'INVALID_POST_ID');
    }

    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('Post not found.', 404, 'POST_NOT_FOUND');
    }

    const existing = await Reaction.findOne({
      userId: req.user._id,
      postId: post._id,
      type,
    });

    let active = false;

    try {
      if (existing) {
        // Remove reaction and decrement count safely without dropping below 0
        await Reaction.findByIdAndDelete(existing._id);
        const currentCount = post.reactionsCount?.[type] || 0;
        if (currentCount > 0) {
          await Post.findByIdAndUpdate(post._id, {
            $inc: { [`reactionsCount.${type}`]: -1 },
          });
        }
        active = false;

        if (type === 'like' && post.author) {
          await deleteReactionNotification({
            recipientId: post.author.toString(),
            actorId: req.user._id.toString(),
            type: 'post_like',
            entityId: post._id.toString(),
          });
        }
      } else {
        // Create reaction and increment count
        await Reaction.create({
          userId: req.user._id,
          postId: post._id,
          type,
        });
        await Post.findByIdAndUpdate(post._id, {
          $inc: { [`reactionsCount.${type}`]: 1 },
        });
        active = true;

        if (type === 'like' && post.author) {
          await createInAppNotification({
            recipientId: post.author.toString(),
            actorId: req.user._id.toString(),
            type: 'post_like',
            entityId: post._id.toString(),
            entityType: 'post',
            postId: post._id.toString(),
            content: `reacted to your post: "${post.content.slice(0, 50)}${post.content.length > 50 ? '...' : ''}"`,
          });
        }
      }
    } catch (err: any) {
      if (err.code === 11000) {
        // Concurrency edge case: duplicate reaction already persisted
        active = true;

        if (type === 'like' && post.author) {
          await createInAppNotification({
            recipientId: post.author.toString(),
            actorId: req.user._id.toString(),
            type: 'post_like',
            entityId: post._id.toString(),
            entityType: 'post',
            postId: post._id.toString(),
            content: `reacted to your post: "${post.content.slice(0, 50)}${post.content.length > 50 ? '...' : ''}"`,
          });
        }
      } else {
        throw err;
      }
    }

    // Fetch refreshed counts and user's full active reaction list for this post
    const [updatedPost, userReactionDocs] = await Promise.all([
      Post.findById(post._id).select('reactionsCount'),
      Reaction.find({ userId: req.user._id, postId: post._id }).select('type'),
    ]);

    const userReactions = userReactionDocs.map((r) => r.type);

    res.status(200).json({
      success: true,
      data: {
        type,
        active,
        reactionsCount: updatedPost?.reactionsCount || { like: 0, insightful: 0, support: 0 },
        userReactions,
      },
    });
  } catch (error) {
    next(error);
  }
}

