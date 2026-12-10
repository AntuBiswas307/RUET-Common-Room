# Testing Documentation — RUET Common Room

This document tracks all automated test suites, type checks, lint checks, mock strategies, and manual testing procedures across the project lifecycle.

---

## Commands Summary

### Running Automated Tests
- **All backend tests (Vitest)**:
  ```powershell
  npm run test --workspace=api
  ```
- **Backend tests with watch mode**:
  ```powershell
  npm run test:watch --workspace=api
  ```
- **Backend tests with coverage**:
  ```powershell
  npm run test:coverage --workspace=api
  ```

### Running Type Checks
- **Check all workspaces**:
  ```powershell
  npm run typecheck
  ```
- **Check shared package**:
  ```powershell
  npm run typecheck --workspace=@ruet/shared
  ```
- **Check backend API**:
  ```powershell
  npm run typecheck --workspace=api
  ```
- **Check frontend web**:
  ```powershell
  npm run typecheck --workspace=web
  ```

---

## Mocking Strategy & Safety Principles

1. **No Accidental External Requests**:
   - Brevo email client is mocked during automated test runs. No real emails are dispatched during testing.
   - Google OAuth client is mocked to test authorization flows, email domain validation, and error states.
   - Google Gemini API is mocked to test structured sentiment parsing, retry logic, timeout handling, and failure states.
   - Vercel Blob client is mocked for unit/integration testing of upload limits and MIME validation.
2. **In-Memory / Test Database**:
   - API integration tests run against either an in-memory MongoDB runner or mocked Mongoose models when live credentials are not present.
3. **Deterministic Assertions**:
   - Tests do not rely on nondeterministic timestamps or live external uptime.

---

## Verification Stages Log

### Stage B: Foundation Verification
- [x] Monorepo npm workspaces configured (`packages/shared`, `apps/api`, `apps/web`)
- [x] TypeScript base configurations created (`tsconfig.base.json`, `packages/shared/tsconfig.json`, `apps/api/tsconfig.json`, `apps/web/tsconfig.json`)
- [x] Shared constants, types, and Zod validation schemas implemented (`@ruet/shared`)
- [x] `.gitignore` verified to exclude all `.env` files while tracking `.env.example`
- [x] Safe `.env.example` templates created for root, API, and web
- [x] Empty real `.env` created without leaking credentials
- [x] Documentation written: `README.md`, `docs/ENVIRONMENT.md`, `docs/TESTING.md`

### Stage C: Database & Backend Architecture
- [x] MongoDB Atlas connection lifecycle & resilient pooling (`src/config/database.ts`)
- [x] Mongoose models & indexes: `User`, `EmailOtp`, `Post`, `Comment`, `Reaction`, `Conversation`, `Message`, `ContentReport`, `ModerationAudit`
- [x] Centralized error handling (`errorHandler.ts`) & security middleware (Helmet, CORS, rate limiting, cookie parser)
- [x] Zod request validation middleware (`validateRequest.ts`)
- [x] Session cookie and role authorization middleware (`auth.ts`)
- [x] Dynamic health endpoint (`/api/health`) reporting database state and services readiness safely
- [x] Vitest test suite covering models, validation, middleware, and health (31 tests passing)

### Stage D: Authentication & Authorization
- [x] University email regex validation tests (`^[0-9]{7}@student.ruet.ac.bd$`)
- [x] Rejecting personal emails, malformed emails, and unauthorized domains (HTTP 400 with VALIDATION_ERROR)
- [x] 4-digit OTP generation, bcrypt hashing, 60s cooldown, 5-minute expiration, and max 5 attempt limit
- [x] Single-use OTP invalidation (preventing reuse and concurrent re-verification)
- [x] Brevo transactional email dispatch with HTML template (mocked during tests to preserve quota)
- [x] Google OAuth authorization-code exchange, CSRF state verification, and strict RUET email enforcement
- [x] Signed HttpOnly authentication cookies (`ruet_session`), session validation (`/api/auth/me`), and logout (`/api/auth/logout`)
- [x] Super-admin role authorization middleware (`requireRole('superadmin')`)
- [x] Vitest test suite covering full authentication flows (45 tests passing across 6 test suites)

### Stage E: Community Features & Integrations
- [x] Student Profile Management: `GET /api/profiles/me`, `PATCH /api/profiles/me`, `GET /api/profiles/:id`
- [x] Immutable university email & role enforcement on profile updates
- [x] Persistent display name update replacing placeholder names everywhere
- [x] Profile completion guidance banner for incomplete accounts on `/feed`
- [x] Post CRUD with category feeds, cursor pagination, and minimum character validation
- [x] Private Vercel Blob image upload compression & authenticated object-level access proxy
- [x] Post reactions (Like, Insightful, Support) with atomic toggling and distinct counters
- [x] Google Gemini AI sentiment report with schema validation, transient retries, and background fallback handling
- [x] Post deletion workflow with cascading media cleanup, comments cleanup, and moderation audit
- [x] **Post Editing System (`PATCH /api/posts/:id`)**:
  - [x] Authenticated author ownership enforcement & super-admin moderation authorization
  - [x] Super-admin modification logging to `ModerationAudit`
  - [x] Modifying category, content, and image attachments
  - [x] Preserving 10-character minimum for text-only posts while permitting image-only posts
  - [x] Media ownership verification for newly attached images & safe unreferenced Blob cleanup for removed images
  - [x] Background sentiment invalidation & re-analysis only on meaningful natural language text changes
  - [x] Inline post editor in feed with instant state update, `(edited)` tag, and error resilience
- [x] **Comment Likes & Replies System**:
  - [x] Dedicated `CommentReaction` model with `{ userId: 1, commentId: 1 }` unique compound index
  - [x] Atomic comment like toggle endpoint (`POST /api/posts/:id/comments/:commentId/like`) preventing duplicate reactions and negative counts
  - [x] 1-level deep comment replies with `parentCommentId` reference on `Comment` model
  - [x] Strict validation rejecting nested replies to replies (`NESTED_REPLY_NOT_ALLOWED`) and cross-post replies (`CROSS_POST_REPLY_NOT_ALLOWED`)
  - [x] Single-pass batch query populating top-level comments and nested replies
  - [x] Cascading deletion of replies and comment likes upon parent comment or post removal
  - [x] Super-admin moderation support with `ModerationAudit` tracking
- [ ] Socket.IO 1-to-1 realtime messaging with conversation authorization
- [ ] Content reporting queue

### Stage F: Minimal Frontend
- [x] Next.js App Router pages: `/`, `/login`, `/verify-email`, `/feed`, `/category/[slug]`, `/posts/[id]`, `/create-post`, `/profile/[id]`, `/settings/profile`, `/messages`, `/admin`, `/privacy`, `/community-guidelines`
- [x] Responsive navigation shell with distinct footer
- [x] Real backend connectivity for auth, feeds, posts, sentiment, comments, comment likes, and replies
- [x] Inline post editor with category selector, image attachments manager, and rollback safety
- [x] Inline reply UI with toggleable expand/collapse reply threads and count badges
- [x] Optimistic comment like toggling with in-flight concurrency lock and rollback safety

### Stage G: Final Verification & Test Suite
- [x] Full automated test suite execution: **135 passed tests across 11 test files** in Vitest
- [x] Clean type checks across all workspaces (`tsc --noEmit` on `@ruet/shared`, `api`, `web`)
- [x] Production build passes (`npm run build:api`, `npm run build:web`)

