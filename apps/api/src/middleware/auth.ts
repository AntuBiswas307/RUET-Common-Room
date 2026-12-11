import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User, IUser } from '../models/User';
import { AppError } from './errorHandler';
import { UserRole } from '@ruet/shared';

export interface AuthRequest extends Request {
  user?: IUser;
}

export interface JwtPayload {
  id: string;
  email: string;
  role: UserRole;
  tokenType?: 'socket';
}

export const AUTH_COOKIE_NAME = 'ruet_session';
export const SOCKET_TOKEN_TTL_SECONDS = 300;

/**
 * Issues a short-lived, scope-restricted token for Socket.IO handshake auth only.
 * Cannot be used to authenticate REST requests via requireAuth.
 */
export function issueSocketToken(user: { id: string; email: string; role: UserRole }): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError(
      'Authentication service is unconfigured. JWT_SECRET is required.',
      500,
      'AUTH_UNCONFIGURED'
    );
  }

  const payload: JwtPayload = {
    id: user.id,
    email: user.email,
    role: user.role,
    tokenType: 'socket',
  };

  return jwt.sign(payload, secret, { expiresIn: SOCKET_TOKEN_TTL_SECONDS });
}

/**
 * Returns secure cookie settings based on environment.
 */
export function getAuthCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? ('none' as const) : ('lax' as const),
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: '/',
  };
}

/**
 * Returns cookie settings for clearing `ruet_session`, matching the attributes used when
 * setting it (without `maxAge`) so cross-origin browsers accept the cleared cookie.
 */
export function getClearAuthCookieOptions() {
  const { maxAge: _maxAge, ...clearOptions } = getAuthCookieOptions();
  return clearOptions;
}

/**
 * Authenticates requests via signed HttpOnly cookie or Authorization Bearer header.
 */
export async function requireAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    return next(
      new AppError(
        'Authentication service is unconfigured. JWT_SECRET is required.',
        500,
        'AUTH_UNCONFIGURED'
      )
    );
  }

  // Check HttpOnly cookie first, then fall back to Bearer header
  let token: string | undefined = req.cookies?.[AUTH_COOKIE_NAME];

  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return next(
      new AppError('Authentication required. Please sign in to continue.', 401, 'UNAUTHENTICATED')
    );
  }

  try {
    const decoded = jwt.verify(token, secret) as JwtPayload;

    if (decoded.tokenType === 'socket') {
      return next(
        new AppError('Socket tokens cannot authenticate HTTP requests.', 401, 'INVALID_TOKEN')
      );
    }

    const user = await User.findById(decoded.id).select('-__v');
    if (!user) {
      return next(
        new AppError('User session is invalid or user no longer exists.', 401, 'USER_NOT_FOUND')
      );
    }

    req.user = user;
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return next(
        new AppError('Session expired. Please sign in again.', 401, 'TOKEN_EXPIRED')
      );
    }
    return next(
      new AppError('Invalid authentication token.', 401, 'INVALID_TOKEN')
    );
  }
}

/**
 * Restricts access to users with a specific role (e.g. 'superadmin').
 */
export function requireRole(requiredRole: UserRole) {
  return (req: AuthRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(
        new AppError('Authentication required.', 401, 'UNAUTHENTICATED')
      );
    }

    if (req.user.role !== requiredRole) {
      return next(
        new AppError(
          `Forbidden. Requires ${requiredRole} administrative privileges.`,
          403,
          'FORBIDDEN'
        )
      );
    }

    next();
  };
}

/**
 * Optional authentication: populates req.user if a valid session exists,
 * but allows unauthenticated guest requests to proceed without error.
 */
export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const secret = process.env.JWT_SECRET;
  if (!secret) return next();

  let token: string | undefined = req.cookies?.[AUTH_COOKIE_NAME];
  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) return next();

  try {
    const decoded = jwt.verify(token, secret) as JwtPayload;
    const user = await User.findById(decoded.id).select('-__v');
    if (user) {
      req.user = user;
    }
  } catch {
    // Session token invalid or expired; proceed as unauthenticated guest
  }
  next();
}

