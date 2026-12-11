'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MessageSquare, Bell, BellOff, X } from 'lucide-react';
import { ConversationItem, AuthorSummary, UserProfile } from '@ruet/shared';
import { getChatSocket } from '../../lib/socket';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAuth } from '../../context/AuthContext';
import { resolveMediaUrl } from '../../lib/media';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

function formatTime(timestamp?: string): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) return '';

  const now = new Date();
  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } else if (diffDays === 1) {
    return 'Yesterday';
  } else if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  } else {
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
}

function getInitials(name?: string): string {
  if (!name) return 'U';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

interface StudentSearchResult {
  id: string;
  displayName: string;
  profilePictureUrl?: string;
  department?: string;
  series?: string;
  role?: string;
}

export default function MessagesListPage() {
  const router = useRouter();
  const { showAuthNotice } = useAuth();
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // New Chat modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [studentSearchInput, setStudentSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState<StudentSearchResult[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [creatingChatWith, setCreatingChatWith] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Chat management modals
  const [confirmDeleteConv, setConfirmDeleteConv] = useState<ConversationItem | null>(null);
  const [deletingConv, setDeletingConv] = useState(false);
  const [showDeleteAllModal, setShowDeleteAllModal] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  // Mark individual conversation as read without opening it
  const handleMarkAsRead = async (convId: string) => {
    try {
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
      );

      await fetch(`${API_BASE}/conversations/${convId}/read`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch (err) {
      console.error('Failed to mark conversation read', err);
    }
  };

  // Mark all conversations as read
  const handleMarkAllAsRead = async () => {
    try {
      setConversations((prev) => prev.map((c) => ({ ...c, unreadCount: 0 })));

      await fetch(`${API_BASE}/conversations/read-all`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch (err) {
      console.error('Failed to mark all conversations read', err);
    }
  };

  // Toggle mute notifications for a conversation
  const handleToggleMute = async (convId: string) => {
    try {
      const conv = conversations.find((c) => c.id === convId);
      const nextMuted = !(conv?.isMuted);

      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, isMuted: nextMuted } : c))
      );

      const res = await fetch(`${API_BASE}/conversations/${convId}/mute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ muted: nextMuted }),
      });

      if (!res.ok) {
        // Revert on error
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, isMuted: !nextMuted } : c))
        );
      }
    } catch (err) {
      console.error('Failed to toggle mute', err);
    }
  };

  // Delete individual conversation
  const handleDeleteConversation = async () => {
    if (!confirmDeleteConv || deletingConv) return;
    const convId = confirmDeleteConv.id;
    setDeletingConv(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/conversations/${convId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to delete conversation.');
      }

      setConversations((prev) => prev.filter((c) => c.id !== convId));
      setConfirmDeleteConv(null);
      showAuthNotice({
        title: 'Conversation deleted.',
        description: 'This conversation has been removed from your chat list.',
      });
    } catch (err: any) {
      setError(err.message || 'Failed to delete conversation.');
      setConfirmDeleteConv(null);
    } finally {
      setDeletingConv(false);
    }
  };

  // Delete all conversations
  const handleDeleteAllConversations = async () => {
    if (deletingAll) return;
    setDeletingAll(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/conversations`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Failed to delete all conversations.');
      }

      setConversations([]);
      setShowDeleteAllModal(false);
      showAuthNotice({
        title: 'All conversations deleted.',
        description: 'Your chat list and unread message count have been cleared.',
      });
    } catch (err: any) {
      setError(err.message || 'Failed to delete all conversations.');
      setShowDeleteAllModal(false);
    } finally {
      setDeletingAll(false);
    }
  };

  // Load current user and conversations
  const loadConversations = useCallback(async () => {
    try {
      setError(null);
      // Fetch authenticated user
      const authRes = await fetch(`${API_BASE}/auth/me`, { credentials: 'include' });
      if (!authRes.ok) {
        router.push('/login');
        return;
      }
      const authJson = await authRes.json();
      const user = authJson.data?.user;
      setCurrentUser(user);

      // Fetch conversations
      const res = await fetch(`${API_BASE}/conversations`, { credentials: 'include' });
      if (!res.ok) {
        throw new Error('Failed to load conversations.');
      }
      const json = await res.json();
      if (json.success && json.data?.conversations) {
        setConversations(json.data.conversations);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load conversations.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Real-time socket listener for incoming updates
  useEffect(() => {
    const socket = getChatSocket();
    if (!socket) return;

    const handleConversationUpdated = (data: {
      conversationId: string;
      lastMessage: any;
      unreadCountIncrement?: number;
    }) => {
      setConversations((prev) => {
        const index = prev.findIndex((c) => c.id === data.conversationId);
        if (index === -1) {
          // If brand new conversation not in list, reload all conversations
          loadConversations();
          return prev;
        }

        const existing = prev[index];
        const updatedConv: ConversationItem = {
          ...existing,
          lastMessage: data.lastMessage,
          unreadCount: existing.unreadCount + (data.unreadCountIncrement || 1),
          updatedAt: new Date().toISOString(),
        };

        // Move updated conversation to the top
        const rest = prev.filter((_, i) => i !== index);
        return [updatedConv, ...rest];
      });
    };

    socket.on('conversation_updated', handleConversationUpdated);

    return () => {
      socket.off('conversation_updated', handleConversationUpdated);
    };
  }, [loadConversations]);

  // Helper to get the other participant in a 1-to-1 conversation
  const getOtherParticipant = useCallback(
    (conv: any): AuthorSummary | undefined => {
      if (conv?.otherParticipant) {
        return conv.otherParticipant;
      }
      const participants: AuthorSummary[] = conv?.participants || [];
      if (!currentUser) return participants[0];
      const myId = (currentUser.id || (currentUser as any)._id)?.toString();
      const match = participants.find((p: any) => {
        const pId = (p.id || p._id)?.toString();
        return pId && pId !== myId;
      });
      return match || participants[0];
    },
    [currentUser]
  );

  // Student search within New Chat modal
  useEffect(() => {
    if (!studentSearchInput.trim()) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearchingStudents(true);
      setModalError(null);
      try {
        const res = await fetch(
          `${API_BASE}/conversations/students/search?q=${encodeURIComponent(studentSearchInput.trim())}`,
          { credentials: 'include' }
        );
        const json = await res.json();
        if (json.success && json.data?.students) {
          setSearchResults(json.data.students);
        }
      } catch (err) {
        console.error('Failed to search students', err);
      } finally {
        setSearchingStudents(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [studentSearchInput]);

  // Start or open conversation with chosen student
  const handleStartChat = async (recipientId: string) => {
    if (creatingChatWith) return;
    try {
      setCreatingChatWith(recipientId);
      setModalError(null);

      const res = await fetch(`${API_BASE}/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ recipientId }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to start conversation.');
      }

      const conversationId = json.data?.conversation?.id;
      if (!conversationId) {
        throw new Error('Could not resolve conversation window.');
      }

      // Keep the modal visible with "Opening..." until route navigation unmounts this page
      router.push(`/messages/${conversationId}`);
    } catch (err: any) {
      setModalError(err.message || 'Could not start conversation.');
      setCreatingChatWith(null);
    }
  };

  return (
    <div className="container" style={{ maxWidth: '860px', margin: '2rem auto', padding: '0 1rem' }}>
      {/* Top Header Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
            Student Messages
          </h1>
          <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Real-time conversations with verified RUET students.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          {conversations.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                className="btn btn-secondary"
                id="btn-mark-all-read"
                style={{
                  padding: '0.55rem 0.9rem',
                  fontWeight: 500,
                  fontSize: '0.85rem',
                }}
                title="Mark all conversations as read"
              >
                Mark All as Read
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteAllModal(true)}
                className="btn btn-secondary"
                id="btn-delete-all-chats"
                style={{
                  padding: '0.55rem 0.9rem',
                  fontWeight: 500,
                  fontSize: '0.85rem',
                  color: '#ef4444',
                  borderColor: 'rgba(239, 68, 68, 0.3)',
                }}
                title="Delete all conversations from your list"
              >
                Delete All Chats
              </button>
            </>
          )}

          <button
            onClick={() => {
              setIsModalOpen(true);
              setStudentSearchInput('');
              setSearchResults([]);
              setModalError(null);
            }}
            className="btn"
            id="btn-new-chat"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.55rem 1.1rem',
              fontWeight: 600,
            }}
          >
            <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>+</span> New Chat
          </button>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="alert alert-error" style={{ marginBottom: '1.5rem' }}>
          <span>{error}</span>
          <button
            onClick={loadConversations}
            style={{
              marginLeft: '1rem',
              background: 'none',
              border: 'none',
              color: 'inherit',
              textDecoration: 'underline',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
          <p style={{ fontSize: '1rem' }}>Loading your conversations...</p>
        </div>
      ) : conversations.length === 0 ? (
        /* Empty State */
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md)',
            padding: '3rem 2rem',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              background: 'var(--bg-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.25rem',
              fontSize: '1.75rem',
            }}
          >
            <MessageSquare size={28} strokeWidth={1.75} style={{ color: 'var(--text-muted)' }} />
          </div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem' }}>
            No conversations yet
          </h2>
          <p
            style={{
              color: 'var(--text-muted)',
              maxWidth: '460px',
              margin: '0 auto 1.5rem',
              fontSize: '0.95rem',
              lineHeight: 1.5,
            }}
          >
            Start a 1-to-1 private conversation with any verified RUET student to collaborate on projects, study for exams, or discuss campus topics.
          </p>
          <button
            onClick={() => setIsModalOpen(true)}
            className="btn"
            style={{ padding: '0.6rem 1.2rem', fontWeight: 600 }}
          >
            Start a Conversation
          </button>
        </div>
      ) : (
        /* Conversations List */
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
          }}
        >
          {conversations.map((conv, index) => {
            const other = getOtherParticipant(conv);
            const isUnread = conv.unreadCount > 0;
            const displayName = other?.displayName || 'RUET Student';
            const deptSeries = [other?.department, other?.series ? `'${other.series}` : '']
              .filter(Boolean)
              .join(' ');

            return (
              <Link
                key={conv.id}
                href={`/messages/${conv.id}`}
                id={`conversation-item-${conv.id}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  padding: '1rem 1.25rem',
                  borderBottom:
                    index < conversations.length - 1 ? '1px solid var(--border-color)' : 'none',
                  textDecoration: 'none',
                  color: 'inherit',
                  background: isUnread ? 'var(--color-primary-highlight)' : 'transparent',
                  transition: 'background 0.15s ease',
                  position: 'relative',
                }}
              >
                {/* Avatar */}
                <div style={{ position: 'relative', flexShrink: 0 }}>
                  {other?.profilePictureUrl ? (
                    <img
                      src={resolveMediaUrl(other.profilePictureUrl)}
                      alt={displayName}
                      crossOrigin="use-credentials"
                      style={{
                        width: '48px',
                        height: '48px',
                        borderRadius: '50%',
                        objectFit: 'cover',
                        border: '1px solid var(--border-color)',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '48px',
                        height: '48px',
                        borderRadius: '50%',
                        background: 'var(--color-primary)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: '1rem',
                      }}
                    >
                      {getInitials(displayName)}
                    </div>
                  )}

                  {/* Unread dot indicator on avatar if unread */}
                  {isUnread && (
                    <span
                      style={{
                        position: 'absolute',
                        bottom: '0px',
                        right: '0px',
                        width: '12px',
                        height: '12px',
                        borderRadius: '50%',
                        background: 'var(--color-primary)',
                        border: '2px solid var(--bg-surface)',
                      }}
                    />
                  )}
                </div>

                {/* Details */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '0.25rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', overflow: 'hidden' }}>
                      <span
                        style={{
                          fontWeight: isUnread ? 700 : 600,
                          fontSize: '1rem',
                          color: 'var(--text-primary)',
                          whiteSpace: 'nowrap',
                          textOverflow: 'ellipsis',
                          overflow: 'hidden',
                        }}
                      >
                        {displayName}
                      </span>
                      {deptSeries && (
                        <span
                          style={{
                            fontSize: '0.75rem',
                            padding: '0.1rem 0.4rem',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--bg-muted)',
                            color: 'var(--text-muted)',
                            fontWeight: 500,
                          }}
                        >
                          {deptSeries}
                        </span>
                      )}
                      {conv.isMuted && (
                        <span
                          style={{
                            fontSize: '0.725rem',
                            padding: '0.1rem 0.4rem',
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--bg-muted)',
                            color: 'var(--text-muted)',
                            fontWeight: 500,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                          }}
                          title="Notifications muted"
                        >
                          <BellOff size={11} strokeWidth={2} />
                          <span>Muted</span>
                        </span>
                      )}
                    </div>

                    <span
                      style={{
                        fontSize: '0.8rem',
                        color: isUnread ? 'var(--color-primary)' : 'var(--text-muted)',
                        fontWeight: isUnread ? 600 : 400,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {formatTime(conv.lastMessage?.createdAt || conv.updatedAt)}
                    </span>
                  </div>

                  {/* Message snippet and unread badge */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                    }}
                  >
                    <p
                      style={{
                        margin: 0,
                        fontSize: '0.875rem',
                        color: isUnread ? 'var(--text-primary)' : 'var(--text-muted)',
                        fontWeight: isUnread ? 600 : 400,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {conv.lastMessage?.content || 'No messages yet. Tap to start chatting.'}
                    </p>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                      {isUnread && (
                        <span
                          style={{
                            flexShrink: 0,
                            padding: '0.15rem 0.55rem',
                            borderRadius: '12px',
                            background: 'var(--color-primary)',
                            color: '#ffffff',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                          }}
                        >
                          {conv.unreadCount} new
                        </span>
                      )}

                      {/* Management Action Buttons */}
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                        }}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                      >
                        {isUnread && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleMarkAsRead(conv.id);
                            }}
                            className="btn btn-secondary"
                            style={{
                              fontSize: '0.725rem',
                              padding: '0.2rem 0.5rem',
                              borderRadius: 'var(--radius-sm)',
                            }}
                            title="Mark as Read"
                          >
                            Mark Read
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleToggleMute(conv.id);
                          }}
                          className="btn btn-secondary"
                          style={{
                            fontSize: '0.725rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: 'var(--radius-sm)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                          }}
                          title={conv.isMuted ? 'Unmute Notifications' : 'Mute Notifications'}
                        >
                          {conv.isMuted ? (
                            <>
                              <Bell size={12} strokeWidth={2} />
                              <span>Unmute</span>
                            </>
                          ) : (
                            <>
                              <BellOff size={12} strokeWidth={2} />
                              <span>Mute</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setConfirmDeleteConv(conv);
                          }}
                          className="btn btn-secondary"
                          style={{
                            fontSize: '0.725rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: 'var(--radius-sm)',
                            color: '#ef4444',
                            borderColor: 'rgba(239, 68, 68, 0.3)',
                          }}
                          title="Delete Chat"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Delete Single Chat Confirmation Modal */}
      <ConfirmDialog
        isOpen={Boolean(confirmDeleteConv)}
        dialogId="delete-conversation-confirm-dialog"
        title="Delete Conversation?"
        description={`This will remove the chat with ${confirmDeleteConv ? (getOtherParticipant(confirmDeleteConv)?.displayName || 'this student') : 'this student'} from your conversation list. This action will not delete the conversation history for the other participant.`}
        confirmLabel="Delete Chat"
        busyLabel="Deleting..."
        cancelLabel="Cancel"
        confirmVariant="danger"
        isBusy={deletingConv}
        onCancel={() => {
          if (!deletingConv) setConfirmDeleteConv(null);
        }}
        onConfirm={handleDeleteConversation}
      />

      {/* Delete All Chats Confirmation Modal */}
      <ConfirmDialog
        isOpen={showDeleteAllModal}
        dialogId="delete-all-conversations-confirm-dialog"
        title="Delete All Conversations?"
        description="This operation clears all conversations from your chat list and clears your unread message count. It will not erase message history or shared files for the students you chatted with."
        confirmLabel="Delete All Chats"
        busyLabel="Deleting..."
        cancelLabel="Cancel"
        confirmVariant="danger"
        isBusy={deletingAll}
        onCancel={() => {
          if (!deletingAll) setShowDeleteAllModal(false);
        }}
        onConfirm={handleDeleteAllConversations}
      />

      {/* New Chat Modal */}
      {isModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
          onClick={() => {
            if (!creatingChatWith) setIsModalOpen(false);
          }}
        >
          <div
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-md)',
              width: '100%',
              maxWidth: '520px',
              padding: '1.5rem',
              boxShadow: '0 10px 25px rgba(0, 0, 0, 0.2)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '1rem',
              }}
            >
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>Start New Conversation</h2>
              <button
                onClick={() => {
                  if (!creatingChatWith) setIsModalOpen(false);
                }}
                disabled={creatingChatWith !== null}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: '0.2rem',
                  color: 'var(--text-muted)',
                  cursor: creatingChatWith ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: creatingChatWith ? 0.5 : 1,
                }}
                aria-label="Close"
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>

            <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              Search for any verified student by name, series, or department to start chatting:
            </p>

            {modalError && (
              <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
                {modalError}
              </div>
            )}

            <input
              type="text"
              autoFocus
              placeholder="Search by student name or roll..."
              value={studentSearchInput}
              onChange={(e) => setStudentSearchInput(e.target.value)}
              id="input-student-search"
              style={{
                width: '100%',
                padding: '0.65rem 0.9rem',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                fontSize: '0.95rem',
                marginBottom: '1rem',
              }}
            />

            {/* Results container */}
            <div
              style={{
                maxHeight: '280px',
                overflowY: 'auto',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-secondary)',
              }}
            >
              {searchingStudents ? (
                <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                  Searching students...
                </div>
              ) : studentSearchInput.trim() === '' ? (
                <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                  Type a name or roll number above to find students.
                </div>
              ) : searchResults.length === 0 ? (
                <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                  No students found matching &ldquo;{studentSearchInput}&rdquo;.
                </div>
              ) : (
                searchResults.map((student) => {
                  const deptSeries = [student.department, student.series ? `'${student.series}` : '']
                    .filter(Boolean)
                    .join(' ');
                  const isStarting = creatingChatWith === student.id;

                  return (
                    <div
                      key={student.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.75rem 1rem',
                        borderBottom: '1px solid var(--border-color)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        {student.profilePictureUrl ? (
                          <img
                            src={resolveMediaUrl(student.profilePictureUrl)}
                            alt={student.displayName}
                            crossOrigin="use-credentials"
                            style={{
                              width: '38px',
                              height: '38px',
                              borderRadius: '50%',
                              objectFit: 'cover',
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: '38px',
                              height: '38px',
                              borderRadius: '50%',
                              background: 'var(--color-primary)',
                              color: '#ffffff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: '0.85rem',
                            }}
                          >
                            {getInitials(student.displayName)}
                          </div>
                        )}
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{student.displayName}</div>
                          {deptSeries && (
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{deptSeries}</div>
                          )}
                        </div>
                      </div>

                      <button
                        onClick={() => handleStartChat(student.id)}
                        disabled={creatingChatWith !== null}
                        className="btn"
                        style={{
                          fontSize: '0.85rem',
                          padding: '0.35rem 0.8rem',
                          fontWeight: 600,
                          opacity: creatingChatWith !== null ? 0.7 : 1,
                          cursor: creatingChatWith !== null ? 'wait' : 'pointer',
                        }}
                      >
                        {isStarting ? 'Opening...' : 'Chat'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
              <button
                onClick={() => {
                  if (!creatingChatWith) setIsModalOpen(false);
                }}
                disabled={creatingChatWith !== null}
                className="btn btn-secondary"
                style={{ fontSize: '0.9rem', padding: '0.45rem 1rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
