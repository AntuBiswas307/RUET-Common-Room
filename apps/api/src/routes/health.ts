import { Router, Request, Response } from 'express';
import { getDatabaseStatus } from '../config/database';

const router = Router();

router.get('/health', (_req: Request, res: Response) => {
  const dbStatus = getDatabaseStatus();

  const brevoConfigured = Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);
  const googleOAuthConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
  const vercelBlobConfigured = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY);
  const jwtConfigured = Boolean(process.env.JWT_SECRET);

  const isDegraded = !dbStatus.isConnected || !jwtConfigured;

  res.status(isDegraded ? 503 : 200).json({
    status: isDegraded ? 'degraded' : 'ok',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    database: {
      isConnected: dbStatus.isConnected,
      state: dbStatus.state,
    },
    services: {
      database: dbStatus.isConnected ? 'operational' : 'disconnected',
      authJwt: jwtConfigured ? 'configured' : 'missing_secret',
      emailOtpBrevo: brevoConfigured ? 'configured' : 'unconfigured',
      googleOAuth: googleOAuthConfigured ? 'configured' : 'unconfigured',
      imageBlobStorage: vercelBlobConfigured ? 'configured' : 'unconfigured',
      geminiSentimentAI: geminiConfigured ? 'configured' : 'unconfigured',
    },
    memory: {
      heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      rssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    },
  });
});

export default router;
