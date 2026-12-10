'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Compass,
  ShieldCheck,
  Pause,
  Play,
  X,
  Maximize2,
  PenSquare,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export interface CampusPhotoItem {
  id: string;
  src: string;
  alt: string;
  width: number;
  height: number;
  aspect: string;
  orbitStyle?: React.CSSProperties;
  driftClass?: 'telescope-drift-a' | 'telescope-drift-b';
  delayMs: number;
  priority?: boolean;
}

export const MAIN_GATE_NIGHT_PHOTO: CampusPhotoItem = {
  id: 'gate-night',
  src: '/images/ruet-campus/ruet-11-gate-night.webp',
  alt: 'RUET Main Gate illuminated at night with light trails',
  width: 1537,
  height: 1023,
  aspect: '3 / 2',
  delayMs: 0,
  priority: true,
};

export const FLOATING_CAMPUS_PHOTOS: CampusPhotoItem[] = [
  {
    id: 'courtyard',
    src: '/images/ruet-campus/ruet-01-courtyard.webp',
    alt: 'RUET arched academic courtyard',
    width: 960,
    height: 540,
    aspect: '16 / 9',
    delayMs: 60,
    priority: true,
    driftClass: 'telescope-drift-a',
    orbitStyle: {
      top: '5%',
      left: '3%',
      width: '200px',
      rotate: '-2deg',
    },
  },
  {
    id: 'gate-day',
    src: '/images/ruet-campus/ruet-12-gate-day.webp',
    alt: 'RUET Main Gate in daylight',
    width: 720,
    height: 720,
    aspect: '1 / 1',
    delayMs: 180,
    priority: true,
    driftClass: 'telescope-drift-b',
    orbitStyle: {
      top: '4%',
      left: '24%',
      width: '122px',
      rotate: '1.8deg',
    },
  },
  {
    id: 'auditorium',
    src: '/images/ruet-campus/ruet-02-auditorium.webp',
    alt: 'RUET Central Auditorium facade',
    width: 960,
    height: 540,
    aspect: '16 / 9',
    delayMs: 120,
    driftClass: 'telescope-drift-a',
    orbitStyle: {
      top: '4.5%',
      right: '21%',
      width: '185px',
      rotate: '-1.5deg',
    },
  },
  {
    id: 'modern-building',
    src: '/images/ruet-campus/ruet-10-modern-building.webp',
    alt: 'Modern campus building and garden',
    width: 960,
    height: 540,
    aspect: '16 / 9',
    delayMs: 240,
    driftClass: 'telescope-drift-b',
    orbitStyle: {
      top: '6%',
      right: '2.5%',
      width: '192px',
      rotate: '2.2deg',
    },
  },
  {
    id: 'walkway',
    src: '/images/ruet-campus/ruet-03-walkway.webp',
    alt: 'Twin green median campus walkway',
    width: 720,
    height: 960,
    aspect: '3 / 4',
    delayMs: 300,
    driftClass: 'telescope-drift-b',
    orbitStyle: {
      top: '33%',
      left: '2%',
      width: '134px',
      rotate: '1.6deg',
    },
  },
  {
    id: 'architecture',
    src: '/images/ruet-campus/ruet-09-architecture.webp',
    alt: 'Department of Architecture courtyard and palms',
    width: 720,
    height: 960,
    aspect: '3 / 4',
    delayMs: 360,
    driftClass: 'telescope-drift-a',
    orbitStyle: {
      top: '32%',
      right: '2%',
      width: '138px',
      rotate: '-2deg',
    },
  },
  {
    id: 'academic-3',
    src: '/images/ruet-campus/ruet-06-academic-3.webp',
    alt: 'Academic Building 3 entrance portico',
    width: 720,
    height: 960,
    aspect: '3 / 4',
    delayMs: 420,
    driftClass: 'telescope-drift-a',
    orbitStyle: {
      bottom: '16%',
      left: '13.5%',
      width: '122px',
      rotate: '-1.8deg',
    },
  },
  {
    id: 'transport',
    src: '/images/ruet-campus/ruet-07-transport.webp',
    alt: 'Campus archway and student transport buses',
    width: 720,
    height: 960,
    aspect: '3 / 4',
    delayMs: 480,
    driftClass: 'telescope-drift-b',
    orbitStyle: {
      bottom: '16%',
      right: '13.5%',
      width: '124px',
      rotate: '1.8deg',
    },
  },
  {
    id: 'avenue',
    src: '/images/ruet-campus/ruet-05-avenue.webp',
    alt: 'Tree-shaded campus avenue',
    width: 840,
    height: 630,
    aspect: '4 / 3',
    delayMs: 540,
    driftClass: 'telescope-drift-b',
    orbitStyle: {
      bottom: '4%',
      left: '2.2%',
      width: '174px',
      rotate: '2deg',
    },
  },
  {
    id: 'admin-gate',
    src: '/images/ruet-campus/ruet-04-admin-gate.webp',
    alt: 'Campus quadrangle gate and lawns',
    width: 840,
    height: 630,
    aspect: '4 / 3',
    delayMs: 600,
    driftClass: 'telescope-drift-a',
    orbitStyle: {
      bottom: '3.5%',
      left: '24%',
      width: '160px',
      rotate: '-1.4deg',
    },
  },
  {
    id: 'bus',
    src: '/images/ruet-campus/ruet-08-bus.webp',
    alt: 'RUET student bus parked beside lawn',
    width: 840,
    height: 630,
    aspect: '4 / 3',
    delayMs: 660,
    driftClass: 'telescope-drift-b',
    orbitStyle: {
      bottom: '3.5%',
      right: '24%',
      width: '164px',
      rotate: '1.5deg',
    },
  },
];

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function TelescopeHeroStage() {
  const { user, loading: authLoading } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [motionPaused, setMotionPaused] = useState(false);
  const [activePhoto, setActivePhoto] = useState<CampusPhotoItem | null>(null);
  const [gateInteractive, setGateInteractive] = useState(false);
  const [zoomVisible, setZoomVisible] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const stickyRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const showGuestAuthActions = mounted && !authLoading && !user;
  const showLoggedInActions = mounted && !authLoading && Boolean(user);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (activePhoto) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [activePhoto]);

  // Telescope-style sequential sticky scroll:
  // 1) First viewport holds "Your campus. Your community." + floating photos
  // 2) Scroll fades/clears hero first (0%..32%), THEN expands Main Gate night image (28%..78%)
  // 3) Reveals "Built for RUETians" inside the expanded Main Gate scene (64%..86%)
  useEffect(() => {
    const trackEl = trackRef.current;
    const stickyEl = stickyRef.current;
    if (!trackEl || !stickyEl) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rafId = 0;

    const resetReducedMotion = () => {
      trackEl.style.setProperty('--p1', '0');
      trackEl.style.setProperty('--p2', '1');
      trackEl.style.setProperty('--p3', '1');
      setZoomVisible(true);
      setGateInteractive(true);
    };

    const updateProgress = () => {
      rafId = 0;
      if (motionQuery.matches) {
        resetReducedMotion();
        return;
      }

      const headerEl = document.querySelector('.site-header') as HTMLElement | null;
      const headerHeight = headerEl ? headerEl.getBoundingClientRect().height : 64;
      stickyEl.style.top = `${headerHeight}px`;
      stickyEl.style.height = `calc(100svh - ${headerHeight}px)`;

      const trackRect = trackEl.getBoundingClientRect();
      const stickyHeight = stickyEl.offsetHeight || Math.max(320, window.innerHeight - headerHeight);
      const trackDocTop = trackRect.top + window.scrollY;
      const stickyStartY = Math.max(0, trackDocTop - headerHeight);
      const scrollable = Math.max(1, trackEl.offsetHeight - stickyHeight);
      const scrolled = Math.max(0, window.scrollY - stickyStartY);
      const raw = clamp01(scrolled / scrollable);

      const p1 = easeOutCubic(clamp01((raw - 0.04) / 0.30));
      const p2 = easeInOutCubic(clamp01((raw - 0.24) / 0.44));
      const p3 = easeOutCubic(clamp01((raw - 0.38) / 0.38));

      trackEl.style.setProperty('--p1', p1.toFixed(4));
      trackEl.style.setProperty('--p2', p2.toFixed(4));
      trackEl.style.setProperty('--p3', p3.toFixed(4));

      const isZoomVisible = p2 > 0.005;
      const shouldGateBeActive = p2 >= 0.72;
      setZoomVisible((prev) => (prev === isZoomVisible ? prev : isZoomVisible));
      setGateInteractive((prev) => (prev === shouldGateBeActive ? prev : shouldGateBeActive));
    };

    const onScrollOrResize = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    updateProgress();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    motionQuery.addEventListener('change', updateProgress);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      motionQuery.removeEventListener('change', updateProgress);
    };
  }, []);

  return (
    <>
      <div
        ref={trackRef}
        className="telescope-scroll-track"
        data-zoom-visible={zoomVisible ? 'true' : 'false'}
        data-gate-active={gateInteractive ? 'true' : 'false'}
      >
        <section
          ref={stickyRef}
          className="telescope-stage"
          data-motion-paused={motionPaused ? 'true' : 'false'}
          aria-label="RUET Common Room Hero and Floating Campus Showcase"
        >
          <div className="telescope-hero-screen">
            {/* Desktop Orbiting Floating Photos (Telescope Aesthetic — Clean Fade-In, No Text Labels) */}
            <div className="telescope-orbit-layer">
              {FLOATING_CAMPUS_PHOTOS.map((photo) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setActivePhoto(photo)}
                  className={`telescope-float-card ${photo.driftClass || ''}`}
                  style={
                    {
                      ...photo.orbitStyle,
                      '--enter-delay': `${photo.delayMs}ms`,
                      cursor: 'pointer',
                    } as React.CSSProperties
                  }
                  aria-label={`View larger campus image: ${photo.alt}`}
                >
                  <div
                    className="telescope-float-img-wrap"
                    style={{ aspectRatio: photo.aspect }}
                  >
                    <img
                      src={photo.src}
                      alt={photo.alt}
                      width={photo.width}
                      height={photo.height}
                      decoding="async"
                      {...(photo.priority ? { fetchPriority: 'high' as const } : {})}
                    />
                  </div>
                </button>
              ))}
            </div>

            {/* Centerpiece Editorial Headline & Actions */}
            <div className="telescope-centerpiece hero-animate-in">
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.38rem 0.9rem',
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--color-primary-light)',
                  border: '1px solid var(--color-primary-border)',
                  color: 'var(--color-primary-text)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  marginBottom: '1.35rem',
                  letterSpacing: '0.015em',
                }}
              >
                <ShieldCheck size={15} strokeWidth={2.2} />
                <span>Exclusively for RUET Students</span>
              </div>

              <h1
                style={{
                  fontSize: 'clamp(2.25rem, 1.3rem + 3.5vw, 3.9rem)',
                  fontWeight: 800,
                  letterSpacing: '-0.035em',
                  lineHeight: 1.07,
                  marginBottom: '1.2rem',
                  color: 'var(--text-primary)',
                }}
              >
                Your campus.
                <br />
                <span style={{ color: 'var(--color-primary)' }}>Your community.</span>
              </h1>

              <p
                style={{
                  fontSize: 'clamp(0.98rem, 0.9rem + 0.35vw, 1.12rem)',
                  lineHeight: 1.62,
                  color: 'var(--text-secondary)',
                  maxWidth: '520px',
                  margin: '0 auto 1.9rem',
                }}
              >
                A dedicated space for RUET students to connect, share knowledge, find opportunities, discuss campus life, and stay connected with peers.
              </p>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.85rem',
                  flexWrap: 'wrap',
                  marginBottom: '1.35rem',
                }}
              >
                {showGuestAuthActions && (
                  <Link
                    href="/signup"
                    className="btn"
                    id="hero-btn-signup"
                    style={{
                      padding: '0.78rem 1.65rem',
                      fontSize: '0.98rem',
                      borderRadius: 'var(--radius-md)',
                      boxShadow: 'var(--shadow-md)',
                    }}
                  >
                    <span>Join the Community</span>
                    <ArrowRight size={17} strokeWidth={2.2} />
                  </Link>
                )}

                <Link
                  href="/feed"
                  className={showGuestAuthActions ? 'btn btn-secondary' : 'btn'}
                  id="hero-btn-feed"
                  style={{
                    padding: '0.78rem 1.45rem',
                    fontSize: '0.98rem',
                    borderRadius: 'var(--radius-md)',
                    ...(showGuestAuthActions ? {} : { boxShadow: 'var(--shadow-md)' }),
                  }}
                >
                  <Compass size={17} strokeWidth={2.1} />
                  <span>{showLoggedInActions ? 'Go to Community Feed' : 'Explore Community'}</span>
                </Link>

                {showLoggedInActions && (
                  <Link
                    href="/create-post"
                    className="btn btn-secondary"
                    id="hero-btn-create-post"
                    style={{
                      padding: '0.78rem 1.45rem',
                      fontSize: '0.98rem',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <PenSquare size={17} strokeWidth={2.1} />
                    <span>Create a Post</span>
                  </Link>
                )}
              </div>

              {showGuestAuthActions && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.85rem',
                    flexWrap: 'wrap',
                    fontSize: '0.86rem',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span>
                    Already a member?{' '}
                    <Link
                      href="/login"
                      id="hero-btn-login"
                      style={{
                        fontWeight: 700,
                        color: 'var(--color-primary-text)',
                      }}
                    >
                      Log In
                    </Link>
                  </span>
                  <span style={{ color: 'var(--border-strong)' }} aria-hidden="true">
                    &bull;
                  </span>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-subtle)' }}>
                    Verified with your student email
                  </span>
                </div>
              )}
            </div>

            {/* Tablet & Mobile Floating Showcase Strip */}
            <div className="telescope-mobile-strip" aria-label="Featured RUET Campus Scenes">
              {FLOATING_CAMPUS_PHOTOS.slice(0, 4).map((photo, idx) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setActivePhoto(photo)}
                  className="telescope-mobile-photo"
                  style={
                    {
                      '--enter-delay': `${idx * 110}ms`,
                      background: 'transparent',
                      border: 0,
                      borderRadius: 'var(--radius-md)',
                      padding: 0,
                      overflow: 'hidden',
                      boxShadow: 'var(--shadow-photo)',
                      transform: idx % 2 === 0 ? 'rotate(-1deg)' : 'rotate(1deg)',
                    } as React.CSSProperties
                  }
                  aria-label={`View larger campus image: ${photo.alt}`}
                >
                  <div
                    style={{
                      width: '100%',
                      aspectRatio: '4 / 3',
                      overflow: 'hidden',
                      background: 'var(--bg-muted)',
                    }}
                  >
                    <img
                      src={photo.src}
                      alt={photo.alt}
                      width={photo.width}
                      height={photo.height}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      decoding="async"
                    />
                  </div>
                </button>
              ))}
            </div>

            {/* Accessible Motion Pause/Play Toggle */}
            <button
              type="button"
              onClick={() => setMotionPaused((prev) => !prev)}
              className="btn-secondary telescope-motion-btn"
              style={{
                position: 'absolute',
                bottom: '0.9rem',
                right: '1rem',
                zIndex: 15,
                padding: '0.32rem 0.65rem',
                fontSize: '0.74rem',
                borderRadius: 'var(--radius-full)',
                opacity: 0.88,
              }}
              title={motionPaused ? 'Resume floating motion' : 'Pause floating motion'}
            >
              {motionPaused ? <Play size={12} strokeWidth={2.2} /> : <Pause size={12} strokeWidth={2.2} />}
              <span>{motionPaused ? 'Play motion' : 'Pause motion'}</span>
            </button>
          </div>

          {/* TELESCOPE-STYLE EXPANDING LARGE CENTER IMAGE: RUET MAIN GATE NIGHT TRAILS */}
          <div id="main-gate-showcase" className="telescope-zoom-stage" aria-label="RUET Main Gate Spotlight">
            <img
              src={MAIN_GATE_NIGHT_PHOTO.src}
              alt={MAIN_GATE_NIGHT_PHOTO.alt}
              width={MAIN_GATE_NIGHT_PHOTO.width}
              height={MAIN_GATE_NIGHT_PHOTO.height}
              decoding="async"
              fetchPriority="high"
              className="telescope-zoom-photo"
            />

            <div className="telescope-zoom-scrim" aria-hidden="true" />

            <div className="telescope-featuring-title">
              <span className="telescope-featuring-kicker">
                Rajshahi University of Engineering &amp; Technology
              </span>
              <h2 className="telescope-featuring-heading">
                <span className="telescope-word telescope-word--left">Built for</span>{' '}
                <span className="telescope-word telescope-word--right telescope-word--accent">RUETians</span>
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setActivePhoto(MAIN_GATE_NIGHT_PHOTO)}
              className="telescope-zoom-inspect-btn"
              aria-label="Inspect full RUET Main Gate night trails artwork"
              tabIndex={gateInteractive ? 0 : -1}
            >
              <Maximize2 size={14} strokeWidth={2.1} />
              <span>View Artwork</span>
            </button>
          </div>
        </section>
      </div>

      {/* Accessible Native <dialog> Lightbox (No Image Names Displayed) */}
      <dialog
        ref={dialogRef}
        className="image-lightbox"
        aria-label="Campus illustration preview"
        onClose={() => setActivePhoto(null)}
        onCancel={() => setActivePhoto(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setActivePhoto(null);
        }}
      >
        {activePhoto && (
          <div
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-lg)',
              padding: '0.6rem',
              maxWidth: 'min(900px, 92dvw)',
              boxShadow: 'var(--shadow-dropdown)',
              position: 'relative',
            }}
          >
            <button
              type="button"
              onClick={() => setActivePhoto(null)}
              className="btn btn-secondary"
              style={{
                position: 'absolute',
                top: '0.95rem',
                right: '0.95rem',
                padding: 0,
                width: '34px',
                height: '34px',
                borderRadius: '50%',
                zIndex: 5,
              }}
              aria-label="Close preview"
            >
              <X size={16} strokeWidth={2.2} />
            </button>
            <img
              src={activePhoto.src}
              alt={activePhoto.alt}
              width={activePhoto.width}
              height={activePhoto.height}
              style={{
                width: '100%',
                maxHeight: '80svh',
                objectFit: 'contain',
                borderRadius: 'var(--radius-sm)',
                display: 'block',
                background: 'var(--bg-muted)',
              }}
            />
          </div>
        )}
      </dialog>
    </>
  );
}
