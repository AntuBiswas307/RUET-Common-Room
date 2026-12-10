import { Router } from 'express';
import {
  getMyProfile,
  updateMyProfile,
  getPublicProfile,
} from '../controllers/profile.controller';
import { requireAuth } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';
import { updateProfileSchema } from '@ruet/shared';

const router = Router();

router.get('/me', requireAuth, getMyProfile);
router.patch('/me', requireAuth, validateRequest(updateProfileSchema), updateMyProfile);
router.get('/:id', requireAuth, getPublicProfile);

export default router;
