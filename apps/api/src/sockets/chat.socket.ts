import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import cookie from 'cookie';
import mongoose from 'mongoose';
import { Conversation } from '../models/Conversation';
import { Message } from '../models/Message';
import { User } from '../models/User';
import { Notification } from '../models/Notification';
import { AUTH_COOKIE_NAME, JwtPayload } from '../middleware/auth';
import { createInAppNotification } from '../services/notification.service';
import { countUserUnreadMessages } from '../services/chat.service';

let ioInstance: Server | null = null;

export function getIO(): Server {
  if (!ioInstance) {
    throw new Error('Socket.IO has not been initialized yet.');
  }
  return ioInstance;
}

export function initSocketIO(httpServer: HttpServer): Server {
  const clientUrl = (process.env.CLIENT_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');

  const io = new Server(httpServer, {
    cors: {
      origin: clientUrl,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // Authentication Middleware for Socket.IO
  io.use(async (socket: Socket, next) => {
    try {
      const secret = process.env.JWT_SECRET;
      if (!secret) return next(new Error('Authentication unconfigured'));

      // Check cookie first, then auth handshake token
      const rawCookies = socket.handshake.headers.cookie;
      let token: string | undefined;

      if (rawCookies) {
        const parsed = cookie.parse(rawCookies);
        token = parsed[AUTH_COOKIE_NAME];
      }

      if (!token && socket.handshake.auth?.token) {
        token = socket.handshake.auth.token;
      }

      if (!token) {
        return next(new Error('Authentication required for realtime chat'));
      }

      const decoded = jwt.verify(token, secret) as JwtPayload;
      socket.data.user = decoded;
      next();
    } catch {
      next(new Error('Invalid or expired socket authentication'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user;
    if (!user) {
      socket.disconnect();
      return;
    }

    // Join user's personal notification room
    socket.join(`user:${user.id}`);

    // Join authorized Super Admin room for real-time report counter & moderation events
    if (user.role === 'superadmin') {
      socket.join('role:superadmin');
    }

    // Join conversation room with participant verification
    socket.on('join_conversation', async (conversationId: string) => {
      try {
        if (!conversationId) return;
        const conversation = await Conversation.findById(conversationId);
        if (!conversation) return;

        const isParticipant = conversation.participants.some(
          (p) => p.toString() === user.id
        );

        if (isParticipant) {
          socket.join(`conversation:${conversationId}`);
        }
      } catch (err) {
        console.warn(`[Socket] join_conversation error:`, err);
      }
    });

    // Leave conversation room
    socket.on('leave_conversation', (conversationId: string) => {
      if (conversationId) {
        socket.leave(`conversation:${conversationId}`);
      }
    });

    // Mark conversation read
    socket.on('mark_read', async (conversationId: string) => {
      try {
        if (!conversationId) return;
        const conversation = await Conversation.findById(conversationId);
        if (!conversation) return;

        const isParticipant = conversation.participants.some(
          (p) => p.toString() === user.id
        );
        if (!isParticipant) return;

        if (conversation.unreadCounts) {
          if (conversation.unreadCounts instanceof Map) {
            conversation.unreadCounts.set(user.id, 0);
          } else {
            (conversation.unreadCounts as any)[user.id] = 0;
          }
          await conversation.save();
        }

        const now = new Date();
        await Message.updateMany(
          {
            conversationId: conversation._id,
            sender: { $ne: user.id },
            readBy: { $ne: user.id },
          },
          {
            $addToSet: { readBy: user.id },
            $set: { readAt: now },
          }
        );

        // Mark associated message_received notifications as read
        await Notification.updateMany(
          {
            recipient: user.id,
            type: 'message_received',
            entityId: conversationId,
            isRead: false,
          },
          { $set: { isRead: true } }
        );

        io.to(`conversation:${conversationId}`).emit('messages_marked_read', {
          conversationId,
          readerId: user.id,
          readAt: now.toISOString(),
        });

        const unreadCount = await countUserUnreadMessages(user.id);
        io.to(`user:${user.id}`).emit('unread_messages_count', { unreadCount });
        const notifUnread = await Notification.countDocuments({
          recipient: user.id,
          isRead: false,
        });
        io.to(`user:${user.id}`).emit('notification:count', { unreadCount: notifUnread });
      } catch (err) {
        console.warn('[Socket] mark_read error:', err);
      }
    });

    // Send realtime message
    socket.on(
      'send_message',
      async (
        data: { conversationId: string; content: string },
        ackCallback?: (res: { success: boolean; message?: any; error?: string }) => void
      ) => {
        try {
          const { conversationId, content } = data || {};
          const trimmed = typeof content === 'string' ? content.trim() : '';

          if (!trimmed) {
            if (typeof ackCallback === 'function') {
              ackCallback({ success: false, error: 'Message content cannot be empty' });
            }
            return;
          }

          if (trimmed.length > 2000) {
            if (typeof ackCallback === 'function') {
              ackCallback({ success: false, error: 'Message cannot exceed 2000 characters' });
            }
            return;
          }

          const conversation = await Conversation.findById(conversationId);
          if (!conversation) {
            if (typeof ackCallback === 'function') {
              ackCallback({ success: false, error: 'Conversation not found' });
            }
            return;
          }

          const isParticipant = conversation.participants.some(
            (p) => p.toString() === user.id
          );
          if (!isParticipant) {
            if (typeof ackCallback === 'function') {
              ackCallback({ success: false, error: 'Forbidden. Not a participant' });
            }
            return;
          }

          // Persist message in MongoDB
          const message = await Message.create({
            conversationId: conversation._id,
            sender: user.id,
            content: trimmed,
            readBy: [user.id],
          });

          // Update conversation lastMessage
          conversation.lastMessage = {
            messageId: message._id as any,
            senderId: user.id as any,
            content: trimmed.slice(0, 100),
            createdAt: new Date(),
          };

          // Increment recipient unread count
          const recipient = conversation.participants.find(
            (p) => p.toString() !== user.id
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

          // Fetch sender details
          const senderUser = await User.findById(user.id).select(
            'displayName profilePictureUrl role'
          );

          const payload = {
            id: message._id.toString(),
            conversationId,
            senderId: user.id,
            sender: senderUser
              ? {
                  id: user.id,
                  displayName: senderUser.displayName,
                  profilePictureUrl: senderUser.profilePictureUrl,
                  role: senderUser.role,
                }
              : undefined,
            content: message.content,
            readBy: [user.id],
            status: 'sent' as const,
            createdAt: message.createdAt.toISOString(),
          };

          // Broadcast to conversation room
          io.to(`conversation:${conversationId}`).emit('receive_message', payload);

          // Restore conversation for sender (if reopened after delete) and recipient
          const senderObjId = new mongoose.Types.ObjectId(user.id);
          const restoreIds = recipient ? [senderObjId, recipient] : [senderObjId];
          await Conversation.findByIdAndUpdate(conversationId, {
            $pull: { deletedBy: { $in: restoreIds } },
          });

          // Notify recipient in their personal room
          if (recipient) {
            const isMuted =
              Array.isArray(conversation.mutedBy) &&
              conversation.mutedBy.some((id) => id.toString() === recipient.toString());

            io.to(`user:${recipient.toString()}`).emit('conversation_updated', {
              conversationId,
              lastMessage: payload,
              unreadCountIncrement: 1,
            });

            const recipientUnreadCount = await countUserUnreadMessages(recipient);
            io.to(`user:${recipient.toString()}`).emit('unread_messages_count', {
              unreadCount: recipientUnreadCount,
            });

            if (!isMuted) {
              createInAppNotification({
                recipientId: recipient.toString(),
                actorId: user.id,
                type: 'message_received',
                entityId: conversationId,
                entityType: 'conversation',
                content: `sent you new messages`,
              });
            }
          }

          if (typeof ackCallback === 'function') {
            ackCallback({ success: true, message: payload });
          }
        } catch (err) {
          console.error('[Socket] send_message error:', err);
          if (typeof ackCallback === 'function') {
            ackCallback({ success: false, error: 'Failed to send message' });
          }
        }
      }
    );
  });

  ioInstance = io;
  return io;
}
