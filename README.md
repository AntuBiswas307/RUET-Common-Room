# RUET Common Room — Full-Stack Community Platform

RUET Common Room is a dedicated, secure student community platform built for Rajshahi University of Engineering & Technology (RUET). It provides verified student discussions, category feeds, academic resources, anonymous confessions with safeguards, 1-to-1 realtime chat, automated AI sentiment analysis, and community moderation.

---

## Architecture Overview

- **Monorepo Architecture**: Managed via npm workspaces.
  - `apps/web`: Next.js (TypeScript, App Router, responsive semantic baseline layout).
  - `apps/api`: Express.js & Socket.IO (TypeScript, Mongoose, Zod, cookie authentication).
  - `packages/shared`: Shared types, constants, and Zod validation schemas (`@ruet/shared`).
  - `docs/`: In-depth guides for Environment configuration (`docs/ENVIRONMENT.md`) and Testing (`docs/TESTING.md`).
- **Default Ports**:
  - Frontend: `http://localhost:3000`
  - Backend API: `http://localhost:4000`
  - Socket.IO: `http://localhost:4000`

---

## Prerequisites

- **Node.js**: v20+ or v22+ LTS (Recommended: Node v22.18.0+)
- **Package Manager**: `npm` (v10+)
- **Operating System**: Windows (PowerShell), macOS, or Linux
- **Accounts for Free-Tier Services** (as needed for full integration):
  - MongoDB Atlas (M0 Free Tier)
  - Google Cloud Console (OAuth 2.0 Credentials)
  - Brevo (Free Transactional Email - 300 emails/day)
  - Vercel Blob (`ruet-common-room-media` Private Store)
  - Google AI Studio (Gemini API Free Tier)

---

## Quick Start Installation

1. **Clone or Open the Repository**:
   ```powershell
   cd "e:\RUET Common Room"
   ```

2. **Install Workspace Dependencies**:
   ```powershell
   npm install
   ```

3. **Build the Shared Package**:
   ```powershell
   npm run build:shared
   ```

4. **Verify Type Checking & Tests**:
   ```powershell
   npm run typecheck
   npm run test
   ```

---

## Environment Setup Guide

The repository includes pre-configured `.env.example` templates and empty `.env` files. Secrets are never tracked by Git.

### 1. Backend Secrets (`apps/api/.env`)
Copy `apps/api/.env.example` to `apps/api/.env` if not already present:
```powershell
# Copy template (or edit the existing apps/api/.env)
Copy-Item apps/api/.env.example apps/api/.env
```

Set the following variables inside `apps/api/.env`:

