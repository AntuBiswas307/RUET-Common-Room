import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Conversation } from '../models/Conversation';
import { Message } from '../models/Message';
import { User } from '../models/User';
import { Notification } from '../models/Notification';
import { createInAppNotification } from '../services/notification.service';
import { AuthRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { getIO } from '../sockets/chat.socket';
import { countUserUnreadMessages } from '../services/chat.service';

export { countUserUnreadMessages };

function getUserClearedAt(clearedAt: any, userKey: string): Date | undefined {
  if (!clearedAt) return undefined;
  const raw = clearedAt instanceof Map ? clearedAt.get(userKey) : clearedAt[userKey];
  if (!raw) return undefined;
  const parsed = new Date(raw);
  return isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * Format lastMessage subdocument for API responses, hiding messages prior to user's clearedAt
 */
function formatLastMessage(lastMessage?: any, userClearedAt?: Date) {
  if (!lastMessage || !lastMessage.content) return undefined;
  if (userClearedAt && lastMessage.createdAt) {
    const msgDate = new Date(lastMessage.createdAt);
    if (!isNaN(msgDate.getTime()) && msgDate.getTime() <= userClearedAt.getTime()) {
      return undefined;
    }
  }
  return {
    id: lastMessage.messageId?.toString() || '',
    senderId: lastMessage.senderId?.toString() || '',
    content: lastMessage.content,
    createdAt: lastMessage.createdAt ? new Date(lastMessage.createdAt).toISOString() : new Date().toISOString(),
  };
}

/**
 * Get total unread message count across all conversations for current student
 */
export async function getUnreadMessageCount(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const unreadCount = await countUserUnreadMessages(req.user._id);

    res.status(200).json({
      success: true,
      data: { unreadCount },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get all conversations for current student
 */
export async function getConversations(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const conversations = await Conversation.find({
      participants: req.user._id,
      deletedBy: { $ne: req.user._id },
    })
      .sort({ updatedAt: -1 })
      .populate('participants', 'displayName profilePictureUrl department series role');

    const userKey = req.user._id.toString();

    res.status(200).json({
      success: true,
      data: {
        conversations: conversations.map((c) => {
          const unread =
            c.unreadCounts instanceof Map
              ? c.unreadCounts.get(userKey)
              : (c.unreadCounts as any)?.[userKey];

          const formattedParticipants = (c.participants || []).map((p: any) => ({
            id: p._id ? p._id.toString() : p.toString(),
            displayName: p.displayName || 'RUET Student',
            profilePictureUrl: p.profilePictureUrl || '',
            department: p.department || '',
            series: p.series || '',
            role: p.role || 'student',
          }));

          const otherParticipant =
            formattedParticipants.find((p: any) => p.id !== userKey) ||
            formattedParticipants[0] || {
              id: 'unknown',
              displayName: 'RUET Student',
              profilePictureUrl: '',
              role: 'student',
            };

          const isMuted =
            Array.isArray(c.mutedBy) &&
            c.mutedBy.some((id: any) => id.toString() === userKey);

          const userClearedAt = getUserClearedAt(c.clearedAt, userKey);

          return {
            id: c._id.toString(),
            participants: formattedParticipants,
            otherParticipant,
            lastMessage: formatLastMessage(c.lastMessage, userClearedAt),
            unreadCount: unread || 0,
            isMuted,
            updatedAt: c.updatedAt,
            createdAt: c.createdAt,
          };
        }),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get a single conversation by ID
 */
export async function getConversationById(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid conversation ID.', 400, 'INVALID_CONVERSATION_ID');
    }

    const conversation = await Conversation.findById(id).populate(
      'participants',
      'displayName profilePictureUrl department series role'
    );

    if (!conversation) {
      throw new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND');
    }

    const isParticipant = conversation.participants.some(
      (p: any) => (p._id || p).toString() === req.user!._id.toString()
    );

    if (!isParticipant) {
      throw new AppError('Forbidden. You are not a member of this conversation.', 403, 'FORBIDDEN');
    }

    // Reset unread count for this user
    const userKey = req.user._id.toString();
    if (conversation.unreadCounts) {
      if (conversation.unreadCounts instanceof Map) {
        conversation.unreadCounts.set(userKey, 0);
      } else {
        (conversation.unreadCounts as any)[userKey] = 0;
      }
      await conversation.save();
    }

    // Mark messages as read
    await Message.updateMany(
      { conversationId: conversation._id, readBy: { $ne: req.user._id } },
      { $addToSet: { readBy: req.user._id } }
    );

    const userClearedAt = getUserClearedAt(conversation.clearedAt, userKey);

    res.status(200).json({
      success: true,
      data: {
        conversation: {
          id: conversation._id.toString(),
          participants: conversation.participants,
          lastMessage: formatLastMessage(conversation.lastMessage, userClearedAt),
          unreadCount: 0,
          updatedAt: conversation.updatedAt,
          createdAt: conversation.createdAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get or start a 1-to-1 conversation with another student
 */
export async function getOrCreateConversation(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { recipientId } = req.body;
    if (!recipientId || !mongoose.Types.ObjectId.isValid(recipientId)) {
      throw new AppError('Valid recipientId is required.', 400, 'INVALID_RECIPIENT_ID');
    }

    if (recipientId === req.user._id.toString()) {
      throw new AppError('You cannot start a conversation with yourself.', 400, 'SELF_CHAT_NOT_ALLOWED');
    }

    const recipient = await User.findById(recipientId);
    if (!recipient) {
      throw new AppError('Recipient student not found.', 404, 'USER_NOT_FOUND');
    }

    // Find existing conversation between the two participants
    let conversation = await Conversation.findOne({
      participants: { $all: [req.user._id, recipient._id], $size: 2 },
    }).populate('participants', 'displayName profilePictureUrl department series role');

    if (!conversation) {
      conversation = await Conversation.create({
        participants: [req.user._id, recipient._id],
        unreadCounts: {},
      });
      await conversation.populate('participants', 'displayName profilePictureUrl department series role');
    }

    const userKey = req.user._id.toString();
    const userClearedAt = getUserClearedAt(conversation.clearedAt, userKey);

    res.status(200).json({
      success: true,
      data: {
        conversation: {
          id: conversation._id.toString(),
          participants: conversation.participants,
          lastMessage: formatLastMessage(conversation.lastMessage, userClearedAt),
          unreadCount: 0,
          updatedAt: conversation.updatedAt,
          createdAt: conversation.createdAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get messages in a conversation (paginated/ordered chronologically)
 */
export async function getConversationMessages(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { id: conversationId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      throw new AppError('Invalid conversation ID.', 400, 'INVALID_CONVERSATION_ID');
    }

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND');
    }

    // Verify requesting student is a participant
    const isParticipant = conversation.participants.some(
      (p) => p.toString() === req.user!._id.toString()
    );
    if (!isParticipant) {
      throw new AppError('Forbidden. You are not a member of this conversation.', 403, 'FORBIDDEN');
    }

    // Reset unread count for current user
    const userKey = req.user._id.toString();
    if (conversation.unreadCounts) {
      if (conversation.unreadCounts instanceof Map) {
        conversation.unreadCounts.set(userKey, 0);
      } else {
        (conversation.unreadCounts as any)[userKey] = 0;
      }
      await conversation.save();
    }

    // Mark unread incoming messages as read by current user
    const now = new Date();
    const updateResult = await Message.updateMany(
      {
        conversationId: conversation._id,
        sender: { $ne: req.user._id },
        readBy: { $ne: req.user._id },
      },
      {
        $addToSet: { readBy: req.user._id },
        $set: { readAt: now },
      }
    );

    // Also mark in-app message notifications for this conversation as read
    await Notification.updateMany(
      {
        recipient: req.user._id,
        type: 'message_received',
        entityId: conversation._id.toString(),
        isRead: false,
      },
      { $set: { isRead: true } }
    );

    if (updateResult.modifiedCount > 0) {
      try {
        const io = getIO();
        io.to(`conversation:${conversationId}`).emit('messages_marked_read', {
          conversationId,
          readerId: userKey,
          readAt: now.toISOString(),
        });
        const unreadCount = await countUserUnreadMessages(req.user._id);
        io.to(`user:${userKey}`).emit('unread_messages_count', { unreadCount });
        const notifUnread = await Notification.countDocuments({
          recipient: req.user._id,
          isRead: false,
        });
        io.to(`user:${userKey}`).emit('notification:count', { unreadCount: notifUnread });
      } catch {
        // Socket.IO may not be running in tests
      }
    }

    const userClearedAt = getUserClearedAt(conversation.clearedAt, userKey);
    const messageQuery: Record<string, any> = { conversationId: conversation._id };
    if (userClearedAt) {
      messageQuery.createdAt = { $gt: userClearedAt };
    }

    const messages = await Message.find(messageQuery)
      .sort({ createdAt: 1 })
      .limit(100)
      .populate('sender', 'displayName profilePictureUrl role');

    res.status(200).json({
      success: true,
      data: {
        messages: messages.map((m) => {
          const senderObj = m.sender as any;
          const senderId = senderObj?._id ? senderObj._id.toString() : (senderObj?.toString() || 'deleted');
          const readByList = (m.readBy || []).map((r: any) => r.toString());
          const isSeen = readByList.some((rId: string) => rId !== senderId);

          return {
            id: m._id.toString(),
            conversationId: m.conversationId.toString(),
            senderId,
            sender: senderObj || { id: 'deleted', displayName: 'Deleted Student' },
            content: m.content,
            readBy: readByList,
            readAt: m.readAt ? m.readAt.toISOString() : undefined,
            status: (isSeen ? 'seen' : 'sent') as 'sent' | 'seen',
            createdAt: m.createdAt,
          };
        }),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Send a message via REST API
 */
export async function sendMessageRest(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { id: conversationId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      throw new AppError('Invalid conversation ID.', 400, 'INVALID_CONVERSATION_ID');
    }

    const { content } = req.body;
    const trimmed = typeof content === 'string' ? content.trim() : '';

    if (!trimmed) {
      throw new AppError('Message content cannot be empty.', 400, 'EMPTY_MESSAGE');
    }

    if (trimmed.length > 2000) {
      throw new AppError('Message cannot exceed 2000 characters.', 400, 'MESSAGE_TOO_LONG');
    }

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND');
    }

    const isParticipant = conversation.participants.some(
      (p) => p.toString() === req.user!._id.toString()
    );
    if (!isParticipant) {
      throw new AppError('Forbidden. You are not a participant in this conversation.', 403, 'FORBIDDEN');
    }

    const message = await Message.create({
      conversationId: conversation._id,
      sender: req.user._id,
      content: trimmed,
      readBy: [req.user._id],
    });

    conversation.lastMessage = {
      messageId: message._id as any,
      senderId: req.user._id as any,
      content: trimmed.slice(0, 100),
      createdAt: new Date(),
    };

    // Increment recipient's unread count
    const recipient = conversation.participants.find(
      (p) => p.toString() !== req.user!._id.toString()
    );
    if (recipient) {
      const recStr = recipient.toString();
      const currentCount =
        conversation.unreadCounts instanceof Map
          ? conversation.unreadCounts.get(recStr) || 0
          : (conversation.unreadCounts as any)?.[recStr] || 0;

      if (!conversation.unreadCounts || !(conversation.unreadCounts instanceof Map)) {
        conversation.unreadCounts = new Map();
      }
      conversation.unreadCounts.set(recStr, currentCount + 1);
    }

    await conversation.save();
    await message.populate('sender', 'displayName profilePictureUrl role');

    const payload = {
      id: message._id.toString(),
      conversationId,
      senderId: req.user._id.toString(),
      sender: {
        id: req.user._id.toString(),
        displayName: req.user.displayName,
        profilePictureUrl: req.user.profilePictureUrl,
        role: req.user.role,
      },
      content: message.content,
      readBy: [req.user._id.toString()],
      status: 'sent' as const,
      createdAt: message.createdAt.toISOString(),
    };

    // Restore conversation for both sender (if reopened after delete) and recipient
    const restoreIds = recipient ? [req.user._id, recipient] : [req.user._id];
    await Conversation.findByIdAndUpdate(conversationId, {
      $pull: { deletedBy: { $in: restoreIds } },
    });

    const isMuted =
      recipient &&
      Array.isArray(conversation.mutedBy) &&
      conversation.mutedBy.some((id) => id.toString() === recipient.toString());

    // Create in-app notification if conversation is not muted
    if (recipient && !isMuted) {
      await createInAppNotification({
        recipientId: recipient.toString(),
        actorId: req.user._id.toString(),
        type: 'message_received',
        entityId: conversationId,
        entityType: 'conversation',
        content: `sent you new messages`,
      });
    }

    // Broadcast message via Socket.IO if active
    try {
      const io = getIO();
      // Broadcast to room
      io.to(`conversation:${conversationId}`).emit('receive_message', payload);

      // Notify recipient in their personal room
      if (recipient) {
        io.to(`user:${recipient.toString()}`).emit('conversation_updated', {
          conversationId,
          lastMessage: payload,
          unreadCountIncrement: 1,
        });

        const recipientUnreadCount = await countUserUnreadMessages(recipient);
        io.to(`user:${recipient.toString()}`).emit('unread_messages_count', {
          unreadCount: recipientUnreadCount,
        });
      }
    } catch {
      // Socket.IO may not be running in isolated test mode
    }

    res.status(201).json({
      success: true,
      data: {
        message: {
          id: message._id.toString(),
          conversationId: message.conversationId.toString(),
          senderId: req.user._id.toString(),
          sender: message.sender,
          content: message.content,
          readBy: [req.user._id.toString()],
          status: 'sent',
          createdAt: message.createdAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Mark all messages in a conversation as read for the current user
 */
export async function markConversationRead(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { id: conversationId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      throw new AppError('Invalid conversation ID.', 400, 'INVALID_CONVERSATION_ID');
    }

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND');
    }

    const isParticipant = conversation.participants.some(
      (p) => p.toString() === req.user!._id.toString()
    );
    if (!isParticipant) {
      throw new AppError('Forbidden. You are not a participant in this conversation.', 403, 'FORBIDDEN');
    }

    const userKey = req.user._id.toString();
    if (conversation.unreadCounts) {
      if (conversation.unreadCounts instanceof Map) {
        conversation.unreadCounts.set(userKey, 0);
      } else {
        (conversation.unreadCounts as any)[userKey] = 0;
      }
      await conversation.save();
    }

    const now = new Date();
    await Message.updateMany(
      {
        conversationId: conversation._id,
        sender: { $ne: req.user._id },
        readBy: { $ne: req.user._id },
      },
      {
        $addToSet: { readBy: req.user._id },
        $set: { readAt: now },
      }
    );

    // Also mark in-app message notifications for this conversation as read
    await Notification.updateMany(
      {
        recipient: req.user._id,
        type: 'message_received',
        entityId: conversationId,
        isRead: false,
      },
      { $set: { isRead: true } }
    );

    try {
      const io = getIO();
      io.to(`conversation:${conversationId}`).emit('messages_marked_read', {
        conversationId,
        readerId: userKey,
        readAt: now.toISOString(),
      });
      const unreadCount = await countUserUnreadMessages(req.user._id);
      io.to(`user:${userKey}`).emit('unread_messages_count', { unreadCount });
      const notifUnread = await Notification.countDocuments({
        recipient: req.user._id,
        isRead: false,
      });
      io.to(`user:${userKey}`).emit('notification:count', { unreadCount: notifUnread });
    } catch {
      // Socket.IO may not be active
    }

    res.status(200).json({
      success: true,
      message: 'Conversation marked as read.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Mute or unmute notifications for a conversation (per-user)
 */
export async function toggleMuteConversation(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { id: conversationId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      throw new AppError('Invalid conversation ID.', 400, 'INVALID_CONVERSATION_ID');
    }

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND');
    }

    const isParticipant = conversation.participants.some(
      (p) => p.toString() === req.user!._id.toString()
    );
    if (!isParticipant) {
      throw new AppError('Forbidden. You are not a participant in this conversation.', 403, 'FORBIDDEN');
    }

    const userKey = req.user._id.toString();
    const currentlyMuted =
      Array.isArray(conversation.mutedBy) &&
      conversation.mutedBy.some((id) => id.toString() === userKey);

    let shouldMute: boolean;
    if (typeof req.body?.muted === 'boolean') {
      shouldMute = req.body.muted;
    } else {
      shouldMute = !currentlyMuted;
    }

    if (shouldMute) {
      await Conversation.findByIdAndUpdate(conversationId, {
        $addToSet: { mutedBy: req.user._id },
      });
    } else {
      await Conversation.findByIdAndUpdate(conversationId, {
        $pull: { mutedBy: req.user._id },
      });
    }

    res.status(200).json({
      success: true,
      message: shouldMute ? 'Conversation muted.' : 'Conversation unmuted.',
      data: {
        id: conversationId,
        isMuted: shouldMute,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Delete a conversation from the current user's chat list (per-user soft delete)
 */
export async function deleteConversation(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { id: conversationId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      throw new AppError('Invalid conversation ID.', 400, 'INVALID_CONVERSATION_ID');
    }

    const conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND');
    }

    const isParticipant = conversation.participants.some(
      (p) => p.toString() === req.user!._id.toString()
    );
    if (!isParticipant) {
      throw new AppError('Forbidden. You are not a participant in this conversation.', 403, 'FORBIDDEN');
    }

    const now = new Date();
    const userKey = req.user._id.toString();

    // Atomically hide conversation for this user, record per-user clear timestamp, and reset unread count
    await Conversation.findByIdAndUpdate(conversationId, {
      $addToSet: { deletedBy: req.user._id },
      $set: {
        [`clearedAt.${userKey}`]: now,
        [`unreadCounts.${userKey}`]: 0,
      },
    });

    // Mark unread messages in this conversation as read for this user
    await Message.updateMany(
      {
        conversationId: conversation._id,
        sender: { $ne: req.user._id },
        readBy: { $ne: req.user._id },
      },
      {
        $addToSet: { readBy: req.user._id },
        $set: { readAt: now },
      }
    );

    // Mark any message_received notifications for this conversation as read
    await Notification.updateMany(
      {
        recipient: req.user._id,
        type: 'message_received',
        entityId: conversationId,
        isRead: false,
      },
      { $set: { isRead: true } }
    );

    const unreadCount = await countUserUnreadMessages(req.user._id);

    try {
      const io = getIO();
      io.to(`user:${userKey}`).emit('unread_messages_count', { unreadCount });
      const notifUnread = await Notification.countDocuments({
        recipient: req.user._id,
        isRead: false,
      });
      io.to(`user:${userKey}`).emit('notification:count', { unreadCount: notifUnread });
    } catch {}

    res.status(200).json({
      success: true,
      message: 'Conversation removed from your chat list.',
      data: {
        id: conversationId,
        unreadCount,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Delete all conversations from current user's chat list
 */
export async function deleteAllConversations(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const userKey = req.user._id.toString();
    const now = new Date();

    // Soft delete and set clear timestamp across all conversations for current user
    await Conversation.updateMany(
      { participants: req.user._id },
      {
        $addToSet: { deletedBy: req.user._id },
        $set: {
          [`clearedAt.${userKey}`]: now,
          [`unreadCounts.${userKey}`]: 0,
        },
      }
    );

    // Mark all unread messages in user's conversations as read for this user
    const userConvs = await Conversation.find({ participants: req.user._id }).select('_id');
    const convIds = userConvs.map((c) => c._id);

    await Message.updateMany(
      {
        conversationId: { $in: convIds },
        sender: { $ne: req.user._id },
        readBy: { $ne: req.user._id },
      },
      {
        $addToSet: { readBy: req.user._id },
        $set: { readAt: new Date() },
      }
    );

    // Mark all message_received notifications as read
    await Notification.updateMany(
      {
        recipient: req.user._id,
        type: 'message_received',
        isRead: false,
      },
      { $set: { isRead: true } }
    );

    try {
      const io = getIO();
      io.to(`user:${userKey}`).emit('unread_messages_count', { unreadCount: 0 });
      const notifUnread = await Notification.countDocuments({
        recipient: req.user._id,
        isRead: false,
      });
      io.to(`user:${userKey}`).emit('notification:count', { unreadCount: notifUnread });
    } catch {}

    res.status(200).json({
      success: true,
      message: 'All conversations removed from your chat list.',
      data: { unreadCount: 0 },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Mark all conversations and messages as read for current student
 */
export async function markAllConversationsRead(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const userKey = req.user._id.toString();
    const userConvs = await Conversation.find({ participants: req.user._id });
    const convIds = userConvs.map((c) => c._id);

    const now = new Date();
    await Message.updateMany(
      {
        conversationId: { $in: convIds },
        sender: { $ne: req.user._id },
        readBy: { $ne: req.user._id },
      },
      {
        $addToSet: { readBy: req.user._id },
        $set: { readAt: now },
      }
    );

    // Reset unread count for current user in all their conversations
    for (const c of userConvs) {
      if (c.unreadCounts instanceof Map) {
        c.unreadCounts.set(userKey, 0);
      } else if (c.unreadCounts) {
        (c.unreadCounts as any)[userKey] = 0;
      }
      await c.save();
    }

    // Mark all message_received notifications as read
    await Notification.updateMany(
      {
        recipient: req.user._id,
        type: 'message_received',
        isRead: false,
      },
      { $set: { isRead: true } }
    );

    try {
      const io = getIO();
      io.to(`user:${userKey}`).emit('unread_messages_count', { unreadCount: 0 });
      const notifUnread = await Notification.countDocuments({
        recipient: req.user._id,
        isRead: false,
      });
      io.to(`user:${userKey}`).emit('notification:count', { unreadCount: notifUnread });
      // Notify active conversation rooms that user read messages
      for (const convId of convIds) {
        io.to(`conversation:${convId.toString()}`).emit('messages_marked_read', {
          conversationId: convId.toString(),
          readerId: userKey,
          readAt: now.toISOString(),
        });
      }
    } catch {}

    res.status(200).json({
      success: true,
      message: 'All conversations marked as read.',
      data: { unreadCount: 0 },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Search students to initiate a conversation
 */
export async function searchStudents(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const q = ((req.query.q as string) || '').trim();
    if (!q) {
      res.status(200).json({ success: true, data: { students: [] } });
      return;
    }

    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');

    const students = await User.find({
      _id: { $ne: req.user._id },
      isBanned: { $ne: true },
      $or: [
        { displayName: regex },
        { email: regex },
        { department: regex },
        { series: regex },
      ],
    })
      .select('_id displayName profilePictureUrl department series role')
      .limit(10);

    res.status(200).json({
      success: true,
      data: {
        students: students.map((s) => ({
          id: s._id.toString(),
          displayName: s.displayName,
          profilePictureUrl: s.profilePictureUrl,
          department: s.department,
          series: s.series,
          role: s.role,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
}
