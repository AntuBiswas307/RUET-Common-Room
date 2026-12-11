'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Shield, ShieldAlert, CheckCircle2, AlertTriangle, Trash2, Check, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../lib/media';
import { getChatSocket } from '../lib/socket';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');

const REASON_LABELS: Record<string, string> = {
  harassment_bullying: 'Harassment or bullying',
  spam_commercial: 'Spam or unwanted promotion',
  hate_speech: 'Hate or abusive content',
  inappropriate_content: 'Inappropriate or explicit content',
  misinformation: 'Misinformation',
  other: 'Other',
};

interface ReportItem {
  id: string;
  reporter?: {
    displayName?: string;
    email?: string;
    department?: string;
    series?: string;
    role?: string;
    profilePictureUrl?: string;
  };
  targetType: 'post' | 'comment';
  targetId: string;
  reason: string;
  description?: string;
  status: 'pending' | 'reviewed' | 'dismissed' | 'action_taken' | 'resolved';
  actionTaken?: string;
  resolutionNotes?: string;
  resolvedBy?: {
    displayName?: string;
    email?: string;
  };
  resolvedAt?: string;
  reviewedBy?: {
    displayName?: string;
    email?: string;
  };
  reviewedAt?: string;
  createdAt: string;
  targetContent?: {
    id: string;
    content: string;
    category?: string;
    images?: Array<{ url: string; altText?: string }>;
    isAnonymous?: boolean;
    isReply?: boolean;
    postId?: string;
    author?: {
      displayName?: string;
      email?: string;
      department?: string;
      series?: string;
      profilePictureUrl?: string;
    };
    createdAt: string;
  } | null;
  contentDeleted: boolean;
}

interface StatsData {
  pendingCount: number;
  totalCount: number;
  actionTakenCount: number;
  dismissedCount: number;
}

