import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../models/User';
import { EmailOtp } from '../models/EmailOtp';
import { PendingRegistration } from '../models/PendingRegistration';
import { Post } from '../models/Post';
import { Comment } from '../models/Comment';
import { Reaction } from '../models/Reaction';
import { CommentReaction } from '../models/CommentReaction';
import { Notification } from '../models/Notification';
import { Media } from '../models/Media';
import { sendOtpEmail } from '../services/email';
import { deleteImageFromBlob } from '../services/blob';
import {
  deleteNotificationsForPost,
  deleteNotificationsForComments,
} from '../services/notification.service';
import { generateGoogleAuthUrl, exchangeCodeAndVerifyGoogleUser } from '../services/oauth';
import {
  AUTH_COOKIE_NAME,
  SOCKET_TOKEN_TTL_SECONDS,
  getAuthCookieOptions,
  getClearAuthCookieOptions,
  issueSocketToken,
  AuthRequest,
} from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { extractMediaBlobPathname } from './profile.controller';
import { OTP_CONFIG, normalizeRuetEmail, isValidRuetEmail, USER_ROLES, checkPasswordRules } from '@ruet/shared';

const CLIENT_URL = (process.env.CLIENT_URL || 'http://localhost:3000').trim().replace(/\/+$/, '');

/**
 * Request a 4-digit verification code to university student email.
 */
