import { io, Socket } from 'socket.io-client';
import { getApiBase } from './api';

let socketInstance: Socket | null = null;

function resolveSocketServerUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_SOCKET_URL || '').trim().replace(/\/+$/, '');
  if (configured) {
    return configured.replace(/\/api$/, '');
  }

  const rawApiUrl = (process.env.NEXT_PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(rawApiUrl)) {
    return rawApiUrl.replace(/\/api$/, '');
  }

  return 'http://localhost:4000';
}

/**
 * Disconnects and clears the cached Socket.IO client (e.g. on logout or account deletion).
 */
export function resetChatSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}

/**
 * Returns a shared Socket.IO client instance configured with short-lived handshake token
 * retrieval from same-origin `/api/auth/socket-token` and auto-reconnect.
 */
export function getChatSocket(): Socket {
  if (typeof window === 'undefined') {
    return null as any;
  }

  if (!socketInstance) {
    const socketUrl = resolveSocketServerUrl();
    const apiBase = getApiBase();

    socketInstance = io(socketUrl, {
      withCredentials: true,
      auth: (cb) => {
        void (async () => {
          try {
            const res = await fetch(`${apiBase}/auth/socket-token`, {
              credentials: 'include',
              cache: 'no-store',
            });
            if (res.ok) {
              const json = await res.json().catch(() => null);
              if (json?.success && typeof json.data?.token === 'string') {
                cb({ token: json.data.token });
                return;
              }
            }
          } catch {
            // Fall back gracefully if offline or unauthenticated
          }
          cb({});
        })();
      },
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 15,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 20000,
    });
  }

  return socketInstance;
}
