import mongoose from 'mongoose';
import { Conversation } from '../models/Conversation';
import { Message } from '../models/Message';

/**
 * Counts the total number of unread incoming messages across all non-deleted
 * conversations for a student. Excludes messages sent by the user, messages already read,
 * and conversations deleted for this user. Muted conversations are included.
 */
export async function countUserUnreadMessages(
  userId: string | mongoose.Types.ObjectId
): Promise<number> {
  const userObjId = typeof userId === 'string' ? new mongoose.Types.ObjectId(userId) : userId;

  const userKey = userObjId.toString();

  const conversations = await Conversation.find({
    participants: userObjId,
    deletedBy: { $ne: userObjId },
  }).select('_id clearedAt');

  if (conversations.length === 0) return 0;

  const orConditions = conversations.map((c) => {
    const clearedRaw =
      c.clearedAt instanceof Map ? c.clearedAt.get(userKey) : (c.clearedAt as any)?.[userKey];
    const condition: Record<string, any> = {
      conversationId: c._id,
      sender: { $ne: userObjId },
      readBy: { $ne: userObjId },
    };
    if (clearedRaw) {
      condition.createdAt = { $gt: new Date(clearedRaw) };
    }
    return condition;
  });

  const totalUnread = await Message.countDocuments({ $or: orConditions });

  return totalUnread;
}

