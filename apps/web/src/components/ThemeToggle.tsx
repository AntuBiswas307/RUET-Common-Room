'use client';

import { useEffect, useState } from 'react';
import { Sun, Moon } from 'lucide-react';

export function ThemeToggle({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  const [mounted, setMounted] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    setMounted(true);
    const mql = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = (next: 'light' | 'dark') => {
      setTheme(next);
      document.documentElement.setAttribute('data-theme', next);
      document.documentElement.style.colorScheme = next;
    };

    const saved = localStorage.getItem('ruet_theme') as 'light' | 'dark' | null;
    if (saved === 'dark' || saved === 'light') {
      applyTheme(saved);
    } else {
      applyTheme(mql.matches ? 'dark' : 'light');
    }

    const handleSystemChange = (e: MediaQueryListEvent) => {
      const manual = localStorage.getItem('ruet_theme');
      if (manual !== 'dark' && manual !== 'light') {
        const next = e.matches ? 'dark' : 'light';
        applyTheme(next);
        window.dispatchEvent(new CustomEvent('ruet-theme-change', { detail: next }));
      }
    };

    const handleThemeChange = (e: Event) => {
      const customEvent = e as CustomEvent<'light' | 'dark'>;
      if (customEvent.detail) {
        setTheme(customEvent.detail);
      }
    };

    mql.addEventListener('change', handleSystemChange);
    window.addEventListener('ruet-theme-change', handleThemeChange as EventListener);
    return () => {
      mql.removeEventListener('change', handleSystemChange);
      window.removeEventListener('ruet-theme-change', handleThemeChange as EventListener);
    };
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
    document.documentElement.style.colorScheme = nextTheme;
    try {
      localStorage.setItem('ruet_theme', nextTheme);
    } catch {}
    window.dispatchEvent(new CustomEvent('ruet-theme-change', { detail: nextTheme }));
  };

  if (!mounted) {
    return (
      <button
        type="button"
        id="btn-theme-toggle"
        aria-label="Toggle theme"
        className={`theme-toggle-btn ${className}`}
        style={{
          background: 'var(--bg-muted)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-md)',
          padding: '0.45rem',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-secondary)',
          cursor: 'pointer',
          width: '36px',
          height: '36px',
          ...style,
        }}
      >
        <span style={{ width: '18px', height: '18px', display: 'inline-block' }} />
      </button>
    );
  }

  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      id="btn-theme-toggle"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`theme-toggle-btn ${className}`}
      style={{
        background: 'var(--bg-muted)',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--radius-md)',
        padding: '0.45rem',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-primary)',
        cursor: 'pointer',
        width: '36px',
        height: '36px',
        ...style,
      }}
    >
      {isDark ? (
        <Sun size={18} strokeWidth={2.1} style={{ color: 'var(--color-primary)' }} />
      ) : (
        <Moon size={18} strokeWidth={2.1} style={{ color: 'var(--color-primary)' }} />
      )}
    </button>
  );
}
