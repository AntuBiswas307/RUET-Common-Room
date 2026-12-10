import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import {
  getNotifications,
  markNotificationRead,
  markNotificationsBatchRead,
  markAllNotificationsRead,
  deleteNotification,
  deleteAllNotifications,
  cleanupNotifications,
} from '../controllers/notification.controller';

const router = Router();

router.use(requireAuth);

router.get('/', getNotifications);
router.post('/cleanup', cleanupNotifications);
router.patch('/read', markNotificationsBatchRead);
router.patch('/read-all', markAllNotificationsRead);
router.patch('/:id/read', markNotificationRead);
router.delete('/all', deleteAllNotifications);
router.delete('/', deleteAllNotifications);
router.delete('/:id', deleteNotification);

export default router;

