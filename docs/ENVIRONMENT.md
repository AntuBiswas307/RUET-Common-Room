# Environment Variables Guide — RUET Common Room

This document provides a comprehensive reference for all environment variables used by the RUET Common Room platform.

---

## Security Principles

1. **Backend Secrets Stay on the Backend**: All secret keys, database credentials, OAuth secrets, and private storage tokens reside exclusively in `apps/api/.env`.
2. **Never Expose to Frontend**: The frontend only receives public URLs prefixed with `NEXT_PUBLIC_`. No secrets are prefixed with `NEXT_PUBLIC_` or bundled in client builds.
3. **Protected Git Repository**: All `.env` files are ignored by git in `.gitignore`. Only `.env.example` templates are committed.

---

## Backend Variables (`apps/api/.env`)

| Variable Name | Secret? | Free Tier Available? | Dashboard / Source | Purpose | Failure Mode if Missing |
| :--- | :---: | :---: | :--- | :--- | :--- |
| `PORT` | No | Yes | Local default (`4000`) | Port on which the Express server and Socket.IO listen | Defaults to `4000` |
| `NODE_ENV` | No | Yes | Local default (`development`) | Controls environment flags, cookie security attributes, and error stack trace suppression | Defaults to `development` |
| `CLIENT_URL` | No | Yes | Local default (`http://localhost:3000`) | Allowed CORS origin and OAuth redirect destination | CORS requests blocked |
| `API_URL` | No | Yes | Local default (`http://localhost:4000`) | Base backend URL used for OAuth callbacks and internal proxies | OAuth redirect callback mismatch |
| `MONGODB_URI` | **YES** | Yes (M0 Cluster - 512MB free) | [MongoDB Atlas](https://cloud.mongodb.com/) | Connection string to database | Application starts in degraded mode; database queries and writes fail |
| `JWT_SECRET` | **YES** | Yes (Self-generated) | Cryptographic random generator | Used to sign and verify HttpOnly session cookies | Authentication session token generation fails; users cannot log in |
| `GOOGLE_CLIENT_ID` | No | Yes | [Google Cloud Console](https://console.cloud.google.com/) | Identifies the Google OAuth client | Google Sign-in initiation fails |
| `GOOGLE_CLIENT_SECRET`| **YES** | Yes | [Google Cloud Console](https://console.cloud.google.com/) | Authorizes Google OAuth server-side token exchange | Google Sign-in callback exchange fails |
| `GOOGLE_CALLBACK_URL` | No | Yes | Matches Google Console (`http://localhost:4000/api/auth/google/callback`) | Callback redirect URL for Google OAuth | Google redirects with `redirect_uri_mismatch` |
| `BREVO_API_KEY` | **YES** | Yes (300 emails/day free) | [Brevo Dashboard](https://app.brevo.com/) -> SMTP & API | Transactional API key for sending 4-digit student email OTPs | OTP emails will not send; university email sign-in fails safely |
| `EMAIL_FROM` | No | Yes | Brevo Senders & IPs | Verified sender address in Brevo (e.g. `no-reply@yourdomain.com` or verified email) | Brevo rejects outbound email |
| `BLOB_READ_WRITE_TOKEN`| **YES**| Yes (Vercel Hobby Tier) | [Vercel Dashboard](https://vercel.com/dashboard) -> Storage -> `ruet-common-room-media` | Token for uploading and managing private image assets | Image uploads fail safely; posts can still be created without images |
| `GEMINI_API_KEY` | **YES** | Yes (Free 15 RPM / 1M TPM) | [Google AI Studio](https://aistudio.google.com/) | API key for automated sentiment analysis reports | Post creation succeeds, but sentiment report status is set to `failed` with safe fallback |
| `GEMINI_MODEL` | No | Yes | Default: `gemini-1.5-flash` | Supported Google Gemini model identifier | AI requests fail if an invalid or deprecated model name is specified |

---

## Frontend Variables (`apps/web/.env`)

| Variable Name | Secret? | Purpose |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_API_URL` | No | Base URL for REST API requests from Next.js (default: `http://localhost:4000/api`) |
| `NEXT_PUBLIC_SOCKET_URL` | No | Base URL for Socket.IO realtime chat connection (default: `http://localhost:4000`) |

---

## Detailed Step-by-Step Acquisition Guide

### 1. MongoDB Atlas (`MONGODB_URI`)
1. Log in to [MongoDB Atlas](https://cloud.mongodb.com/).
2. Create or select an existing **M0 Free Cluster**.
3. Under **Security -> Database Access**, create a user (e.g., `ruet_app_user`) with read/write permissions.
4. Under **Security -> Network Access**, click **Add IP Address** and add your current IP address (or `0.0.0.0/0` for development).
5. Under **Deployments -> Database**, click **Connect** -> **Drivers** (Node.js).
6. Copy the connection string into `apps/api/.env` as `MONGODB_URI`:
   ```env
   MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.abcde.mongodb.net/ruet_common_room?retryWrites=true&w=majority
   ```

### 2. Generating `JWT_SECRET`
Run the following in Windows PowerShell to generate a secure 256-bit random base64 secret:
```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }))
```
Paste this value into `apps/api/.env` as `JWT_SECRET`.

### 3. Google OAuth (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`)
1. Go to [Google Cloud Console](https://console.cloud.google.com/).
2. Create a project: `RUET Common Room`.
3. Configure the **OAuth Consent Screen** (External, user support email, scopes: `.../auth/userinfo.email`, `.../auth/userinfo.profile`, `openid`).
4. Go to **Credentials -> Create Credentials -> OAuth Client ID**.
   - Application type: **Web application**.
   - Name: `RUET Common Room Local Dev`.
   - Authorized JavaScript origins:
     - `http://localhost:3000`
     - `http://localhost:4000`
   - Authorized redirect URIs:
     - `http://localhost:4000/api/auth/google/callback`
5. Copy the Client ID and Client Secret into `apps/api/.env`.

### 4. Brevo Transactional Email (`BREVO_API_KEY`, `EMAIL_FROM`)
1. Log in to [Brevo](https://app.brevo.com/).
2. Go to **Account -> Senders, Domains & Dedicated IPs** -> **Senders** -> Add and verify your sender email.
3. Go to **Settings -> SMTP & API** -> **API Keys** -> **Generate a new API key (v3)**.
4. Copy the API key to `BREVO_API_KEY` and your verified sender email to `EMAIL_FROM`.
> **Note**: In Brevo free tier, you get 300 free emails per day. In tests, Brevo service calls are mocked so no email quota is consumed during automated runs.

### 5. Vercel Blob (`BLOB_READ_WRITE_TOKEN`)
1. Log in to [Vercel Dashboard](https://vercel.com/dashboard).
2. Go to **Storage** -> select or create `ruet-common-room-media` with **Private** access.
3. Go to **Settings** of the Blob store -> copy the **Blob Read/Write Token**.
4. Paste it into `BLOB_READ_WRITE_TOKEN` in `apps/api/.env`.

### 6. Google Gemini AI (`GEMINI_API_KEY`, `GEMINI_MODEL`)
1. Go to [Google AI Studio](https://aistudio.google.com/).
2. Click **Get API key** and generate a key for your project.
3. Paste it into `GEMINI_API_KEY` in `apps/api/.env`.
4. Ensure `GEMINI_MODEL=gemini-1.5-flash` is set.
