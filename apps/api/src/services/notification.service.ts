import mongoose, { Types } from 'mongoose';
import { Notification } from '../models/Notification';
import { Post } from '../models/Post';
import { Comment } from '../models/Comment';
import { Reaction } from '../models/Reaction';
import { CommentReaction } from '../models/CommentReaction';
import { User } from '../models/User';
import { getIO } from '../sockets/chat.socket';

export interface CreateNotificationParams {
  recipientId: string | Types.ObjectId;
  actorId: string | Types.ObjectId;
  type: 'post_like' | 'post_comment' | 'comment_reply' | 'message_received' | 'comment_like';
  entityId: string | Types.ObjectId;
  entityType: 'post' | 'comment' | 'conversation';
  content: string;
  isAnonymous?: boolean;
  postId?: string | Types.ObjectId;
  commentId?: string | Types.ObjectId;
  replyId?: string | Types.ObjectId;
  parentCommentId?: string | Types.ObjectId;
}

/**
 * Creates an in-app notification with strict de-duplication, self-notification prevention,
 * distinct comment/reply notification generation, and real-time Socket.IO dispatch.
 */
export async function createInAppNotification(params: CreateNotificationParams) {
  try {
    if (mongoose.connection.readyState !== 1) {
      return null;
    }

    const recipientStr = params.recipientId.toString();
    const actorStr = params.actorId.toString();

    // 1. Never notify oneself
    if (recipientStr === actorStr) {
      return null;
    }

    const entityStr = params.entityId.toString();
    const isAnonymous = Boolean(params.isAnonymous);
    const postIdStr = params.postId?.toString();
    const commentIdStr = params.commentId?.toString();
    const replyIdStr = params.replyId?.toString();
    const parentCommentIdStr = params.parentCommentId?.toString();

    // 2. De-duplication / Idempotency handling:
    // - Messages: group repeated messages by conversation into a single notification item
    // - Likes: deduplicate repeat likes on same post/comment
    // - Comments: create separate notification for EVERY distinct comment, deduplicating only by commentId
    // - Replies: create separate notification for EVERY distinct reply, deduplicating only by replyId
    let existing = null;

    if (params.type === 'message_received') {
      existing = await Notification.findOne({
        recipient: params.recipientId,
        type: 'message_received',
        entityId: entityStr,
      });
      if (existing) {
        existing.isRead = false;
        existing.actor = params.actorId as any;
        existing.content = params.content;
        existing.isAnonymous = false;
        (existing as any).createdAt = new Date();
        await existing.save();
      }
    } else if (params.type === 'post_like') {
      existing = await Notification.findOne({
        recipient: params.recipientId,
        actor: params.actorId,
        type: 'post_like',
        entityId: entityStr,
      });
      if (existing) {
        existing.isRead = false;
        (existing as any).createdAt = new Date();
        await existing.save();
      }
    } else if (params.type === 'comment_like') {
      existing = await Notification.findOne({
        recipient: params.recipientId,
        actor: params.actorId,
        type: 'comment_like',
        entityId: entityStr,
      });
      if (existing) {
        existing.isRead = false;
        (existing as any).createdAt = new Date();
        await existing.save();
      }
    } else if (params.type === 'post_comment') {
      // Idempotency check: prevent duplicate notifications on retry of the exact same comment
      const targetCommentId = commentIdStr || entityStr;
      existing = await Notification.findOne({
        recipient: params.recipientId,
        type: 'post_comment',
        $or: [{ commentId: targetCommentId }, { entityId: targetCommentId }],
      });
    } else if (params.type === 'comment_reply') {
      // Idempotency check: prevent duplicate notifications on retry of the exact same reply
      const targetReplyId = replyIdStr || entityStr;
      existing = await Notification.findOne({
        recipient: params.recipientId,
        type: 'comment_reply',
        $or: [{ replyId: targetReplyId }, { entityId: targetReplyId }],
      });
    }

    const notif =
      existing ||
      (await Notification.create({
        recipient: params.recipientId,
        actor: params.actorId,
        type: params.type,
        entityId: entityStr,
        entityType: params.entityType,
        postId: postIdStr || (params.entityType === 'post' ? entityStr : undefined),
        commentId: commentIdStr || (params.type === 'post_comment' ? entityStr : undefined),
        replyId: replyIdStr || (params.type === 'comment_reply' ? entityStr : undefined),
        parentCommentId: parentCommentIdStr,
        content: params.content,
        isAnonymous,
      }));

    // 3. Populate actor details for client rendering (strictly redacted if anonymous)
    let actorPayload;
    if (isAnonymous) {
      actorPayload = {
        id: 'anonymous',
        displayName: 'An anonymous student',
        profilePictureUrl: '',
        role: 'student',
        department: '',
        series: '',
      };
    } else {
      const actor = await User.findById(params.actorId).select(
        'displayName profilePictureUrl role department series'
      );
      actorPayload = {
        id: actor?._id.toString() || actorStr,
        displayName: actor?.displayName || 'RUET Student',
        profilePictureUrl: actor?.profilePictureUrl || '',
        role: actor?.role || 'student',
        department: actor?.department || '',
        series: actor?.series || '',
      };
    }

    const payload = {
      id: notif._id.toString(),
      recipientId: recipientStr,
      actor: actorPayload,
      type: params.type,
      entityId: entityStr,
      entityType: params.entityType,
      postId: notif.postId ? notif.postId.toString() : (params.entityType === 'post' ? entityStr : undefined),
      commentId: notif.commentId ? notif.commentId.toString() : undefined,
      replyId: notif.replyId ? notif.replyId.toString() : undefined,
      parentCommentId: notif.parentCommentId ? notif.parentCommentId.toString() : undefined,
      content: params.content,
      isAnonymous,
      isRead: false,
      createdAt: notif.createdAt.toISOString(),
    };

    // 4. Real-time Socket.IO dispatch to recipient's room
    try {
      const io = getIO();
      io.to(`user:${recipientStr}`).emit('notification:new', payload);

      // Emit updated notification unread count
      const unreadCount = await Notification.countDocuments({
        recipient: params.recipientId,
        isRead: false,
      });
      io.to(`user:${recipientStr}`).emit('notification:count', { unreadCount });
    } catch {
      // Socket not initialized (e.g. in standalone unit test runner)
    }

    return notif;
  } catch (err) {
    console.warn('[Notification] Failed to create notification:', err);
    return null;
  }
}

