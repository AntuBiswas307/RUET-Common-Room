import { Router } from 'express';
import {
  createReport,
  getModerationStats,
  getModerationQueue,
  getReportById,
  resolveReport,
} from '../controllers/moderation.controller';
import { requireAuth, requireRole } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';
import { createReportSchema, resolveReportSchema } from '@ruet/shared';

const router = Router();

// Student Reporting Endpoint (Authenticated students; Super Admin rejected with 403)
router.post('/reports', requireAuth, validateRequest(createReportSchema), createReport);
router.post('/admin/reports', requireAuth, validateRequest(createReportSchema), createReport);

// Super-Admin Protected Moderation Endpoints
router.get('/admin/reports/stats', requireAuth, requireRole('superadmin'), getModerationStats);
router.get('/admin/reports', requireAuth, requireRole('superadmin'), getModerationQueue);
router.get('/admin/reports/:id', requireAuth, requireRole('superadmin'), getReportById);
router.patch(
  '/admin/reports/:id',
  requireAuth,
  requireRole('superadmin'),
  validateRequest(resolveReportSchema),
  resolveReport
);

// Standard aliases
router.get('/reports/stats', requireAuth, requireRole('superadmin'), getModerationStats);
router.get('/reports', requireAuth, requireRole('superadmin'), getModerationQueue);

export default router;
