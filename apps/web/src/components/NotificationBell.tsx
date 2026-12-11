'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { X, Trash2 } from 'lucide-react';
import { NotificationItem } from '@ruet/shared';
import { getChatSocket } from '../lib/socket';
import { ConfirmDialog } from './ConfirmDialog';
import { useAuth } from '../context/AuthContext';
import { resolveMediaUrl } from '../lib/media';

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');

function formatRelativeTime(dateString: string): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString();
}

export function NotificationBell({ userId }: { userId: string }) {
  const router = useRouter();
  const { showAuthNotice } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [showDeleteAllModal, setShowDeleteAllModal] = useState(false);
  const dropdownRef = useRef<HTMLLIElement>(null);

  // Fetch notifications from API
  async function fetchNotifications() {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE}/notifications`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const list: NotificationItem[] = json.data.notifications || [];
          setNotifications(list);
          setUnreadCount(json.data.unreadCount || 0);

          if (isOpen && list.length > 0) {
            markDisplayedNotificationsAsRead(list);
          }
        }
      }
    } catch (err) {
      console.warn('[NotificationBell] Failed to fetch notifications:', err);
    } finally {
      setLoading(false);
    }
  }

  // Automatically mark displayed notifications as read in MongoDB when panel is open
  async function markDisplayedNotificationsAsRead(items: NotificationItem[]) {
    const unread = items.filter((n) => !n.isRead);
    if (unread.length === 0) return;

    const unreadIds = unread.map((n) => n.id);

    // Optimistically mark displayed items as read locally
    setNotifications((prev) =>
      prev.map((n) => (unreadIds.includes(n.id) ? { ...n, isRead: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - unreadIds.length));

    try {
      const res = await fetch(`${API_BASE}/notifications/read`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ ids: unreadIds }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && typeof json.data?.unreadCount === 'number') {
          setUnreadCount(json.data.unreadCount);
        }
        showAuthNotice({
          title: 'All notifications deleted.',
          description: 'Your notification history has been cleared without affecting posts, comments, or messages.',
        });
      } else {
        // Reconcile on non-200
        const refreshRes = await fetch(`${API_BASE}/notifications`, { credentials: 'include' });
        if (refreshRes.ok) {
          const rJson = await refreshRes.json();
          if (rJson.data) setUnreadCount(rJson.data.unreadCount || 0);
        }
      }
    } catch (err) {
      console.warn('[NotificationBell] Failed to mark displayed notifications as read:', err);
    }
  }

  function handleToggleDropdown() {
    setIsOpen((prev) => {
      const nextOpen = !prev;
      if (nextOpen && notifications.length > 0) {
        markDisplayedNotificationsAsRead(notifications);
      }
      return nextOpen;
    });
  }

  // Initial fetch and Socket listener
  useEffect(() => {
    fetchNotifications();

    const socket = getChatSocket();
    if (!socket) return;

    function handleNewNotification(newNotif: NotificationItem) {
      setNotifications((prev) => {
        const existing = prev.find((n) => n.id === newNotif.id);
        const wasUnread = existing && !existing.isRead;
        if (!wasUnread) {
          setUnreadCount((c) => c + 1);
        }
        return [newNotif, ...prev.filter((n) => n.id !== newNotif.id)];
      });
    }

    function handleNotificationCount(data: { unreadCount: number }) {
      if (data && typeof data.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    }

    function handleMessagesMarkedRead(data: { conversationId: string }) {
      if (!data?.conversationId) return;
      setNotifications((prev) =>
        prev.map((n) =>
          n.type === 'message_received' && (n.entityId === data.conversationId || (n.entityId as any)?.id === data.conversationId)
            ? { ...n, isRead: true }
            : n
        )
      );
    }

    function handleNotificationDeleted(data: { notificationId?: string; unreadCount?: number }) {
      if (data?.notificationId) {
        setNotifications((prev) => prev.filter((n) => n.id !== data.notificationId));
      }
      if (typeof data?.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
    }

    function handleNotificationCleared() {
      setNotifications([]);
      setUnreadCount(0);
    }

    socket.on('notification:new', handleNewNotification);
    socket.on('notification:count', handleNotificationCount);
    socket.on('messages_marked_read', handleMessagesMarkedRead);
    socket.on('notification:deleted', handleNotificationDeleted);
    socket.on('notification:cleared', handleNotificationCleared);

    return () => {
      socket.off('notification:new', handleNewNotification);
      socket.off('notification:count', handleNotificationCount);
      socket.off('messages_marked_read', handleMessagesMarkedRead);
      socket.off('notification:deleted', handleNotificationDeleted);
      socket.off('notification:cleared', handleNotificationCleared);
    };
  }, [userId]);

  // Handle clicking outside to close
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Delete a single notification
  async function handleDeleteNotification(id: string, isRead: boolean) {
    // Optimistic removal and count adjustment
    const previousNotifications = notifications;
    const previousUnread = unreadCount;

    setNotifications((prev) => prev.filter((n) => n.id !== id));
    if (!isRead) {
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }

    try {
      const res = await fetch(`${API_BASE}/notifications/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && typeof json.data?.unreadCount === 'number') {
          setUnreadCount(json.data.unreadCount);
        }
        showAuthNotice({
          title: 'All notifications deleted.',
          description: 'Your notification history has been cleared without affecting posts, comments, or messages.',
        });
      } else {
        // Revert on failure
        setNotifications(previousNotifications);
        setUnreadCount(previousUnread);
      }
    } catch (err) {
      console.warn('[NotificationBell] Failed to delete notification:', err);
      setNotifications(previousNotifications);
      setUnreadCount(previousUnread);
    }
  }

  // Delete all notifications for the authenticated user
  async function handleDeleteAllNotifications() {
    setShowDeleteAllModal(false);

    const previousNotifications = notifications;
    const previousUnread = unreadCount;

    setNotifications([]);
    setUnreadCount(0);

    try {
      const res = await fetch(`${API_BASE}/notifications`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && typeof json.data?.unreadCount === 'number') {
          setUnreadCount(json.data.unreadCount);
        }
        showAuthNotice({
          title: 'All notifications deleted.',
          description: 'Your notification history has been cleared without affecting posts, comments, or messages.',
        });
      } else {
        // Revert on failure
        setNotifications(previousNotifications);
        setUnreadCount(previousUnread);
      }
    } catch (err) {
      console.warn('[NotificationBell] Failed to delete all notifications:', err);
      setNotifications(previousNotifications);
      setUnreadCount(previousUnread);
    }
  }

  // Mark a single notification as read and navigate to exact target
  async function markAsRead(notif: NotificationItem) {
    if (!notif.isRead) {
      try {
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));

        await fetch(`${API_BASE}/notifications/${notif.id}/read`, {
          method: 'PATCH',
          credentials: 'include',
        });
      } catch (err) {
        console.warn('[NotificationBell] Error marking read:', err);
      }
    }

    setIsOpen(false);

    // Navigate to relevant item
    if (notif.entityType === 'conversation') {
      router.push(`/messages/${notif.entityId}`);
    } else {
      const postId = notif.postId || (notif.entityType === 'post' ? notif.entityId : undefined);
      const commentId = notif.commentId || (notif.entityType === 'comment' ? notif.entityId : undefined);
      const replyId = notif.replyId;

      const params = new URLSearchParams();
      if (postId) params.set('post', postId.toString());
      if (commentId) params.set('comment', commentId.toString());
      if (replyId) params.set('reply', replyId.toString());

      const query = params.toString();
      router.push(query ? `/feed?${query}` : '/feed');
    }
  }

  // Mark all notifications as read
  async function markAllAsRead() {
    try {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);

      await fetch(`${API_BASE}/notifications/read-all`, {
        method: 'PATCH',
        credentials: 'include',
      });
    } catch (err) {
      console.warn('[NotificationBell] Error marking all read:', err);
    }
  }

  return (
    <li ref={dropdownRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <button
        type="button"
        id="nav-notifications-btn"
        onClick={handleToggleDropdown}
        aria-label="View in-app notifications"
        aria-expanded={isOpen}
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '0.35rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          color: 'var(--text-primary)',
          borderRadius: '50%',
        }}
      >
        {/* Bell SVG Icon */}
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>

        {/* Unread Count Badge */}
        {unreadCount > 0 && (
          <span
            id="nav-notifications-badge"
            style={{
              position: 'absolute',
              top: '-2px',
              right: '-4px',
              backgroundColor: '#ef4444',
              color: '#ffffff',
              fontSize: '0.65rem',
              fontWeight: 700,
              padding: '0.1rem 0.35rem',
              borderRadius: '9999px',
              lineHeight: 1,
              minWidth: '16px',
              textAlign: 'center',
              boxShadow: '0 0 0 2px var(--bg-surface)',
            }}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div
          id="nav-notifications-panel"
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            width: 'min(360px, calc(100dvw - 24px))',
            maxHeight: '420px',
            background: 'var(--bg-elevated)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md)',
            boxShadow: 'var(--shadow-dropdown)',
            display: 'flex',
            flexDirection: 'column',
            zIndex: 1000,
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '0.75rem 1rem',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
              Notifications {unreadCount > 0 && `(${unreadCount})`}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              {unreadCount > 0 && (
                <button
                  type="button"
                  id="btn-mark-all-notifications-read"
                  onClick={markAllAsRead}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--color-primary)',
                    fontSize: '0.75rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Mark all read
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  id="btn-delete-all-notifications"
                  onClick={() => setShowDeleteAllModal(true)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#ef4444',
                    fontSize: '0.75rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                  title="Delete all notifications"
                >
                  Delete all
                </button>
              )}
            </div>
          </div>

          {/* List */}
          <div style={{ overflowY: 'auto', flex: 1, maxHeight: '340px' }}>
            {loading && notifications.length === 0 ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                Loading notifications...
              </div>
            ) : notifications.length === 0 ? (
              <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                No notifications yet.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => markAsRead(n)}
                  role="button"
                  tabIndex={0}
                  style={{
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    gap: '0.65rem',
                    alignItems: 'flex-start',
                    cursor: 'pointer',
                    borderBottom: '1px solid var(--border-color)',
                    background: n.isRead ? 'transparent' : 'var(--color-primary-highlight)',
                    transition: 'background 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = 'var(--bg-hover)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = n.isRead
                      ? 'transparent'
                      : 'var(--color-primary-highlight)';
                  }}
                >
                  {/* Actor Avatar */}
                  {n.isAnonymous || n.actor?.id === 'anonymous' ? (
                    <div
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        background: 'var(--text-muted, #64748b)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                      title="Anonymous Student"
                    >
                      ?
                    </div>
                  ) : n.actor?.profilePictureUrl ? (
                    <img
                      src={resolveMediaUrl(n.actor.profilePictureUrl)}
                      alt={n.actor.displayName}
                      crossOrigin="use-credentials"
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        objectFit: 'cover',
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '50%',
                        background: 'var(--color-primary)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      {n.actor?.displayName?.[0] || 'U'}
                    </div>
                  )}

                  {/* Notification Content */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: '0.825rem', lineHeight: 1.4, color: 'var(--text-primary)' }}>
                      {n.type === 'message_received' ? (
                        <>You have new unread messages from <strong>{n.actor?.displayName || 'RUET Student'}</strong></>
                      ) : n.isAnonymous || n.actor?.id === 'anonymous' ? (
                        <><strong>An anonymous student</strong> {n.content}</>
                      ) : (
                        <><strong>{n.actor?.displayName || 'RUET Student'}</strong> {n.content}</>
                      )}
                    </p>
                    <span style={{ fontSize: '0.725rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.2rem' }}>
                      {formatRelativeTime(n.createdAt)}
                    </span>
                  </div>

                  {/* Unread indicator dot */}
                  {!n.isRead && (
                    <span
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--color-primary)',
                        flexShrink: 0,
                        marginTop: '6px',
                      }}
                    />
                  )}

                  {/* Individual Delete Button */}
                  <button
                    type="button"
                    id={`btn-delete-notification-${n.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteNotification(n.id, n.isRead);
                    }}
                    title="Delete notification"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-muted)',
                      cursor: 'pointer',
                      fontSize: '0.8rem',
                      padding: '0.15rem 0.35rem',
                      borderRadius: 'var(--radius-sm)',
                      opacity: 0.5,
                      marginLeft: '0.2rem',
                      alignSelf: 'center',
                      lineHeight: 1,
                      transition: 'all 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.opacity = '1';
                      e.currentTarget.style.color = '#ef4444';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.opacity = '0.5';
                      e.currentTarget.style.color = 'var(--text-muted)';
                    }}
                  >
                    <X size={13} strokeWidth={2.2} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Confirmation Modal for Delete All Notifications */}
      <ConfirmDialog
        isOpen={showDeleteAllModal}
        dialogId="delete-all-notifications-confirm-dialog"
        cancelButtonId="btn-cancel-delete-all-notifications"
        confirmButtonId="btn-confirm-delete-all-notifications"
        title="Delete All Notifications"
        description="Are you sure you want to permanently delete all notifications? This action only removes your notification records. Your posts, comments, replies, messages, and account will not be deleted."
        confirmLabel="Delete All"
        cancelLabel="Cancel"
        confirmVariant="danger"
        onCancel={() => setShowDeleteAllModal(false)}
        onConfirm={handleDeleteAllNotifications}
      />
    </li>
  );
}
