# Module 22: Advanced Security, Audit Logging & Compliance System

## 1. Security Architecture & Trust Boundaries

The backend enforces defense-in-depth centrally across Express middleware and service boundaries rather than relying on controller-level checks or frontend guards:

- **Public Routes**: Strict rate limiting (`express-rate-limit`), CORS allowlist (`envConfig.frontendUrls`, wildcard `*` rejected in production when credentials are active), JSON payload limit (`256kb`), and NoSQL/prototype-pollution filtering (`rejectNoSqlOperators`).
- **Authenticated Customer APIs**: Cookie/Bearer JWT signature, issuer, audience, DB `accountStatus === 'active'`, `RefreshSession` active revocation check, `authorizationVersion` check, `passwordChangedAt` issuance check, email-verification check (`requireEmailVerified`), CSRF double-submit verification (`verifyCsrf`), and strict ownership enforcement (`requireOwnership`).
- **Support, Operational & Admin APIs**: `requireAnyRole` / `requirePermission` backed by authoritative MongoDB user roles (`ROLE_PERMISSION_MAP`), auditing denied access via `permission_denied`.
- **Super-Admin-Only Governance**: Audit log exploration (`audit-logs:read`), chain integrity verification, role assignment (`roles:assign`), session governance revocation (`security:sessions:revoke`), and security posture inspection (`security:settings:read`).
- **Webhook Routes**: Mounted with `express.raw` prior to JSON parsing, verifying provider cryptographic signatures (Razorpay HMAC-SHA256, Resend/Svix HMAC-SHA256), deduplicating events, and raising `invalid_webhook_signature` alerts on tampered payloads.

## 2. Authentication, CSRF & Session Management

- **Tokens**: Short-lived access JWTs (`envConfig.jwtAccessExpiry`, default `15m`) paired with opaque hashed `RefreshSessionModel` records supporting atomic rotation (`rotateSessionAtomically`) and immediate family revocation (`reuse_detected`) on replay.
- **Account Lockout & Recovery**: Temporary exponential login lockouts (`15m` / `30m`), constant-time Argon2id dummy verification preventing email/account enumeration, single-use hashed password reset and email verification tokens, and reauthentication on password change / anonymization.
- **Session Controls**:
  - `GET /api/v1/users/me/sessions`
  - `DELETE /api/v1/users/me/sessions/:sessionId`
  - `POST /api/v1/users/me/sessions/revoke-others`
  - `GET /api/v1/admin/security/sessions` (`security:sessions:read`)
  - `DELETE /api/v1/admin/security/sessions/:id` (`super_admin` + `security:sessions:revoke`)

## 3. Tamper-Evident Append-Only Audit Logging

- Centralized in `AuditLogService` (`backend/src/features/security/services/audit-log.service.ts`) backed by `AuthAuditLogModel` (`auth_audit_logs`) and atomic monotonic chain head state `AuditChainStateModel` (`audit_chain_states`).
- Every chained event receives a unique `eventId`, monotonic `sequenceNumber`, `actorType`, `resourceType`/`resourceId`, correlation ID, recursively redacted `previousStateSummary`/`newStateSummary`/`metadata` (`redactSensitiveData`), `previousHash`, and HMAC-SHA256 `recordHash` over canonical JSON.
- **Append-Only Controls**: Mongoose pre-hooks reject `updateOne`, `updateMany`, `findOneAndUpdate`, `replaceOne`, `deleteOne`, `findOneAndDelete`, and non-test `deleteMany` calls.
- **Integrity Verification**: `GET /api/v1/admin/audit-logs/verify-integrity` recomputes canonical HMAC digests and verifies continuous `previousHash` / `sequenceNumber` links.
- **Honest Limitation**: Hash chaining inside MongoDB detects post-write record tampering; however, root DB administrators with direct database shell credentials can rewrite multiple records and recompute hashes unless logs are also streamed to external append-only WORM/SIEM storage in production infrastructure.

## 4. Suspicious Activity Detection & Investigation

Rule-based window thresholds in `SecurityDetectionService` (`security_events` collection):

- `repeated_failed_logins` (default threshold: `SECURITY_SUSPICIOUS_FAILED_LOGINS_THRESHOLD=5` within `SECURITY_SUSPICIOUS_WINDOW_MS=900000`)
- `refresh_token_reuse` (critical immediate alert on family replay)
- `password_reset_abuse`
- `repeated_unauthorized_access`
- `rate_limit_spike` (default threshold: `SECURITY_RATE_LIMIT_SPIKE_THRESHOLD=10`)
- `unexpected_permission_change` (on `super_admin` assignment)
- `invalid_webhook_signature` & `malicious_upload_attempt`

Alerts follow a controlled workflow (`new` → `investigating` → `resolved` / `dismissed`) with append-only investigation notes and do **not** permanently lock out or auto-ban legitimate customers without review.

## 5. API Hardening, File Upload & Privacy Controls

- **Headers**: Helmet configured with explicit CSP directives (`object-src 'none'`, `frame-ancestors 'none'`, Razorpay checkout domains), `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and HTTPS production HSTS.
- **Input & Redirect Safety**: `rejectNoSqlOperators` blocks `$` operators, `.` key paths, and `__proto__`/`constructor`/`prototype` pollution keys; `sanitizeRedirectUrl` rejects open/protocol-relative and `javascript:` redirects.
- **Upload Security**: Magic-byte signature inspection (JPG, PNG, WebP, PDF where allowed), strict MIME/extension matching, byte size limits, upload rate limiting, and authenticated signed private attachment downloads with `X-Content-Type-Options: nosniff` + `Cache-Control: private, no-store`. Malware scanning hooks remain an infrastructure integration point (ClamAV/cloud AV).
- **Customer Privacy & Compliance Readiness**:
  - `GET /api/v1/users/me/privacy/export`: exports safe JSON profile, addresses, order summaries, reviews, public ticket headers, and session metadata without passwords or token hashes.
  - `POST /api/v1/users/me/privacy/deactivate`: requires current password reauthentication, anonymizes customer PII and removes addresses, revokes all active sessions, and preserves historical order/invoice/payment/refund/audit records cleanly.
  - **Compliance Disclaimer**: These technical controls support privacy-by-design and audit readiness, but do not by themselves certify formal legal compliance with GDPR, India DPDP Act, PCI DSS, SOC 2, or ISO 27001—which require organizational, legal, infrastructure, and independent third-party audits.

## 6. Environment Configuration & Incident Playbook

Environment variables (`backend/.env.example`):
- `AUDIT_RETENTION_DAYS=90`
- `AUDIT_HASH_SECRET=` (dedicated HMAC secret in production; falls back to `JWT_REFRESH_SECRET` if unset)
- `SECURITY_SUSPICIOUS_FAILED_LOGINS_THRESHOLD=5`
- `SECURITY_SUSPICIOUS_WINDOW_MS=900000`
- `SECURITY_RATE_LIMIT_SPIKE_THRESHOLD=10`

### Incident Investigation Procedure
1. Open `/admin/security/events` and review `high`/`critical` alerts (`refresh_token_reuse`, `repeated_unauthorized_access`, `invalid_webhook_signature`).
2. Inspect correlated activity in `/admin/security/audit-logs` by `correlationId`, `actorUserId`, or IP address.
3. Run `/admin/security/audit-logs` → **Verify Chain Integrity** to confirm log continuity.
4. Revoke compromised sessions in `/admin/security/sessions` (`super_admin`) and force password reset/role audit if needed.
5. Document findings in investigation notes before resolving or dismissing false positives.
