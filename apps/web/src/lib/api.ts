const DEFAULT_API_BASE = '/api';

/**
 * Resolves the HTTP API base path for client-side requests.
 * Defaults to same-origin `/api` so Next.js rewrites forward requests to `API_PROXY_TARGET`.
 */
export function getApiBase(): string {
  const raw = (process.env.NEXT_PUBLIC_API_URL || DEFAULT_API_BASE).trim().replace(/\/+$/, '');
  return raw || DEFAULT_API_BASE;
}

export const API_BASE = getApiBase();
