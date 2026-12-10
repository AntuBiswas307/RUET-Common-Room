import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="container" style={{ maxWidth: '600px', margin: '4rem auto', textAlign: 'center', padding: '0 1rem' }}>
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
          padding: '2.5rem',
        }}
      >
        <h1 style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '0.75rem' }}>404 - Page Not Found</h1>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem', fontSize: '0.95rem' }}>
          The page you are looking for does not exist or has been moved.
        </p>
        <Link href="/feed" className="btn">
          Return to Feed
        </Link>
      </div>
    </div>
  );
}

