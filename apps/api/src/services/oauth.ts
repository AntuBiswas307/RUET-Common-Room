import { OAuth2Client } from 'google-auth-library';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { AppError } from '../middleware/errorHandler';
import { isValidRuetEmail, normalizeRuetEmail } from '@ruet/shared';

dotenv.config();

export interface VerifiedGoogleUser {
  email: string;
  name: string;
  picture?: string;
  googleId: string;
}

let googleOAuthClient: OAuth2Client | null = null;

export function getGoogleOAuthClient(): OAuth2Client {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const callbackUrl = process.env.GOOGLE_CALLBACK_URL;

  if (!clientId || !clientSecret || !callbackUrl) {
    throw new AppError(
      'Google OAuth credentials are not fully configured in apps/api/.env',
      503,
      'OAUTH_UNCONFIGURED'
    );
  }

  if (!googleOAuthClient) {
    googleOAuthClient = new OAuth2Client(clientId, clientSecret, callbackUrl);
  }

  return googleOAuthClient;
}

/**
 * Generates Google Sign-In redirect URL with cryptographically secure CSRF state.
 */
export function generateGoogleAuthUrl(): { url: string; state: string } {
  const client = getGoogleOAuthClient();
  const state = crypto.randomBytes(32).toString('hex');

  const url = client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: [
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile',
      'openid',
    ],
    state,
  });

  return { url, state };
}

/**
 * Exchanges authorization code, verifies ID token signature & audience,
 * and enforces strict RUET student email pattern.
 */
export async function exchangeCodeAndVerifyGoogleUser(
  code: string
): Promise<VerifiedGoogleUser> {
  const client = getGoogleOAuthClient();
  const clientId = process.env.GOOGLE_CLIENT_ID;

  try {
    const { tokens } = await client.getToken(code);
    if (!tokens.id_token) {
      throw new AppError('Google did not return a valid OpenID Connect ID token.', 400, 'OAUTH_INVALID_TOKEN');
    }

    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: clientId,
    });

    const payload = ticket.getPayload();
    if (!payload) {
      throw new AppError('Unable to extract user identity from Google ID token.', 400, 'OAUTH_INVALID_PAYLOAD');
    }

    if (!payload.email_verified) {
      throw new AppError('Google reports that this email address is not verified.', 403, 'EMAIL_NOT_VERIFIED');
    }

    const email = normalizeRuetEmail(payload.email || '');

    // Strictly enforce university email domain & 7-digit roll format
    if (!isValidRuetEmail(email)) {
      throw new AppError(
        `Access denied. ${email} is not a valid RUET student email.`,
        403,
        'NON_RUET_EMAIL'
      );
    }

    return {
      email,
      name: payload.name || `Student ${email.split('@')[0]}`,
      picture: payload.picture,
      googleId: payload.sub,
    };
  } catch (error: any) {
    if (error instanceof AppError) throw error;
    console.error('[Google OAuth Error]:', error.message || error);
    throw new AppError(
      'Google OAuth token exchange failed. The code may be expired or invalid.',
      400,
      'OAUTH_EXCHANGE_FAILED'
    );
  }
}
