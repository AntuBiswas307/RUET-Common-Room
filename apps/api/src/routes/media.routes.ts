import { Router } from 'express';
import { uploadMedia, uploadMiddleware, serveMediaFile } from '../controllers/media.controller';
import { requireAuth, optionalAuth } from '../middleware/auth';

const router = Router();

// Upload image (multipart/form-data or base64 JSON, strictly requires authentication)
router.post('/upload', requireAuth, uploadMiddleware, uploadMedia);

// Safe proxy stream for media: public post images and avatars are accessible to guests;
// private chat media strictly requires authenticated conversation membership.
router.get('/file', optionalAuth, serveMediaFile);

export default router;
