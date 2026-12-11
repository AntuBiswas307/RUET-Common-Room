'use client';

import { useState, useEffect, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldCheck, MessageSquare } from 'lucide-react';
import { UserProfile } from '@ruet/shared';
import { resolveMediaUrl } from '../../../lib/media';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

function getInitials(name?: string): string {
  if (!name) return 'U';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

interface ProfilePageProps {
  params: Promise<{ id: string }>;
}

export default function StudentProfilePage({ params }: ProfilePageProps) {
  const router = useRouter();
  const resolvedParams = use(params);
  const studentId = resolvedParams.id;

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [profile, setProfile] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Message start state
  const [startingChat, setStartingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        setError(null);

        // Fetch auth status
        const authRes = await fetch(`${API_BASE}/auth/me`, { credentials: 'include' });
        if (authRes.ok) {
          const authJson = await authRes.json();
          setCurrentUser(authJson.data?.user || null);
        }

        // Fetch student public profile
        const profRes = await fetch(`${API_BASE}/profiles/${studentId}`, { credentials: 'include' });
        if (profRes.status === 404) {
          throw new Error('Student profile not found.');
        }
        if (!profRes.ok) {
          throw new Error('Failed to load student profile.');
        }

        const profJson = await profRes.json();
        setProfile(profJson.data?.profile);
      } catch (err: any) {
        setError(err.message || 'Error loading profile.');
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [studentId]);

  // Start or reuse existing conversation with this student
  const handleStartMessage = async () => {
    try {
      setStartingChat(true);
      setChatError(null);

      const res = await fetch(`${API_BASE}/conversations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ recipientId: studentId }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Could not start conversation.');
      }

      const conversationId = json.data?.conversation?.id;
      if (conversationId) {
        router.push(`/messages/${conversationId}`);
      }
    } catch (err: any) {
      setChatError(err.message || 'Failed to start message.');
      setStartingChat(false);
    }
  };

  const isSelf = currentUser && currentUser.id === studentId;

  return (
    <div className="container" style={{ maxWidth: '680px', margin: '2rem auto', padding: '0 1rem' }}>
      {/* Back button */}
      <div style={{ marginBottom: '1.25rem' }}>
        <Link href="/feed" className="btn btn-secondary" style={{ fontSize: '0.85rem', padding: '0.35rem 0.75rem' }}>
          ← Back to Feed
        </Link>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
          <p>Loading student profile...</p>
        </div>
      ) : error ? (
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md)',
            padding: '2.5rem',
            textAlign: 'center',
          }}
        >
          <div className="alert alert-error" style={{ marginBottom: '1.25rem' }}>
            {error}
          </div>
          <Link href="/feed" className="btn btn-secondary">
            Return to Feed
          </Link>
        </div>
      ) : profile ? (
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
            boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
          }}
        >
          {/* Header Banner */}
          <div
            style={{
              height: '116px',
              background: 'linear-gradient(135deg, #c2410c 0%, #ea580c 52%, #f97316 100%)',
            }}
          />

          <div style={{ padding: '0 2rem 2rem', position: 'relative' }}>
            {/* Avatar */}
            <div
              style={{
                position: 'relative',
                marginTop: '-45px',
                marginBottom: '1rem',
                display: 'inline-block',
              }}
            >
              {profile.profilePictureUrl ? (
                <img
                  src={resolveMediaUrl(profile.profilePictureUrl)}
                  alt={profile.displayName}
                  crossOrigin="use-credentials"
                  style={{
                    width: '90px',
                    height: '90px',
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: '4px solid var(--bg-surface)',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '90px',
                    height: '90px',
                    borderRadius: '50%',
                    background: 'var(--color-primary)',
                    color: '#ffffff',
                    border: '4px solid var(--bg-surface)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '1.75rem',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                  }}
                >
                  {getInitials(profile.displayName)}
                </div>
              )}
            </div>

            {/* Top row with name and action button */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '1rem',
                marginBottom: '1rem',
              }}
            >
              <div>
                <h1 style={{ fontSize: '1.45rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                  {profile.displayName}
                </h1>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      background: 'var(--color-success-bg)',
                      color: 'var(--color-success)',
                      border: '1px solid var(--color-success)',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      padding: '0.15rem 0.5rem',
                      borderRadius: '12px',
                    }}
                  >
                    <ShieldCheck size={13} strokeWidth={2.2} />
                    <span>Verified RUETian</span>
                  </span>
                  {profile.department && (
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                      Dept. of {profile.department}
                    </span>
                  )}
                  {profile.series && (
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                      • Series &apos;{profile.series}
                    </span>
                  )}
                  {profile.section && (
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                      • Section {profile.section}
                    </span>
                  )}
                </div>
              </div>

              {/* Action Button: Message Student or Edit Profile */}
              <div>
                {isSelf ? (
                  <Link href="/settings/profile" className="btn btn-secondary" style={{ fontWeight: 600 }}>
                    Edit Profile
                  </Link>
                ) : (
                  <button
                    onClick={handleStartMessage}
                    disabled={startingChat}
                    className="btn"
                    id="btn-message-student"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      fontWeight: 600,
                      padding: '0.55rem 1.15rem',
                      opacity: startingChat ? 0.6 : 1,
                    }}
                  >
                    <MessageSquare size={16} strokeWidth={2} />
                    <span>{startingChat ? 'Connecting...' : 'Message Student'}</span>
                  </button>
                )}
              </div>
            </div>

            {chatError && (
              <div className="alert alert-error" style={{ marginBottom: '1rem', fontSize: '0.9rem' }}>
                {chatError}
              </div>
            )}

            {/* Bio Section */}
            {profile.bio ? (
              <div
                style={{
                  padding: '1rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  marginTop: '1rem',
                  marginBottom: '1rem',
                }}
              >
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.35rem' }}>
                  About
                </div>
                <p style={{ margin: 0, fontSize: '0.95rem', lineHeight: 1.5, color: 'var(--text-primary)' }}>
                  {profile.bio}
                </p>
              </div>
            ) : null}

            {/* Academic & Platform Info */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                gap: '0.75rem',
                marginTop: '1.25rem',
                paddingTop: '1.25rem',
                borderTop: '1px solid var(--border-color)',
              }}
            >
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  Department
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{profile.department || 'Not specified'}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  Series
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{profile.series ? `'${profile.series}` : 'Not specified'}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  Section
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{profile.section || '—'}</div>
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  Member Since
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                  {profile.createdAt
                    ? new Date(profile.createdAt).toLocaleDateString([], { month: 'short', year: 'numeric' })
                    : 'RUETian'}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

