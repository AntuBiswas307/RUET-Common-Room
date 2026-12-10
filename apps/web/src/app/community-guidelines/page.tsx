import Link from 'next/link';

export default function CommunityGuidelinesPage() {
  return (
    <div className="container" style={{ maxWidth: '800px', margin: '2rem auto', padding: '0 1rem' }}>
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
          padding: '2.5rem',
        }}
      >
        <h1 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: '0.75rem' }}>
          RUET Common Room — Community Guidelines
        </h1>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem', fontSize: '0.95rem' }}>
          Dedicated to fostering a respectful, welcoming student environment.
        </p>

        <section style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            1. Verified Student Community
          </h2>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            RUET Common Room is exclusively for current students of Rajshahi University of Engineering &amp; Technology. Only accounts verified with official student emails (<code>@student.ruet.ac.bd</code>) or Google student sign-in may participate.
          </p>
        </section>

        <section style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            2. Respectful Discourse &amp; Teacher Reviews
          </h2>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            Academic discussions, course inquiries, and teacher feedback must remain constructive. Do not engage in personal attacks, slander, or share personal phone numbers or home addresses. Teacher reviews reflect individual student perspectives.
          </p>
        </section>

        <section style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            3. Zero Tolerance for Bullying &amp; Harassment
          </h2>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            Harassment, ragging, hate speech, threats, and sharing photos without consent will result in immediate content removal and account suspension by campus moderators.
          </p>
        </section>

        <section style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            4. Reporting Content
          </h2>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            Any student may report inappropriate posts or comments using the report option. Reports are reviewed carefully by the platform moderation team.
          </p>
        </section>

        <div style={{ marginTop: '2rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
          <Link href="/feed" className="btn btn-secondary">
            &larr; Return to Feed
          </Link>
        </div>
      </div>
    </div>
  );
}
