'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { getChatSocket } from '../lib/socket';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');

export function AdminReportsNav({ userRole }: { userRole?: string }) {
  const [pendingCount, setPendingCount] = useState<number>(0);

  // If not superadmin, render nothing
  if (userRole !== 'superadmin') {
    return null;
  }

  // Fetch pending reports count
  async function fetchStats() {
    try {
      const res = await fetch(`${API_BASE}/admin/reports/stats`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setPendingCount(json.data.pendingCount || 0);
        }
      }
    } catch {
      // Non-blocking
    }
  }

  useEffect(() => {
    fetchStats();

    const socket = getChatSocket();
    if (!socket) return;

    function handleReportEvent(data: { pendingCount?: number }) {
      if (typeof data?.pendingCount === 'number') {
        setPendingCount(data.pendingCount);
      } else {
        fetchStats();
      }
    }

    socket.on('report:new', handleReportEvent);
    socket.on('report:resolved', handleReportEvent);
    socket.on('report:count', handleReportEvent);

    return () => {
      socket.off('report:new', handleReportEvent);
      socket.off('report:resolved', handleReportEvent);
      socket.off('report:count', handleReportEvent);
    };
  }, []);

  return (
    <li id="nav-reports-item">
      <Link
        href="/admin/reports"
        id="nav-reports-link"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.4rem',
          textDecoration: 'none',
          color: 'var(--text-primary)',
          fontWeight: 600,
          fontSize: '0.85rem',
          padding: '0.25rem 0.55rem',
          borderRadius: 'var(--radius-sm)',
          background: pendingCount > 0 ? 'rgba(239, 68, 68, 0.12)' : 'transparent',
          border: pendingCount > 0 ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid var(--border-color)',
          transition: 'all 0.15s ease',
        }}
        title="Super Admin Content Reports"
      >
        <ShieldAlert size={15} style={{ color: pendingCount > 0 ? '#ef4444' : 'var(--text-secondary)' }} />
        <span>Reports</span>
        {pendingCount > 0 && (
          <span
            id="nav-reports-badge"
            style={{
              background: '#ef4444',
              color: '#ffffff',
              fontSize: '0.7rem',
              fontWeight: 700,
              padding: '0.15rem 0.45rem',
              borderRadius: '10px',
              minWidth: '16px',
              textAlign: 'center',
              lineHeight: 1,
            }}
          >
            {pendingCount > 99 ? '99+' : pendingCount}
          </span>
        )}
      </Link>
    </li>
  );
}
