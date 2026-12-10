import dotenv from 'dotenv';
import path from 'path';
import { connectDatabase, disconnectDatabase } from '../src/config/database';
import { sanitizeAnonymousNotifications } from '../src/services/sanitizeNotifications';

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  console.log('[Migration] Connecting to database...');
  await connectDatabase();
  console.log('[Migration] Sanitizing historical anonymous notifications...');
  const count = await sanitizeAnonymousNotifications();
  console.log(`[Migration] Sanitization complete. ${count} notification(s) updated.`);
  await disconnectDatabase();
}

main().catch((err) => {
  console.error('[Migration] Failed:', err);
  process.exit(1);
});

