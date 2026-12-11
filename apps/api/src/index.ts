import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import path from 'path';
import { connectDatabase, disconnectDatabase } from './config/database';
import { applySecurityMiddleware } from './middleware/security';
import { errorHandler } from './middleware/errorHandler';
import healthRouter from './routes/health';
import authRouter from './routes/auth.routes';
import profileRouter from './routes/profile.routes';
import postRouter from './routes/post.routes';
import mediaRouter from './routes/media.routes';
import chatRouter from './routes/chat.routes';
import moderationRouter from './routes/moderation.routes';
import notificationRouter from './routes/notification.routes';
import { initSocketIO } from './sockets/chat.socket';
import { sanitizeAnonymousNotifications } from './services/sanitizeNotifications';

// Ensure environment variables are loaded from apps/api/.env or current working directory
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const PORT = process.env.PORT || 4000;

// Initialize Socket.IO server
initSocketIO(server);

// Security & Parsing Middleware
applySecurityMiddleware(app);
app.use(express.json({ limit: '5mb' })); // Support client-compressed images
app.use(express.urlencoded({ extended: true, limit: '5mb' }));


// API Routes
app.use('/api', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/profiles', profileRouter);
app.use('/api/posts', postRouter);
app.use('/api/media', mediaRouter);
app.use('/api/conversations', chatRouter);
app.use('/api/notifications', notificationRouter);
app.use('/api', moderationRouter);

// Centralized Error Handling
app.use(errorHandler);

// Graceful Shutdown
let isShuttingDown = false;
async function handleShutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[Server] Received ${signal}. Shutting down gracefully...`);

  // Force close after 3 seconds if connections linger
  const forceTimer = setTimeout(() => {
    console.warn('[Server] Forcing process exit after shutdown timeout');
    process.exit(0);
  }, 3000);
  forceTimer.unref();

  server.close(async () => {
    try {
      await disconnectDatabase();
      console.log('[Server] Database disconnected cleanly.');
    } catch (e) {
      console.warn('[Server] Error while disconnecting database:', e);
    }
    console.log('[Server] Process terminated.');
    process.exit(0);
  });
}

// Server error handling (EADDRINUSE guard)
server.on('error', (err: any) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[Server Error] Port ${PORT} is already in use by another process. Exiting cleanly.`);
    process.exit(1);
  } else {
    console.error('[Server Error]', err);
  }
});

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

export { app, server };

// Start server if not running in test mode
if (process.env.NODE_ENV !== 'test') {
  (async () => {
    // Attempt database connection on startup
    await connectDatabase();
    await sanitizeAnonymousNotifications();

    server.listen(PORT, () => {
      console.log(`[RUET Common Room API] Server running on http://localhost:${PORT}`);
      console.log(`[RUET Common Room API] Health status available at http://localhost:${PORT}/api/health`);
    });
  })();
}
