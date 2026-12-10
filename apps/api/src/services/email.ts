import dotenv from 'dotenv';
import { AppError } from '../middleware/errorHandler';

dotenv.config();

export interface SendOtpEmailParams {
  toEmail: string;
  code: string;
}

/**
 * Brevo Transactional Email Service.
 * In test mode (NODE_ENV === 'test'), email dispatch is mocked to prevent
 * accidental network requests or quota consumption.
 */
export async function sendOtpEmail({ toEmail, code }: SendOtpEmailParams): Promise<boolean> {
  // If running in automated test mode, record and bypass external Brevo request
  if (process.env.NODE_ENV === 'test') {
    return true;
  }

  const apiKey = process.env.BREVO_API_KEY;
  const fromEmail = process.env.EMAIL_FROM;

  if (!apiKey || !fromEmail) {
    throw new AppError(
      'Brevo transactional email is not configured. Missing BREVO_API_KEY or EMAIL_FROM in apps/api/.env.',
      503,
      'EMAIL_SERVICE_UNCONFIGURED'
    );
  }

  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #0f172a; }
          .container { max-width: 500px; margin: 0 auto; background: #ffffff; border-radius: 8px; border: 1px solid #e2e8f0; padding: 32px; box-shadow: 0 2px 4px rgba(0,0,0,0.05); }
          .header { text-align: center; margin-bottom: 24px; }
          .title { font-size: 20px; font-weight: 700; color: #0284c7; margin: 8px 0 0; }
          .subtitle { font-size: 14px; color: #64748b; margin-top: 4px; }
          .otp-box { background: #f0fdf4; border: 2px dashed #16a34a; border-radius: 8px; text-align: center; padding: 20px; margin: 24px 0; }
          .otp-code { font-size: 36px; font-weight: 800; letter-spacing: 8px; color: #166534; font-family: monospace; }
          .notice { font-size: 13px; color: #64748b; line-height: 1.5; margin-top: 16px; text-align: center; }
          .footer { font-size: 11px; color: #94a3b8; text-align: center; margin-top: 24px; border-top: 1px solid #f1f5f9; padding-top: 16px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1 class="title">RUET Common Room</h1>
            <p class="subtitle">Student Verification Challenge</p>
          </div>
          <p>Hello RUETian,</p>
          <p>Use the following 4-digit verification code to sign in to your RUET Common Room account. This code is strictly for your university roll email:</p>
          <div class="otp-box">
            <span class="otp-code">${code}</span>
          </div>
          <p class="notice">
            ⏰ This code will expire in <strong>5 minutes</strong>.<br>
            ⚠️ Never share this code with anyone. RUET Common Room admins will never ask for your code.
          </p>
          <div class="footer">
            Rajshahi University of Engineering & Technology (RUET)<br>
            If you did not request this verification code, please ignore this email.
          </div>
        </div>
      </body>
    </html>
  `;

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: 'RUET Common Room',
          email: fromEmail,
        },
        to: [
          {
            email: toEmail,
          },
        ],
        subject: `[RUET Common Room] Your Verification Code is ${code}`,
        htmlContent,
      }),
    });

    if (!response.ok) {
      const errorData = (await response.json().catch(() => ({}))) as { message?: string };
      console.error('[Brevo Error] Status:', response.status, errorData.message || 'Unknown Brevo error');
      throw new AppError(
        `Failed to send verification email: ${errorData.message || 'Brevo API error'}`,
        502,
        'EMAIL_DELIVERY_FAILED'
      );
    }

    return true;
  } catch (error: any) {
    if (error instanceof AppError) throw error;
    console.error('[Brevo Network Error]:', error.message || error);
    throw new AppError(
      'Unable to connect to Brevo transactional email server. Please check your internet connection or API key.',
      502,
      'EMAIL_NETWORK_ERROR'
    );
  }
}
