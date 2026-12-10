import { Router } from 'express';
import {
  createPost,
  getFeedPosts,
  getPostById,
  updatePost,
  deletePost,
} from '../controllers/post.controller';
import {
  createComment,
  getComments,
  updateComment,
  deleteComment,
  toggleCommentLike,
} from '../controllers/comment.controller';
import { toggleReaction } from '../controllers/reaction.controller';
import { requireAuth, optionalAuth } from '../middleware/auth';
import { validateRequest } from '../middleware/validateRequest';
import {
  createPostSchema,
  updatePostSchema,
  createCommentSchema,
  updateCommentSchema,
  toggleReactionSchema,
} from '@ruet/shared';

const router = Router();

// Post Feed & Single Post
router.get('/', optionalAuth, getFeedPosts);
router.post('/', requireAuth, validateRequest(createPostSchema), createPost);
router.get('/:id', optionalAuth, getPostById);
router.patch('/:id', requireAuth, validateRequest(updatePostSchema), updatePost);
router.delete('/:id', requireAuth, deletePost);

// Comments on Post
router.get('/:id/comments', optionalAuth, getComments);
router.post('/:id/comments', requireAuth, validateRequest(createCommentSchema), createComment);
router.post('/:id/comments/:commentId/replies', requireAuth, validateRequest(createCommentSchema), createComment);
router.post('/comments/:commentId/replies', requireAuth, validateRequest(createCommentSchema), createComment);
router.patch('/:id/comments/:commentId', requireAuth, validateRequest(updateCommentSchema), updateComment);
router.patch('/comments/:commentId', requireAuth, validateRequest(updateCommentSchema), updateComment);
router.delete('/:id/comments/:commentId', requireAuth, deleteComment);
router.delete('/comments/:commentId', requireAuth, deleteComment);

// Comment Likes
router.post('/:id/comments/:commentId/like', requireAuth, toggleCommentLike);
router.post('/comments/:commentId/like', requireAuth, toggleCommentLike);

// Reactions on Post
router.post('/:id/reactions', requireAuth, validateRequest(toggleReactionSchema), toggleReaction);

export default router;
