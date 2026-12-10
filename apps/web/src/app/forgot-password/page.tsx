'use client';

import { useState, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Eye, EyeOff, Check, Circle } from 'lucide-react';
import { isValidRuetEmail, checkPasswordRules } from '@ruet/shared';
import { useAuth } from '../../context/AuthContext';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');

function ForgotPasswordForm() {
  const router = useRouter();
  const { showAuthNotice } = useAuth();

  // 3-step recovery flow
  const [step, setStep] = useState<'request' | 'verify' | 'set_password'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const passwordEvaluation = checkPasswordRules(newPassword);

  // Step 1: Request Reset Code
  async function handleRequestCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!isValidRuetEmail(cleanEmail)) {
      setError('Please enter a valid 7-digit RUET student email (e.g. 1803001@student.ruet.ac.bd)');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/auth/forgot-password/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to dispatch reset code.');
      }

      setSuccessMessage('A 4-digit verification code has been dispatched to your RUET student email.');
      setStep('verify');
    } catch (err: any) {
      setError(err.message || 'Failed to request reset code. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  // Step 2: Verify the 4-digit OTP Code
  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();

    if (!/^[0-9]{4}$/.test(cleanCode)) {
      setError('Verification code must be exactly 4 digits.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/auth/forgot-password/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, code: cleanCode }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Verification code expired or invalid.');
      }

      setResetToken(data.data?.resetToken || null);
      setSuccessMessage('Code verified successfully! Now choose your new password.');
      setStep('set_password');
    } catch (err: any) {
      setError(err.message || 'Failed to verify reset code. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  // Step 3: Set New Password
  async function handleSaveNewPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const cleanEmail = email.trim().toLowerCase();

    if (!passwordEvaluation.valid) {
      setError(passwordEvaluation.errors.join('. '));
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/auth/forgot-password/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          resetToken,
          code: code.trim(), // fallback
          newPassword,
          confirmPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to reset password.');
      }

      showAuthNotice({
        title: 'Password reset successfully.',
        description: 'You can now log in with your new password.',
      });
      router.push('/login');
    } catch (err: any) {
      setError(err.message || 'Failed to update password. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        maxWidth: '460px',
        margin: '2rem auto',
        padding: '2rem',
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--radius-md)',
      }}
    >
      <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
        <div style={{ display: 'inline-flex', marginBottom: '0.75rem' }}>
          <span className="ruet-logo-badge">
            <img
              src="/RUET_logo.svg"
              alt="RUET Logo"
              width={48}
              height={55}
              style={{ width: '48px', height: '55px', display: 'block' }}
            />
          </span>
        </div>
        <h1 style={{ fontSize: '1.4rem', fontWeight: 700 }}>Reset Forgotten Password</h1>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
          {step === 'request' && 'Step 1: Enter your verified RUET email to receive a 4-digit reset code.'}
          {step === 'verify' && `Step 2: Enter the 4-digit code sent to ${email}.`}
          {step === 'set_password' && 'Step 3: Create and confirm your new secure password.'}
        </p>
      </div>

      {/* Progress Indicators */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem' }}>
        <div
          style={{
            flex: 1,
            height: '4px',
            borderRadius: '2px',
            background: 'var(--color-primary)',
          }}
        />
        <div
          style={{
            flex: 1,
            height: '4px',
            borderRadius: '2px',
            background: step === 'verify' || step === 'set_password' ? 'var(--color-primary)' : 'var(--border-color)',
          }}
        />
        <div
          style={{
            flex: 1,
            height: '4px',
            borderRadius: '2px',
            background: step === 'set_password' ? 'var(--color-primary)' : 'var(--border-color)',
          }}
        />
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '1.25rem' }}>
          {error}
        </div>
      )}

      {successMessage && (
        <div className="alert alert-success" role="status" style={{ marginBottom: '1.25rem' }}>
          {successMessage}
        </div>
      )}

      {step === 'request' && (
        /* Step 1: Request Code */
        <form onSubmit={handleRequestCode}>
          <div style={{ marginBottom: '1.25rem' }}>
            <label
              htmlFor="reset-email-input"
              style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.875rem', fontWeight: 600 }}
            >
              RUET Student Email
            </label>
            <input
              id="reset-email-input"
              type="email"
              placeholder="e.g. 1803001@student.ruet.ac.bd"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
              Must be your 7-digit roll email ending in @student.ruet.ac.bd
            </p>
          </div>

          <button
            type="submit"
            className="btn"
            id="btn-send-reset-code"
            disabled={loading || !isValidRuetEmail(email)}
            style={{ width: '100%', padding: '0.7rem' }}
          >
            {loading ? 'Sending Code...' : 'Send 4-Digit Reset Code'}
          </button>
        </form>
      )}

      {step === 'verify' && (
        /* Step 2: Verify Code */
        <form onSubmit={handleVerifyCode}>
          <div style={{ marginBottom: '1.25rem' }}>
            <label
              htmlFor="reset-code-input"
              style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.875rem', fontWeight: 600 }}
            >
              4-Digit Verification Code
            </label>
            <input
              id="reset-code-input"
              type="text"
              inputMode="numeric"
              maxLength={4}
              placeholder="e.g. 4821"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              style={{ letterSpacing: '4px', textAlign: 'center', fontSize: '1.2rem', fontWeight: 700 }}
            />
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
              Enter the code sent to {email}. Valid for 5 minutes.
            </p>
          </div>

          <button
            type="submit"
            className="btn"
            id="btn-verify-reset-code"
            disabled={loading || code.trim().length !== 4}
            style={{ width: '100%', padding: '0.7rem' }}
          >
            {loading ? 'Verifying Code...' : 'Verify Code'}
          </button>

          <button
            type="button"
            onClick={() => {
              setStep('request');
              setCode('');
              setError(null);
            }}
            style={{
              width: '100%',
              marginTop: '0.5rem',
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              fontSize: '0.85rem',
              padding: '0.4rem',
            }}
          >
            ← Request a new code
          </button>
        </form>
      )}

      {step === 'set_password' && (
        /* Step 3: Set New Password */
        <form onSubmit={handleSaveNewPassword}>
          <div style={{ marginBottom: '1rem' }}>
            <label
              htmlFor="new-password-input"
              style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.875rem', fontWeight: 600 }}
            >
              New Password
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="new-password-input"
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter new password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                style={{ paddingRight: '2.5rem' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--text-muted)',
                  fontSize: '0.85rem',
                  padding: '4px',
                }}
              >
                {showPassword ? <EyeOff size={16} strokeWidth={2} /> : <Eye size={16} strokeWidth={2} />}
              </button>
            </div>
          </div>

          <div style={{ marginBottom: '1.25rem' }}>
            <label
              htmlFor="confirm-password-input"
              style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.875rem', fontWeight: 600 }}
            >
              Confirm New Password
            </label>
            <input
              id="confirm-password-input"
              type={showPassword ? 'text' : 'password'}
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          {/* Password Requirements Checklist */}
          <div
            style={{
              padding: '0.75rem',
              background: 'var(--bg-muted)',
              borderRadius: 'var(--radius-sm)',
              marginBottom: '1.25rem',
              fontSize: '0.785rem',
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: '0.35rem' }}>Password Requirements:</div>
            <ul style={{ listStyle: 'none', paddingLeft: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: passwordEvaluation.hasMinLength ? 'var(--color-success)' : 'var(--text-muted)' }}>
                {passwordEvaluation.hasMinLength ? <Check size={13} strokeWidth={2.5} /> : <Circle size={10} strokeWidth={2} />}
                <span>At least 6 characters</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: passwordEvaluation.hasUppercase ? 'var(--color-success)' : 'var(--text-muted)' }}>
                {passwordEvaluation.hasUppercase ? <Check size={13} strokeWidth={2.5} /> : <Circle size={10} strokeWidth={2} />}
                <span>At least one uppercase English letter (A-Z)</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: passwordEvaluation.hasLowercase ? 'var(--color-success)' : 'var(--text-muted)' }}>
                {passwordEvaluation.hasLowercase ? <Check size={13} strokeWidth={2.5} /> : <Circle size={10} strokeWidth={2} />}
                <span>At least one lowercase English letter (a-z)</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: passwordEvaluation.hasNumber ? 'var(--color-success)' : 'var(--text-muted)' }}>
                {passwordEvaluation.hasNumber ? <Check size={13} strokeWidth={2.5} /> : <Circle size={10} strokeWidth={2} />}
                <span>At least one number (0-9)</span>
              </li>
              <li style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: passwordEvaluation.hasSymbol ? 'var(--color-success)' : 'var(--text-muted)' }}>
                {passwordEvaluation.hasSymbol ? <Check size={13} strokeWidth={2.5} /> : <Circle size={10} strokeWidth={2} />}
                <span>At least one symbol or special character (e.g. @, #, $)</span>
              </li>
            </ul>
          </div>

          <button
            type="submit"
            className="btn"
            id="btn-submit-reset-password"
            disabled={loading || !passwordEvaluation.valid || newPassword !== confirmPassword}
            style={{ width: '100%', padding: '0.7rem' }}
          >
            {loading ? 'Updating Password...' : 'Save New Password & Sign In'}
          </button>
        </form>
      )}

      <div style={{ marginTop: '1.5rem', textAlign: 'center', fontSize: '0.85rem' }}>
        <Link href="/login" style={{ color: 'var(--color-primary)' }}>
          ← Back to Log In
        </Link>
      </div>
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <div className="container">
      <Suspense fallback={<p style={{ textAlign: 'center', padding: '2rem' }}>Loading reset portal...</p>}>
        <ForgotPasswordForm />
      </Suspense>
    </div>
  );
}
