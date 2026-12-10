import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus_Jakarta_Sans, Outfit } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '../context/AuthContext';
import { SiteHeader } from '../components/SiteHeader';

const jakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

const outfitDisplay = Outfit({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'RUET Common Room — Student Community Platform',
  description:
    'The official student community and open forum platform for Rajshahi University of Engineering & Technology (RUET).',
};

const themeScript = `
(function() {
  try {
    var savedTheme = localStorage.getItem('ruet_theme');
    var theme = savedTheme;
    if (!theme) {
      theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
  } catch(e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${jakartaSans.variable} ${outfitDisplay.variable}`}
      suppressHydrationWarning
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AuthProvider>
          <div className="site-shell">
            <SiteHeader />

            <main className="site-main">{children}</main>

            <footer className="site-footer">
              <div className="container">
                <div className="footer-inner">
                  <div className="footer-col">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.75rem' }}>
                      <span className="ruet-logo-badge ruet-logo-badge--sm">
                        <img
                          src="/RUET_logo.svg"
                          alt="RUET Logo"
                          width={30}
                          height={35}
                          className="ruet-logo-img"
                          style={{ width: '30px', height: '35px' }}
                        />
                      </span>
                      <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, fontFamily: 'var(--font-display), sans-serif' }}>
                        RUET Common Room
                      </h3>
                    </div>
                    <p style={{ fontSize: '0.875rem', lineHeight: 1.6, color: 'var(--text-muted)' }}>
                      An independent, welcoming community platform built exclusively for verified students of Rajshahi University of Engineering &amp; Technology.
                    </p>
                  </div>
                  <div className="footer-col">
                    <h3>Platform</h3>
                    <ul>
                      <li><Link href="/feed">Community Feed</Link></li>
                      <li><Link href="/category/general-discussion">Discussions</Link></li>
                      <li><Link href="/category/lost-and-found">Lost &amp; Found</Link></li>
                      <li><Link href="/category/teacher-reviews">Teacher Reviews</Link></li>
                    </ul>
                  </div>
                  <div className="footer-col">
                    <h3>Governance &amp; Rules</h3>
                    <ul>
                      <li><Link href="/community-guidelines">Community Guidelines</Link></li>
                      <li><Link href="/privacy">Privacy &amp; Safety Notice</Link></li>
                      <li><Link href="/admin">Moderation</Link></li>
                    </ul>
                  </div>
                  <div className="footer-col">
                    <h3>Contact &amp; Feedback</h3>
                    <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
                      Questions or feedback? Reach out to{' '}
                      <a
                        href="mailto:dgbhs.antu.71@gmail.com"
                        style={{ color: 'var(--color-primary-text)', textDecoration: 'underline' }}
                      >
                        dgbhs.antu.71@gmail.com
                      </a>
                    </p>
                  </div>
                </div>
                <div className="footer-bottom">
                  <p>&copy; {new Date().getFullYear()} RUET Common Room. Built for RUETians.</p>
                </div>
              </div>
            </footer>
          </div>
        </AuthProvider>
      </body>
    </html>
  );
}