export async function requestOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawEmail = req.body.email;
    const email = normalizeRuetEmail(rawEmail);

    if (!isValidRuetEmail(email)) {
      throw new AppError(
        'Must be a valid 7-digit RUET student email (e.g. 1803001@student.ruet.ac.bd)',
        400,
        'INVALID_RUET_EMAIL'
      );
    }

    // Invalidate prior unused OTPs for this email to guarantee single active code
    await EmailOtp.updateMany({ email, isUsed: false }, { isUsed: true });

    // Generate cryptographically secure 4-digit numeric code (1000 to 9999)
    const otpNumber = crypto.randomInt(1000, 10000);
    const otpCode = otpNumber.toString();

    // Hash the code with bcrypt before storing
    const hashedOtp = await bcrypt.hash(otpCode, 10);
    const expiresAt = new Date(Date.now() + OTP_CONFIG.EXPIRATION_SECONDS * 1000);

    const otpRecord = await EmailOtp.create({
      email,
      hashedOtp,
      expiresAt,
      attempts: 0,
      isUsed: false,
    });

    try {
      // Send real email via Brevo API
      await sendOtpEmail({ toEmail: email, code: otpCode });
    } catch (emailError) {
      // If email delivery fails, remove the challenge so the address is not marked verified
      await EmailOtp.findByIdAndDelete(otpRecord._id);
      throw emailError;
    }

    res.status(200).json({
      success: true,
      message: 'A 4-digit verification code has been dispatched to your RUET student email.',
      data: {
        email,
        expiresInSeconds: OTP_CONFIG.EXPIRATION_SECONDS,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Verify 4-digit OTP, authenticate existing student or create new account,
 * and establish an HttpOnly session cookie.
 */
export async function verifyOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const email = normalizeRuetEmail(req.body.email);
    const code = req.body.code?.trim();

    if (!code || !/^[0-9]{4}$/.test(code)) {
      throw new AppError('Verification code must be exactly 4 digits.', 400, 'INVALID_CODE_FORMAT');
    }

    // Find latest unused, non-expired OTP record for this email
    const otpRecord = await EmailOtp.findOne({
      email,
      isUsed: false,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });

    if (!otpRecord) {
      throw new AppError(
        'Verification code has expired or is invalid. Please request a new code.',
        400,
        'OTP_EXPIRED_OR_INVALID'
      );
    }

    // Enforce max attempts
    if (otpRecord.attempts >= OTP_CONFIG.MAX_ATTEMPTS) {
      otpRecord.isUsed = true;
      await otpRecord.save();
      throw new AppError(
        'Maximum verification attempts exceeded. Please request a new code.',
        429,
        'OTP_MAX_ATTEMPTS_EXCEEDED'
      );
    }

    // Verify hash
    const isMatch = await bcrypt.compare(code, otpRecord.hashedOtp);

    if (!isMatch) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      const remaining = OTP_CONFIG.MAX_ATTEMPTS - otpRecord.attempts;
      throw new AppError(
        `Incorrect verification code. ${remaining} attempt(s) remaining.`,
        400,
        'INVALID_OTP'
      );
    }

    // Mark OTP consumed immediately to prevent reuse
    otpRecord.isUsed = true;
    await otpRecord.save();

    // Authenticate or register student
    let user = await User.findOne({ email });
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      user = await User.create({
        email,
        displayName: `Student ${email.split('@')[0]}`,
        role: 'student',
        isProfileComplete: false,
        authProvider: 'email_otp',
      });
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      throw new AppError('Server authentication misconfigured (missing JWT_SECRET)', 500, 'INTERNAL_ERROR');
    }

    const token = jwt.sign(
      { id: user._id.toString(), email: user.email, role: user.role },
      jwtSecret,
      { expiresIn: '7d' }
    );

    // Set HttpOnly auth session cookie
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

    res.status(200).json({
      success: true,
      message: isNewUser ? 'Account registered successfully.' : 'Signed in successfully.',
      data: {
        user: {
          id: user._id.toString(),
          email: user.email,
          displayName: user.displayName,
          profilePictureUrl: user.profilePictureUrl,
          department: user.department,
          section: user.section,
          series: user.series,
          role: user.role,
          isProfileComplete: user.isProfileComplete,
          hasPassword: !!user.passwordHash,
          passwordSetupRequired: !user.passwordHash,
        },
        isNewUser,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Register a new student account with verified email OTP, academic details, and mandatory password.
 */
export async function registerStudent(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { displayName, department, series, section, password, code } = req.body;
    const email = normalizeRuetEmail(req.body.email);

    if (!isValidRuetEmail(email)) {
      throw new AppError(
        'Must be a valid 7-digit RUET student email (e.g. 1803001@student.ruet.ac.bd)',
        400,
        'INVALID_RUET_EMAIL'
      );
    }

    // Check if account already exists
    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppError(
        'An account with this email address already exists. Please log in.',
        409,
        'ACCOUNT_ALREADY_EXISTS'
      );
    }

    // Series validation: exactly four numerical digits when supplied
    const cleanSeries = series ? series.trim() : '';
    if (cleanSeries && !/^[0-9]{4}$/.test(cleanSeries)) {
      throw new AppError(
        'Series must contain exactly four digits (e.g. 2024, 2201).',
        400,
        'INVALID_SERIES'
      );
    }

    // Validate password rules
    const ruleCheck = checkPasswordRules(password);
    if (!ruleCheck.valid) {
      throw new AppError(ruleCheck.errors.join('. '), 400, 'WEAK_PASSWORD');
    }

    // Verify OTP
    const cleanCode = code?.trim();
    if (!cleanCode || !/^[0-9]{4}$/.test(cleanCode)) {
      throw new AppError('Verification code must be exactly 4 digits.', 400, 'INVALID_CODE_FORMAT');
    }

    const otpRecord = await EmailOtp.findOne({
      email,
      purpose: { $in: ['registration', 'login_registration'] },
      isUsed: false,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });

    if (!otpRecord) {
      throw new AppError(
        'Verification code has expired or is invalid. Please request a new code.',
        400,
        'OTP_EXPIRED_OR_INVALID'
      );
    }

    if (otpRecord.attempts >= OTP_CONFIG.MAX_ATTEMPTS) {
      otpRecord.isUsed = true;
      await otpRecord.save();
      throw new AppError(
        'Maximum verification attempts exceeded. Please request a new code.',
        429,
        'OTP_MAX_ATTEMPTS_EXCEEDED'
      );
    }

    const isMatch = await bcrypt.compare(cleanCode, otpRecord.hashedOtp);
    if (!isMatch) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      const remaining = OTP_CONFIG.MAX_ATTEMPTS - otpRecord.attempts;
      throw new AppError(
        `Incorrect verification code. ${remaining} attempt(s) remaining.`,
        400,
        'INVALID_OTP'
      );
    }

    // Mark OTP consumed
    otpRecord.isUsed = true;
    await otpRecord.save();

    // Hash password with 12 salt rounds
    const passwordHash = await bcrypt.hash(password, 12);

    const user = await User.create({
      email,
      displayName: displayName.trim(),
      department: department.trim(),
      series: series.trim(),
      section: section.trim(),
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'password',
      passwordHash,
    });

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      throw new AppError('Server authentication misconfigured', 500, 'INTERNAL_ERROR');
    }

    const token = jwt.sign(
      { id: user._id.toString(), email: user.email, role: user.role },
      jwtSecret,
      { expiresIn: '7d' }
    );

    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

    res.status(201).json({
      success: true,
      message: 'Account registered successfully.',
      data: {
        user: {
          id: user._id.toString(),
          email: user.email,
          displayName: user.displayName,
          profilePictureUrl: user.profilePictureUrl,
          department: user.department,
          section: user.section,
          series: user.series,
          role: user.role,
          isProfileComplete: user.isProfileComplete,
          hasPassword: true,
          passwordSetupRequired: false,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Step 1: Initiate Sign Up - validate fields, hash password, hash 4-digit code,
 * store pending registration, and dispatch verification code via Brevo.
 */
export async function initiateSignup(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { displayName, password, confirmPassword, department, series, section } = req.body;
    const email = normalizeRuetEmail(req.body.email);

    if (!isValidRuetEmail(email)) {
      throw new AppError(
        'Must be a valid 7-digit RUET student email (e.g. 1803001@student.ruet.ac.bd)',
        400,
        'INVALID_RUET_EMAIL'
      );
    }

    // Check if account already exists
    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppError(
        'An account with this email address already exists. Please log in.',
        409,
        'ACCOUNT_ALREADY_EXISTS'
      );
    }

    if (password !== confirmPassword) {
      throw new AppError('Passwords do not match.', 400, 'PASSWORD_MISMATCH');
    }

    const ruleCheck = checkPasswordRules(password);
    if (!ruleCheck.valid) {
      throw new AppError(ruleCheck.errors.join('. '), 400, 'WEAK_PASSWORD');
    }

    // Series validation: exactly four numerical digits when supplied
    const cleanSeries = series ? series.trim() : '';
    if (cleanSeries && !/^[0-9]{4}$/.test(cleanSeries)) {
      throw new AppError(
        'Series must contain exactly four digits (e.g. 2024, 2201).',
        400,
        'INVALID_SERIES'
      );
    }

    // Hash password with 12 salt rounds
    const passwordHash = await bcrypt.hash(password, 12);

    // Generate cryptographically secure 4-digit code
    const otpNumber = crypto.randomInt(1000, 10000);
    const otpCode = otpNumber.toString();
    const codeHash = await bcrypt.hash(otpCode, 10);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    // Upsert PendingRegistration
    await PendingRegistration.findOneAndUpdate(
      { email },
      {
        email,
        displayName: displayName.trim(),
        department: department ? department.trim() : '',
        series: cleanSeries,
        section: section ? section.trim() : '',
        passwordHash,
        codeHash,
        attempts: 0,
        expiresAt,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    // Send email via Brevo API
    await sendOtpEmail({ toEmail: email, code: otpCode });

    res.status(200).json({
      success: true,
      message: 'A 4-digit verification code has been dispatched to your RUET student email.',
      data: {
        email,
        expiresInSeconds: 300,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Step 2: Verify 4-Digit Code & Activate Account
 */
export async function verifySignup(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const email = normalizeRuetEmail(req.body.email);
    const code = req.body.code?.trim();

    if (!code || !/^[0-9]{4}$/.test(code)) {
      throw new AppError('Verification code must be exactly 4 digits.', 400, 'INVALID_CODE_FORMAT');
    }

    const pending = await PendingRegistration.findOne({ email });
    if (!pending || pending.expiresAt < new Date()) {
      throw new AppError(
        'Verification code has expired or is invalid. Please sign up again.',
        400,
        'CODE_EXPIRED'
      );
    }

    if (pending.attempts >= 5) {
      await PendingRegistration.deleteOne({ _id: pending._id });
      throw new AppError(
        'Maximum verification attempts exceeded. Please sign up again.',
        429,
        'MAX_ATTEMPTS_EXCEEDED'
      );
    }

    const isMatch = await bcrypt.compare(code, pending.codeHash);
    if (!isMatch) {
      pending.attempts += 1;
      await pending.save();
      const remaining = 5 - pending.attempts;
      throw new AppError(
        `Incorrect verification code. ${remaining} attempt(s) remaining.`,
        400,
        'INVALID_CODE'
      );
    }

    // Verify account doesn't already exist
    const existing = await User.findOne({ email });
    if (existing) {
      await PendingRegistration.deleteOne({ _id: pending._id });
      throw new AppError(
        'An account with this email address already exists. Please log in.',
        409,
        'ACCOUNT_ALREADY_EXISTS'
      );
    }

    // Create user
    const user = await User.create({
      email: pending.email,
      displayName: pending.displayName,
      department: pending.department,
      series: pending.series,
      section: pending.section,
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'password',
      passwordHash: pending.passwordHash,
    });

    // Delete pending record
    await PendingRegistration.deleteOne({ _id: pending._id });

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      throw new AppError('Server authentication misconfigured', 500, 'INTERNAL_ERROR');
    }

    const token = jwt.sign(
      { id: user._id.toString(), email: user.email, role: user.role },
      jwtSecret,
      { expiresIn: '7d' }
    );

    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

    res.status(201).json({
      success: true,
      message: 'Account successfully created and verified.',
      data: {
        user: {
          id: user._id.toString(),
          email: user.email,
          displayName: user.displayName,
          profilePictureUrl: user.profilePictureUrl,
          department: user.department,
          section: user.section,
          series: user.series,
          role: user.role,
          isProfileComplete: user.isProfileComplete,
          hasPassword: true,
          passwordSetupRequired: false,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Resend 4-digit code for pending registration
 */
export async function resendSignupCode(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const email = normalizeRuetEmail(req.body.email);
    const pending = await PendingRegistration.findOne({ email });

    if (!pending) {
      throw new AppError('No pending registration found for this email. Please sign up again.', 404, 'NOT_FOUND');
    }

    // Generate fresh 4-digit code
    const otpNumber = crypto.randomInt(1000, 10000);
    const otpCode = otpNumber.toString();
    const codeHash = await bcrypt.hash(otpCode, 10);

    pending.codeHash = codeHash;
    pending.attempts = 0;
    pending.expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await pending.save();

    await sendOtpEmail({ toEmail: email, code: otpCode });

    res.status(200).json({
      success: true,
      message: 'A fresh 4-digit verification code has been dispatched to your RUET email.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Complete registration for first-time Google student requiring academic details and password.
 */
export async function registerGoogleStudent(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { displayName, department, series, section, password, googleToken } = req.body;

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      throw new AppError('Server authentication misconfigured', 500, 'INTERNAL_ERROR');
    }

    let payload: any;
    try {
      payload = jwt.verify(googleToken, jwtSecret);
    } catch {
      throw new AppError(
        'Google registration session expired or invalid. Please sign in with Google again.',
        400,
        'INVALID_GOOGLE_TOKEN'
      );
    }

    if (!payload?.isGoogleRegistration || !payload?.email) {
      throw new AppError('Invalid Google registration session.', 400, 'INVALID_GOOGLE_TOKEN');
    }

    const email = normalizeRuetEmail(payload.email);
    if (!isValidRuetEmail(email)) {
      throw new AppError('Invalid RUET student email.', 400, 'INVALID_RUET_EMAIL');
    }

    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppError(
        'An account with this email address already exists. Please log in.',
        409,
        'ACCOUNT_ALREADY_EXISTS'
      );
    }

    const ruleCheck = checkPasswordRules(password);
    if (!ruleCheck.valid) {
      throw new AppError(ruleCheck.errors.join('. '), 400, 'WEAK_PASSWORD');
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await User.create({
      email,
      displayName: displayName?.trim() || payload.displayName || `Student ${email.split('@')[0]}`,
      department: department.trim(),
      series: series.trim(),
      section: section.trim(),
      role: USER_ROLES.STUDENT,
      isProfileComplete: true,
      authProvider: 'google',
      passwordHash,
    });

    const token = jwt.sign(
      { id: user._id.toString(), email: user.email, role: user.role },
      jwtSecret,
      { expiresIn: '7d' }
    );

    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

    res.status(201).json({
      success: true,
      message: 'Account registered successfully with Google and password.',
      data: {
        user: {
          id: user._id.toString(),
          email: user.email,
          displayName: user.displayName,
          profilePictureUrl: user.profilePictureUrl,
          department: user.department,
          section: user.section,
          series: user.series,
          role: user.role,
          isProfileComplete: user.isProfileComplete,
          hasPassword: true,
          passwordSetupRequired: false,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}


/**
 * Initiates Google OAuth 2.0 flow with state protection.
 */
export function initiateGoogleAuth(_req: Request, res: Response, next: NextFunction): void {
  try {
    const { url, state } = generateGoogleAuthUrl();

    // Store state in a short-lived HttpOnly cookie for CSRF validation
    res.cookie('ruet_oauth_state', state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 10 * 60 * 1000, // 10 minutes
      path: '/',
    });

    res.redirect(url);
  } catch (error) {
    next(error);
  }
}

/**
 * Handles Google OAuth callback, verifies student email, links or creates user,
 * and sets session cookie before redirecting to frontend.
 */
export async function handleGoogleCallback(
  req: Request,
  res: Response,
  _next: NextFunction
): Promise<void> {
  const { code, state, error: oauthError } = req.query as {
    code?: string;
    state?: string;
    error?: string;
  };

  const storedState = req.cookies?.ruet_oauth_state;
  res.clearCookie('ruet_oauth_state', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });

  // Handle OAuth provider error or cancellation
  if (oauthError) {
    const redirectUrl = `${CLIENT_URL}/login?error=${encodeURIComponent('Google sign-in was cancelled or denied.')}`;
    res.redirect(redirectUrl);
    return;
  }

  if (!state || !storedState || state !== storedState) {
    const redirectUrl = `${CLIENT_URL}/login?error=${encodeURIComponent('Invalid OAuth security state. Please try again.')}`;
    res.redirect(redirectUrl);
    return;
  }

  if (!code) {
    const redirectUrl = `${CLIENT_URL}/login?error=${encodeURIComponent('Missing authorization code from Google.')}`;
    res.redirect(redirectUrl);
    return;
  }

  try {
    const googleUser = await exchangeCodeAndVerifyGoogleUser(code);

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      throw new AppError('Server authentication misconfigured', 500, 'INTERNAL_ERROR');
    }

    let user = await User.findOne({ email: googleUser.email });

    if (!user) {
      // User not found in RUET Common Room. Do not automatically create an account.
      // Redirect to /signup with clear message and prefilled identity params.
      const message = 'User not found. Please sign up before continuing with Google.';
      const redirectUrl = `${CLIENT_URL}/signup?error=${encodeURIComponent(
        message
      )}&email=${encodeURIComponent(googleUser.email)}&name=${encodeURIComponent(googleUser.name || '')}`;
      res.redirect(redirectUrl);
      return;
    }

    // Existing student logging in with Google
    const isPlaceholder = /^Student\s+[0-9]{7}$/i.test(user.displayName);
    if (isPlaceholder && googleUser.name) {
      user.displayName = googleUser.name;
      user.isProfileComplete = true;
      await user.save();
    }

    const token = jwt.sign(
      { id: user._id.toString(), email: user.email, role: user.role },
      jwtSecret,
      { expiresIn: '7d' }
    );

    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

    res.redirect(`${CLIENT_URL}/feed`);
  } catch (err: any) {
    const message = err.message || 'Google authentication failed';
    res.redirect(`${CLIENT_URL}/login?error=${encodeURIComponent(message)}`);
  }
}

/**
 * Returns currently authenticated user session.
 */
export async function getCurrentUser(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const userRecord = await User.findById(req.user._id).select('+passwordHash');
    const hasPassword = !!userRecord?.passwordHash;

    res.status(200).json({
      success: true,
      data: {
        user: {
          id: req.user._id.toString(),
          email: req.user.email,
          displayName: req.user.displayName,
          profilePictureUrl: req.user.profilePictureUrl,
          department: req.user.department,
          section: req.user.section,
          series: req.user.series,
          bio: req.user.bio,
          role: req.user.role,
          isProfileComplete: req.user.isProfileComplete,
          authProvider: req.user.authProvider,
          hasPassword,
          passwordSetupRequired: !hasPassword,
          createdAt: req.user.createdAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Sign in with RUET university email and password.
 */
export async function loginWithPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawEmail = req.body.email;
    const password = req.body.password;

    const email = normalizeRuetEmail(rawEmail);
    if (!isValidRuetEmail(email)) {
      throw new AppError(
        'Must be a valid 7-digit RUET student email (e.g. 1803001@student.ruet.ac.bd)',
        400,
        'INVALID_RUET_EMAIL'
      );
    }

    const user = await User.findOne({ email }).select('+passwordHash');

    // Case A: Account does not exist
    if (!user) {
      throw new AppError(
        'User not found. Please sign up to create an account.',
        404,
        'USER_NOT_FOUND'
      );
    }

    // Case B: Account exists, but the password is incorrect (or not set)
    if (!user.passwordHash) {
      throw new AppError('Incorrect password. Please try again.', 401, 'INCORRECT_PASSWORD');
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      throw new AppError('Incorrect password. Please try again.', 401, 'INCORRECT_PASSWORD');
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      throw new AppError('Server authentication misconfigured', 500, 'INTERNAL_ERROR');
    }

    const token = jwt.sign(
      { id: user._id.toString(), email: user.email, role: user.role },
      jwtSecret,
      { expiresIn: '7d' }
    );

    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

    res.status(200).json({
      success: true,
      message: 'Signed in successfully.',
      data: {
        user: {
          id: user._id.toString(),
          email: user.email,
          displayName: user.displayName,
          profilePictureUrl: user.profilePictureUrl,
          department: user.department,
          section: user.section,
          series: user.series,
          role: user.role,
          isProfileComplete: user.isProfileComplete,
          hasPassword: true,
          passwordSetupRequired: false,
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Set a password for an authenticated account (e.g., Google or OTP-registered).
 */
export async function setPassword(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { newPassword } = req.body;
    const ruleCheck = checkPasswordRules(newPassword);
    if (!ruleCheck.valid) {
      throw new AppError(ruleCheck.errors.join('. '), 400, 'WEAK_PASSWORD');
    }

    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!user) {
      throw new AppError('User profile not found.', 404, 'USER_NOT_FOUND');
    }

    const saltRounds = 12;
    user.passwordHash = await bcrypt.hash(newPassword, saltRounds);
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Password created successfully. You can now sign in using your email and password.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Change an existing password after verifying the current password.
 */
export async function changePassword(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { currentPassword, newPassword } = req.body;
    const ruleCheck = checkPasswordRules(newPassword);
    if (!ruleCheck.valid) {
      throw new AppError(ruleCheck.errors.join('. '), 400, 'WEAK_PASSWORD');
    }

    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!user) {
      throw new AppError('User profile not found.', 404, 'USER_NOT_FOUND');
    }

    if (!user.passwordHash) {
      throw new AppError(
        'Your account does not have a password set yet. Please use the Set Password option.',
        400,
        'PASSWORD_NOT_SET'
      );
    }

    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      throw new AppError('Incorrect current password.', 400, 'INCORRECT_CURRENT_PASSWORD');
    }

    const saltRounds = 12;
    user.passwordHash = await bcrypt.hash(newPassword, saltRounds);
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Password updated successfully.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Request a 4-digit code to reset forgotten password.
 */
export async function requestPasswordReset(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawEmail = req.body.email;
    const email = normalizeRuetEmail(rawEmail);

    if (!isValidRuetEmail(email)) {
      throw new AppError(
        'Must be a valid 7-digit RUET student email (e.g. 1803001@student.ruet.ac.bd)',
        400,
        'INVALID_RUET_EMAIL'
      );
    }

    await EmailOtp.updateMany({ email, purpose: 'forgot_password', isUsed: false }, { isUsed: true });

    const otpNumber = crypto.randomInt(1000, 10000);
    const otpCode = otpNumber.toString();
    const hashedOtp = await bcrypt.hash(otpCode, 10);
    const expiresAt = new Date(Date.now() + OTP_CONFIG.EXPIRATION_SECONDS * 1000);

    const otpRecord = await EmailOtp.create({
      email,
      hashedOtp,
      expiresAt,
      attempts: 0,
      isUsed: false,
      purpose: 'forgot_password',
    });

    try {
      await sendOtpEmail({ toEmail: email, code: otpCode });
    } catch (emailError) {
      await EmailOtp.findByIdAndDelete(otpRecord._id);
      throw emailError;
    }

    res.status(200).json({
      success: true,
      message: 'A 4-digit password reset code has been dispatched to your RUET student email.',
      data: {
        email,
        expiresInSeconds: OTP_CONFIG.EXPIRATION_SECONDS,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Step 2 of Forgot Password: Verify the 4-digit code and issue a short-lived reset token.
 */
export async function verifyPasswordResetCode(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const email = normalizeRuetEmail(req.body.email);
    const code = req.body.code?.trim();

    if (!code || !/^[0-9]{4}$/.test(code)) {
      throw new AppError('Verification code must be exactly 4 digits.', 400, 'INVALID_CODE_FORMAT');
    }

    const otpRecord = await EmailOtp.findOne({
      email,
      purpose: { $in: ['forgot_password', 'login_registration'] },
      isUsed: false,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });

    if (!otpRecord) {
      throw new AppError(
        'Verification code has expired or is invalid. Please request a new code.',
        400,
        'OTP_EXPIRED_OR_INVALID'
      );
    }

    if (otpRecord.attempts >= OTP_CONFIG.MAX_ATTEMPTS) {
      otpRecord.isUsed = true;
      await otpRecord.save();
      throw new AppError(
        'Maximum verification attempts exceeded. Please request a new code.',
        429,
        'OTP_MAX_ATTEMPTS_EXCEEDED'
      );
    }

    const isMatch = await bcrypt.compare(code, otpRecord.hashedOtp);
    if (!isMatch) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      const remaining = OTP_CONFIG.MAX_ATTEMPTS - otpRecord.attempts;
      throw new AppError(
        `Incorrect verification code. ${remaining} attempt(s) remaining.`,
        400,
        'INVALID_OTP'
      );
    }

    // Mark OTP consumed
    otpRecord.isUsed = true;
    await otpRecord.save();

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      throw new AppError('Server authentication misconfigured', 500, 'INTERNAL_ERROR');
    }

    const resetToken = jwt.sign(
      { email, purpose: 'password_reset' },
      jwtSecret,
      { expiresIn: '10m' }
    );

    res.status(200).json({
      success: true,
      message: 'Verification code confirmed. You may now set your new password.',
      data: {
        email,
        resetToken,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Step 3 of Forgot Password: Set a new password using either a verified resetToken or 4-digit code.
 */
export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const email = normalizeRuetEmail(req.body.email);
    const { newPassword, code, resetToken } = req.body;

    const ruleCheck = checkPasswordRules(newPassword);
    if (!ruleCheck.valid) {
      throw new AppError(ruleCheck.errors.join('. '), 400, 'WEAK_PASSWORD');
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      throw new AppError('Server authentication misconfigured', 500, 'INTERNAL_ERROR');
    }

    if (resetToken) {
      let payload: any;
      try {
        payload = jwt.verify(resetToken, jwtSecret);
      } catch {
        throw new AppError(
          'Password reset session expired or invalid. Please request a new code.',
          400,
          'RESET_TOKEN_EXPIRED'
        );
      }

      if (payload?.purpose !== 'password_reset' || normalizeRuetEmail(payload?.email) !== email) {
        throw new AppError('Invalid password reset token.', 400, 'INVALID_RESET_TOKEN');
      }
    } else if (code) {
      const cleanCode = code.trim();
      const otpRecord = await EmailOtp.findOne({
        email,
        purpose: { $in: ['forgot_password', 'login_registration'] },
        isUsed: false,
        expiresAt: { $gt: new Date() },
      }).sort({ createdAt: -1 });

      if (!otpRecord) {
        throw new AppError(
          'Verification code has expired or is invalid. Please request a new code.',
          400,
          'OTP_EXPIRED_OR_INVALID'
        );
      }

      if (otpRecord.attempts >= OTP_CONFIG.MAX_ATTEMPTS) {
        otpRecord.isUsed = true;
        await otpRecord.save();
        throw new AppError(
          'Maximum verification attempts exceeded. Please request a new code.',
          429,
          'OTP_MAX_ATTEMPTS_EXCEEDED'
        );
      }

      const isMatch = await bcrypt.compare(cleanCode, otpRecord.hashedOtp);
      if (!isMatch) {
        otpRecord.attempts += 1;
        await otpRecord.save();
        const remaining = OTP_CONFIG.MAX_ATTEMPTS - otpRecord.attempts;
        throw new AppError(
          `Incorrect verification code. ${remaining} attempt(s) remaining.`,
          400,
          'INVALID_OTP'
        );
      }

      otpRecord.isUsed = true;
      await otpRecord.save();
    } else {
      throw new AppError('Either verification code or reset token is required.', 400, 'MISSING_VERIFICATION');
    }

    let user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      throw new AppError('No account found for this email address.', 404, 'USER_NOT_FOUND');
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Password reset successfully. You can now sign in with your new password.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Permanent account deletion.
 * Cleans up personal profile, authored posts, comments, reactions, and unreferenced blobs.
 */
export async function deleteAccount(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const { confirmationText, password, otpCode } = req.body;

    if (confirmationText !== 'DELETE MY ACCOUNT') {
      throw new AppError(
        'Explicit confirmation required: please type "DELETE MY ACCOUNT".',
        400,
        'INVALID_CONFIRMATION'
      );
    }

    // Safety guard: prevent deleting the ONLY super-admin account
    if (req.user.role === USER_ROLES.SUPERADMIN) {
      const superadminCount = await User.countDocuments({ role: USER_ROLES.SUPERADMIN });
      if (superadminCount <= 1) {
        throw new AppError(
          'Cannot delete the only super-admin account. Another super-admin must be designated first.',
          403,
          'CANNOT_DELETE_ONLY_SUPERADMIN'
        );
      }
    }

    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!user) {
      throw new AppError('User profile not found.', 404, 'USER_NOT_FOUND');
    }

    // Reauthentication
    if (user.passwordHash) {
      if (!password) {
        throw new AppError('Current password is required to confirm account deletion.', 401, 'PASSWORD_REQUIRED');
      }
      const isMatch = await bcrypt.compare(password, user.passwordHash);
      if (!isMatch) {
        throw new AppError('Incorrect password. Account deletion aborted.', 401, 'INVALID_REAUTH');
      }
    } else if (otpCode) {
      // Passwordless student re-authenticating with OTP
      const cleanCode = otpCode.trim();
      const otpRecord = await EmailOtp.findOne({
        email: user.email,
        isUsed: false,
        expiresAt: { $gt: new Date() },
      }).sort({ createdAt: -1 });

      if (!otpRecord) {
        throw new AppError('Verification code expired or invalid.', 400, 'OTP_EXPIRED_OR_INVALID');
      }
      const isMatch = await bcrypt.compare(cleanCode, otpRecord.hashedOtp);
      if (!isMatch) {
        throw new AppError('Incorrect verification code. Account deletion aborted.', 401, 'INVALID_REAUTH');
      }
      otpRecord.isUsed = true;
      await otpRecord.save();
    } else {
      throw new AppError('Password or email verification code is required to confirm account deletion.', 401, 'REAUTH_REQUIRED');
    }

    // 1. Clean up avatar image from Blob storage if not referenced by another record
    if (user.profilePictureUrl) {
      const avatarPath = extractMediaBlobPathname(user.profilePictureUrl);
      if (avatarPath) {
        const otherUser = await User.findOne({ _id: { $ne: user._id }, profilePictureUrl: { $regex: avatarPath } });
        const otherPost = await Post.findOne({ 'images.pathname': avatarPath });
        if (!otherUser && !otherPost) {
          deleteImageFromBlob(avatarPath).catch(() => {});
          await Media.deleteOne({ pathname: avatarPath });
        }
      }
    }

    // 2. Clean up posts authored by this student
    const userPosts = await Post.find({ author: user._id });
    for (const p of userPosts) {
      if (p.images && p.images.length > 0) {
        for (const img of p.images) {
          if (img.pathname) {
            const otherPost = await Post.findOne({ _id: { $ne: p._id }, 'images.pathname': img.pathname });
            const otherUser = await User.findOne({ profilePictureUrl: { $regex: img.pathname } });
            if (!otherPost && !otherUser) {
              deleteImageFromBlob(img.pathname).catch(() => {});
              await Media.deleteOne({ pathname: img.pathname });
            }
          }
        }
      }
      // Delete comments & reactions on user's posts
      const postComments = await Comment.find({ postId: p._id }).select('_id');
      const commentIds = postComments.map((c) => c._id);
      if (commentIds.length > 0) {
        await CommentReaction.deleteMany({ commentId: { $in: commentIds } });
      }
      await Comment.deleteMany({ postId: p._id });
      await Reaction.deleteMany({ postId: p._id });
      await deleteNotificationsForPost(p._id);
    }
    await Post.deleteMany({ author: user._id });

    // 3. Clean up comments and replies authored by user on OTHER posts
    const userComments = await Comment.find({ author: user._id });
    const userCommentIds = userComments.map((c) => c._id);
    if (userCommentIds.length > 0) {
      await CommentReaction.deleteMany({ commentId: { $in: userCommentIds } });
      await deleteNotificationsForComments(userCommentIds);
    }
    for (const c of userComments) {
      if (!c.parentCommentId) {
        await Post.findByIdAndUpdate(c.postId, { $inc: { commentsCount: -1 } });
      } else {
        await Comment.findByIdAndUpdate(c.parentCommentId, { $inc: { repliesCount: -1 } });
      }
    }
    await Comment.deleteMany({ author: user._id });

    // 4. Clean up notifications belonging to this user
    await Notification.deleteMany({ $or: [{ recipient: user._id }, { actor: user._id }] });

    // 4. Clean up reactions on other posts and decrement counters
    const userReactions = await Reaction.find({ userId: user._id });
    for (const r of userReactions) {
      await Post.findByIdAndUpdate(r.postId, { $inc: { [`reactionsCount.${r.type}`]: -1 } });
    }
    await Reaction.deleteMany({ userId: user._id });

    // 5. Clean up comment reactions on other comments and decrement counters
    const userCommentLikes = await CommentReaction.find({ userId: user._id });
    for (const cr of userCommentLikes) {
      await Comment.findByIdAndUpdate(cr.commentId, { $inc: { likesCount: -1 } });
    }
    await CommentReaction.deleteMany({ userId: user._id });

    // 6. Clean up OTP records
    await EmailOtp.deleteMany({ email: user.email });

    // 7. Revoke active session
    res.clearCookie(AUTH_COOKIE_NAME, getClearAuthCookieOptions());

    // 8. Delete user record permanently
    await User.findByIdAndDelete(user._id);

    res.status(200).json({
      success: true,
      message: 'Account and associated personal data deleted permanently.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Logs out user by clearing the HttpOnly session cookie.
 */
export function logout(_req: Request, res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, getClearAuthCookieOptions());
  res.status(200).json({
    success: true,
    message: 'Signed out successfully.',
  });
}

/**
 * Issues a short-lived socket authentication token for cross-origin WebSocket handshakes
 * when HTTP API cookies live on the same-origin frontend proxy.
 */
export function getSocketToken(req: AuthRequest, res: Response, next: NextFunction): void {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401, 'UNAUTHENTICATED');
    }

    const token = issueSocketToken({
      id: req.user._id.toString(),
      email: req.user.email,
      role: req.user.role,
    });

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.status(200).json({
      success: true,
      data: {
        token,
        expiresInSeconds: SOCKET_TOKEN_TTL_SECONDS,
      },
    });
  } catch (error) {
    next(error);
  }
}
