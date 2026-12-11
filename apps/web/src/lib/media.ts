import { getApiBase } from './api';

/**
 * Resolves the active origin for media proxy URLs so uploads and image reads stay same-origin
 * when using the `/api` proxy, while producing full URLs in the browser for schema checks.
 */
export function getMediaOrigin(): string {
  const apiBase = getApiBase();
  if (/^https?:\/\//i.test(apiBase)) {
    return apiBase.replace(/\/api$/, '');
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }

  return '';
}

/**
 * Normalizes `/api/media/file` proxy URLs (whether relative, legacy `localhost:4000`, or direct
 * backend-domain URLs) onto the active same-origin `/api` base while leaving external URLs
 * (e.g. Google avatars) and static assets untouched.
 */
export function resolveMediaUrl(url?: string | null, pathname?: string | null): string {
  const origin = getMediaOrigin();
  const trimmedUrl = (url || '').trim();
  const trimmedPath = (pathname || '').trim();

  if (!trimmedUrl && !trimmedPath) {
    return '';
  }

  if (trimmedUrl.startsWith('/api/media/file')) {
    return `${origin}${trimmedUrl}`;
  }

  if (trimmedUrl) {
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.pathname === '/api/media/file') {
        return `${origin}${parsed.pathname}${parsed.search}`;
      }
      return trimmedUrl;
    } catch {
      return trimmedUrl;
    }
  }

  return `${origin}/api/media/file?pathname=${encodeURIComponent(trimmedPath)}`;
}
