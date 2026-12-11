'use client';

import { useState, useEffect, useRef, useCallback, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MessageSquare, Check, CheckCheck } from 'lucide-react';
import { ChatMessageItem, ConversationItem, AuthorSummary, UserProfile, CONTENT_LIMITS } from '@ruet/shared';
import { getChatSocket } from '../../../lib/socket';
import { resolveMediaUrl } from '../../../lib/media';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

function formatMessageTime(timestamp: string): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateSeparator(timestamp: string): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) return '';

  const today = new Date();
  if (
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear()
  ) {
    return 'Today';
  }

  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear()
  ) {
    return 'Yesterday';
  }

  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function getInitials(name?: string): string {
  if (!name) return 'U';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

interface ChatPageProps {
  params: Promise<{ conversationId: string }>;
}

export default function IndividualChatPage({ params }: ChatPageProps) {
  const router = useRouter();
  const resolvedParams = use(params);
  const conversationId = resolvedParams.conversationId;

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [conversation, setConversation] = useState<ConversationItem | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  // Message sending states
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // Real-time connection status
  const [isConnected, setIsConnected] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);

  // Scroll to latest message
  const scrollToBottom = useCallback((smooth = false) => {
    messagesEndRef.current?.scrollIntoView({
      behavior: smooth ? 'smooth' : 'auto',
      block: 'end',
    });
  }, []);

  // 1. Initial Load: Auth, Conversation details, and Message history
  useEffect(() => {
    let isMounted = true;

    async function loadChatData() {
      try {
        setLoading(true);
        setPageError(null);

        // Fetch current authenticated student
        const authRes = await fetch(`${API_BASE}/auth/me`, { credentials: 'include' });
        if (!authRes.ok) {
          router.push('/login');
          return;
        }
        const authJson = await authRes.json();
        const user = authJson.data?.user;
        if (!isMounted) return;
        setCurrentUser(user);

        // Fetch conversation details
        const convRes = await fetch(`${API_BASE}/conversations/${conversationId}`, {
          credentials: 'include',
        });

        if (convRes.status === 403) {
          throw new Error('Forbidden: You are not authorized to view this conversation.');
        }
        if (convRes.status === 404) {
          throw new Error('Conversation not found.');
        }
        if (!convRes.ok) {
          throw new Error('Failed to load conversation.');
        }

        const convJson = await convRes.json();
        if (!isMounted) return;
        setConversation(convJson.data?.conversation);

        // Fetch existing message history
        const msgRes = await fetch(`${API_BASE}/conversations/${conversationId}/messages`, {
          credentials: 'include',
        });
        if (msgRes.ok) {
          const msgJson = await msgRes.json();
          if (isMounted && msgJson.data?.messages) {
            setMessages(msgJson.data.messages);
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setPageError(err.message || 'Error loading conversation.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
          // Initial scroll to bottom after render
          setTimeout(() => scrollToBottom(false), 80);
        }
      }
    }

    loadChatData();

    return () => {
      isMounted = false;
    };
  }, [conversationId, router, scrollToBottom]);

  // 2. Real-time Socket.IO Connection & Listeners
  useEffect(() => {
    const socket = getChatSocket();
    if (!socket) return;

    // Set initial connection status
    setIsConnected(socket.connected);

    const onConnect = () => {
      setIsConnected(true);
      // Re-join conversation room upon reconnect
      socket.emit('join_conversation', conversationId);
      socket.emit('mark_read', conversationId);
    };

    const onDisconnect = () => {
      setIsConnected(false);
    };

    // Join room immediately
    socket.emit('join_conversation', conversationId);
    socket.emit('mark_read', conversationId);

    // Incoming message handler
    const onReceiveMessage = (incoming: ChatMessageItem) => {
      if (incoming.conversationId === conversationId) {
        setMessages((prev) => {
          // Deduplicate by message ID
          if (prev.some((m) => m.id === incoming.id)) {
            return prev;
          }
          return [...prev, incoming];
        });

        // Mark as read
        socket.emit('mark_read', conversationId);
        scrollToBottom(true);
      }
    };

    // Real-time messages_marked_read handler for Seen receipts
    const onMessagesMarkedRead = (data: { conversationId: string; readerId: string; readAt?: string }) => {
      if (data.conversationId === conversationId) {
        setMessages((prev) =>
          prev.map((m) => {
            const isMine =
              Boolean(currentUser) &&
              (m.senderId === currentUser?.id || (m.sender as any)?._id === currentUser?.id);
            if (isMine && data.readerId !== currentUser?.id) {
              const updatedReadBy = Array.from(new Set([...(m.readBy || []), data.readerId]));
              return {
                ...m,
                status: 'seen' as const,
                readBy: updatedReadBy,
                readAt: data.readAt || new Date().toISOString(),
              };
            }
            return m;
          })
        );
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('receive_message', onReceiveMessage);
    socket.on('messages_marked_read', onMessagesMarkedRead);

    return () => {
      socket.emit('leave_conversation', conversationId);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('receive_message', onReceiveMessage);
      socket.off('messages_marked_read', onMessagesMarkedRead);
    };
  }, [conversationId, currentUser, scrollToBottom]);

  // Identify the other participant in this 1-to-1 conversation
  const otherParticipant: AuthorSummary | undefined =
    (conversation as any)?.otherParticipant ||
    conversation?.participants?.find(
      (p) => (p.id || (p as any)._id)?.toString() !== currentUser?.id?.toString()
    ) ||
    conversation?.participants?.[0];

  const otherDisplayName = otherParticipant?.displayName || 'RUET Student';
  const otherDeptSeries = [otherParticipant?.department, otherParticipant?.series ? `'${otherParticipant.series}` : '']
    .filter(Boolean)
    .join(' ');

  // 3. Send Message Handler
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const trimmed = inputText.trim();
    if (!trimmed || sending) return;

    if (trimmed.length > CONTENT_LIMITS.MESSAGE_MAX_LENGTH) {
      setSendError(`Message cannot exceed ${CONTENT_LIMITS.MESSAGE_MAX_LENGTH} characters.`);
      return;
    }

    try {
      setSending(true);
      setSendError(null);

      const res = await fetch(`${API_BASE}/conversations/${conversationId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ content: trimmed }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to send message.');
      }

      const createdMsg: ChatMessageItem = json.data?.message;
      if (createdMsg) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === createdMsg.id)) {
            return prev;
          }
          return [...prev, createdMsg];
        });
      }

      // Clear input on success
      setInputText('');
      setTimeout(() => scrollToBottom(true), 50);
      messageInputRef.current?.focus();
    } catch (err: any) {
      setSendError(err.message || 'Failed to send message. Please try again.');
    } finally {
      setSending(false);
    }
  };

  // Keyboard shortcut: Enter to send, Shift+Enter for newline
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div
      className="container"
      style={{
        maxWidth: '860px',
        margin: '1.5rem auto',
        padding: '0 1rem',
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100dvh - 108px)',
        minHeight: '420px',
      }}
    >
      {/* Chat Container Card */}
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          overflow: 'hidden',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '0.8rem 1rem',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.6rem',
            background: 'var(--bg-secondary)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <Link
              href="/messages"
              className="btn btn-secondary"
              style={{
                padding: '0.35rem 0.65rem',
                fontSize: '0.85rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
              }}
              title="Back to Messages"
            >
              ← Back
            </Link>

            {otherParticipant && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                {/* Avatar with profile link */}
                <Link href={`/profile/${otherParticipant.id}`} title={`View ${otherDisplayName}'s profile`}>
                  {otherParticipant.profilePictureUrl ? (
                    <img
                      src={resolveMediaUrl(otherParticipant.profilePictureUrl)}
                      alt={otherDisplayName}
                      crossOrigin="use-credentials"
                      style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '50%',
                        objectFit: 'cover',
                        border: '1px solid var(--border-color)',
                        cursor: 'pointer',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '50%',
                        background: 'var(--color-primary)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        cursor: 'pointer',
                      }}
                    >
                      {getInitials(otherDisplayName)}
                    </div>
                  )}
                </Link>

                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Link
                      href={`/profile/${otherParticipant.id}`}
                      style={{
                        fontWeight: 700,
                        fontSize: '1rem',
                        color: 'var(--text-primary)',
                        textDecoration: 'none',
                      }}
                    >
                      {otherDisplayName}
                    </Link>
                    {otherDeptSeries && (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          padding: '0.1rem 0.35rem',
                          borderRadius: 'var(--radius-sm)',
                          background: 'var(--bg-muted)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {otherDeptSeries}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span
                      style={{
                        width: '7px',
                        height: '7px',
                        borderRadius: '50%',
                        background: isConnected ? 'var(--color-success)' : 'var(--color-warning)',
                        display: 'inline-block',
                      }}
                    />
                    {isConnected ? 'Connected' : 'Connecting...'}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div>
            {otherParticipant && (
              <Link
                href={`/profile/${otherParticipant.id}`}
                className="btn btn-secondary"
                style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
              >
                View Profile
              </Link>
            )}
          </div>
        </div>

        {/* Chat Message Stream */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            background: 'var(--bg-primary)',
          }}
        >
          {loading ? (
            <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-muted)' }}>
              <p>Loading message history...</p>
            </div>
          ) : pageError ? (
            <div style={{ margin: 'auto', textAlign: 'center', maxWidth: '400px' }}>
              <div className="alert alert-error" style={{ marginBottom: '1rem' }}>
                {pageError}
              </div>
              <Link href="/messages" className="btn btn-secondary">
                ← Return to Conversation List
              </Link>
            </div>
          ) : messages.length === 0 ? (
            /* Empty Chat State */
            <div
              style={{
                margin: 'auto',
                textAlign: 'center',
                color: 'var(--text-muted)',
                maxWidth: '420px',
                padding: '2rem 1rem',
              }}
            >
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '50%',
                  background: 'var(--color-primary-light)',
                  color: 'var(--color-primary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 0.75rem',
                }}
              >
                <MessageSquare size={24} strokeWidth={2} />
              </div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '0.4rem' }}>
                Say hello to {otherDisplayName}!
              </h3>
              <p style={{ fontSize: '0.9rem', lineHeight: 1.5 }}>
                Messages are private and saved to your conversation history.
              </p>
            </div>
          ) : (
            /* Messages List in Chronological Order */
            messages.map((msg, idx) => {
              const isMine =
                Boolean(currentUser) &&
                (msg.senderId === currentUser?.id || (msg.sender as any)?._id === currentUser?.id);

              const prevMsg = idx > 0 ? messages[idx - 1] : null;
              const showDateSep =
                !prevMsg ||
                formatDateSeparator(prevMsg.createdAt) !== formatDateSeparator(msg.createdAt);

              const senderName = isMine
                ? 'You'
                : msg.sender?.displayName || otherDisplayName;

              return (
                <div key={msg.id} style={{ display: 'flex', flexDirection: 'column' }}>
                  {/* Date separator */}
                  {showDateSep && (
                    <div
                      style={{
                        textAlign: 'center',
                        margin: '1rem 0 0.5rem',
                      }}
                    >
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          color: 'var(--text-muted)',
                          background: 'var(--bg-muted)',
                          padding: '0.2rem 0.65rem',
                          borderRadius: '12px',
                        }}
                      >
                        {formatDateSeparator(msg.createdAt)}
                      </span>
                    </div>
                  )}

                  {/* Message Bubble */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: isMine ? 'flex-end' : 'flex-start',
                      alignItems: 'flex-end',
                      gap: '0.5rem',
                    }}
                  >
                    {!isMine && (
                      <div style={{ flexShrink: 0, marginBottom: '2px' }}>
                        {msg.sender?.profilePictureUrl || otherParticipant?.profilePictureUrl ? (
                          <img
                            src={resolveMediaUrl(msg.sender?.profilePictureUrl || otherParticipant?.profilePictureUrl)}
                            alt={senderName}
                            crossOrigin="use-credentials"
                            style={{
                              width: '28px',
                              height: '28px',
                              borderRadius: '50%',
                              objectFit: 'cover',
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: '28px',
                              height: '28px',
                              borderRadius: '50%',
                              background: 'var(--bg-muted)',
                              color: 'var(--text-primary)',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            {getInitials(senderName)}
                          </div>
                        )}
                      </div>
                    )}

                    <div
                      style={{
                        maxWidth: '75%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: isMine ? 'flex-end' : 'flex-start',
                      }}
                    >
                      {/* Bubble box */}
                      <div
                        style={{
                          padding: '0.65rem 0.95rem',
                          borderRadius: 'var(--radius-md)',
                          borderBottomRightRadius: isMine ? '2px' : 'var(--radius-md)',
                          borderBottomLeftRadius: !isMine ? '2px' : 'var(--radius-md)',
                          background: isMine ? 'var(--color-primary)' : 'var(--bg-surface)',
                          color: isMine ? '#ffffff' : 'var(--text-primary)',
                          border: isMine ? 'none' : '1px solid var(--border-color)',
                          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.05)',
                          wordBreak: 'break-word',
                          whiteSpace: 'pre-wrap',
                          fontSize: '0.95rem',
                          lineHeight: 1.45,
                        }}
                      >
                        {msg.content}
                      </div>

                      {/* Meta info (timestamp + Sent / Seen status) */}
                      <div
                        style={{
                          fontSize: '0.7rem',
                          color: 'var(--text-muted)',
                          marginTop: '0.2rem',
                          padding: '0 0.2rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                        }}
                      >
                        {!isMine && <span style={{ fontWeight: 600 }}>{senderName}</span>}
                        <span>{formatMessageTime(msg.createdAt)}</span>
                        {isMine && (
                          <span
                            id={`msg-status-${msg.id}`}
                            title={msg.status === 'seen' ? 'Seen by recipient' : 'Sent'}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.2rem',
                              marginLeft: '0.2rem',
                              fontWeight: 600,
                              color: msg.status === 'seen' ? 'var(--color-primary-text)' : 'var(--text-muted)',
                              fontSize: '0.725rem',
                            }}
                          >
                            {msg.status === 'seen' ? (
                              <>
                                <CheckCheck size={13} strokeWidth={2.2} />
                                <span>Seen</span>
                              </>
                            ) : (
                              <>
                                <Check size={13} strokeWidth={2.2} />
                                <span>Sent</span>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div
          style={{
            padding: '0.85rem 1rem',
            borderTop: '1px solid var(--border-color)',
            background: 'var(--bg-surface)',
          }}
        >
          {sendError && (
            <div className="alert alert-error" style={{ marginBottom: '0.75rem', fontSize: '0.85rem' }}>
              {sendError}
            </div>
          )}

          <form onSubmit={handleSendMessage} style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end' }}>
            <div style={{ flex: 1, position: 'relative' }}>
              <textarea
                ref={messageInputRef}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={`Message ${otherDisplayName}... (Press Enter to send)`}
                rows={2}
                disabled={sending || Boolean(pageError)}
                maxLength={CONTENT_LIMITS.MESSAGE_MAX_LENGTH}
                id="chat-message-input"
                style={{
                  width: '100%',
                  resize: 'none',
                  padding: '0.6rem 0.8rem',
                  fontSize: '0.95rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              />
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  fontSize: '0.75rem',
                  color:
                    inputText.length > CONTENT_LIMITS.MESSAGE_MAX_LENGTH - 100
                      ? 'var(--color-danger)'
                      : 'var(--text-muted)',
                  marginTop: '0.15rem',
                  paddingRight: '0.25rem',
                }}
              >
                {inputText.length} / {CONTENT_LIMITS.MESSAGE_MAX_LENGTH}
              </div>
            </div>

            <button
              type="submit"
              disabled={!inputText.trim() || sending || Boolean(pageError)}
              className="btn"
              id="chat-send-btn"
              style={{
                padding: '0.65rem 1.25rem',
                fontWeight: 600,
                alignSelf: 'flex-start',
                marginTop: '1px',
                opacity: !inputText.trim() || sending ? 0.6 : 1,
              }}
            >
              {sending ? 'Sending...' : 'Send'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

