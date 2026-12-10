'use client';

import { useState } from 'react';
import { Flag, X, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { REPORT_REASONS, ReportReason } from '@ruet/shared';
import { useAuth } from '../context/AuthContext';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');

const REASON_LABELS: Record<string, string> = {
  harassment_bullying: 'Harassment or bullying',
  spam_commercial: 'Spam or unwanted promotion',
  hate_speech: 'Hate or abusive content',
  inappropriate_content: 'Inappropriate or explicit content',
  misinformation: 'Misinformation',
  other: 'Other',
};

interface ReportModalProps {
  isOpen: boolean;
  targetType: 'post' | 'comment';
  targetId: string;
  itemSnippet?: string;
  onClose: () => void;
  onSubmitted?: () => void;
}

export function ReportModal({
  isOpen,
  targetType,
  targetId,
  itemSnippet,
  onClose,
  onSubmitted,
}: ReportModalProps) {
  const { user, loading } = useAuth();
  const [reason, setReason] = useState<ReportReason>('harassment_bullying');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // If modal is not open, authentication is still loading, user is not logged in,
  // or user is Super Admin, never render the report modal.
  if (!isOpen || loading || !user || user.role === 'superadmin') return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (user?.role === 'superadmin') {
      setError('Super admins cannot submit reports.');
      return;
    }
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch(`${API_BASE}/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          targetType,
          targetId,
          reason,
          description: description.trim(),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error?.message || data.message || 'Failed to submit report.');
      }

      setSuccess(true);
      if (onSubmitted) {
        onSubmitted();
      }
      setTimeout(() => {
        setSuccess(false);
        setDescription('');
        onClose();
      }, 1500);
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred while submitting report.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '1rem',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        style={{
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
          width: '100%',
          maxWidth: '480px',
          padding: '1.5rem',
          boxShadow: 'var(--shadow-dropdown)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 600, margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Flag size={18} strokeWidth={2} style={{ color: '#ef4444' }} />
            <span>Report {targetType === 'post' ? 'Post' : 'Comment'}</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted, #94a3b8)',
              cursor: 'pointer',
              padding: '0.2rem',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-label="Close"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        {itemSnippet && (
          <div
            style={{
              background: 'var(--bg-muted)',
              padding: '0.6rem 0.75rem',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.85rem',
              color: 'var(--text-muted)',
              marginBottom: '1rem',
              borderLeft: '3px solid var(--color-primary)',
              maxHeight: '70px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            &ldquo;{itemSnippet}&rdquo;
          </div>
        )}

        {error && (
          <div
            className="alert alert-error"
            style={{
              marginBottom: '1rem',
              fontSize: '0.875rem',
              padding: '0.6rem 0.75rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <AlertTriangle size={15} strokeWidth={2} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            className="alert alert-success"
            style={{
              marginBottom: '1rem',
              fontSize: '0.875rem',
              padding: '0.6rem 0.75rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <CheckCircle2 size={16} strokeWidth={2} style={{ color: '#16a34a', flexShrink: 0 }} />
            <span>Thank you. Your report has been submitted for Super Admin review.</span>
          </div>
        )}

        {!success && (
          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: '1rem' }}>
              <label
                htmlFor="report-reason-select"
                style={{ display: 'block', fontSize: '0.875rem', fontWeight: 600, marginBottom: '0.35rem' }}
              >
                Why are you reporting this {targetType}?
              </label>
              <select
                id="report-reason-select"
                value={reason}
                onChange={(e) => setReason(e.target.value as ReportReason)}
                disabled={submitting}
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  borderRadius: 'var(--radius-sm, 6px)',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-muted)',
                  color: 'inherit',
                  fontSize: '0.9rem',
                }}
              >
                {REPORT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {REASON_LABELS[r] || r}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                <label
                  htmlFor="report-description-input"
                  style={{ fontSize: '0.875rem', fontWeight: 600 }}
                >
                  Additional Context (optional)
                </label>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted, #94a3b8)' }}>
                  {description.length}/500
                </span>
              </div>
              <textarea
                id="report-description-input"
                value={description}
                onChange={(e) => setDescription(e.target.value.slice(0, 500))}
                disabled={submitting}
                placeholder="Explain why this content violates community guidelines..."
                rows={3}
                style={{
                  width: '100%',
                  padding: '0.55rem 0.75rem',
                  borderRadius: 'var(--radius-sm, 6px)',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-muted)',
                  color: 'inherit',
                  fontSize: '0.875rem',
                  resize: 'vertical',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="btn btn-secondary"
                id="cancel-report-btn"
                style={{ fontSize: '0.875rem', padding: '0.45rem 0.85rem', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn"
                id="submit-report-btn"
                style={{ fontSize: '0.875rem', padding: '0.45rem 1rem', cursor: 'pointer' }}
              >
                {submitting ? 'Submitting...' : 'Submit Report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

