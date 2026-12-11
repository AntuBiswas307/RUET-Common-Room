'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Compass, PenSquare, MessageSquare, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { NotificationBell } from './NotificationBell';
import { AdminReportsNav } from './AdminReportsNav';
import { ThemeToggle } from './ThemeToggle';
import { getChatSocket } from '../lib/socket';
import { resolveMediaUrl } from '../lib/media';

export function SiteHeader() {
  const pathname = usePathname();
  const { user, loading, logout } = useAuth();
  const [imageError, setImageError] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState<number>(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setImageError(false);
  }, [user?.profilePictureUrl]);

  // Fetch unread message count and sync in real time
  useEffect(() => {
    if (!user) {
      setUnreadMessages(0);
      return;
    }

    const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

    const fetchUnreadCount = async () => {
      try {
        const res = await fetch(`${API_BASE}/conversations/unread-count`, {
          credentials: 'include',
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && typeof json.data?.unreadCount === 'number') {
            setUnreadMessages(json.data.unreadCount);
          }
        }
      } catch (err) {
        console.warn('[SiteHeader] Failed to fetch unread messages count:', err);
      }
    };

    fetchUnreadCount();

    const socket = getChatSocket();
    if (!socket) return;

    const handleUnreadCount = (data: { unreadCount: number }) => {
      if (data && typeof data.unreadCount === 'number') {
        setUnreadMessages(data.unreadCount);
      }
    };

    const handleReconnect = () => {
      fetchUnreadCount();
    };

    socket.on('unread_messages_count', handleUnreadCount);
    socket.on('messages_marked_read', fetchUnreadCount);
    socket.on('connect', handleReconnect);

    return () => {
      socket.off('unread_messages_count', handleUnreadCount);
      socket.off('messages_marked_read', fetchUnreadCount);
      socket.off('connect', handleReconnect);
    };
  }, [user]);

  const isFeedActive = pathname?.startsWith('/feed');
  const isCreateActive = pathname?.startsWith('/create-post');
  const isMessagesActive = pathname?.startsWith('/messages');

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link href="/" className="brand-link" id="nav-brand">
          <span className="ruet-logo-badge">
            <img
              src="/RUET_logo.svg"
              alt="RUET Logo"
              width={40}
              height={46}
              className="ruet-logo-img"
              style={{ width: '40px', height: '46px' }}
            />
          </span>
          <span className="brand-text">RUET Common Room</span>
        </Link>

        <nav aria-label="Main Navigation">
          <ul className="nav-links">
            <li>
              <Link
                href="/feed"
                id="nav-feed"
                className={`nav-link-item ${isFeedActive ? 'nav-link-item--active' : ''}`}
              >
                <Compass size={16} strokeWidth={2.1} />
                <span>Feed</span>
              </Link>
            </li>

            {!mounted || loading ? (
              <li style={{ display: 'inline-flex', alignItems: 'center' }}>
                <div
                  style={{
                    minWidth: '80px',
                    height: '28px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'transparent',
                  }}
                  aria-busy="true"
                />
              </li>
            ) : user ? (
              <>
                <li>
                  <Link
                    href="/create-post"
                    id="nav-create-post"
                    className={`nav-link-item ${isCreateActive ? 'nav-link-item--active' : ''}`}
                  >
                    <PenSquare size={16} strokeWidth={2.1} />
                    <span className="nav-link-label-hide-xs">New Post</span>
                  </Link>
                </li>
                <li>
                  <Link
                    href="/messages"
                    id="nav-messages"
                    className={`nav-link-item ${isMessagesActive ? 'nav-link-item--active' : ''}`}
                  >
                    <MessageSquare size={16} strokeWidth={2.1} />
                    <span className="nav-link-label-hide-xs">Messages</span>
                    {unreadMessages > 0 && (
                      <span
                        id="nav-messages-badge"
                        style={{
                          background: 'var(--color-primary)',
                          color: '#ffffff',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '0.1rem 0.42rem',
                          borderRadius: '9999px',
                          minWidth: '18px',
                          height: '18px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          lineHeight: 1,
                        }}
                      >
                        {unreadMessages > 99 ? '99+' : unreadMessages}
                      </span>
                    )}
                  </Link>
                </li>
                <NotificationBell userId={user.id} />
                <AdminReportsNav userRole={user.role} />
                <li style={{ display: 'inline-flex', alignItems: 'center' }}>
                  <ThemeToggle />
                </li>
                <li>
                  <Link
                    href="/settings/profile"
                    id="nav-profile"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      textDecoration: 'none',
                      color: 'var(--text-primary)',
                      fontWeight: 600,
                      padding: '0.25rem 0.4rem',
                      borderRadius: 'var(--radius-sm)',
                    }}
                    title="Profile & Settings"
                  >
                    {user.profilePictureUrl && !imageError ? (
                      <img
                        src={resolveMediaUrl(user.profilePictureUrl)}
                        alt={user.displayName || 'Profile'}
                        onError={() => setImageError(true)}
                        crossOrigin="use-credentials"
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '50%',
                          objectFit: 'cover',
                          border: '1.5px solid var(--color-primary-border)',
                          display: 'block',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '50%',
                          background: 'var(--color-primary)',
                          color: '#ffffff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                        }}
                      >
                        {user.displayName ? user.displayName[0] : 'S'}
                      </div>
                    )}
                    <span
                      className="nav-profile-name"
                      style={{
                        fontSize: '0.85rem',
                        maxWidth: '115px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {user.displayName || 'Profile'}
                    </span>
                  </Link>
                </li>
                <li>
                  <button
                    type="button"
                    id="nav-logout"
                    onClick={() => logout()}
                    className="btn btn-secondary"
                    style={{
                      fontSize: '0.8rem',
                      padding: '0.35rem 0.65rem',
                      cursor: 'pointer',
                    }}
                    title="Sign out"
                  >
                    <LogOut size={14} strokeWidth={2.1} />
                    <span className="nav-link-label-hide-xs">Sign Out</span>
                  </button>
                </li>
              </>
            ) : (
              <>
                <li style={{ display: 'inline-flex', alignItems: 'center' }}>
                  <ThemeToggle />
                </li>
                <li>
                  <Link
                    href="/login"
                    id="nav-login"
                    className="nav-link-item"
                  >
                    Log In
                  </Link>
                </li>
                <li>
                  <Link
                    href="/signup"
                    id="nav-signup"
                    className="btn"
                    style={{ fontSize: '0.85rem', padding: '0.4rem 0.9rem' }}
                  >
                    Sign Up
                  </Link>
                </li>
              </>
            )}
          </ul>
        </nav>
      </div>
    </header>
  );
}
