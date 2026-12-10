'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '../../../context/AuthContext';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');

function VerifySignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { checkAuth, setUser, showAuthNotice } = useAuth();

  const emailParam = searchParams.get('email') || '';
  const [email, setEmail] = useState(emailParam);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (emailParam) {
      setEmail(emailParam);
    }
  }, [emailParam]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const cleanCode = code.trim();
    if (!cleanCode || !/^[0-9]{4}$/.test(cleanCode)) {
      setError('Please enter a valid 4-digit verification code.');
      return;
    }

    if (!email) {
      setError('No student email specified. Please return to the Sign Up page.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/auth/signup/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, code: cleanCode }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Verification failed.');
      }

      if (data.data?.user) {
        setUser(data.data.user);
      }
      await checkAuth();

      showAuthNotice({
        title: 'Account verified & signed in.',
        description: 'Welcome to RUET Common Room! Your verified student account is ready.',
      });
      router.push('/feed');
    } catch (err: any) {
      setError(err.message || 'Verification failed. Please check the code and try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResendCode() {
    if (!email) return;
    setError(null);
    setSuccessMessage(null);
    setResending(true);

    try {
      const res = await fetch(`${API_BASE}/auth/signup/resend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to resend verification code.');
      }

      showAuthNotice({
        title: 'Verification code sent.',
        description: 'A fresh 4-digit verification code has been dispatched to your email.',
      });
    } catch (err: any) {
      setError(err.message || 'Could not resend code. Please return to sign up.');
    } finally {
      setResending(false);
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
      <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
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
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Verify Your Student Email</h1>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
          We dispatched a 4-digit code to{' '}
          <strong style={{ color: 'var(--color-primary)' }}>{email || 'your RUET student email'}</strong>.
        </p>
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

      <form onSubmit={handleVerify}>
        <div style={{ marginBottom: '1.25rem' }}>
          <label
            htmlFor="verification-code-input"
            style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}
          >
            4-Digit Verification Code
          </label>
          <input
            id="verification-code-input"
            type="text"
            inputMode="numeric"
            maxLength={4}
            placeholder="0000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))}
            required
            autoFocus
            style={{
              letterSpacing: '8px',
              fontSize: '1.5rem',
              fontWeight: 700,
              textAlign: 'center',
              padding: '0.6rem',
            }}
          />
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            Valid for 5 minutes. Enter the exact 4 digits from your RUET webmail.
          </p>
        </div>

        <button
          type="submit"
          className="btn"
          id="btn-verify-signup"
          disabled={loading || code.trim().length !== 4}
          style={{ width: '100%', padding: '0.7rem' }}
        >
          {loading ? 'Activating Account...' : 'Verify and Activate Account'}
        </button>
      </form>

      <div style={{ marginTop: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button
          type="button"
          onClick={handleResendCode}
          disabled={resending}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--color-primary)',
            fontSize: '0.85rem',
            fontWeight: 500,
            cursor: 'pointer',
            padding: 0,
          }}
        >
          {resending ? 'Sending...' : 'Resend Code'}
        </button>

        <Link href="/signup" style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          ← Back to Sign Up
        </Link>
      </div>
    </div>
  );
}

export default function SignupVerifyPage() {
  return (
    <div className="container">
      <Suspense fallback={<p style={{ textAlign: 'center', padding: '2rem' }}>Loading verification portal...</p>}>
        <VerifySignupForm />
      </Suspense>
    </div>
  );
}

