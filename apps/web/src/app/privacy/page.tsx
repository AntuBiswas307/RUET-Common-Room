import Link from 'next/link';

export default function PrivacyPolicyPage() {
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
          Privacy &amp; Safety Notice
        </h1>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem', fontSize: '0.95rem' }}>
          How we protect student identity, uploaded photos, and private discussions.
        </p>

        <section style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            1. University Email &amp; Account Privacy
          </h2>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            We only require your RUET student email address (<code>@student.ruet.ac.bd</code>) to verify that you belong to the campus community. Your login session stays protected and private.
          </p>
        </section>

        <section style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            2. Community Tone Checks
          </h2>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            Public posts receive an automatic tone summary to support respectful conversations.
          </p>
          <ul style={{ color: 'var(--text-secondary)', lineHeight: 1.6, paddingLeft: '1.5rem', marginTop: '0.5rem' }}>
            <li>We <strong>never</strong> include your name, email address, roll number, profile picture, or private messages when checking post tone.</li>
            <li>Tone labels are helpful guides to support moderation rather than definitive judgments.</li>
          </ul>
        </section>

        <section style={{ marginBottom: '1.5rem' }}>
          <h2 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.5rem' }}>
            3. Photo Privacy &amp; Anonymity
          </h2>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            Uploaded photos are visible within the community feed according to your post settings. When you post or comment anonymously, your personal identity is kept completely hidden from fellow students.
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
