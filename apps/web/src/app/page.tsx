import Link from 'next/link';
import {
  ArrowRight,
  ShieldCheck,
  BookOpen,
  MessageSquare,
  Search,
  Sparkles,
  Lock,
  GraduationCap,
  ThumbsUp,
  Lightbulb,
  Handshake,
  CheckCheck,
  CheckCircle2,
  UserCheck,
  Smile,
  Meh,
  Flag,
  ChevronDown,
  Bell,
  Calendar,
  Briefcase,
  ShoppingBag,
  Home,
  AlertCircle,
  FolderOpen,
} from 'lucide-react';
import { POST_CATEGORIES } from '@ruet/shared';
import { TelescopeHeroStage } from '../components/TelescopeHeroStage';
import { LandingBottomCta } from '../components/LandingBottomCta';
import { ScrollRevealInit } from '../components/ScrollRevealInit';

function getCategoryIcon(slug: string) {
  switch (slug) {
    case 'academic-help':
      return <BookOpen size={15} strokeWidth={2} />;
    case 'course-materials':
      return <FolderOpen size={15} strokeWidth={2} />;
    case 'lost-and-found':
      return <Search size={15} strokeWidth={2} />;
    case 'teacher-reviews':
      return <GraduationCap size={15} strokeWidth={2} />;
    case 'events-announcements':
      return <Calendar size={15} strokeWidth={2} />;
    case 'career-internships':
      return <Briefcase size={15} strokeWidth={2} />;
    case 'buy-sell-exchange':
      return <ShoppingBag size={15} strokeWidth={2} />;
    case 'housing-roommates':
      return <Home size={15} strokeWidth={2} />;
    case 'clubs-activities':
      return <Sparkles size={15} strokeWidth={2} />;
    case 'complaints-suggestions':
      return <AlertCircle size={15} strokeWidth={2} />;
    case 'anonymous-confessions':
      return <Lock size={15} strokeWidth={2} />;
    default:
      return <MessageSquare size={15} strokeWidth={2} />;
  }
}