/**
 * Deletes notification associated with a specific removed reaction.
 * Strictly verifies recipientId, actorId, and target entity/post ID so only
 * the removing user's reaction notification is removed.
 * Accurately updates unread count and dispatches real-time Socket.IO updates.
 */
export async function deleteReactionNotification(params: {
  recipientId: string | Types.ObjectId;
  actorId: string | Types.ObjectId;
  type: 'post_like' | 'comment_like';
  entityId: string | Types.ObjectId;
}): Promise<number> {
  try {
    if (mongoose.connection.readyState !== 1) {
      return 0;
    }

    const recipientStr = params.recipientId.toString();
    const actorStr = params.actorId.toString();
    const entityStr = params.entityId.toString();
    const entityObj = Types.ObjectId.isValid(entityStr) ? new Types.ObjectId(entityStr) : entityStr;

    const query: any = {
      recipient: params.recipientId,
      actor: params.actorId,
      type: params.type,
    };

    if (params.type === 'post_like') {
      query.$or = [
        { entityId: { $in: [entityStr, entityObj] } },
        { postId: { $in: [entityStr, entityObj] } },
      ];
    } else {
      query.$or = [
        { entityId: { $in: [entityStr, entityObj] } },
        { commentId: { $in: [entityStr, entityObj] } },
        { replyId: { $in: [entityStr, entityObj] } },
      ];
    }

    const matching = await Notification.find(query);
    if (matching.length === 0) return 0;

    const deletedIds = matching.map((n) => n._id.toString());
    await Notification.deleteMany({ _id: { $in: matching.map((n) => n._id) } });

    // Recalculate true unread count from database
    const unreadCount = await Notification.countDocuments({
      recipient: params.recipientId,
      isRead: false,
    });

    try {
      const io = getIO();
      io.to(`user:${recipientStr}`).emit('notification:count', { unreadCount });
      for (const notifId of deletedIds) {
        io.to(`user:${recipientStr}`).emit('notification:deleted', {
          notificationId: notifId,
          unreadCount,
        });
      }
    } catch {}

    return matching.length;
  } catch (err) {
    console.warn('[Notification] Failed to delete reaction notification:', err);
    return 0;
  }
}

/**
 * Deletes all notifications associated with one or more deleted comments or replies.
 * Handles both notifications generated FOR the comments (e.g. post_comment, comment_reply)
 * and notifications targeting them (e.g. comment_like, replies to the comment).
 * Groups by recipient and dispatches real-time Socket.IO updates for accurate unread counts.
 */
