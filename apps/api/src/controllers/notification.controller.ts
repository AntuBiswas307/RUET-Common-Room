import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { AuthRequest } from '../middleware/auth';
import { Notification } from '../models/Notification';
import { Comment } from '../models/Comment';
import { AppError } from '../middleware/errorHandler';
import { getIO } from '../sockets/chat.socket';
import { cleanOrphanedNotifications } from '../services/notification.service';

/**
 * Retrieves the signed-in user's notification list and total unread count.
 * Redacts any actor information for anonymous comments or replies.
 */
export async function getNotifications(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;

    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipient: userId })
        .populate('actor', 'displayName profilePictureUrl role department series')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      Notification.countDocuments({ recipient: userId, isRead: false }),
    ]);

    // Collect comment IDs that may need postId or parentCommentId populated
    const commentEntitiesNeedingLookup = notifications
      .filter((n: any) => n.entityType === 'comment' && (!n.postId || n.type === 'comment_reply'))
      .map((n: any) => n.entityId);

    let commentMap = new Map<string, any>();
    if (commentEntitiesNeedingLookup.length > 0) {
      const commentDocs = await Comment.find({
        _id: { $in: commentEntitiesNeedingLookup },
      }).select('_id postId parentCommentId isAnonymous');
      commentDocs.forEach((c) => {
        commentMap.set(c._id.toString(), c);
      });
    }

    const formatted = notifications.map((n: any) => {
      const matchedComment = commentMap.get(n.entityId?.toString());
      const isAnon =
        Boolean(n.isAnonymous) ||
        Boolean(matchedComment?.isAnonymous);
      const actorDoc = isAnon ? null : (n.actor || {});

      // Derive postId, commentId, replyId, parentCommentId if not explicitly stored
      let resolvedPostId = n.postId ? n.postId.toString() : undefined;
      let resolvedCommentId = n.commentId ? n.commentId.toString() : undefined;
      let resolvedReplyId = n.replyId ? n.replyId.toString() : undefined;
      let resolvedParentCommentId = n.parentCommentId ? n.parentCommentId.toString() : undefined;

      if (!resolvedPostId) {
        if (n.entityType === 'post') {
          resolvedPostId = n.entityId?.toString();
        } else if (matchedComment?.postId) {
          resolvedPostId = matchedComment.postId.toString();
        }
      }

      if (n.type === 'comment_reply') {
        resolvedReplyId = resolvedReplyId || n.entityId?.toString();
        resolvedParentCommentId = resolvedParentCommentId || matchedComment?.parentCommentId?.toString();
        resolvedCommentId = resolvedCommentId || resolvedParentCommentId;
      } else if (n.type === 'post_comment' || n.type === 'comment_like') {
        resolvedCommentId = resolvedCommentId || n.entityId?.toString();
      }

      return {
        id: n._id.toString(),
        recipientId: n.recipient.toString(),
        actor: isAnon
          ? {
              id: 'anonymous',
              displayName: 'An anonymous student',
              profilePictureUrl: '',
              role: 'student',
              department: '',
              series: '',
            }
          : {
              id: actorDoc?._id ? actorDoc._id.toString() : n.actor?.toString() || '',
              displayName: actorDoc?.displayName || 'RUET Student',
              profilePictureUrl: actorDoc?.profilePictureUrl || '',
              role: actorDoc?.role || 'student',
              department: actorDoc?.department || '',
              series: actorDoc?.series || '',
            },
        isAnonymous: isAnon,
        type: n.type,
        entityId: n.entityId,
        entityType: n.entityType,
        postId: resolvedPostId,
        commentId: resolvedCommentId,
        replyId: resolvedReplyId,
        parentCommentId: resolvedParentCommentId,
        content: isAnon && (n.type === 'post_comment' || n.type === 'comment_reply')
          ? (n.type === 'comment_reply' ? 'replied to your comment.' : 'commented on your post.')
          : n.content,
        isRead: n.isRead,
        createdAt: n.createdAt instanceof Date ? n.createdAt.toISOString() : n.createdAt,
      };
    });

    res.status(200).json({
      success: true,
      data: {
        notifications: formatted,
        unreadCount,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Marks a specific notification as read.
 */
export async function markNotificationRead(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid notification ID', 400, 'INVALID_ID');
    }

    const notif = await Notification.findOne({ _id: id, recipient: userId });
    if (!notif) {
      throw new AppError('Notification not found', 404, 'NOT_FOUND');
    }

    if (!notif.isRead) {
      notif.isRead = true;
      await notif.save();
    }

    const unreadCount = await Notification.countDocuments({ recipient: userId, isRead: false });

    try {
      const io = getIO();
      io.to(`user:${userId}`).emit('notification:count', { unreadCount });
    } catch {}

    res.status(200).json({
      success: true,
      message: 'Notification marked as read',
      data: {
        id: notif._id.toString(),
        isRead: true,
        unreadCount,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Marks a batch of displayed notifications as read (e.g. when opening notification panel).
 */
export async function markNotificationsBatchRead(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { ids } = req.body;

    if (Array.isArray(ids) && ids.length > 0) {
      const validIds = ids.filter((id: string) => mongoose.Types.ObjectId.isValid(id));
      await Notification.updateMany(
        { _id: { $in: validIds }, recipient: userId, isRead: false },
        { $set: { isRead: true } }
      );
    }

    const unreadCount = await Notification.countDocuments({ recipient: userId, isRead: false });

    try {
      const io = getIO();
      io.to(`user:${userId}`).emit('notification:count', { unreadCount });
    } catch {}

    res.status(200).json({
      success: true,
      message: 'Notifications marked as read',
      data: {
        unreadCount,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Marks all notifications for the authenticated user as read.
 */
export async function markAllNotificationsRead(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;

    await Notification.updateMany({ recipient: userId, isRead: false }, { $set: { isRead: true } });

    try {
      const io = getIO();
      io.to(`user:${userId}`).emit('notification:count', { unreadCount: 0 });
    } catch {}

    res.status(200).json({
      success: true,
      message: 'All notifications marked as read',
      data: {
        unreadCount: 0,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Deletes a single notification belonging to the authenticated user.
 */
export async function deleteNotification(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid notification ID', 400, 'INVALID_ID');
    }

    const notif = await Notification.findById(id);
    if (!notif) {
      throw new AppError('Notification not found', 404, 'NOT_FOUND');
    }

    if (notif.recipient.toString() !== userId) {
      throw new AppError('Forbidden. Cannot delete another user\'s notification.', 403, 'FORBIDDEN');
    }

    await Notification.findByIdAndDelete(id);

    const unreadCount = await Notification.countDocuments({ recipient: userId, isRead: false });

    try {
      const io = getIO();
      io.to(`user:${userId}`).emit('notification:count', { unreadCount });
      io.to(`user:${userId}`).emit('notification:deleted', { notificationId: id, unreadCount });
    } catch {}

    res.status(200).json({
      success: true,
      message: 'Notification deleted successfully',
      data: {
        id,
        unreadCount,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Deletes all notifications for the authenticated user.
 */
export async function deleteAllNotifications(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.id;

    await Notification.deleteMany({ recipient: userId });

    try {
      const io = getIO();
      io.to(`user:${userId}`).emit('notification:count', { unreadCount: 0 });
      io.to(`user:${userId}`).emit('notification:cleared', {});
    } catch {}

    res.status(200).json({
      success: true,
      message: 'All notifications deleted successfully',
      data: {
        unreadCount: 0,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Historical notification cleanup to safely prune orphaned records
 * pointing to deleted content or removed reactions.
 */
export async function cleanupNotifications(
  _req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const result = await cleanOrphanedNotifications();
    res.status(200).json({
      success: true,
      message: 'Historical orphaned notifications cleanup completed.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

