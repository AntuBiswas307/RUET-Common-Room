# RUET Common Room — Account Security, Password Policy & Account Deletion

## 1. Password Policy & Hashing

### Policy Requirements
Every student password created or modified on the platform must satisfy all of the following rules:
- **Minimum Length**: At least 6 characters.
- **Uppercase Letter**: At least one uppercase English letter (`A-Z`).
- **Lowercase Letter**: At least one lowercase English letter (`a-z`).
- **Number**: At least one numeric digit (`0-9`).
- **Symbol**: At least one symbol or special character (e.g. `@`, `#`, `$`, `%`, etc.).

*Example satisfying password*: `Aa123@`

### Cryptographic Storage & Transmission
- Passwords are **never** stored in plaintext or logged anywhere in the application.
- Password hashes are generated using **bcrypt** with **12 salt rounds** (`bcrypt.hash(password, 12)`).
- The `User` Mongoose model enforces `{ select: false }` on the `passwordHash` field so it is never inadvertently returned in API queries or serialized to clients.
- Authentication responses return `hasPassword: boolean` and `passwordSetupRequired: boolean` indicators rather than credential secrets.
- Login failures return a generic error message (`"Invalid email or password."`) with timing-safe mitigations to prevent student username enumeration.

---

## 2. Multi-Method Authentication Architecture

RUET Common Room supports three unified authentication methods for verified RUET students:
1. **Password Authentication**: Verified 7-digit student email (`1803001@student.ruet.ac.bd`) and student's chosen password.
2. **Google OAuth 2.0**: Direct sign-in using institutional Google accounts (`@student.ruet.ac.bd`).
3. **Email OTP**: 4-digit numeric verification code dispatched to the student's university inbox via Brevo SMTP.

### Accounts Registered via Google or OTP
- Students signing in via Google or Email OTP do not need a password initially (`hasPassword: false`, `passwordSetupRequired: true`).
- A prompt is displayed in their feed and in `/settings/profile` allowing them to create a password at any time.
- Creating a password does **not** break or disconnect their existing Google OAuth connection; students can sign in using either Google or their password interchangeably.

### Forgot Password Flow
- Students can reset forgotten passwords using the 4-digit OTP mechanism dispatched to their university inbox at `/forgot-password`.
- The new password is validated against all policy rules and saved securely.

---

## 3. Account Deletion Policy & Data Cleanup

### Deletion Authorization & Safeguards
- Account deletion is available under `/settings/profile#danger-zone`.
- To prevent accidental deletion, students must:
  1. Read the permanent deletion warning.
  2. Type the explicit confirmation phrase: `DELETE MY ACCOUNT`.
  3. Re-authenticate:
     - Provide their current account password if a password is set.
     - Or provide an email verification code if passwordless.

### Data Cleanup Lifecycle
When an account is deleted:
1. **User Profile & Identity**: The `User` document and active session cookies are permanently removed and revoked.
2. **Authored Posts**: All posts created by the user are permanently deleted.
3. **Attached Media & Private Blob Safety**:
   - For all images attached to authored posts or user avatars, the system checks whether the blob pathname is referenced by any other post or profile.
   - If no other reference exists, the file is deleted from the private Vercel Blob store (`deleteImageFromBlob`) and the MongoDB `Media` collection.
   - If referenced elsewhere, the blob file is preserved to prevent data corruption.
4. **Authored Comments & Replies**: All comments and replies authored by the user are deleted, and parent post `commentsCount` and parent comment `repliesCount` are decremented.
5. **Reactions**: Post reactions and comment likes authored by the user are removed, and respective reaction counters on posts and comments are decremented.
6. **Chat Messages & Conversations**: To maintain message thread integrity for recipient students, 1-to-1 conversation messages remain in the conversation history with author attribution anonymized as `"Deleted Student"`.
7. **Email OTP Records**: All verification codes associated with the student's email are purged.

---

## 4. Super-Admin Protection & Safe Recovery Procedure

### Accidental Loss Prevention
The platform enforces a strict check preventing the deletion of the only designated super-admin:
- If a user with the `superadmin` role requests account deletion, the system counts total super-admins:
  ```ts
  const count = await User.countDocuments({ role: USER_ROLES.SUPERADMIN });
  if (count <= 1) {
    throw new AppError('Cannot delete the only super-admin account. Another super-admin must be designated first.', 403, 'CANNOT_DELETE_ONLY_SUPERADMIN');
  }
  ```

### Safe Super-Admin Recovery Procedure
If all super-admin access is lost or a new super-admin must be manually designated:

1. **Direct MongoDB Shell / Mongo URI**:
   Connect to the MongoDB cluster specified in `MONGODB_URI`:
   ```bash
   mongosh "<MONGODB_URI>"
   ```
2. **Promote Existing Student Account**:
   Locate the student by their 7-digit university roll email and elevate their role:
   ```javascript
   db.users.updateOne(
     { email: "1803001@student.ruet.ac.bd" },
     { $set: { role: "superadmin" } }
   );
   ```
3. **Verify Designation**:
   ```javascript
   db.users.findOne({ email: "1803001@student.ruet.ac.bd" }, { email: 1, role: 1 });
   ```
   The student can now immediately access administrative capabilities.

