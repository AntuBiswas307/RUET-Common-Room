import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

export interface DbConnectionStatus {
  isConnected: boolean;
  state: 'disconnected' | 'connected' | 'connecting' | 'disconnecting' | 'uninitialized';
  host?: string;
  name?: string;
  error?: string;
}

const stateMap: Record<number, DbConnectionStatus['state']> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * Connects to MongoDB Atlas using Mongoose with resilient connection pooling.
 * Never prints or leaks credentials to logs.
 */
export async function connectDatabase(uri?: string): Promise<boolean> {
  const connectionString = uri || process.env.MONGODB_URI;

  if (!connectionString) {
    console.warn('[Database] MONGODB_URI is not set. Database running in unconfigured mode.');
    return false;
  }

  try {
    // Avoid re-connecting if already connected
    if (mongoose.connection.readyState === 1) {
      return true;
    }

    mongoose.connection.on('connected', () => {
      console.log('[Database] MongoDB connection established successfully.');
    });

    mongoose.connection.on('error', (err) => {
      // Log sanitized error message without exposing connection strings
      console.error('[Database] MongoDB connection error:', err.message || 'Unknown database error');
    });

    mongoose.connection.on('disconnected', () => {
      console.warn('[Database] MongoDB disconnected.');
    });

    await mongoose.connect(connectionString, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 10000,
      maxPoolSize: 10,
    });

    return true;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown connection error';
    // Clean error message to avoid printing credentials if any were included in uri
    const sanitized = message.replace(/(mongodb(?:\+srv)?:\/\/)[^@]+@/i, '$1***:***@');
    console.error(`[Database] Failed to connect to MongoDB: ${sanitized}`);
    return false;
  }
}

/**
 * Gracefully closes the database connection.
 */
export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    console.log('[Database] MongoDB connection closed gracefully.');
  }
}

/**
 * Returns current database connection health and state without exposing credentials.
 */
export function getDatabaseStatus(): DbConnectionStatus {
  const stateCode = mongoose.connection.readyState;
  const isConnected = stateCode === 1;

  return {
    isConnected,
    state: stateMap[stateCode] || 'disconnected',
    host: isConnected ? mongoose.connection.host : undefined,
    name: isConnected ? mongoose.connection.name : undefined,
  };
}
