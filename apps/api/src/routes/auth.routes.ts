import { Router } from 'express';
import {
  requestOtp,
  verifyOtp,
  registerStudent,
  registerGoogleStudent,
  initiateSignup,
  verifySignup,
  resendSignupCode,
  initiateGoogleAuth,
  handleGoogleCallback,
  getCurrentUser,
  getSocketToken,
  logout,
  loginWithPassword,
  setPassword,
  changePassword,
  requestPasswordReset,
  verifyPasswordResetCode,
  resetPassword,
  deleteAccount,
} from '../controllers/auth.controller';
import { validateRequest } from '../middleware/validateRequest';
import { requireAuth } from '../middleware/auth';
import {
  requestOtpSchema,
  verifyOtpSchema,
  registerStudentSchema,
  registerGoogleStudentSchema,
  signupInitiateSchema,
  signupVerifySchema,
  signupResendSchema,
  loginWithPasswordSchema,
  setPasswordSchema,
  changePasswordSchema,
  requestPasswordResetSchema,
  verifyPasswordResetCodeSchema,
  resetPasswordSchema,
  deleteAccountSchema,
} from '@ruet/shared';

const router = Router();

// Student Registration & 4-Digit Verification Endpoints
router.post('/signup/initiate', validateRequest(signupInitiateSchema), initiateSignup);
router.post('/signup/verify', validateRequest(signupVerifySchema), verifySignup);
router.post('/signup/resend', validateRequest(signupResendSchema), resendSignupCode);
router.post('/register', validateRequest(registerStudentSchema), registerStudent);
router.post('/register-google', validateRequest(registerGoogleStudentSchema), registerGoogleStudent);

// University Email & 4-Digit OTP Endpoints
router.post('/request-otp', validateRequest(requestOtpSchema), requestOtp);
router.post('/verify-otp', validateRequest(verifyOtpSchema), verifyOtp);

// Password Authentication Endpoints
router.post('/login', validateRequest(loginWithPasswordSchema), loginWithPassword);
router.post('/set-password', requireAuth, validateRequest(setPasswordSchema), setPassword);
router.post('/change-password', requireAuth, validateRequest(changePasswordSchema), changePassword);

// Password Reset Flow (3 distinct steps supported)
router.post('/forgot-password/request', validateRequest(requestPasswordResetSchema), requestPasswordReset);
router.post('/forgot-password/verify', validateRequest(verifyPasswordResetCodeSchema), verifyPasswordResetCode);
router.post('/forgot-password/reset', validateRequest(resetPasswordSchema), resetPassword);

// Account Deletion Endpoint
router.delete('/account', requireAuth, validateRequest(deleteAccountSchema), deleteAccount);

// Google OAuth 2.0 Endpoints
router.get('/google', initiateGoogleAuth);
router.get('/google/callback', handleGoogleCallback);

// Session & User Endpoints
router.get('/me', requireAuth, getCurrentUser);
router.get('/socket-token', requireAuth, getSocketToken);
router.post('/logout', requireAuth, logout);

export default router;
