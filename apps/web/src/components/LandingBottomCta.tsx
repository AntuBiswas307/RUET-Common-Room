'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowRight, Compass, PenSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LandingBottomCta() {
  const { user, loading } = useAuth();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const showGuestCtas = mounted && !loading && !user;
  const showUserCtas = mounted && !loading && Boolean(user);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.9rem',
        flexWrap: 'wrap',
        minHeight: '48px',
      }}
    >
      {showGuestCtas && (
        <Link
          href="/signup"
          className="btn"
          id="landing-bottom-signup"
          style={{
            padding: '0.8rem 1.75rem',
            fontSize: '0.98rem',
            borderRadius: 'var(--radius-md)',
          }}
        >
          <span>Create Student Account</span>
          <ArrowRight size={17} strokeWidth={2.2} />
        </Link>
      )}

      {showUserCtas ? (
        <>
          <Link
            href="/feed"
            className="btn"
            id="landing-bottom-feed"
            style={{
              padding: '0.8rem 1.75rem',
              fontSize: '0.98rem',
              borderRadius: 'var(--radius-md)',
            }}
          >
            <Compass size={17} strokeWidth={2.1} />
            <span>Open Community Feed</span>
          </Link>

          <Link
            href="/create-post"
            className="btn btn-secondary"
            id="landing-bottom-create"
            style={{
              padding: '0.8rem 1.55rem',
              fontSize: '0.98rem',
              borderRadius: 'var(--radius-md)',
            }}
          >
            <PenSquare size={17} strokeWidth={2.1} />
            <span>Create a Post</span>
          </Link>
        </>
      ) : (
        <Link
          href="/feed"
          className={showGuestCtas ? 'btn btn-secondary' : 'btn'}
          style={{
            padding: '0.8rem 1.55rem',
            fontSize: '0.98rem',
            borderRadius: 'var(--radius-md)',
          }}
        >
          <span>Browse Community Feed</span>
        </Link>
      )}
    </div>
  );
}
