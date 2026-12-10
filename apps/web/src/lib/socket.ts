import { io, Socket } from 'socket.io-client';

let socketInstance: Socket | null = null;

/**
 * Returns a shared Socket.IO client instance configured with credentials and auto-reconnect.
 */
export function getChatSocket(): Socket {
  if (typeof window === 'undefined') {
    // Return dummy socket or throw on SSR
    return null as any;
  }

  if (!socketInstance) {
    const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
    const socketUrl =
      process.env.NEXT_PUBLIC_SOCKET_URL || rawApiUrl.replace(/\/api\/?$/, '');

    socketInstance = io(socketUrl, {
      withCredentials: true,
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