| Variable | Description | Where to Get | Is Secret? |
| :--- | :--- | :--- | :---: |
| `MONGODB_URI` | MongoDB Atlas connection string | [MongoDB Atlas](https://cloud.mongodb.com/) -> Connect -> Drivers | **YES** |
| `JWT_SECRET` | 256-bit secret string for cookie signing | Run PowerShell generator (see below) | **YES** |
| `GOOGLE_CLIENT_ID` | OAuth 2.0 Client ID | [Google Cloud Console](https://console.cloud.google.com/) -> Credentials | No |
| `GOOGLE_CLIENT_SECRET` | OAuth 2.0 Client Secret | [Google Cloud Console](https://console.cloud.google.com/) -> Credentials | **YES** |
| `GOOGLE_CALLBACK_URL` | Callback redirect URL | Set to `http://localhost:4000/api/auth/google/callback` | No |
| `BREVO_API_KEY` | Transactional email API key | [Brevo](https://app.brevo.com/) -> SMTP & API -> API Keys | **YES** |
| `EMAIL_FROM` | Verified sender email | [Brevo](https://app.brevo.com/) -> Senders (e.g. `no-reply@student.ruet.ac.bd`) | No |
| `BLOB_READ_WRITE_TOKEN`| Private Blob store write token | [Vercel Dashboard](https://vercel.com/) -> Storage -> Blob Store Settings | **YES** |
| `GEMINI_API_KEY` | Google AI Studio key | [Google AI Studio](https://aistudio.google.com/) | **YES** |
| `GEMINI_MODEL` | Free-tier Gemini model | Set to `gemini-1.5-flash` | No |
| `CLIENT_URL` | Frontend URL for CORS | `http://localhost:3000` | No |
| `API_URL` | Backend URL | `http://localhost:4000` | No |
| `PORT` | Backend port | `4000` | No |
| `NODE_ENV` | Runtime environment | `development` | No |

#### Generating `JWT_SECRET` in PowerShell
```powershell
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }))
```

### 2. Frontend Public URLs (`apps/web/.env`)
```env
NEXT_PUBLIC_API_URL=http://localhost:4000/api
NEXT_PUBLIC_SOCKET_URL=http://localhost:4000
```
> **Security Notice**: Never prefix private API keys or database strings with `NEXT_PUBLIC_`.

---

## External Services Configuration (Step-by-Step)

### A. MongoDB Atlas Configuration
1. Log in to [MongoDB Atlas](https://cloud.mongodb.com/).
2. Create an **M0 Free Cluster**.
3. Under **Database Access**, create a user with Read & Write permissions.
4. Under **Network Access**, ensure your current IP address is added (or `0.0.0.0/0` during development).
5. Click **Connect** -> **Drivers** -> select Node.js -> copy the URI string into `apps/api/.env` under `MONGODB_URI`.

### B. Google OAuth 2.0 Configuration
1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Create or select a project.
3. Configure the **OAuth Consent Screen**:
   - User Type: **External**.
   - App Name: `RUET Common Room`.
   - Scopes: `.../auth/userinfo.email`, `.../auth/userinfo.profile`, `openid`.
4. Go to **Credentials -> Create Credentials -> OAuth Client ID**:
   - Application Type: **Web application**.
   - Authorized JavaScript origins:
     - `http://localhost:3000`
     - `http://localhost:4000`
   - Authorized redirect URIs:
     - `http://localhost:4000/api/auth/google/callback`
5. Copy the Client ID and Secret into `apps/api/.env`.

### C. Brevo Transactional Email Configuration
1. Sign up or log in at [Brevo](https://app.brevo.com/).
2. Navigate to **Account Settings -> Senders, Domains & Dedicated IPs**.
3. Add a sender email (e.g. your email address or custom domain) and complete the verification.
4. Navigate to **SMTP & API** -> **API Keys** -> generate a new v3 API key.
5. Place the key in `BREVO_API_KEY` and the verified email in `EMAIL_FROM`.

### D. Private Vercel Blob Configuration
1. Navigate to the [Vercel Dashboard](https://vercel.com/dashboard) -> **Storage**.
2. Select your store `ruet-common-room-media` (configured as **Private**).
3. Copy the `BLOB_READ_WRITE_TOKEN` under Store Settings.
4. Paste into `apps/api/.env`.
> Note: In private mode, media files cannot be accessed anonymously. Access is proxied securely via `/api/media/:id` with student authentication checks.

### E. Gemini AI Sentiment Analysis Configuration
1. Obtain a free API key at [Google AI Studio](https://aistudio.google.com/).
2. Set `GEMINI_API_KEY` in `apps/api/.env`.
3. Set `GEMINI_MODEL=gemini-1.5-flash`.
> Free Tier limits: 15 Requests Per Minute (RPM), 1 Million Tokens Per Minute (TPM). The backend gracefully handles quota exhaustion by setting sentiment status to `failed` without interrupting post creation.

---

## Super-Admin Promotion Procedure

There is **exactly one** designated super-admin account. It is **never** created automatically during registration.

### Manual Promotion via MongoDB Atlas
1. Register your account through the normal registration flow using your university email (e.g. `1803001@student.ruet.ac.bd`).
2. Verify the 4-digit OTP or complete Google sign-in.
3. Open your cluster in **MongoDB Atlas** -> **Browse Collections** -> select `ruet_common_room.users`.
4. Run the following update query in the Atlas Filter / Shell targeting **only** your exact email:
   ```javascript
   db.users.updateOne(
     { email: "1803001@student.ruet.ac.bd" },
     { $set: { role: "superadmin" } }
   );
   ```
5. **Verify the change**:
   ```javascript
   db.users.find({ role: "superadmin" });
   ```
   Ensure exactly **one** document is returned.
6. **To reverse or demote**:
   ```javascript
   db.users.updateOne(
     { email: "1803001@student.ruet.ac.bd" },
     { $set: { role: "student" } }
   );
   ```

---

## Running the Application

### Development Mode (Both Apps Concurrently)
```powershell
npm run dev
```
- Frontend will be available at: [http://localhost:3000](http://localhost:3000)
- Backend API will be available at: [http://localhost:4000](http://localhost:4000)
- API Health Check: [http://localhost:4000/api/health](http://localhost:4000/api/health)

### Running Separately
- **Backend Only**:
  ```powershell
  npm run dev:api
  ```
- **Frontend Only**:
  ```powershell
  npm run dev:web
  ```

---

## Running Tests & Quality Checks

```powershell
# Run backend test suite (Vitest)
npm run test

# Run TypeScript checks across all workspaces
npm run typecheck

# Run production build checks
npm run build
```

---

## Student Authentication, Registration & Password Management

RUET Common Room provides distinct, secure authentication workflows:
- **Sign Up (`/signup`)**: New student registration requiring Full Name, RUET Student Email, Department, Series, Section, 4-digit Email OTP verification, and a mandatory password.
- **Log In (`/login`)**:
  - **Option A**: Continue with Google OAuth 2.0 (verified student identity).
  - **Option B**: Password login with RUET student email, show/hide password toggle, and links to recovery.
- **Forgot Password (`/forgot-password`)**: 3-step OTP recovery flow (Request 4-digit code -> Verify code -> Set new password).
- **Password Management (`/settings/profile#security`)**: Secure in-app password creation and updating with live validation checklist.
- **Development-Only Migration (`npm run migrate:dev-passwords`)**: Assigns temporary password `Aa123@` to existing test accounts without passwords. Strictly forbidden and blocked in production.

### Password Policy
Every password created or changed must meet all 5 requirements (enforced on both client and server):
- At least 6 characters.
- At least one uppercase English letter (`A-Z`).
- At least one lowercase English letter (`a-z`).
- At least one numeric digit (`0-9`).
- At least one symbol or special character (e.g. `@`, `#`, `!`, `$`).

> **Production Deployment Warning**: Default development passwords (`Aa123@`) must **never** be deployed or carried into a production database. The development migration script checks `process.env.NODE_ENV !== 'production'` and immediately aborts if run in production.

---

## Beginner-Friendly Testing Walkthrough

Follow these simple steps in your web browser:

### 1. Run Development Account Password Migration
If you have existing test accounts in MongoDB Atlas that were created before passwords became mandatory:
```powershell
npm run migrate:dev-passwords
```
- **What it does**: Scans for accounts with missing password hashes and assigns the temporary password `Aa123@` (hashed with bcrypt 12 salt rounds).
- **Result output**: Reports the count of updated and skipped accounts without printing emails or hashes.
- **Idempotency**: Running it again modifies 0 accounts because accounts with passwords already set are never touched.

### 2. Open and Test Sign Up (`/signup`)
1. Open [http://localhost:3000/signup](http://localhost:3000/signup) in your browser.
2. Enter your Full Name (e.g., `Tanvir Ahmed`).
3. Enter your RUET student email (e.g., `2203001@student.ruet.ac.bd`).
4. Click **Send Code**. A 4-digit code is dispatched to your university email via Brevo.
5. Enter the 4-digit code from your email (or check the database during local tests).
6. Select your **Department** (e.g., `CSE`), **Series** (e.g., `22`), and **Section** (e.g., `A`).
7. Enter a password (e.g., `Student2026@`). Notice the live checklist items light up green as you satisfy each rule.
8. Re-enter the password in **Confirm Password**.
9. Click **Complete Sign Up**. You will be registered, logged in, and redirected to `/feed`.

### 3. Log In with a Password (`/login`)
1. If currently signed in, click **Sign Out** from the header.
2. Click **Log In** in the header or navigate to [http://localhost:3000/login](http://localhost:3000/login).
3. Under **Password Login**, enter your RUET email and password.
4. Click the eye icon (`👁️` / `🙈`) to toggle password visibility.
5. Click **Log In**. You will be securely authenticated and redirected to `/feed`.

### 4. Log In with Google
1. On [http://localhost:3000/login](http://localhost:3000/login), click **Continue with Google**.
2. Select your verified `@student.ruet.ac.bd` Google account:
   - **If you already have an account**: You are logged in immediately and redirected to `/feed`.
   - **If this is your first time using this Google account**: You are safely redirected to `/signup?google=1` with your email verified, where you complete your academic details and choose a mandatory password before entering the community.

### 5. Request and Use a Forgot Password OTP (`/forgot-password`)
1. On the login page, click **Forgot Password?** or visit [http://localhost:3000/forgot-password](http://localhost:3000/forgot-password).
2. **Step 1 (Request Code)**: Enter your 7-digit RUET student email and click **Send 4-Digit Reset Code**.
3. **Step 2 (Verify Code)**: Enter the 4-digit code sent to your email and click **Verify Code**.
4. **Step 3 (Set New Password)**: Enter and confirm your new password (e.g., `NewSecret2026#`) and click **Save New Password & Sign In**.
5. You are redirected to `/login`. Sign in using your new password; note that your old password is now rejected.

### 6. Change Password from Profile Settings (`/settings/profile#security`)
1. Sign in to your account.
2. Click your name or avatar in the navbar and go to **Settings** (`/settings/profile`).
3. Scroll to the **🔑 Password & Security** section.
4. Enter your **Current Password**, then enter your **New Password** and confirm it.
5. Click **Update Password**. A confirmation notification appears.
6. Verify your updated password by logging out and signing in again.

### 7. Verify Data Integrity & Persistence
1. Navigate to `/feed`: Verify that all existing student posts, author names, categories, timestamps, and images remain intact.
2. Open post comments: Confirm that existing top-level comments, nested replies, and like counts are preserved.
3. Check messages (`/messages`): Verify that existing student conversations and chat histories remain intact.
4. Check profile: Notice your profile avatar, department, series, and section remain intact across password changes and migrations.

---

You can test real authentication directly via curl/PowerShell or once the frontend pages are wired:

### 1. Test Requesting a 4-Digit Student OTP Email
Send a request using your actual RUET student email (or any valid 7-digit roll email):
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/auth/request-otp" `
  -ContentType "application/json" `
  -Body '{"email":"1803001@student.ruet.ac.bd"}'
```
- **Expected Result**: Returns `{"success":true,"message":"A 4-digit verification code has been dispatched..."}` and Brevo sends the code to that inbox.

### 2. Test Invalid Email Rejection
```powershell
Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/auth/request-otp" `
  -ContentType "application/json" `
  -Body '{"email":"student@gmail.com"}'
```
- **Expected Result**: Fails with HTTP 400: `VALIDATION_ERROR` ("Must be a valid 7-digit RUET student email").

### 3. Test Verifying OTP & Receiving Session Cookie
```powershell
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
Invoke-RestMethod -Method Post -Uri "http://localhost:4000/api/auth/verify-otp" `
  -ContentType "application/json" `
  -Body '{"email":"1803001@student.ruet.ac.bd","code":"<YOUR_4_DIGIT_CODE>"}' `
  -WebSession $session
```
- **Expected Result**: Returns `{"success":true,"data":{"user":{...}}}` and stores the `ruet_session` HttpOnly cookie.

### 4. Test Current User Session
```powershell
Invoke-RestMethod -Method Get -Uri "http://localhost:4000/api/auth/me" -WebSession $session
```
- **Expected Result**: Returns your authenticated profile object.

### 5. Test Google Sign-in Initiation
Open in your browser:
```text
http://localhost:4000/api/auth/google
```
- **Expected Result**: Securely redirects to Google's consent screen. If you sign in with your RUET student email, Google redirects back to `/api/auth/google/callback`, validates your student roll format, logs you in, and redirects to `http://localhost:3000/feed`. If you attempt to sign in with a personal `@gmail.com` address, it rejects access and redirects to `/login?error=Access%20denied...`.

---

## Post Management: Editing & Deletion

### 1. Architecture & Security
- **Endpoints**:
  - `PATCH /api/posts/:id`: Edit own post or super-admin moderation.
  - `DELETE /api/posts/:id`: Delete own post or super-admin deletion with cascading cleanup.
- **Authorization**:
  - Strict server-side ownership enforcement: only the post's author or a designated super-admin can edit or delete a post.
  - Super-admin edits and deletions are automatically audited and logged to `ModerationAudit`.
- **Validation & Integrity Rules**:
  - Validates post ID, category, content, image metadata, and ownership of newly attached media.
  - Preserves 10-character minimum for text-only posts (ignoring leading/trailing whitespace).
  - Image-only posts remain fully permitted when at least one valid image is attached.
  - When images are removed from a post during an edit, their Private Blob storage object is deleted only if no other post or user profile avatar references the pathname.
  - Automatically sets `isEdited: true` and updates `updatedAt`.
- **Sentiment Analysis Invalidation**:
  - If meaningful natural language text changes, the existing sentiment report is set to `pending` and re-analyzed in the background.
  - If text is unchanged (e.g. only category or images change), Gemini API is not re-invoked.
  - Posts with insufficient text or image-only posts show `not_applicable` tone status.

---

## Comment Likes & Comment Replies System

### 1. Database & Architecture Design
- **Comment Model**:
  - `parentCommentId`: `null` for top-level comments; references the parent `Comment` ObjectId for 1-level deep replies.
  - `likesCount`: Persistent non-negative count of likes on the comment or reply.
  - `repliesCount`: Count of direct replies attached to a top-level comment.
  - Compound Index: `{ postId: 1, parentCommentId: 1, createdAt: 1 }` for high-performance comment and reply hierarchy retrieval.
- **CommentReaction Model**:
  - Dedicated model storing `{ userId, commentId, createdAt }`.
  - Unique compound index: `{ userId: 1, commentId: 1 }` preventing duplicate likes at the database layer.
  - Kept strictly isolated from post reactions (`Reaction` model).
- **Count Definitions**:
  - **Post `commentsCount`**: Represents total comments and replies in the discussion thread.
  - **Parent Comment `repliesCount`**: Represents direct replies attached to that specific parent comment.
- **Cascading Deletion Policy**:
  - Deleting a parent comment cascades to all of its direct replies and all associated `CommentReaction` records. The parent post's `commentsCount` is decremented by `1 + replies.length`.
  - Deleting a single reply decrements the parent comment's `repliesCount` and the post's `commentsCount` by 1.
  - Deleting a post permanently removes all top-level comments, replies, and associated comment reactions.

### 2. Post & Comment API Endpoints
| Method | Endpoint | Description | Auth Required |
| :--- | :--- | :--- | :---: |
| `GET` | `/api/posts` | List feed posts with category filtering | Optional |
| `POST` | `/api/posts` | Create new post | Yes |
| `PATCH`| `/api/posts/:id` | Edit author's own post (or super-admin moderation) | Yes (Author or Super-Admin) |
| `DELETE`| `/api/posts/:id` | Delete post (cascades comments, media, reactions) | Yes (Author or Super-Admin) |
| `GET` | `/api/posts/:id/comments` | List top-level comments and nested replies for a post | Optional (`optionalAuth` for `hasLiked` state) |
| `POST` | `/api/posts/:id/comments` | Create top-level comment | Yes |
| `POST` | `/api/posts/:id/comments/:commentId/replies` | Create a 1-level deep reply to a comment | Yes |
| `POST` | `/api/posts/:id/comments/:commentId/like` | Toggle like/unlike on a comment or reply | Yes |
| `PATCH`| `/api/posts/:id/comments/:commentId` | Edit author's own comment or reply | Yes (Author or Super-Admin) |
| `DELETE`| `/api/posts/:id/comments/:commentId` | Delete comment or reply (cascades replies & likes) | Yes (Author or Super-Admin) |

---

## Beginner Manual Testing Instructions (Browser)

### A. Testing Post Editing
1. **Sign In**:
   - Navigate to `http://localhost:3000/login`.
   - Sign in using your RUET email and OTP (e.g. `1803001@student.ruet.ac.bd`).
2. **Edit Your Own Post**:
   - On `http://localhost:3000/feed`, find a post you authored.
   - Click the **✏️ Edit** button on the post card header.
   - The inline post editor appears, pre-filled with your post's content, category, and existing images.
3. **Change Content, Category, and Images**:
   - Change the category dropdown (e.g. from General Discussion to Academic Help).
   - Edit the text content (ensure at least 10 characters for text-only posts).
   - Click **+ Add Image** to attach an image, or click **✕** on an existing image thumbnail to remove it.
4. **Cancel Edit**:
   - Click **Cancel**. Notice the editor closes immediately and leaves your post untouched.
5. **Save Changes & Verify Immediate Update**:
   - Click **✏️ Edit** again, modify the text, and click **Save Changes**.
   - Notice the button displays "Saving Changes..." while in flight.
   - Once saved, the feed post immediately reflects your updated text, category, and images without a page reload.
   - The timestamp displays an **(edited)** indicator.
6. **Refresh Persistence**:
   - Refresh the page (`F5` or `Ctrl+R`). Confirm your edited content and `(edited)` indicator remain.
7. **Permission Safeguard**:
   - Look at posts authored by other students. Notice that neither the **✏️ Edit** nor **🗑️ Delete** button appears on their posts.

### B. Testing Comment Replies & Comment Likes
1. **Like and Unlike a Comment**:
   - Open comments on any post by clicking **💬 Comments**.
   - Click **👍 Like** on any comment. The button turns blue and changes to **👍 Liked** with the count incremented.
   - Click it again to unlike. The count decrements.
2. **Reply to a Comment**:
   - Click **💬 Reply** on any top-level comment.
   - An inline reply form appears with `Write a reply...`.
   - Type your reply and click **Post Reply**.
   - Your reply appears directly indented under the parent comment with author name and timestamp.
3. **Like and Unlike a Reply**:
   - Click **👍 Like** on the reply. The reply's like count increments independently of the parent comment.
4. **Expand & Collapse Reply Threads**:
   - Click **Hide Replies (N) ▲** to collapse the reply list; click **View Replies (N) ▼** to expand it.
5. **Edit & Delete Your Own Reply**:
   - Click **Edit** on your reply, modify the text, and save. The `(edited)` tag appears.
   - Click **Delete** on your reply and confirm. The reply disappears and the parent's reply count decreases.

---

## Beginner Step-by-Step Testing Guide

### 1. Run the Development Password Migration
If you have existing test accounts in local development that lack a password, set their temporary password to `Aa123@`:
```powershell
npm run migrate:dev-passwords
```
- **Safety Guarantee**: Only updates accounts where `passwordHash` is missing; never overwrites existing passwords; strictly blocked when `NODE_ENV=production`.
- **Development Password**: `Aa123@` (meets all password complexity criteria).

### 2. Open and Test Sign Up (`/signup` & `/signup/verify`)
1. Visit `http://localhost:3000/signup`.
2. Fill out your details:
   - **Full Name**: e.g., `Tanvir Ahmed`
   - **RUET Student Email**: Must match `^[0-9]{7}@student\.ruet\.ac\.bd$` (e.g., `2203015@student.ruet.ac.bd`).
   - **Department / Section / Series**: Plain text fields (Series must be exactly 4 digits, e.g. `2024` or `2201`).
   - **Password & Confirm Password**: Enter a password satisfying all 5 checklist requirements (e.g., `Aa123@`).
3. Click **Continue to Verification →**.
4. You are directed to `/signup/verify?email=2203015%40student.ruet.ac.bd`.
5. Check your RUET webmail or Brevo console for the 4-digit code.
6. Enter the 4-digit code and click **Verify and Activate Account**.
7. Your account is activated and you are automatically signed in to the feed.

### 3. Log In with a Password (`/login`)
1. Visit `http://localhost:3000/login`.
2. Enter your RUET student email and password.
3. Click the eye icon (`👁️` / `🙈`) to toggle password visibility.
4. Click **Log In**. You are redirected to `/feed`, and the navigation bar updates to display your name, avatar, and navigation links.

### 4. Log In with Google
1. On `http://localhost:3000/login`, click **Continue with Google**.
2. Sign in with your university Google account (`@student.ruet.ac.bd`).
3. Existing students are logged in immediately.
4. If the Google account is new, the student is securely directed to `/signup?google=1` with a signed registration token to choose academic details and set a mandatory password before joining.

### 5. Forgot Password Recovery (`/forgot-password`)
1. Visit `http://localhost:3000/forgot-password`.
2. **Step 1**: Enter your 7-digit RUET student email and click **Send Verification Code**.
3. **Step 2**: Enter the 4-digit code dispatched via Brevo.
4. **Step 3**: Enter and confirm your new password (e.g. `Aa123@`).
5. Click **Save New Password**. Log in with your new password to verify that the old password is no longer accepted.

### 6. Change Password from Profile Settings (`/settings/profile#security`)
1. Log in and navigate to `http://localhost:3000/settings/profile`.
2. Scroll to the **Security & Password** section.
3. Enter your **Current Password**, then enter your **New Password** and **Confirm Password**.
4. Click **Update Password**.

### 7. In-App Notifications & Real-Time Bells
1. When another student likes your post, comments on your post, replies to your comment, likes your comment, or sends you a direct message, a notification is generated.
2. The notification bell in the global navbar displays a red badge with the unread count.
3. Click the bell icon to open the dropdown panel.
4. Click any notification to mark it as read and navigate to the relevant discussion or chat.
5. Click **Mark all read** to clear the unread badge.
6. *(No external OS popups, push notifications, or audio alerts are used).*

### 8. Feed Pagination (12 Posts Per Page)
1. On `http://localhost:3000/feed`, the backend strictly enforces a maximum of 12 posts per page.
2. Scroll to the bottom of the feed:
   - If more posts exist, click **Load More Posts** (`#btn-load-more-posts`).
   - Once all posts are loaded, the feed displays: *"You've caught up! No more posts to show in this category."*
3. Selecting a different category resets the cursor and loads 12 posts for that category.

### 9. Guest Access to Public Images
1. Open an incognito browser window (without signing in).
2. Visit `http://localhost:3000/feed`.
3. Post images and student avatar pictures load seamlessly via `GET /api/media/file`.
4. Private chat attachments strictly return 401 UNAUTHENTICATED to guests and are restricted to conversation participants.

### 10. Super Admin Moderation
1. Users assigned `role: superadmin` in MongoDB can delete any student's post, comment, or reply directly from the UI.
2. Every administrative deletion is permanently recorded in the `ModerationAudit` collection with admin ID, target ID, and reason.
3. Unreferenced media is cleaned up from storage safely without deleting media referenced elsewhere.

---

## Troubleshooting Guide

1. **MongoDB Connection Failed (`MongooseServerSelectionError`)**:
   - Check if your IP address is whitelisted in MongoDB Atlas Network Access.
   - Verify that your database username and password in `MONGODB_URI` are URL-encoded if they contain special characters (`@`, `:`, `/`).
2. **Google OAuth Redirect URI Mismatch (`redirect_uri_mismatch`)**:
   - Ensure `http://localhost:4000/api/auth/google/callback` is added to **Authorized redirect URIs** in Google Cloud Console.
   - Ensure `GOOGLE_CALLBACK_URL` in `apps/api/.env` matches this exactly.
3. **Brevo Email OTP Not Received**:
   - Check if `EMAIL_FROM` matches a verified sender in your Brevo dashboard.
   - Check spam/junk folder.
   - Check Brevo transactional logs under **Transactional -> Statistics**.
4. **Socket.IO Realtime Chat Connection Issues**:
   - Verify `NEXT_PUBLIC_SOCKET_URL=http://localhost:4000` is set in `apps/web/.env`.
   - Ensure the backend server is running on port 4000.
5. **Gemini API Error 429 (Resource Exhausted)**:
   - The free tier has a 15 RPM limit. The backend catches quota errors gracefully and marks post sentiment as `failed` while allowing posts to publish normally.
