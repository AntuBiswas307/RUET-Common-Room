import { redirect } from 'next/navigation';
import Link from 'next/link';
import { POST_CATEGORIES } from '@ruet/shared';

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const category = POST_CATEGORIES.find((c) => c.slug === slug);

  if (category) {
    redirect(`/feed?category=${encodeURIComponent(category.slug)}`);
  }

  return (
    <div className="container" style={{ maxWidth: '640px', margin: '3rem auto', padding: '0 1rem' }}>
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
          padding: '2.25rem',
          textAlign: 'center',
        }}
      >
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
          Category Not Found
        </h1>
        <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem', fontSize: '0.95rem' }}>
          The category &ldquo;{slug}&rdquo; does not exist in RUET Common Room.
        </p>
        <Link href="/feed" className="btn">
          Browse All Categories
        </Link>
      </div>
    </div>
  );
}
