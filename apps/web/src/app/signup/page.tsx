'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Eye, EyeOff, Check, Circle } from 'lucide-react';
import { isValidRuetEmail, checkPasswordRules } from '@ruet/shared';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');

function SignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialError = searchParams.get('error');
  const initialEmail = searchParams.get('email') || '';
  const initialName = searchParams.get('name') || '';

  const [displayName, setDisplayName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [department, setDepartment] = useState('');
  const [series, setSeries] = useState('');
  const [section, setSection] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const passwordEvaluation = checkPasswordRules(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!isValidRuetEmail(cleanEmail)) {
      setError('Please enter a valid RUET student email (e.g. 1803001@student.ruet.ac.bd).');
      return;
    }

    if (!displayName.trim() || displayName.trim().length < 2) {
      setError('Full name must be at least 2 characters long.');
      return;
    }

    const cleanSeries = series.trim();
    if (cleanSeries && !/^[0-9]{4}$/.test(cleanSeries)) {
      setError('Series must contain exactly four digits (e.g. 2024 or 2201).');
      return;
    }

    if (!passwordEvaluation.valid) {
      setError(passwordEvaluation.errors.join('. '));
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(`${API_BASE}/auth/signup/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: displayName.trim(),
          email: cleanEmail,
          department: department.trim(),
          series: cleanSeries,
          section: section.trim(),
          password,
          confirmPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Failed to initiate registration.');
      }

      router.push(`/signup/verify?email=${encodeURIComponent(cleanEmail)}`);
    } catch (err: any) {
      setError(err.message || 'An error occurred during registration. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      style={{
        maxWidth: '500px',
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
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>
          Create Your RUET Student Account
        </h1>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
          Join verified students from Rajshahi University of Engineering & Technology.
        </p>
      </div>

      {error && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: '1.25rem' }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        {/* Full Name */}
        <div style={{ marginBottom: '1rem' }}>
          <label htmlFor="signup-name" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}>
            Full Name / Display Name <span style={{ color: 'var(--color-error)' }}>*</span>
          </label>
          <input
            id="signup-name"
            type="text"
            placeholder="e.g. Tanvir Ahmed"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            required
            autoComplete="name"
          />
        </div>

        {/* University Email */}
        <div style={{ marginBottom: '1rem' }}>
          <label htmlFor="signup-email" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}>
            RUET Student Email <span style={{ color: 'var(--color-error)' }}>*</span>
          </label>
          <input
            id="signup-email"
            type="email"
            placeholder="e.g. 1803001@student.ruet.ac.bd"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>
            Must be your official 7-digit roll number ending in @student.ruet.ac.bd
          </p>
        </div>

        {/* Academic Details: Plain text inputs (Optional) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
          <div>
            <label htmlFor="signup-department" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              Department
            </label>
            <input
              id="signup-department"
              type="text"
              placeholder="e.g. CSE"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="signup-series" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              Series
            </label>
            <input
              id="signup-series"
              type="text"
              maxLength={4}
              placeholder="e.g. 2024"
              value={series}
              onChange={(e) => setSeries(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="signup-section" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}>
              Section
            </label>
            <input
              id="signup-section"
              type="text"
              placeholder="e.g. A"
              value={section}
              onChange={(e) => setSection(e.target.value)}
            />
          </div>
        </div>

        {/* Password */}
        <div style={{ marginBottom: '1rem' }}>
          <label htmlFor="signup-password" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}>
            Password <span style={{ color: 'var(--color-error)' }}>*</span>
          </label>
          <div style={{ position: 'relative' }}>
            <input
              id="signup-password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Create a strong password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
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

        {/* Confirm Password */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label htmlFor="signup-confirm-password" style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}>
            Confirm Password <span style={{ color: 'var(--color-error)' }}>*</span>
          </label>
          <input
            id="signup-confirm-password"
            type={showPassword ? 'text' : 'password'}
            placeholder="Confirm password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            autoComplete="new-password"
          />
        </div>

        {/* Password Checklist */}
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
          id="btn-complete-signup"
          disabled={loading || !passwordEvaluation.valid || !passwordsMatch}
          style={{ width: '100%', padding: '0.7rem' }}
        >
          {loading ? 'Submitting Details...' : 'Continue to Verification'}
        </button>
      </form>

      <div style={{ marginTop: '1.5rem', textAlign: 'center', fontSize: '0.85rem' }}>
        Already have an account?{' '}
        <Link href="/login" style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
          Log In
        </Link>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <div className="container">
      <Suspense fallback={<p style={{ textAlign: 'center', padding: '2rem' }}>Loading registration portal...</p>}>
        <SignupForm />
      </Suspense>
    </div>
  );
}
