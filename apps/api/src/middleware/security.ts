import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { Express } from 'express';

const CLIENT_URL = (process.env.CLIENT_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');

/**
 * Attaches core security headers, cookie parsing, and restricted CORS policy.
 */
export function applySecurityMiddleware(app: Express): void {
  // Helmet for secure HTTP headers
  app.use(
    helmet({
      contentSecurityPolicy: false, // Managed by Next.js on frontend
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  // CORS restricted to configured CLIENT_URL with credentials enabled
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow requests with no origin (e.g. server-to-server, curl, tests)
        if (!origin || origin === CLIENT_URL) {
          callback(null, true);
        } else {
          callback(new Error(`CORS blocked request from unauthorized origin: ${origin}`));
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Requested-With',
        'Cache-Control',
        'Pragma',
        'Expires',
        'Accept',
        'X-CSRF-Token',
      ],
    })
  );

  // Cookie parser for reading HttpOnly auth session cookies
  app.use(cookieParser());
}