export default function HomePage() {
  return (
    <div style={{ width: '100%', overflowX: 'clip' }}>
      <ScrollRevealInit />
      {/* =====================================================================
          1. TELESCOPE FLOATING HERO + LARGE MAIN GATE NIGHT SCROLL REVEAL
          ===================================================================== */}
      <TelescopeHeroStage />

      {/* =====================================================================
          2. CAMPUS CATEGORIES RIBBON (Links Directly to Filtered Feed)
          ===================================================================== */}
      <section
        style={{
          borderBottom: '1px solid var(--border-color)',
          background: 'var(--bg-surface)',
          padding: '1.35rem 0',
        }}
      >
        <div className="container">
          <div data-reveal="up"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.65rem',
              flexWrap: 'wrap',
            }}
          >
            <span
              style={{
                fontSize: '0.76rem',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-subtle)',
                marginRight: '0.35rem',
              }}
            >
              Campus Spaces:
            </span>

            {POST_CATEGORIES.map((cat) => (
              <Link
                key={cat.slug}
                href={`/feed?category=${encodeURIComponent(cat.slug)}`}
                className="category-pill"
              >
                {getCategoryIcon(cat.slug)}
                <span>{cat.name}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          3. FLOATING COMMUNITY PREVIEW CARDS (Accurate to the Real Platform)
          ===================================================================== */}
      <section
        id="real-interface-previews"
        className="showcase-split-section"
        data-reveal-group=""
        style={{
          padding: '4.5rem 0',
          background: 'var(--bg-secondary)',
          borderBottom: '1px solid var(--border-color)',
        }}
      >
        <div className="container">
          <div className="preview-showcase-grid">
            {/* Editorial Copy (Zero technical terms) */}
            <div data-reveal="left">
              <span
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--color-primary-text)',
                  display: 'block',
                  marginBottom: '0.55rem',
                }}
              >
                Built for Campus Life
              </span>
              <h2
                style={{
                  fontSize: 'clamp(1.7rem, 1.2rem + 2vw, 2.45rem)',
                  fontWeight: 800,
                  letterSpacing: '-0.025em',
                  lineHeight: 1.16,
                  color: 'var(--text-primary)',
                  marginBottom: '1rem',
                }}
              >
                Discussions, direct messages, and open advice in one place
              </h2>
              <p style={{ fontSize: '1rem', color: 'var(--text-secondary)', lineHeight: 1.65, marginBottom: '1.5rem' }}>
                Ask classmates for course materials, follow up directly in private messages, or share candid thoughts safely with your fellow RUETians.
              </p>

              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <li style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.94rem', color: 'var(--text-primary)' }}>
                  <CheckCircle2 size={17} strokeWidth={2.2} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
                  <span>Helpful reactions across every post and comment</span>
                </li>
                <li style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.94rem', color: 'var(--text-primary)' }}>
                  <CheckCircle2 size={17} strokeWidth={2.2} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
                  <span>Private 1-to-1 chats with classmates across every batch</span>
                </li>
                <li style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.94rem', color: 'var(--text-primary)' }}>
                  <CheckCircle2 size={17} strokeWidth={2.2} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
                  <span>Anonymous posting and replies whenever you need privacy</span>
                </li>
              </ul>
            </div>

            {/* Layered Floating Product Preview Cards (Accurate Real Components) */}
            <div className="floating-cards-stage" data-reveal="right">
              {/* Floating Card 1: Real Community Post Card */}
              <div
                className="floating-ui-card-1"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '1.15rem 1.25rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                    marginBottom: '0.75rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        background: 'var(--color-primary-light)',
                        color: 'var(--color-primary-text)',
                        border: '1px solid var(--color-primary-border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: '0.875rem',
                        flexShrink: 0,
                      }}
                    >
                      A
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                          Antu Biswas
                        </span>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          &bull; CSE &apos;2022
                        </span>
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        Academic Help &bull; 2 hours ago
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.28rem',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '0.18rem 0.5rem',
                        borderRadius: 'var(--radius-full)',
                        background: 'var(--color-success-bg)',
                        color: 'var(--color-success)',
                        border: '1px solid var(--color-success-border)',
                      }}
                    >
                      <Smile size={12} strokeWidth={2.2} />
                      <span>Positive</span>
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.22rem',
                        fontSize: '0.72rem',
                        padding: '0.18rem 0.45rem',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border-color)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <Flag size={11} strokeWidth={2} />
                      <span>Report</span>
                    </span>
                  </div>
                </div>

                <p
                  style={{
                    fontSize: '0.86rem',
                    lineHeight: 1.52,
                    color: 'var(--text-primary)',
                    marginBottom: '0.85rem',
                  }}
                >
                  Uploaded solved CSE 2101 graph traversal problem sets and lab notes. Let me know if any proof needs clarification.
                </p>

                <div className="reaction-footer" style={{ paddingTop: '0.7rem' }}>
                  <div className="reaction-group">
                    <span className="reaction-chip reaction-chip--like-active" style={{ minHeight: '30px', padding: '0.24rem 0.58rem', fontSize: '0.75rem', cursor: 'default' }}>
                      <ThumbsUp size={13} strokeWidth={2.1} />
                      <span>Like</span>
                      <span className="reaction-count-badge">18</span>
                    </span>
                    <span className="reaction-chip" style={{ minHeight: '30px', padding: '0.24rem 0.58rem', fontSize: '0.75rem', cursor: 'default' }}>
                      <Lightbulb size={13} strokeWidth={2.1} />
                      <span>Insightful</span>
                      <span className="reaction-count-badge">9</span>
                    </span>
                    <span className="reaction-chip" style={{ minHeight: '30px', padding: '0.24rem 0.58rem', fontSize: '0.75rem', cursor: 'default' }}>
                      <Handshake size={13} strokeWidth={2.1} />
                      <span>Support</span>
                      <span className="reaction-count-badge">4</span>
                    </span>
                  </div>
                  <span className="comment-toggle-chip" style={{ minHeight: '30px', padding: '0.24rem 0.62rem', fontSize: '0.75rem', cursor: 'default' }}>
                    <MessageSquare size={13} strokeWidth={2.1} />
                    <span>6</span>
                    <ChevronDown size={13} strokeWidth={2} />
                  </span>
                </div>
              </div>

              {/* Floating Card 2: Real Direct Student Chat Card (Matched to Live Chat Header) */}
              <div
                className="floating-ui-card-2"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-lg)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    padding: '0.72rem 1rem',
                    borderBottom: '1px solid var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                    <div
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        background: 'var(--color-primary)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      DM
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          Dibakar Mondal Rudra
                        </span>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 500,
                            padding: '0.1rem 0.48rem',
                            borderRadius: 'var(--radius-full)',
                            background: 'var(--bg-muted)',
                            color: 'var(--text-muted)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          ME &apos;2022
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          fontSize: '0.73rem',
                          color: 'var(--text-muted)',
                          marginTop: '0.12rem',
                        }}
                      >
                        <span
                          style={{
                            width: '7px',
                            height: '7px',
                            borderRadius: '50%',
                            background: '#10b981',
                            display: 'inline-block',
                          }}
                        />
                        <span>Connected</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.55rem', background: 'var(--bg-secondary)' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.45rem' }}>
                    <div
                      style={{
                        maxWidth: '82%',
                        padding: '0.48rem 0.76rem',
                        borderRadius: 'var(--radius-md)',
                        borderBottomLeftRadius: '2px',
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-color)',
                        color: 'var(--text-primary)',
                        fontSize: '0.8rem',
                        lineHeight: 1.4,
                      }}
                    >
                      Are you at the Central Library? Need the DSP lab manual.
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                    <div
                      style={{
                        maxWidth: '82%',
                        padding: '0.48rem 0.76rem',
                        borderRadius: 'var(--radius-md)',
                        borderBottomRightRadius: '2px',
                        background: 'var(--color-primary)',
                        color: '#ffffff',
                        fontSize: '0.8rem',
                        lineHeight: 1.4,
                      }}
                    >
                      Yes, 2nd floor reading table near the window.
                    </div>
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.28rem',
                        fontSize: '0.67rem',
                        color: 'var(--text-muted)',
                        marginTop: '0.18rem',
                      }}
                    >
                      <span>02:15 PM</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.18rem', fontWeight: 700, color: 'var(--color-primary-text)' }}>
                        <CheckCheck size={12} strokeWidth={2.3} />
                        <span>Seen</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Floating Card 3: Real Anonymous Post Card */}
              <div
                className="floating-ui-card-3"
                style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '1rem 1.15rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '0.65rem',
                    flexWrap: 'wrap',
                    marginBottom: '0.6rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                    <div
                      style={{
                        width: '34px',
                        height: '34px',
                        borderRadius: '50%',
                        background: 'var(--bg-muted)',
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border-color)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: '0.85rem',
                        flexShrink: 0,
                      }}
                    >
                      ?
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                        Anonymous RUETian
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        Anonymous Confessions
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      flexShrink: 0,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        fontSize: '0.65rem',
                        lineHeight: 1,
                        padding: '0.24rem 0.45rem',
                        borderRadius: 'var(--radius-full)',
                        background: 'var(--color-warning-bg)',
                        border: '1px solid var(--color-warning-border)',
                        color: 'var(--color-warning)',
                        fontWeight: 700,
                        letterSpacing: '0.02em',
                      }}
                    >
                      ANONYMOUS
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.22rem',
                        fontSize: '0.7rem',
                        lineHeight: 1,
                        fontWeight: 700,
                        padding: '0.22rem 0.5rem',
                        borderRadius: 'var(--radius-full)',
                        background: 'var(--bg-muted)',
                        color: 'var(--text-secondary)',
                        border: '1px solid var(--border-color)',
                      }}
                    >
                      <Meh size={11} strokeWidth={2.2} />
                      <span>Neutral</span>
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.22rem',
                        fontSize: '0.7rem',
                        lineHeight: 1,
                        padding: '0.22rem 0.48rem',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border-color)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <Flag size={11} strokeWidth={2} />
                      <span>Report</span>
                    </span>
                  </div>
                </div>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                  &ldquo;Balancing 3rd-year lab deadlines with internship prep feels tough. How did seniors manage their week?&rdquo;
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          4. COMMUNITY FEATURE SHOWCASE (6 Core Capabilities)
          ===================================================================== */}
      <section style={{ padding: '4.5rem 0 3.75rem', background: 'var(--bg-primary)' }}>
        <div className="container">
          <div data-reveal="up" style={{ textAlign: 'center', maxWidth: '680px', margin: '0 auto 3rem' }}>
            <span
              style={{
                fontSize: '0.78rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--color-primary-text)',
                display: 'block',
                marginBottom: '0.5rem',
              }}
            >
              Built Exclusively for RUETians
            </span>
            <h2
              style={{
                fontSize: 'clamp(1.65rem, 1.15rem + 2vw, 2.4rem)',
                fontWeight: 800,
                letterSpacing: '-0.025em',
                lineHeight: 1.2,
                color: 'var(--text-primary)',
                marginBottom: '0.9rem',
              }}
            >
              Everything you need across campus life
            </h2>
            <p style={{ fontSize: '1rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              From department study notes to lost ID recovery and club announcements, RUET Common Room keeps every campus conversation easy to find.
            </p>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 310px), 1fr))',
              gap: '1.35rem',
            }}
          >
            <div className="landing-card" data-reveal="up" data-reveal-delay="0">
              <div className="landing-card-icon"
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-primary-light)',
                  border: '1px solid var(--color-primary-border)',
                  color: 'var(--color-primary-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '1.15rem',
                }}
              >
                <BookOpen size={21} strokeWidth={2.2} />
              </div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.55rem', color: 'var(--text-primary)' }}>
                Academic Help &amp; Course Materials
              </h3>
              <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Ask course questions, share lecture slides, question banks, and lab guides across every RUET department.
              </p>
            </div>

            <div className="landing-card" data-reveal="up" data-reveal-delay="85">
              <div className="landing-card-icon"
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-primary-light)',
                  border: '1px solid var(--color-primary-border)',
                  color: 'var(--color-primary-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '1.15rem',
                }}
              >
                <MessageSquare size={21} strokeWidth={2.2} />
              </div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.55rem', color: 'var(--text-primary)' }}>
                Direct Student Messaging
              </h3>
              <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Find classmates by name or roll, start private 1-to-1 chats, see when messages are read, and mute threads anytime.
              </p>
            </div>

            <div className="landing-card" data-reveal="up" data-reveal-delay="170">
              <div className="landing-card-icon"
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-primary-light)',
                  border: '1px solid var(--color-primary-border)',
                  color: 'var(--color-primary-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '1.15rem',
                }}
              >
                <Search size={21} strokeWidth={2.2} />
              </div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.55rem', color: 'var(--text-primary)' }}>
                Lost &amp; Found Registry
              </h3>
              <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Post lost calculators, student ID cards, or found belongings with clear photos so owners can reclaim them quickly.
              </p>
            </div>

            <div className="landing-card" data-reveal="up" data-reveal-delay="255">
              <div className="landing-card-icon"
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-primary-light)',
                  border: '1px solid var(--color-primary-border)',
                  color: 'var(--color-primary-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '1.15rem',
                }}
              >
                <Sparkles size={21} strokeWidth={2.2} />
              </div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.55rem', color: 'var(--text-primary)' }}>
                Clubs, Housing &amp; Opportunities
              </h3>
              <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Discover club contests, career internships, Kazla and Talaimari mess seats, and textbook exchange listings.
              </p>
            </div>

            <div className="landing-card" data-reveal="up" data-reveal-delay="340">
              <div className="landing-card-icon"
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-primary-light)',
                  border: '1px solid var(--color-primary-border)',
                  color: 'var(--color-primary-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '1.15rem',
                }}
              >
                <GraduationCap size={21} strokeWidth={2.2} />
              </div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.55rem', color: 'var(--text-primary)' }}>
                Constructive Reviews &amp; Feedback
              </h3>
              <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Share respectful course feedback and campus suggestions guided by clear community standards.
              </p>
            </div>

            <div className="landing-card" data-reveal="up" data-reveal-delay="425">
              <div className="landing-card-icon"
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-primary-light)',
                  border: '1px solid var(--color-primary-border)',
                  color: 'var(--color-primary-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '1.15rem',
                }}
              >
                <ShieldCheck size={21} strokeWidth={2.2} />
              </div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.55rem', color: 'var(--text-primary)' }}>
                Student Reporting &amp; Moderation
              </h3>
              <p style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Report harmful posts, comments, or replies anytime so campus moderators can review issues promptly and fairly.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          5. PRIVACY & ANONYMITY + 3-STEP ONBOARDING (Zero Technical Terms)
          ===================================================================== */}
      <section
        style={{
          background: 'var(--bg-surface)',
          borderTop: '1px solid var(--border-color)',
          borderBottom: '1px solid var(--border-color)',
          padding: '4.25rem 0',
        }}
      >
        <div className="container">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
              gap: '3rem',
              alignItems: 'center',
            }}
          >
            <div data-reveal="left">
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--color-primary-text)',
                  marginBottom: '0.7rem',
                }}
              >
                <Lock size={15} strokeWidth={2.2} />
                <span>Privacy &amp; Anonymity</span>
              </div>
              <h2
                style={{
                  fontSize: 'clamp(1.6rem, 1.1rem + 1.9vw, 2.25rem)',
                  fontWeight: 800,
                  letterSpacing: '-0.025em',
                  lineHeight: 1.2,
                  color: 'var(--text-primary)',
                  marginBottom: '1.1rem',
                }}
              >
                Ask candid questions with complete peace of mind
              </h2>
              <p style={{ fontSize: '0.98rem', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '1.4rem' }}>
                When you choose anonymous mode, your personal details are kept private and never shown to other students.
              </p>
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem', fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                  <CheckCircle2 size={18} strokeWidth={2.2} style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }} />
                  <span>
                    <strong>Hidden identity:</strong> Your name, roll number, department, and profile picture stay hidden behind <strong>Anonymous RUETian</strong>.
                  </span>
                </li>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem', fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                  <CheckCircle2 size={18} strokeWidth={2.2} style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }} />
                  <span>
                    <strong>Open support spaces:</strong> Create anonymous posts inside <em>Anonymous Confessions</em> or reply privately in any discussion.
                  </span>
                </li>
                <li style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem', fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                  <CheckCircle2 size={18} strokeWidth={2.2} style={{ color: 'var(--color-primary)', marginTop: '2px', flexShrink: 0 }} />
                  <span>
                    <strong>Private alerts:</strong> Notifications let fellow students know someone replied without showing who wrote an anonymous comment.
                  </span>
                </li>
              </ul>
            </div>

            {/* Step-by-step Onboarding Journey */}
            <div data-reveal="right" data-reveal-delay="80"
              style={{
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-xl)',
                padding: '2rem',
              }}
            >
              <div
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: 'var(--color-primary-text)',
                  marginBottom: '0.4rem',
                }}
              >
                How It Works
              </div>
              <h3 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '1.35rem' }}>
                Get started in 3 quick steps
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                <div data-reveal="up" data-reveal-delay="120"
                  style={{
                    display: 'flex',
                    gap: '0.9rem',
                    alignItems: 'flex-start',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-md)',
                    padding: '1rem 1.1rem',
                  }}
                >
                  <span className="step-number" style={{ flexShrink: 0 }}>01</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-primary)', marginBottom: '0.2rem' }}>
                      Sign up with your RUET student email
                    </div>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      Use your official <strong style={{ color: 'var(--color-primary-text)' }}>@student.ruet.ac.bd</strong> address and choose a password.
                    </p>
                  </div>
                </div>

                <div data-reveal="up" data-reveal-delay="210"
                  style={{
                    display: 'flex',
                    gap: '0.9rem',
                    alignItems: 'flex-start',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-md)',
                    padding: '1rem 1.1rem',
                  }}
                >
                  <span className="step-number" style={{ flexShrink: 0 }}>02</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-primary)', marginBottom: '0.2rem' }}>
                      Confirm your verification code
                    </div>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      Enter the 4-digit code sent to your university inbox and add your department and series.
                    </p>
                  </div>
                </div>

                <div data-reveal="up" data-reveal-delay="300"
                  style={{
                    display: 'flex',
                    gap: '0.9rem',
                    alignItems: 'flex-start',
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-md)',
                    padding: '1rem 1.1rem',
                  }}
                >
                  <span className="step-number" style={{ flexShrink: 0 }}>03</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-primary)', marginBottom: '0.2rem' }}>
                      Join discussions &amp; connect
                    </div>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      Share updates, browse campus categories, react to helpful notes, and message classmates anytime.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          6. FINAL CALL TO ACTION BANNER
          ===================================================================== */}
      <section style={{ padding: '3.5rem 0 4.5rem', background: 'var(--bg-secondary)' }}>
        <div className="container">
          <div data-reveal="scale"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-xl)',
              padding: 'clamp(2.25rem, 5vw, 3.75rem) 1.5rem',
              textAlign: 'center',
              boxShadow: 'var(--shadow-lg)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: '-35%',
                left: '50%',
                transform: 'translateX(-50%)',
                width: '420px',
                height: '220px',
                background: 'var(--color-primary-glow)',
                filter: 'blur(55px)',
                borderRadius: '50%',
                pointerEvents: 'none',
              }}
            />

            <div style={{ position: 'relative', zIndex: 1, maxWidth: '620px', margin: '0 auto' }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.35rem 0.85rem',
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--color-primary-light)',
                  border: '1px solid var(--color-primary-border)',
                  color: 'var(--color-primary-text)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  marginBottom: '1.15rem',
                }}
              >
                <UserCheck size={15} strokeWidth={2.2} />
                <span>Exclusive to RUET Students</span>
              </div>

              <h2
                style={{
                  fontSize: 'clamp(1.85rem, 1.2rem + 2.5vw, 2.75rem)',
                  fontWeight: 800,
                  letterSpacing: '-0.03em',
                  lineHeight: 1.14,
                  color: 'var(--text-primary)',
                  marginBottom: '0.95rem',
                }}
              >
                Step inside the RUET Common Room
              </h2>

              <p
                style={{
                  fontSize: '1.02rem',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.6,
                  marginBottom: '1.85rem',
                }}
              >
                Connect across departments and batches, share helpful resources, and keep up with everything happening on campus.
              </p>

              <LandingBottomCta />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
