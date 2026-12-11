const RAW_API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').trim().replace(/\/+$/, '');
const RAW_SOCKET_URL = (process.env.NEXT_PUBLIC_SOCKET_URL || '').trim().replace(/\/+$/, '');

/**
 * Resolves the active backend origin (`https://...` in production, `http://localhost:4000` locally).
 */
export function getBackendOrigin(): string {
  if (RAW_SOCKET_URL) {
    return RAW_SOCKET_URL.replace(/\/api$/, '');
  }
  return RAW_API_URL.replace(/\/api$/, '');
}

/**
 * Normalizes `/api/media/file` proxy URLs so both fresh uploads and any legacy records stored
 * with `http://localhost:4000` or relative paths resolve against the deployed backend origin.
 */
export function resolveMediaUrl(url?: string | null, pathname?: string | null): string {
  const origin = getBackendOrigin();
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
      if (
        parsed.pathname === '/api/media/file' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
      ) {
        return `${origin}${parsed.pathname}${parsed.search}`;
      }
      return trimmedUrl;
    } catch {
      return trimmedUrl;
    }
  }

  return `${origin}/api/media/file?pathname=${encodeURIComponent(trimmedPath)}`;
}
