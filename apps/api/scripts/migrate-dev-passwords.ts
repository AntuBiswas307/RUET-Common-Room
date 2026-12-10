import dotenv from 'dotenv';
import path from 'path';
import bcrypt from 'bcryptjs';
import { User } from '../src/models/User';
import { connectDatabase, disconnectDatabase } from '../src/config/database';

// Load environment variables for standalone execution
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export const DEV_DEFAULT_PASSWORD = 'Aa123@';

export interface MigrationResult {
  updatedCount: number;
  skippedCount: number;
  totalUsers: number;
}

/**
 * Development-only migration to assign temporary password 'Aa123@'
 * to existing test accounts lacking a password.
 * Strictly blocked when NODE_ENV=production.
 */
export async function runDevPasswordMigration(): Promise<MigrationResult> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Development password migration cannot be run in production mode (NODE_ENV=production).');
  }

  // Find all accounts where passwordHash is missing, null, or empty string
  const usersWithoutPassword = await User.find({
    $or: [
      { passwordHash: { $exists: false } },
      { passwordHash: null },
      { passwordHash: '' },
    ],
  }).select('+passwordHash');

  const usersWithPassword = await User.countDocuments({
    passwordHash: { $exists: true, $nin: [null, ''] },
  });

  const totalUsers = usersWithoutPassword.length + usersWithPassword;

  if (usersWithoutPassword.length === 0) {
    return {
      updatedCount: 0,
      skippedCount: usersWithPassword,
      totalUsers,
    };
  }

  const saltRounds = 12;
  const devPasswordHash = await bcrypt.hash(DEV_DEFAULT_PASSWORD, saltRounds);

  let updatedCount = 0;
  for (const user of usersWithoutPassword) {
    try {
      const updated = await User.updateOne(
        { _id: user._id, $or: [{ passwordHash: { $exists: false } }, { passwordHash: null }, { passwordHash: '' }] },
        { $set: { passwordHash: devPasswordHash } }
      );
      if (updated.modifiedCount > 0) {
        updatedCount++;
      }
    } catch {
      // Ignore if document was removed concurrently by test cleanup
    }
  }

  return {
    updatedCount,
    skippedCount: usersWithPassword,
    totalUsers,
  };
}

async function main() {
  try {
    if (process.env.NODE_ENV === 'production') {
      console.error('[Error] Development password migration cannot be run in production mode (NODE_ENV=production).');
      process.exit(1);
    }

    console.log('[Migration] Connecting to MongoDB...');
    await connectDatabase();

    console.log('[Migration] Checking accounts lacking passwords...');
    const result = await runDevPasswordMigration();

    console.log(
      `[Migration] Completed successfully: ${result.updatedCount} account(s) updated with temporary password, ${result.skippedCount} account(s) already had passwords and were not modified. (Total accounts: ${result.totalUsers})`
    );

    await disconnectDatabase();
    process.exit(0);
  } catch (error: any) {
    console.error(`[Migration Failed]: ${error.message}`);
    try {
      await disconnectDatabase();
    } catch {}
    process.exit(1);
  }
}

// Auto-run when executed directly via tsx
if (
  process.argv[1] &&
  (process.argv[1].endsWith('migrate-dev-passwords.ts') || process.argv[1].endsWith('migrate-dev-passwords.js'))
) {
  main();
}

