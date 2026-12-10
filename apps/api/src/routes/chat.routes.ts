import { Router } from 'express';
import {
  getConversations,
  getConversationById,
  getOrCreateConversation,
  getConversationMessages,
  sendMessageRest,
  markConversationRead,
  searchStudents,
  getUnreadMessageCount,
  toggleMuteConversation,
  deleteConversation,
  deleteAllConversations,
  markAllConversationsRead,
} from '../controllers/chat.controller';
import { requireAuth } from '../middleware/auth';

const router = Router();

// Specific routes first to prevent :id param collisions
router.get('/', requireAuth, getConversations);
router.delete('/', requireAuth, deleteAllConversations);
router.get('/unread-count', requireAuth, getUnreadMessageCount);
router.post('/read-all', requireAuth, markAllConversationsRead);
router.get('/students/search', requireAuth, searchStudents);
router.post('/', requireAuth, getOrCreateConversation);

// Parameterized routes
router.get('/:id', requireAuth, getConversationById);
router.delete('/:id', requireAuth, deleteConversation);
router.post('/:id/mute', requireAuth, toggleMuteConversation);
router.get('/:id/messages', requireAuth, getConversationMessages);
router.post('/:id/messages', requireAuth, sendMessageRest);
router.post('/:id/read', requireAuth, markConversationRead);

export default router;