export function ModerationDashboard() {
  const { user, loading: authLoading, showAuthNotice } = useAuth();
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [stats, setStats] = useState<StatsData>({
    pendingCount: 0,
    totalCount: 0,
    actionTakenCount: 0,
    dismissedCount: 0,
  });
  const [filterStatus, setFilterStatus] = useState<string>('pending');
  const [loading, setLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Resolution confirmation modal state
  const [confirmModal, setConfirmModal] = useState<{
    reportId: string;
    action: 'delete_content' | 'dismiss' | 'mark_reviewed';
    targetType: string;
    contentDeleted: boolean;
  } | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [resolving, setResolving] = useState(false);

  // Fetch queue
  const fetchReports = useCallback(async (status: string) => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/admin/reports?status=${status}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setReports(json.data.reports || []);
        }
      } else {
        const json = await res.json().catch(() => ({}));
        setActionError(json.error?.message || 'Failed to fetch reports queue.');
      }
    } catch (err: any) {
      setActionError(err.message || 'Network error fetching reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch stats
  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/reports/stats`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setStats(json.data);
        }
      }
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    if (user && user.role === 'superadmin') {
      fetchReports(filterStatus);
      fetchStats();

      const socket = getChatSocket();
      if (!socket) return;

      function handleSocketEvent() {
        fetchReports(filterStatus);
        fetchStats();
      }

      socket.on('report:new', handleSocketEvent);
      socket.on('report:resolved', handleSocketEvent);
      socket.on('report:count', handleSocketEvent);

      return () => {
        socket.off('report:new', handleSocketEvent);
        socket.off('report:resolved', handleSocketEvent);
        socket.off('report:count', handleSocketEvent);
      };
    }
  }, [user, filterStatus, fetchReports, fetchStats]);

  // Handle action submission
  async function handleExecuteAction() {
    if (!confirmModal) return;
    setResolving(true);
    setActionError(null);

    try {
      const res = await fetch(`${API_BASE}/admin/reports/${confirmModal.reportId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: confirmModal.action,
          resolutionNotes: resolutionNotes.trim(),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error?.message || data.message || 'Failed to execute moderation action.');
      }

      const actionName =
        confirmModal.action === 'delete_content'
          ? 'Content deleted and report marked as action taken'
          : confirmModal.action === 'dismiss'
          ? 'Report dismissed successfully'
          : 'Report marked as reviewed';

      setConfirmModal(null);
      setResolutionNotes('');
      fetchReports(filterStatus);
      fetchStats();
      showAuthNotice({
        title: `${actionName}.`,
        description: 'The moderation queue and report statistics have been updated.',
      });
    } catch (err: any) {
      setActionError(err.message || 'Error executing action.');
    } finally {
      setResolving(false);
    }
  }

  // 1. Auth Loading state
  if (authLoading) {
    return (
      <div className="container" style={{ maxWidth: '960px', margin: '3rem auto', padding: '0 1rem' }}>
        <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
          Verifying Super Admin administrative permissions...
        </div>
      </div>
    );
  }

  // 2. Unauthorized state: hide all moderation data from ordinary students / guests
  if (!user || user.role !== 'superadmin') {
    return (
      <div className="container" style={{ maxWidth: '720px', margin: '3rem auto', padding: '0 1rem' }}>
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md, 8px)',
            padding: '2.5rem 2rem',
            textAlign: 'center',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.75rem', color: '#ef4444' }}>
            <ShieldAlert size={42} strokeWidth={2} />
          </div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#ef4444', marginBottom: '0.75rem' }}>
            Access Denied
          </h1>
          <p style={{ color: 'var(--text-muted, #94a3b8)', marginBottom: '1.5rem', fontSize: '0.95rem', lineHeight: 1.5 }}>
            This Moderation Dashboard and Reports Queue is strictly restricted to the designated Super Admin. Ordinary student accounts do not have access to moderation records or administrative tools.
          </p>
          <Link href="/feed" className="btn btn-secondary">
            Return to Feed
          </Link>
        </div>
      </div>
    );
  }

  // 3. Authorized Super Admin Dashboard
  return (
    <div className="container" style={{ maxWidth: '1040px', margin: '2rem auto', padding: '0 1rem' }}>
      {/* Top Explanation & Header */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md, 8px)',
          padding: '1.75rem 2rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '0.75rem' }}>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Shield size={22} strokeWidth={2.2} style={{ color: 'var(--color-primary)' }} />
            <span>Moderation</span>
          </h1>
          <Link href="/feed" className="btn btn-secondary" style={{ fontSize: '0.85rem', padding: '0.35rem 0.75rem' }}>
            ← Return to Feed
          </Link>
        </div>
        <p style={{ color: 'var(--text-muted, #94a3b8)', fontSize: '0.925rem', lineHeight: 1.6, margin: 0 }}>
          Community moderation helps keep RUET Common Room safe and respectful. The designated Super Admin is responsible for reviewing reported posts and comments and can remove content that violates the Community Guidelines. Users can report inappropriate posts and comments at any time using the Report button on each item, and all reports arrive in this queue for administrative inspection and decision.
        </p>
      </div>

      {/* Summary Statistics Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div
          style={{
            background: 'var(--bg-surface)',
            border: stats.pendingCount > 0 ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md, 8px)',
            padding: '1.25rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#f87171', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
            Pending Reports
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 700, color: stats.pendingCount > 0 ? '#ef4444' : 'inherit' }} id="stat-pending-count">
            {stats.pendingCount}
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md, 8px)',
            padding: '1.25rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#4ade80', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
            Action Taken
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 700 }}>
            {stats.actionTakenCount}
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md, 8px)',
            padding: '1.25rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
            Dismissed
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 700 }}>
            {stats.dismissedCount}
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md, 8px)',
            padding: '1.25rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-primary-text)', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
            Total Reports
          </div>
          <div style={{ fontSize: '1.85rem', fontWeight: 700 }}>
            {stats.totalCount}
          </div>
        </div>
      </div>

      {/* Global Alerts */}
      {actionError && (
        <div
          className="alert alert-error"
          style={{
            marginBottom: '1.25rem',
            padding: '0.75rem 1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
        >
          <AlertTriangle size={16} strokeWidth={2} style={{ flexShrink: 0 }} />
          <span>{actionError}</span>
        </div>
      )}

      {/* Filter Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          flexWrap: 'wrap',
          marginBottom: '1.25rem',
          borderBottom: '1px solid var(--border-color)',
          paddingBottom: '0.75rem',
        }}
      >
        {[
          { key: 'pending', label: 'Pending', count: stats.pendingCount },
          { key: 'action_taken', label: 'Action Taken', count: stats.actionTakenCount },
          { key: 'dismissed', label: 'Dismissed', count: stats.dismissedCount },
          { key: 'reviewed', label: 'Reviewed' },
          { key: 'all', label: 'All Reports', count: stats.totalCount },
        ].map((tab) => {
          const isActive = filterStatus === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              id={`filter-tab-${tab.key}`}
              onClick={() => setFilterStatus(tab.key)}
              style={{
                fontSize: '0.875rem',
                fontWeight: 600,
                padding: '0.45rem 0.85rem',
                borderRadius: 'var(--radius-sm, 6px)',
                cursor: 'pointer',
                background: isActive ? 'var(--color-primary)' : 'transparent',
                color: isActive ? '#ffffff' : 'var(--text-muted)',
                border: isActive ? '1px solid var(--color-primary)' : '1px solid transparent',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              {tab.label}
              {typeof tab.count === 'number' && (
                <span
                  style={{
                    fontSize: '0.725rem',
                    padding: '0.1rem 0.4rem',
                    borderRadius: '9999px',
                    background: isActive ? 'rgba(255, 255, 255, 0.25)' : 'var(--bg-muted)',
                    color: isActive ? '#ffffff' : 'inherit',
                  }}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Reports Queue List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-muted)' }}>
          Loading reports queue...
        </div>
      ) : reports.length === 0 ? (
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md, 8px)',
            padding: '3rem 2rem',
            textAlign: 'center',
            color: 'var(--text-muted, #94a3b8)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.65rem', color: 'var(--color-accent-emerald)' }}>
            <CheckCircle2 size={36} strokeWidth={2} />
          </div>
          <p style={{ fontSize: '1rem', margin: 0 }}>
            {filterStatus === 'pending'
              ? 'All caught up! There are currently no pending content reports.'
              : `No reports found with status "${filterStatus}".`}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {reports.map((report) => {
            const isPending = report.status === 'pending';
            const reasonLabel = REASON_LABELS[report.reason] || report.reason;

            return (
              <div
                key={report.id}
                id={`report-item-${report.id}`}
                style={{
                  background: 'var(--bg-surface)',
                  border: isPending ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-md, 8px)',
                  padding: '1.25rem 1.5rem',
                }}
              >
                {/* Header row: Target Type, Reason, Status, Date */}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    marginBottom: '0.75rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        padding: '0.2rem 0.55rem',
                        borderRadius: '4px',
                        textTransform: 'uppercase',
                        background: report.targetType === 'post' ? 'var(--color-primary-light)' : 'var(--color-warning-bg)',
                        color: report.targetType === 'post' ? 'var(--color-primary-text)' : 'var(--color-warning)',
                        border: report.targetType === 'post' ? '1px solid var(--color-primary-border)' : '1px solid var(--color-warning-border)',
                      }}
                    >
                      {report.targetType === 'post'
                        ? 'Post Report'
                        : report.targetContent?.isReply
                        ? 'Reply Report'
                        : 'Comment Report'}
                    </span>

                    <span
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        padding: '0.2rem 0.55rem',
                        borderRadius: '4px',
                        background: '#fee2e2',
                        color: '#991b1b',
                      }}
                    >
                      Reason: {reasonLabel}
                    </span>

                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        padding: '0.2rem 0.5rem',
                        borderRadius: '4px',
                        background:
                          report.status === 'pending'
                            ? 'var(--color-warning-bg)'
                            : report.status === 'action_taken'
                            ? 'var(--color-success-bg)'
                            : report.status === 'dismissed'
                            ? 'var(--bg-muted)'
                            : 'var(--color-primary-light)',
                        color:
                          report.status === 'pending'
                            ? 'var(--color-warning)'
                            : report.status === 'action_taken'
                            ? 'var(--color-success)'
                            : report.status === 'dismissed'
                            ? 'var(--text-muted)'
                            : 'var(--color-primary-text)',
                        textTransform: 'uppercase',
                      }}
                    >
                      {report.status.replace('_', ' ')}
                    </span>
                  </div>

                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted, #94a3b8)' }}>
                    {new Date(report.createdAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>

                {/* Reporter information (Restricted to Super Admin review) */}
                <div
                  style={{
                    fontSize: '0.825rem',
                    color: 'var(--text-muted, #94a3b8)',
                    marginBottom: '0.75rem',
                    background: 'var(--bg-muted)',
                    padding: '0.5rem 0.75rem',
                    borderRadius: 'var(--radius-sm, 6px)',
                  }}
                >
                  <strong>Reported by:</strong>{' '}
                  {report.reporter?.displayName || 'Student'}{' '}
                  <span style={{ color: 'var(--text-muted)' }}>({report.reporter?.email || 'verified'})</span>
                  {report.reporter?.department && ` • ${report.reporter.department}`}
                  {report.reporter?.series && ` 'Series ${report.reporter.series}`}
                  {report.description && (
                    <div style={{ marginTop: '0.35rem', color: 'var(--text-primary)' }}>
                      <em>Note:</em> &ldquo;{report.description}&rdquo;
                    </div>
                  )}
                </div>

                {/* Target Content Preview */}
                <div
                  style={{
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-sm, 6px)',
                    padding: '0.85rem 1rem',
                    marginBottom: '1rem',
                    background: 'var(--bg-muted)',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.45rem' }}>
                    Reported Content Preview
                  </div>

                  {report.contentDeleted || !report.targetContent ? (
                    <div style={{ color: '#f87171', fontSize: '0.875rem', fontStyle: 'italic', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <AlertTriangle size={15} strokeWidth={2} style={{ flexShrink: 0 }} />
                      <span>The reported content has already been removed or deleted from the platform.</span>
                    </div>
                  ) : (
                    <div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.4rem' }}>
                        Author: <strong>{report.targetContent.author?.displayName || 'Author'}</strong> (
                        {report.targetContent.author?.email})
                        {report.targetContent.author?.department && ` • ${report.targetContent.author.department}`}
                        {report.targetContent.createdAt &&
                          ` • Posted on ${new Date(report.targetContent.createdAt).toLocaleDateString()}`}
                      </div>

                      <p style={{ fontSize: '0.925rem', lineHeight: 1.5, margin: '0 0 0.5rem 0', whiteSpace: 'pre-wrap' }}>
                        {report.targetContent.content}
                      </p>

                      {report.targetContent.images && report.targetContent.images.length > 0 && (
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                          {report.targetContent.images.map((img, idx) => (
                            <img
                              key={idx}
                              src={resolveMediaUrl(img.url)}
                              alt={img.altText || 'Reported image attachment'}
                              crossOrigin="use-credentials"
                              style={{
                                width: '70px',
                                height: '70px',
                                objectFit: 'cover',
                                borderRadius: '4px',
                                border: '1px solid var(--border-color)',
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Resolution Summary (if resolved) */}
                {report.status !== 'pending' && (
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--text-muted, #94a3b8)',
                      padding: '0.5rem 0.75rem',
                      background: 'var(--color-primary-light)',
                      borderRadius: 'var(--radius-sm)',
                      borderLeft: '3px solid var(--color-primary)',
                    }}
                  >
                    <div>
                      <strong>Resolved on:</strong>{' '}
                      {report.resolvedAt ? new Date(report.resolvedAt).toLocaleString() : 'N/A'}{' '}
                      {report.resolvedBy?.displayName && `by Super Admin (${report.resolvedBy.displayName})`}
                      {report.actionTaken && ` • Action: ${report.actionTaken}`}
                    </div>
                    {report.resolutionNotes && (
                      <div style={{ marginTop: '0.25rem' }}>
                        <em>Resolution Note:</em> {report.resolutionNotes}
                      </div>
                    )}
                  </div>
                )}

                {/* Action Buttons for Pending Reports */}
                {isPending && (
                  <div
                    style={{
                      display: 'flex',
                      gap: '0.65rem',
                      justifyContent: 'flex-end',
                      flexWrap: 'wrap',
                      marginTop: '0.5rem',
                    }}
                  >
                    {!report.contentDeleted && report.targetContent && (
                      <button
                        type="button"
                        id={`btn-delete-report-${report.id}`}
                        onClick={() =>
                          setConfirmModal({
                            reportId: report.id,
                            action: 'delete_content',
                            targetType: report.targetType,
                            contentDeleted: false,
                          })
                        }
                        className="btn"
                        style={{
                          fontSize: '0.8rem',
                          padding: '0.35rem 0.75rem',
                          background: '#dc2626',
                          borderColor: '#dc2626',
                          color: '#ffffff',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                        }}
                      >
                        <Trash2 size={13} strokeWidth={2} />
                        <span>Delete Content & Take Action</span>
                      </button>
                    )}

                    {report.contentDeleted && (
                      <button
                        type="button"
                        id={`btn-resolve-deleted-${report.id}`}
                        onClick={() =>
                          setConfirmModal({
                            reportId: report.id,
                            action: 'delete_content',
                            targetType: report.targetType,
                            contentDeleted: true,
                          })
                        }
                        className="btn"
                        style={{
                          fontSize: '0.8rem',
                          padding: '0.35rem 0.75rem',
                          background: 'var(--color-primary)',
                          borderColor: 'var(--color-primary)',
                          color: '#ffffff',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                        }}
                      >
                        <Check size={13} strokeWidth={2.2} />
                        <span>Mark as Resolved (Already Deleted)</span>
                      </button>
                    )}

                    <button
                      type="button"
                      id={`btn-dismiss-report-${report.id}`}
                      onClick={() =>
                        setConfirmModal({
                          reportId: report.id,
                          action: 'dismiss',
                          targetType: report.targetType,
                          contentDeleted: report.contentDeleted,
                        })
                      }
                      className="btn btn-secondary"
                      style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                    >
                      <X size={13} strokeWidth={2.2} />
                      <span>Dismiss Report</span>
                    </button>

                    <button
                      type="button"
                      id={`btn-reviewed-report-${report.id}`}
                      onClick={() =>
                        setConfirmModal({
                          reportId: report.id,
                          action: 'mark_reviewed',
                          targetType: report.targetType,
                          contentDeleted: report.contentDeleted,
                        })
                      }
                      className="btn btn-secondary"
                      style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem', cursor: 'pointer' }}
                    >
                      Mark Reviewed
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: '1rem',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !resolving) setConfirmModal(null);
          }}
        >
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-md, 8px)',
              width: '100%',
              maxWidth: '480px',
              padding: '1.75rem',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
            }}
          >
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: '0 0 0.75rem 0' }}>
              {confirmModal.action === 'delete_content'
                ? confirmModal.contentDeleted
                  ? 'Confirm Resolution'
                  : `Delete Reported ${confirmModal.targetType === 'post' ? 'Post' : 'Comment'}?`
                : confirmModal.action === 'dismiss'
                ? 'Dismiss Report?'
                : 'Mark Report as Reviewed?'}
            </h2>

            <p style={{ color: 'var(--text-muted, #94a3b8)', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '1.25rem' }}>
              {confirmModal.action === 'delete_content'
                ? confirmModal.contentDeleted
                  ? 'The reported content has already been deleted. Confirming will close this report with status "Action Taken".'
                  : `Are you sure you want to permanently delete this ${confirmModal.targetType}? Associated comments, replies, reactions, and media will be removed and recorded in the moderation log.`
                : confirmModal.action === 'dismiss'
                ? 'This will dismiss the report with no action taken against the author or content. The content will remain published on the feed.'
                : 'This will mark the report as reviewed without removing content.'}
            </p>

            <div style={{ marginBottom: '1.25rem' }}>
              <label
                htmlFor="resolution-notes-input"
                style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.35rem' }}
              >
                Resolution Notes (optional)
              </label>
              <textarea
                id="resolution-notes-input"
                rows={2}
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value.slice(0, 500))}
                disabled={resolving}
                placeholder="Add internal notes on this moderation decision..."
                style={{
                  width: '100%',
                  padding: '0.5rem 0.75rem',
                  borderRadius: 'var(--radius-sm, 6px)',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-muted)',
                  color: 'inherit',
                  fontSize: '0.875rem',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                disabled={resolving}
                className="btn btn-secondary"
                id="modal-cancel-action-btn"
                style={{ fontSize: '0.875rem', padding: '0.45rem 0.85rem', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteAction}
                disabled={resolving}
                id="modal-confirm-action-btn"
                className="btn"
                style={{
                  fontSize: '0.875rem',
                  padding: '0.45rem 1rem',
                  cursor: 'pointer',
                  background:
                    confirmModal.action === 'delete_content' && !confirmModal.contentDeleted
                      ? '#dc2626'
                      : 'var(--color-primary)',
                  borderColor:
                    confirmModal.action === 'delete_content' && !confirmModal.contentDeleted
                      ? '#dc2626'
                      : 'var(--color-primary)',
                }}
              >
                {resolving
                  ? 'Processing...'
                  : confirmModal.action === 'delete_content'
                  ? confirmModal.contentDeleted
                    ? 'Confirm Resolution'
                    : 'Confirm & Delete Content'
                  : confirmModal.action === 'dismiss'
                  ? 'Confirm Dismissal'
                  : 'Confirm Reviewed'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

