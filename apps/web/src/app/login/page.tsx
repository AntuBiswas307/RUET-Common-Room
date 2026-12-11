'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Eye, EyeOff } from 'lucide-react';
import { isValidRuetEmail } from '@ruet/shared';
import { useAuth } from '../../context/AuthContext';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');
const BACKEND_HOST = (process.env.NEXT_PUBLIC_SOCKET_URL || API_BASE.replace(/\/api$/, '')).replace(/\/$/, '');
// Guarantees destination resolves to <BACKEND_HOST>/api/auth/google with no duplicated /api
const GOOGLE_AUTH_URL = `${BACKEND_HOST}/api/auth/google`;

function LoginForm() {
  const router = useRouter();
  const { checkAuth, setUser, showAuthNotice } = useAuth();
  const searchParams = useSearchParams();
  const oauthError = searchParams.get('error');
  const infoMessage = searchParams.get('message');

  useEffect(() => {
    if (oauthError && typeof window !== 'undefined') {
      sessionStorage.removeItem('ruet_oauth_pending');
    }
  }, [oauthError]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(oauthError);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(infoMessage);

  // Handle Password Login
  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setErrorCode(null);
    setSuccessMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!isValidRuetEmail(cleanEmail)) {
      setError('Please enter a valid 7-digit RUET student email (e.g. 1803001@student.ruet.ac.bd)');
      return;
    }

    if (!password) {
      setError('Password is required.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: cleanEmail, password }),
      });

      const data = await res.json();
      if (!res.ok) {
        const code = data.error?.code;
        setErrorCode(code || null);
        if (code === 'USER_NOT_FOUND') {
          setError('User not found. Please sign up to create an account.');
        } else if (code === 'INCORRECT_PASSWORD') {
          setError('Incorrect password. Please try again.');
        } else {
          setError(data.error?.message || 'Invalid email or password. Please try again.');
        }
        return;
      }

      const verifiedUser = await checkAuth({ force: true });
      if (!verifiedUser) {
        setUser(null);
        setError(
          'Signed in, but your browser could not verify the session cookie. Please ensure cookies are enabled for this site and try again.'
        );
        return;
      }

      showAuthNotice({
        title: 'Signed in successfully.',
        description: `Welcome back, ${verifiedUser.displayName || data.data?.user?.displayName || 'RUETian'}!`,
      });
      router.push('/feed');
    } catch (err: any) {
      setError(err.message || 'Invalid email or password. Please try again.');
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
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Student Log In</h1>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
          Exclusive to Rajshahi University of Engineering & Technology
        </p>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '1.25rem' }}>
          <div>{error}</div>
          {errorCode === 'USER_NOT_FOUND' && (
            <div style={{ marginTop: '0.65rem' }}>
              <Link
                href={`/signup?email=${encodeURIComponent(email.trim().toLowerCase())}`}
                id="link-not-found-signup"
                className="btn btn-secondary"
                style={{
                  display: 'inline-block',
                  fontSize: '0.85rem',
                  padding: '0.35rem 0.8rem',
                  textDecoration: 'none',
                }}
              >
                Sign Up for an Account →
              </Link>
            </div>
          )}
        </div>
      )}

      {successMessage && (
        <div className="alert alert-success" role="status" style={{ marginBottom: '1.25rem' }}>
          {successMessage}
        </div>
      )}

      {/* Option A: Continue with Google */}
      <a
        href={GOOGLE_AUTH_URL}
        id="btn-google-signin"
        onClick={() => {
          if (typeof window !== 'undefined') {
            sessionStorage.setItem('ruet_oauth_pending', '1');
          }
        }}
        className="btn"
        style={{
          width: '100%',
          background: '#ffffff',
          color: '#1f2937',
          border: '1px solid #d1d5db',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.75rem',
          padding: '0.65rem 1rem',
          fontSize: '0.95rem',
          fontWeight: 600,
          marginBottom: '1.5rem',
          textDecoration: 'none',
          cursor: 'pointer',
          boxSizing: 'border-box',
        }}
      >
        <svg width="18" height="18" viewBox="0 0 18 18">
          <path
            fill="#4285F4"
            d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.616z"
          />
          <path
            fill="#34A853"
            d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
          />
          <path
            fill="#FBBC05"
            d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707s.102-1.167.282-1.707V4.961H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.039l3.007-2.332z"
          />
          <path
            fill="#EA4335"
            d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.961L3.964 7.293C4.672 5.166 6.656 3.58 9 3.58z"
          />
        </svg>
        Continue with Google
      </a>

      {/* Divider */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          textAlign: 'center',
          margin: '1.25rem 0',
          color: 'var(--text-muted)',
          fontSize: '0.85rem',
        }}
      >
        <div style={{ flex: 1, borderBottom: '1px solid var(--border-color)' }}></div>
        <span style={{ padding: '0 0.75rem', fontWeight: 500 }}>OR LOG IN WITH PASSWORD</span>
        <div style={{ flex: 1, borderBottom: '1px solid var(--border-color)' }}></div>
      </div>

      {/* Option B: Log In with Password */}
      <form onSubmit={handlePasswordLogin}>
        <div style={{ marginBottom: '1rem' }}>
          <label
            htmlFor="email-input"
            style={{ display: 'block', marginBottom: '0.35rem', fontSize: '0.875rem', fontWeight: 600 }}
          >
            RUET Student Email
          </label>
          <input
            id="email-input"
            type="email"
            placeholder="e.g. 1803001@student.ruet.ac.bd"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </div>

        <div style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
            <label
              htmlFor="password-input"
              style={{ fontSize: '0.875rem', fontWeight: 600 }}
            >
              Password
            </label>
            <Link
              href="/forgot-password"
              style={{ fontSize: '0.785rem', color: 'var(--color-primary)' }}
            >
              Forgot Password?
            </Link>
          </div>
          <div style={{ position: 'relative' }}>
            <input
              id="password-input"
              type={showPassword ? 'text' : 'password'}
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              style={{ paddingRight: '2.5rem' }}
            />
            <button
              type="button"
              id="toggle-password-visibility"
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
                padding: '4px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {showPassword ? <EyeOff size={16} strokeWidth={2} /> : <Eye size={16} strokeWidth={2} />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          className="btn"
          id="btn-password-signin"
          disabled={loading}
          style={{ width: '100%', padding: '0.7rem' }}
        >
          {loading ? 'Logging In...' : 'Log In'}
        </button>
      </form>

      {/* Prominent Link to Sign Up */}
      <div style={{ marginTop: '1.5rem', textAlign: 'center', fontSize: '0.875rem' }}>
        Don't have an account?{' '}
        <Link href="/signup" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
          Sign Up
        </Link>
      </div>

      <div style={{ marginTop: '1.25rem', textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
        By logging in, you agree to our{' '}
        <Link href="/community-guidelines" style={{ color: 'var(--color-primary)' }}>
          Community Guidelines
        </Link>{' '}
        and{' '}
        <Link href="/privacy" style={{ color: 'var(--color-primary)' }}>
          Privacy Policy
        </Link>
        .
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="container">
      <Suspense fallback={<p style={{ textAlign: 'center', padding: '2rem' }}>Loading sign-in portal...</p>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
