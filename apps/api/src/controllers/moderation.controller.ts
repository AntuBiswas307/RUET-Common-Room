import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { ContentReport } from '../models/ContentReport';
import { ModerationAudit } from '../models/ModerationAudit';
import { Post } from '../models/Post';
import { Comment } from '../models/Comment';
import { CommentReaction } from '../models/CommentReaction';
import { Reaction } from '../models/Reaction';
import { Media } from '../models/Media';
import { User } from '../models/User';
import { AuthRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { deleteImageFromBlob } from '../services/blob';
import { getIO } from '../sockets/chat.socket';
import {
  deleteNotificationsForPost,
  deleteNotificationsForComments,
} from '../services/notification.service';
import { CreateReportInput, ResolveReportInput, REPORT_STATUS } from '@ruet/shared';

/**
 * Submit a report against an offending post or comment
 */
export async function createReport(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    // Super Admin cannot submit reports; Super Admin is responsible for reviewing and moderating reports
    if (req.user.role === 'superadmin') {
      throw new AppError(
        'Super admins cannot submit reports. Super admins review and moderate reports submitted by students.',
        403,
        'SUPERADMIN_CANNOT_REPORT'
      );
    }

    const input = req.body as CreateReportInput;

    if (!input.targetId || !mongoose.Types.ObjectId.isValid(input.targetId)) {
      throw new AppError('Invalid target ID.', 400, 'INVALID_TARGET_ID');
    }

    if (!['post', 'comment'].includes(input.targetType)) {
      throw new AppError('Invalid target type. Must be "post" or "comment".', 400, 'INVALID_TARGET_TYPE');
    }

    // Verify target content exists and prevent self-reporting
    if (input.targetType === 'post') {
      const post = await Post.findById(input.targetId);
      if (!post) {
        throw new AppError('Target post not found.', 404, 'POST_NOT_FOUND');
      }
      if (post.author.equals(req.user._id)) {
        throw new AppError('You cannot report your own post.', 400, 'SELF_REPORT_NOT_ALLOWED');
      }
    } else {
      const comment = await Comment.findById(input.targetId);
      if (!comment) {
        throw new AppError('Target comment not found.', 404, 'COMMENT_NOT_FOUND');
      }
      if (comment.author.equals(req.user._id)) {
        throw new AppError('You cannot report your own comment.', 400, 'SELF_REPORT_NOT_ALLOWED');
      }
    }

    // Prevent duplicate pending reporting by same student for the same content
    const existing = await ContentReport.findOne({
      reporter: req.user._id,
      targetType: input.targetType,
      targetId: input.targetId,
      status: REPORT_STATUS.PENDING,
    });

    if (existing) {
      throw new AppError('You have already submitted a pending report for this item.', 409, 'DUPLICATE_REPORT');
    }

    const report = await ContentReport.create({
      reporter: req.user._id,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      description: input.description?.trim() || '',
      status: REPORT_STATUS.PENDING,
    });

    // Notify connected Super Admins in real time via Socket.IO
    try {
      const io = getIO();
      const pendingCount = await ContentReport.countDocuments({ status: REPORT_STATUS.PENDING });
      io.to('role:superadmin').emit('report:new', {
        report: {
          id: report._id.toString(),
          targetType: report.targetType,
          targetId: report.targetId.toString(),
          reason: report.reason,
          createdAt: report.createdAt,
        },
        pendingCount,
      });
      io.to('role:superadmin').emit('report:count', { pendingCount });
    } catch {
      // Non-blocking: Socket notification failure should not interrupt response
    }

    res.status(201).json({
      success: true,
      message: 'Report submitted successfully. Community moderators will review this content.',
      data: {
        report: {
          id: report._id.toString(),
          targetType: report.targetType,
          targetId: report.targetId.toString(),
          reason: report.reason,
          status: report.status,
          createdAt: report.createdAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Superadmin: Get report counts / statistics for header badge
 */
export async function getModerationStats(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const pendingCount = await ContentReport.countDocuments({ status: REPORT_STATUS.PENDING });
    const totalCount = await ContentReport.countDocuments();
    const actionTakenCount = await ContentReport.countDocuments({ status: REPORT_STATUS.ACTION_TAKEN });
    const dismissedCount = await ContentReport.countDocuments({ status: REPORT_STATUS.DISMISSED });

    res.status(200).json({
      success: true,
      data: {
        pendingCount,
        totalCount,
        actionTakenCount,
        dismissedCount,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Superadmin: Get reports queue with optional status filter and content previews
 */
export async function getModerationQueue(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { status = 'pending' } = req.query as { status?: string };

    const filter: Record<string, any> = {};
    if (status && status !== 'all') {
      filter.status = status;
    }

    const reports = await ContentReport.find(filter)
      .sort({ createdAt: -1 })
      .populate('reporter', 'displayName email department series role profilePictureUrl')
      .populate('resolvedBy', 'displayName email role')
      .populate('reviewedBy', 'displayName email role');

    // Attach target content details if content still exists
    const enrichedReports = await Promise.all(
      reports.map(async (r) => {
        let targetContent: any = null;
        let contentDeleted = false;

        if (r.targetType === 'post') {
          const post = await Post.findById(r.targetId).populate(
            'author',
            'displayName email department series profilePictureUrl'
          );
          if (post) {
            targetContent = {
              id: post._id.toString(),
              content: post.content,
              category: post.category,
              images: post.images || [],
              isAnonymous: post.isAnonymous,
              author: post.author,
              createdAt: post.createdAt,
            };
          } else {
            contentDeleted = true;
          }
        } else {
          const comment = await Comment.findById(r.targetId).populate(
            'author',
            'displayName email department series profilePictureUrl'
          );
          if (comment) {
            targetContent = {
              id: comment._id.toString(),
              content: comment.content,
              postId: comment.postId.toString(),
              isReply: Boolean(comment.parentCommentId),
              author: comment.author,
              createdAt: comment.createdAt,
            };
          } else {
            contentDeleted = true;
          }
        }

        return {
          id: r._id.toString(),
          reporter: r.reporter,
          targetType: r.targetType,
          targetId: r.targetId.toString(),
          reason: r.reason,
          description: r.description,
          status: r.status,
          actionTaken: r.actionTaken || 'none',
          resolutionNotes: r.resolutionNotes,
          resolvedBy: r.resolvedBy,
          resolvedAt: r.resolvedAt,
          reviewedBy: r.reviewedBy,
          reviewedAt: r.reviewedAt,
          createdAt: r.createdAt,
          targetContent,
          contentDeleted,
        };
      })
    );

    res.status(200).json({
      success: true,
      data: {
        reports: enrichedReports,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Superadmin: Get single report details by ID
 */
export async function getReportById(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid report ID.', 400, 'INVALID_REPORT_ID');
    }

    const report = await ContentReport.findById(id)
      .populate('reporter', 'displayName email department series role profilePictureUrl')
      .populate('resolvedBy', 'displayName email role')
      .populate('reviewedBy', 'displayName email role');

    if (!report) {
      throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
    }

    let targetContent: any = null;
    let contentDeleted = false;

    if (report.targetType === 'post') {
      const post = await Post.findById(report.targetId).populate(
        'author',
        'displayName email department series profilePictureUrl'
      );
      if (post) {
        targetContent = {
          id: post._id.toString(),
          content: post.content,
          category: post.category,
          images: post.images || [],
          isAnonymous: post.isAnonymous,
          author: post.author,
          createdAt: post.createdAt,
        };
      } else {
        contentDeleted = true;
      }
    } else {
      const comment = await Comment.findById(report.targetId).populate(
        'author',
        'displayName email department series profilePictureUrl'
      );
      if (comment) {
        targetContent = {
          id: comment._id.toString(),
          content: comment.content,
          postId: comment.postId.toString(),
          isReply: Boolean(comment.parentCommentId),
          author: comment.author,
          createdAt: comment.createdAt,
        };
      } else {
        contentDeleted = true;
      }
    }

    res.status(200).json({
      success: true,
      data: {
        report: {
          id: report._id.toString(),
          reporter: report.reporter,
          targetType: report.targetType,
          targetId: report.targetId.toString(),
          reason: report.reason,
          description: report.description,
          status: report.status,
          actionTaken: report.actionTaken || 'none',
          resolutionNotes: report.resolutionNotes,
          resolvedBy: report.resolvedBy,
          resolvedAt: report.resolvedAt,
          reviewedBy: report.reviewedBy,
          reviewedAt: report.reviewedAt,
          createdAt: report.createdAt,
          targetContent,
          contentDeleted,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Superadmin: Resolve a report (dismiss, mark reviewed, or delete offending content)
 */
export async function resolveReport(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { id } = req.params;
    const { action, resolutionNotes } = req.body as ResolveReportInput;

    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid report ID format.', 400, 'INVALID_REPORT_ID');
    }

    const report = await ContentReport.findById(id);
    if (!report) {
      throw new AppError('Report not found.', 404, 'REPORT_NOT_FOUND');
    }

    if (action === 'delete_content' || action === 'remove_content') {
      // Content deletion moderation action
      if (report.targetType === 'post') {
        const post = await Post.findById(report.targetId);
        if (post) {
          // Safe media deletion: check other post or avatar references before removing from Blob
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

          // Clean up comments, replies, reactions
          const postComments = await Comment.find({ postId: post._id }).select('_id');
          const commentIds = postComments.map((c) => c._id);
          if (commentIds.length > 0) {
            await CommentReaction.deleteMany({ commentId: { $in: commentIds } });
          }
          await Comment.deleteMany({ postId: post._id });
          await Reaction.deleteMany({ postId: post._id });
          await Post.findByIdAndDelete(post._id);

          // Clean up notifications targeting the deleted post or its comments
          await deleteNotificationsForPost(post._id);

          // Log to ModerationAudit
          await ModerationAudit.create({
            admin: req.user!._id,
            action: 'delete_post',
            targetType: 'post',
            targetId: post._id,
            reason: report.reason,
            notes: resolutionNotes || 'Deleted via moderation report queue',
          }).catch((err) => console.warn('[ModerationAudit Error]:', err.message));
        }
      } else {
        // Comment or reply deletion
        const comment = await Comment.findById(report.targetId);
        if (comment) {
          if (comment.parentCommentId) {
            // Reply deletion: decrement parent comment's repliesCount
            await Comment.findByIdAndUpdate(comment.parentCommentId, { $inc: { repliesCount: -1 } });
            await CommentReaction.deleteMany({ commentId: comment._id });
            await Comment.findByIdAndDelete(comment._id);
            const parentPost = await Post.findById(comment.postId).select('commentsCount');
            if (parentPost && parentPost.commentsCount > 0) {
              await Post.findByIdAndUpdate(comment.postId, { $inc: { commentsCount: -1 } });
            }
            // Clean up notifications for this reply
            await deleteNotificationsForComments([comment._id]);
          } else {
            // Top-level comment deletion: cascade replies & reactions
            const replies = await Comment.find({ parentCommentId: comment._id }).select('_id');
            const allCommentIds = [comment._id, ...replies.map((r) => r._id)];
            await CommentReaction.deleteMany({ commentId: { $in: allCommentIds } });
            await Comment.deleteMany({ parentCommentId: comment._id });
            await Comment.findByIdAndDelete(comment._id);
            const parentPost = await Post.findById(comment.postId).select('commentsCount');
            if (parentPost) {
              await Post.findByIdAndUpdate(comment.postId, {
                commentsCount: Math.max(0, parentPost.commentsCount - allCommentIds.length),
              });
            }
            // Clean up notifications for top-level comment and its replies
            await deleteNotificationsForComments(allCommentIds);
          }

          // Log to ModerationAudit
          await ModerationAudit.create({
            admin: req.user!._id,
            action: 'delete_comment',
            targetType: 'comment',
            targetId: comment._id,
            reason: report.reason,
            notes: resolutionNotes || 'Deleted via moderation report queue',
          }).catch((err) => console.warn('[ModerationAudit Error]:', err.message));
        }
      }

      report.status = REPORT_STATUS.ACTION_TAKEN;
      report.actionTaken = 'deleted';
      report.resolutionNotes = resolutionNotes || 'Offending content was deleted following report review.';
      report.resolvedBy = req.user!._id;
      report.resolvedAt = new Date();
      report.reviewedBy = req.user!._id;
      report.reviewedAt = new Date();
      await report.save();
    } else if (action === 'dismiss') {
      // Dismiss without touching the content
      report.status = REPORT_STATUS.DISMISSED;
      report.actionTaken = 'none';
      report.resolutionNotes = resolutionNotes || 'Report dismissed by Super Admin (content does not violate guidelines).';
      report.resolvedBy = req.user!._id;
      report.resolvedAt = new Date();
      report.reviewedBy = req.user!._id;
      report.reviewedAt = new Date();
      await report.save();
    } else if (action === 'mark_reviewed') {
      // Mark as reviewed
      report.status = REPORT_STATUS.REVIEWED;
      report.resolutionNotes = resolutionNotes || 'Reviewed by Super Admin.';
      report.reviewedBy = req.user!._id;
      report.reviewedAt = new Date();
      await report.save();
    }

    // Broadcast updated pending count to Super Admins in real time via Socket.IO
    try {
      const io = getIO();
      const pendingCount = await ContentReport.countDocuments({ status: REPORT_STATUS.PENDING });
      io.to('role:superadmin').emit('report:resolved', {
        id: report._id.toString(),
        status: report.status,
        pendingCount,
      });
      io.to('role:superadmin').emit('report:count', { pendingCount });
    } catch {
      // Non-blocking
    }

    res.status(200).json({
      success: true,
      message: `Report resolved with action: ${action}`,
      data: {
        report: {
          id: report._id.toString(),
          status: report.status,
          actionTaken: report.actionTaken,
          resolutionNotes: report.resolutionNotes,
          resolvedAt: report.resolvedAt,
          reviewedAt: report.reviewedAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}