export async function deleteNotificationsForComments(
  commentIds: (string | Types.ObjectId)[]
): Promise<number> {
  try {
    if (!commentIds || commentIds.length === 0 || mongoose.connection.readyState !== 1) return 0;

    const idStrs = commentIds.map((id) => id.toString());
    const idObjects = idStrs
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    const allSearchIds = [...idStrs, ...idObjects];

    const query = {
      $or: [
        { commentId: { $in: allSearchIds } },
        { replyId: { $in: allSearchIds } },
        { parentCommentId: { $in: allSearchIds } },
        {
          entityType: 'comment',
          entityId: { $in: allSearchIds },
        },
      ],
    };

    const matching = await Notification.find(query);
    if (matching.length === 0) return 0;

    const recipientMap = new Map<string, string[]>();
    for (const notif of matching) {
      const recId = notif.recipient.toString();
      if (!recipientMap.has(recId)) {
        recipientMap.set(recId, []);
      }
      recipientMap.get(recId)!.push(notif._id.toString());
    }

    await Notification.deleteMany({ _id: { $in: matching.map((n) => n._id) } });

    // Recompute accurate unread counts and dispatch real-time events to all affected recipients
    for (const [recId, deletedIds] of recipientMap.entries()) {
      const unreadCount = await Notification.countDocuments({
        recipient: recId,
        isRead: false,
      });

      try {
        const io = getIO();
        io.to(`user:${recId}`).emit('notification:count', { unreadCount });
        for (const notifId of deletedIds) {
          io.to(`user:${recId}`).emit('notification:deleted', {
            notificationId: notifId,
            unreadCount,
          });
        }
      } catch {}
    }

    return matching.length;
  } catch (err) {
    console.warn('[Notification] Failed to delete notifications for comments:', err);
    return 0;
  }
}

/**
 * Deletes all notifications associated with a deleted post, including notifications
 * targeting its comments, replies, and reactions.
 */
export async function deleteNotificationsForPost(
  postId: string | Types.ObjectId
): Promise<number> {
  try {
    if (!postId || mongoose.connection.readyState !== 1) return 0;

    // 1. Clean up notifications for all comments/replies of this post
    const comments = await Comment.find({ postId }).select('_id');
    const commentIds = comments.map((c) => c._id);
    let totalDeleted = 0;
    if (commentIds.length > 0) {
      totalDeleted += await deleteNotificationsForComments(commentIds);
    }

    // 2. Clean up notifications targeting the post itself
    const postIdStr = postId.toString();
    const postIdObj = Types.ObjectId.isValid(postIdStr) ? new Types.ObjectId(postIdStr) : postIdStr;

    const postQuery = {
      $or: [
        { postId: { $in: [postIdStr, postIdObj] } },
        { entityType: 'post', entityId: { $in: [postIdStr, postIdObj] } },
      ],
    };

    const matching = await Notification.find(postQuery);
    if (matching.length === 0) return totalDeleted;

    const recipientMap = new Map<string, string[]>();
    for (const notif of matching) {
      const recId = notif.recipient.toString();
      if (!recipientMap.has(recId)) {
        recipientMap.set(recId, []);
      }
      recipientMap.get(recId)!.push(notif._id.toString());
    }

    await Notification.deleteMany({ _id: { $in: matching.map((n) => n._id) } });
    totalDeleted += matching.length;

    for (const [recId, deletedIds] of recipientMap.entries()) {
      const unreadCount = await Notification.countDocuments({
        recipient: recId,
        isRead: false,
      });

      try {
        const io = getIO();
        io.to(`user:${recId}`).emit('notification:count', { unreadCount });
        for (const notifId of deletedIds) {
          io.to(`user:${recId}`).emit('notification:deleted', {
            notificationId: notifId,
            unreadCount,
          });
        }
      } catch {}
    }

    return totalDeleted;
  } catch (err) {
    console.warn('[Notification] Failed to delete notifications for post:', err);
    return 0;
  }
}

/**
 * Safely prunes historical orphaned notifications whose underlying post, comment, or reaction
 * no longer exists in the database. Preserves unrelated notifications and user data.
 */
