import dotenv from 'dotenv';
import path from 'path';
import { GoogleGenerativeAI } from '@google/generative-ai';

// Load environment from apps/api/.env
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function verifyLive() {
  console.log('=== RUET Common Room: Real Gemini API Verification ===\n');

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('❌ GEMINI_API_KEY is missing from apps/api/.env');
    process.exit(1);
  }
  console.log('✔ GEMINI_API_KEY is present (value hidden for security).');

  const configuredModel = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  console.log(`ℹ Configured model: ${configuredModel}`);

  const genAI = new GoogleGenerativeAI(apiKey);

  console.log(`\nTesting configured model "${configuredModel}" with a live minimal request...`);
  try {
    const model = genAI.getGenerativeModel({ model: configuredModel });
    const startTime = Date.now();
    const res = await Promise.race([
      model.generateContent('Respond with {"status": "ok"} in JSON format.'),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Request timed out after 20 seconds')), 20000)),
    ]);
    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`✔ SUCCESS (${duration}s): Received response from ${configuredModel}:`);
    console.log(res.response.text().trim());
  } catch (err: any) {
    console.warn(`\n⚠ Configured model "${configuredModel}" request failed:`);
    console.warn(err.message || err);

    if (configuredModel !== 'gemini-3.5-flash') {
      console.log(`\nTesting recommended free-tier alternative "gemini-3.5-flash"...`);
      try {
        const fallback = genAI.getGenerativeModel({ model: 'gemini-3.5-flash' });
        const startTime = Date.now();
        const res = await fallback.generateContent('Respond with {"status": "ok"} in JSON format.');
        const duration = ((Date.now() - startTime) / 1000).toFixed(1);
        console.log(`✔ SUCCESS (${duration}s): "gemini-3.5-flash" responded successfully:`);
        console.log(res.response.text().trim());
        console.log(`\n💡 To switch to this responsive free-tier model, set:`);
        console.log(`   GEMINI_MODEL=gemini-3.5-flash in apps/api/.env`);
      } catch (fallbackErr: any) {
        console.error(`❌ Fallback test also failed:`, fallbackErr.message || fallbackErr);
      }
    }
  }

  console.log('\n=== Verification Finished ===');
}

verifyLive().catch((err) => {
  console.error('Fatal error during verification:', err.message || err);
  process.exit(1);
});
