# Customer Dashboard & Profile Management System

## 1. Customer Dashboard Structure

The customer account experience uses a shared `AccountShell` (`frontend/src/app/features/account/components/account-shell`) combining `AccountHeader` (customer identity, avatar or initials, verification badges, and real backend-calculated profile completion progress) with a responsive `AccountSidebar` (sticky desktop navigation and mobile slide-over drawer with SSR-safe scroll lock).

Active routes:
- `/account` (`AccountOverviewPage`) — Account readiness and summary cards (`Total Orders`, `Pending Orders`, `Completed Orders`, `Wishlist Items`). Until future domain modules ship, cards display an explicit `"Not Yet Active"` / upcoming-module status rather than fabricated counts.
- `/account/profile` (`AccountProfilePage`) — Avatar upload/replacement/deletion and personal details editing (`firstName`, `lastName`, `email`, `mobileNumber`, optional `dateOfBirth`, optional `gender`, read-only `createdAt`).
- `/account/security` (`AccountSecurityPage`) — Email/mobile verification statuses, password update form, active refresh sessions table (with per-session revocation), recent audit activity, and current/all-device logout controls.
- `/account/preferences` (`AccountPreferencesPage`) — Supported language selector, display-only currency preference, UI theme preference, and marketing consent toggle.
- `/account/notifications` (`AccountNotificationsPage`) — Granular notification switches (`orderUpdates`, `shipmentUpdates`, `promotionalEmails`, `promotionalSms`, `productAnnouncements`, `securityAlerts`).

Placeholder navigation entries (`My Orders`, `My Wishlist`, `Recently Viewed`, `Saved Addresses`) remain disabled and tagged with their target module number until implemented.

---

## 2. Profile & Account API Endpoints (`/api/v1/users`)

All personal account endpoints resolve the acting user strictly from the verified `req.auth.user.id` context, require `profile:read:own` or `profile:update:own` permissions, enforce `requireOwnership`, and block unauthenticated callers (`401`). State-changing routes additionally require valid CSRF double-submit cookies/headers (`verifyCsrf`) and verified emails (`requireEmailVerified`).

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/users/me` | Fetch customer profile and live `accountSummary` |
| `PATCH` | `/api/v1/users/me` | Update permitted profile fields; triggers email re-verification if email changes |
| `POST` | `/api/v1/users/me/profile-image` | Upload or replace avatar image (`multipart/form-data`, `image` field) |
| `DELETE` | `/api/v1/users/me/profile-image` | Delete stored avatar metadata & asset |
| `GET` | `/api/v1/users/me/preferences` | Fetch account preferences & centralized supported options |
| `PATCH` | `/api/v1/users/me/preferences` | Update language, display currency, theme, and marketing consent |
| `GET` | `/api/v1/users/me/notifications/preferences` | Fetch granular communication toggles |
| `PATCH` | `/api/v1/users/me/notifications/preferences` | Update notification preferences |
| `GET` | `/api/v1/users/me/security` | Fetch verification states, active sessions, and sanitized recent security activity |
| `PATCH` | `/api/v1/users/me/change-password` | Verify current password, hash new Argon2id password, revoke other sessions |
| `GET` | `/api/v1/users/me/sessions` | List active refresh sessions for the signed-in user |
| `DELETE` | `/api/v1/users/me/sessions/:sessionId` | Revoke a single owned session |
| `POST` | `/api/v1/users/me/logout-all` | Revoke all active sessions and clear auth cookies |

---

## 3. Profile Image Storage Architecture

- Binary image buffers are **never stored inside MongoDB documents**.
- Uploaded files are processed in memory (`multer.memoryStorage()`, 2 MB hard cap, single file limit) and validated in `backend/src/storage/image-upload.util.ts`:
  - Checks file extension (`.jpg`, `.jpeg`, `.png`, `.webp`) and MIME type (`image/jpeg`, `image/png`, `image/webp`).
  - Inspects binary magic bytes (JPEG `FF D8 FF`, PNG `89 50 4E 47 ...`, WEBP `RIFF....WEBP`) so spoofed executables, scripts, or SVGs are rejected.
- `StorageProvider` (`backend/src/storage/storage-provider.interface.ts`) decouples persistence from storage backends.
- `LocalStorageProvider` (`backend/src/storage/local-storage.provider.ts`) writes sanitized UUID filenames under `backend/uploads/avatars` with path-traversal confinement and `X-Content-Type-Options: nosniff` + `Content-Security-Policy: default-src 'none'` static headers. This local adapter is strictly for single-node local development; production deployments must bind `StorageProvider` to an object store (e.g., S3/GCS/R2).

---

## 4. Password Update Flow

1. `AccountSecurityPage` collects `currentPassword`, `newPassword`, and `confirmNewPassword` using shared `PasswordInput` strength and mismatch validators.
2. `PATCH /api/v1/users/me/change-password` invokes `authService.changePassword(...)`.
3. Current password is verified via Argon2id, reuse of the identical password is rejected, the new hash is saved alongside `passwordChangedAt`, a security notification email is dispatched, and all *other* `refresh_sessions` for that customer are revoked cleanly.

---

## 5. Preferences & Notification Preferences

- Supported languages (`en`, `hi`), currencies (`INR`, `USD`), themes (`system`, `light`, `dark`), and country dialing formats (`+91`, `+1`, `+44`, `+971`) live centrally in `backend/src/modules/users/constants/account-preferences.constants.ts`.
- Currency preferences control display personalization metadata only—actual catalog pricing and checkout currency remain unchanged.
- `notificationPreferences` (`orderUpdates`, `shipmentUpdates`, `promotionalEmails`, `promotionalSms`, `productAnnouncements`, `securityAlerts`) are persisted in MongoDB without emitting external notifications until downstream notification/order modules are built.

---

## 6. Security & SSR Considerations

- **IDOR & Mass Assignment**: Client-supplied user IDs are ignored on `/users/me/*`; request payloads use strict field allowlists rejecting privileged keys (`role`, `roles`, `emailVerified`, `accountStatus`, `passwordHash`).
- **Contact Takeover Prevention**: Updating `email` resets `emailVerified: false`, issues a fresh single-use verification token, and sends confirmation to the new email; updating `mobileNumber` resets `mobileVerified: false`.
- **SSR Isolation**: Protected `/account/*` routes return HTTP 302 redirects on unauthenticated SSR requests, never render private data without per-request auth cookies, and enforce `Cache-Control: no-store, private` and `Vary: Cookie`.

---

## 7. Integrating Future Modules

When Modules 09 (Wishlist / Recently Viewed), 11 (Addresses), and 13 (Orders) are implemented:
1. Update `UserService.computeAccountSummary(userId)` to query real MongoDB counts for orders and wishlist items and toggle `modulesEnabled.orders = true` / `modulesEnabled.wishlist = true`.
2. Add child routes under `/account/wishlist`, `/account/addresses`, and `/account/orders` in `app.routes.ts` / `app.routes.server.ts`, then activate the matching `ACCOUNT_NAV_ITEMS` entries in `account-sidebar.ts`.