export async function cleanOrphanedNotifications(): Promise<{ deletedCount: number }> {
  try {
    if (mongoose.connection.readyState !== 1) {
      return { deletedCount: 0 };
    }

    const notifications = await Notification.find({
      type: { $in: ['post_like', 'comment_like', 'post_comment', 'comment_reply'] },
    }).lean();

    if (notifications.length === 0) {
      return { deletedCount: 0 };
    }

    // Collect all referenced post and comment IDs
    const postIdsToCheck = new Set<string>();
    const commentIdsToCheck = new Set<string>();

    for (const n of notifications as any[]) {
      if (n.postId) postIdsToCheck.add(n.postId.toString());
      if (n.entityType === 'post' && n.entityId) postIdsToCheck.add(n.entityId.toString());
      if (n.commentId) commentIdsToCheck.add(n.commentId.toString());
      if (n.replyId) commentIdsToCheck.add(n.replyId.toString());
      if (n.parentCommentId) commentIdsToCheck.add(n.parentCommentId.toString());
      if (n.entityType === 'comment' && n.entityId) commentIdsToCheck.add(n.entityId.toString());
    }

    const [existingPosts, existingComments] = await Promise.all([
      Post.find({ _id: { $in: Array.from(postIdsToCheck).filter((id) => Types.ObjectId.isValid(id)) } })
        .select('_id')
        .lean(),
      Comment.find({ _id: { $in: Array.from(commentIdsToCheck).filter((id) => Types.ObjectId.isValid(id)) } })
        .select('_id')
        .lean(),
    ]);

    const existingPostIdSet = new Set(existingPosts.map((p: any) => p._id.toString()));
    const existingCommentIdSet = new Set(existingComments.map((c: any) => c._id.toString()));

    const orphanedIds: Types.ObjectId[] = [];
    const affectedRecipients = new Set<string>();

    // Also check active reactions for like notifications
    const postLikesToCheck = notifications.filter((n: any) => n.type === 'post_like');
    const commentLikesToCheck = notifications.filter((n: any) => n.type === 'comment_like');

    let activePostReactions = new Set<string>();
    if (postLikesToCheck.length > 0) {
      const reactions = await Reaction.find({
        type: 'like',
        userId: { $in: postLikesToCheck.map((n: any) => n.actor) },
      }).lean();
      reactions.forEach((r: any) => {
        activePostReactions.add(`${r.userId.toString()}:${r.postId.toString()}`);
      });
    }

    let activeCommentReactions = new Set<string>();
    if (commentLikesToCheck.length > 0) {
      const cReactions = await CommentReaction.find({
        userId: { $in: commentLikesToCheck.map((n: any) => n.actor) },
      }).lean();
      cReactions.forEach((cr: any) => {
        activeCommentReactions.add(`${cr.userId.toString()}:${cr.commentId.toString()}`);
      });
    }

    for (const n of notifications as any[]) {
      let isOrphaned = false;

      const pId = n.postId ? n.postId.toString() : (n.entityType === 'post' ? n.entityId?.toString() : null);
      if (pId && !existingPostIdSet.has(pId)) {
        isOrphaned = true;
      }

      if (!isOrphaned && n.entityType === 'comment') {
        const cId = n.entityId?.toString();
        if (cId && !existingCommentIdSet.has(cId)) {
          isOrphaned = true;
        }
      }

      if (!isOrphaned && n.commentId && !existingCommentIdSet.has(n.commentId.toString())) {
        isOrphaned = true;
      }

      if (!isOrphaned && n.replyId && !existingCommentIdSet.has(n.replyId.toString())) {
        isOrphaned = true;
      }

      // Check removed reactions
      if (!isOrphaned && n.type === 'post_like' && pId) {
        const key = `${n.actor.toString()}:${pId}`;
        if (!activePostReactions.has(key)) {
          isOrphaned = true;
        }
      }

      if (!isOrphaned && n.type === 'comment_like') {
        const cId = n.commentId ? n.commentId.toString() : n.entityId?.toString();
        if (cId) {
          const key = `${n.actor.toString()}:${cId}`;
          if (!activeCommentReactions.has(key)) {
            isOrphaned = true;
          }
        }
      }

      if (isOrphaned) {
        orphanedIds.push(n._id);
        affectedRecipients.add(n.recipient.toString());
      }
    }

    if (orphanedIds.length > 0) {
      await Notification.deleteMany({ _id: { $in: orphanedIds } });

      for (const recId of affectedRecipients) {
        const unreadCount = await Notification.countDocuments({
          recipient: recId,
          isRead: false,
        });
        try {
          const io = getIO();
          io.to(`user:${recId}`).emit('notification:count', { unreadCount });
        } catch {}
      }
    }

    return { deletedCount: orphanedIds.length };
  } catch (err) {
    console.warn('[Notification] Failed to clean orphaned notifications:', err);
    return { deletedCount: 0 };
  }
}

