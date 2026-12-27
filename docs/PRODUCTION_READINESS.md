# ServicePilot AI — Final Operations, Configuration & Production Readiness Guide (Phase 15 Feature Freeze)

> **Security Notice:** Never commit real API keys, webhook secrets, service account tokens, or customer PII to this file or any repository file. Configure all secrets strictly through the hosting environment's secret manager.

## 1. Product Completion Status & Feature Freeze

Phases 1–14 are **feature-frozen** inside the existing ServicePilot AI architecture:
- Brand palette preserved: `#09172D` (dark navy), `#087FE8` (electric blue), `#35B6FF` (bright blue), `Inter` typography.
- **17 Workspace & Platform Modules**: Authentication & Accounts, Organizations & Memberships, Customers & CRM, Lead Pipeline, Jobs & Scheduling, Estimates & Approvals, Invoicing & Payment Records, Gemini AI Assistant, Customer Self-Service Portal, Contractor Website Builder, Marketing Automation, Inventory & Purchasing, Subscription & SaaS Administration, Advanced Analytics & BI, Technician Mobile Field App, Production Readiness Dashboard, and Pilot Management & Guided Onboarding.
- **68 Firestore Collections**: Full 1:1 parity between `firestore.rules` and `firebase-blueprint.json`, zero open `allow ...: if true` rules, zero blanket `isSignedIn()` rules, and strict organization isolation.
- **149 `/api/*` Server Routes** (plus XML sitemaps and SPA fallback).

## 2. Active Firebase Identity & Database Rules Deployment

- **Active Firebase Project ID:** `careful-hold-93zd3`
- **Firestore Database ID:** `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c`
- **Default Storage Bucket:** `careful-hold-93zd3.firebasestorage.app`
- **Local Rules Status:** **68 collections** updated locally (`firestore.rules`). **Remote deployment is still PENDING.**

### Safe Deployment Steps
1. Confirm the active Firebase CLI project matches `careful-hold-93zd3`:
   ```bash
   firebase use
   ```
   If another project is active, **stop** and switch explicitly:
   ```bash
   firebase use careful-hold-93zd3
   ```
2. Run the Firestore Emulator rules suite in CI or a local machine with **Java JDK 21+**:
   ```bash
   firebase emulators:exec --only firestore "node tests/firestore.rules.emulator.mjs"
   ```
3. Deploy rules only (never wipe database records):
   ```bash
   firebase deploy --only firestore:rules --project careful-hold-93zd3
   ```
4. Confirm in Firebase Console that the deployed ruleset is attached to database `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c`.

## 3. Complete Environment Configuration Checklist (Names Only — Zero Secret Values)

| Variable | Scope | Default / Mode | Purpose |
| --- | --- | --- | --- |
| `PORT` | Server | `3000` | Express listening port |
| `NODE_ENV` | Server | `development` / `production` | Serves built `dist/` static assets in production |
| `APP_URL` | Server | Required | Public base URL for shareable approval, sign-off, invite, and unsubscribe links |
| `GEMINI_API_KEY` | Server | Required for AI | Server-side Gemini AI Assistant, drafting, and BI Q&A |
| `PLATFORM_ADMIN_EMAILS` | Server | Optional | Comma-separated verified emails permitted into SaaS Admin (`/api/admin/*`) |
| `BILLING_PROVIDER_MODE` | Server | `sandbox` | Keep `sandbox` until live Stripe checkout & webhooks are verified |
| `BILLING_WEBHOOK_SECRET` | Server | Optional | HMAC-SHA256 signing secret for `/api/webhooks/billing/:provider` |
| `STRIPE_SECRET_KEY` | Server | Optional | Stripe server secret key (sandbox first; never `VITE_*`) |
| `STRIPE_WEBHOOK_SECRET` | Server | Optional | Stripe webhook signature verification secret |
| `FIREBASE_WEBHOOK_SERVICE_TOKEN` | Server | Optional | Server credential for persisting verified billing webhook events |
| `RESEND_API_KEY` | Server | Optional | Transactional email sending (estimates, invoices, invites) |
| `EMAIL_FROM` | Server | Optional | Verified sender address in Resend (SPF/DKIM required) |
| `TWILIO_ACCOUNT_SID` | Server | Optional | Official Twilio SMS account SID |
| `TWILIO_AUTH_TOKEN` | Server | Optional | Official Twilio SMS auth token |
| `TWILIO_FROM_NUMBER` | Server | Optional | Registered Twilio sender phone number (A2P 10DLC required) |
| `WHATSAPP_ACCESS_TOKEN` | Server | Optional | WhatsApp Business Cloud API access token |
| `WHATSAPP_PHONE_NUMBER_ID` | Server | Optional | WhatsApp Business Cloud sender phone number ID |
| `ATTACHMENT_STORAGE_PROVIDER` | Server | `firestore` | `firestore` (active, 600 KB cap) or `gcs` (private migration target) |
| `GCS_ATTACHMENTS_BUCKET` | Server | Optional | Private Cloud Storage bucket name when migrating attachments |

> **Honesty Rule:** Having an environment variable populated only reports `configured_unverified` in the Readiness dashboard. Integrations are never claimed live-verified until tested end-to-end against the real provider.

## 4. Production Deployment & Hosting Procedure

1. Install dependencies from `bun.lock` (or `npm ci` if generating a lockfile in CI) and verify:
   ```bash
   npm run lint
   npm run build
   bun audit --json
   npx tsx --test tests/run-security-tests.ts
   ```
2. Configure environment secrets in the hosting provider's secret manager (Cloud Run / Node host).
3. Bind your custom domain with HTTPS/TLS termination and set `APP_URL` to the canonical HTTPS origin.
4. Start the production server (`NODE_ENV=production npm start` — verified compatible with Node v22 type stripping via `node server.ts`).
5. Confirm `GET /api/health` returns HTTP `200` with `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
6. Deploy the 68-collection `firestore.rules` (Section 2) and run a signed-in multi-organization smoke test covering Owner, Manager, Technician, and Customer roles.

## 5. Monitoring, Logging & Background Tasks Guide

- **Secret-Safe Logging (`src/lib/monitoring.ts`):** Redacts Bearer tokens, API keys, passwords, emails, and capability tokens from URLs before storing events in bounded in-memory ring buffers.
- **Metrics Exposed (Owner/Admin Only):** `GET /api/readiness/overview` returns p50/p95 API latency, 4xx/5xx counts, auth rejections, webhook failures/duplicates, database errors, and failed background task counters.
- **Multi-Instance Production:** In-memory telemetry resets per restart/instance. Forward container stdout/stderr and structured errors to Cloud Logging / Cloud Monitoring with uptime alerts on `/api/health` and 5xx spike thresholds.
- **Background Tasks:** Website lead sync, workflow message queuing, and billing webhook persistence execute on-demand/request-driven rather than hidden unbounded cron loops. Failed task events increment `backgroundTaskFailures` for visibility inside both **Readiness** and **Pilot & Setup → Support & Audit**.

## 6. Integration Setup Guide

| Integration | Status | Required Before Live Use |
| --- | --- | --- |
| Firebase Auth & Firestore | Configured (`careful-hold-93zd3`) | Deploy 68-collection `firestore.rules` and run live cross-org verification |
| Firebase Admin / Webhook Service | Not Configured by default | Set `FIREBASE_WEBHOOK_SERVICE_TOKEN` or deploy Admin SDK on owned GCP project for automated webhook writes |
| Gemini AI Assistant | Depends on `GEMINI_API_KEY` | Verify live quota and run staging prompt test |
| Stripe Billing | Sandbox Mode | Configure sandbox keys + webhook secret; test signed replay; keep `sandbox` until sign-off |
| Resend Email | Not Configured by default | Verify domain SPF/DKIM and send staging email |
| Twilio SMS | Not Configured by default | Complete A2P 10DLC campaign registration |
| WhatsApp Business Cloud API | Not Configured by default | Approve message templates in Meta Business Manager |
| Private Cloud Storage | Active fallback: Firestore (600 KB) | Enable uniform bucket-level access & public access prevention (see Section 8) |

## 7. Backup, Recovery & Rollback Procedures

- **Scheduled Backups:** Enable daily managed Firestore exports on `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c` to a versioned, private Cloud Storage bucket in the same region.
- **Point-in-Time Recovery (PITR):** Enable PITR before onboarding paying pilot customers.
- **Immutable Data Rule:** Issued invoices, `stockMovements`, `jobProgressUpdates`, `billingWebhookEvents`, and all audit log collections are immutable—never manually delete them during recovery.
- **Quarterly Restore Drill:** Restore into a separate staging database and verify counts across `organizations`, `customers`, `jobs`, `estimates`, `invoices`, `payments`, `stockMovements`, and `jobAttachments`.
- **Application Rollback:** Redeploy the previous container image/commit tag (keep last 3 immutable builds). Schema changes across Phases 1–14 are additive.
- **Firestore Rules Rollback:** Re-deploy the previous ruleset version from the Firebase Console (**Firestore → Rules → History → Roll back**) or from the prior git commit via `firebase deploy --only firestore:rules --project careful-hold-93zd3`.
- **Secret Rotation:** Rotate `GEMINI_API_KEY`, `STRIPE_WEBHOOK_SECRET`, `BILLING_WEBHOOK_SECRET`, and provider tokens immediately upon suspected exposure or offboarding.

## 8. Private Cloud Storage Migration (Zero Downtime)

1. Provision a private Cloud Storage bucket with **uniform bucket-level access** enabled and **public access prevention** enforced.
2. Grant the runtime service account least-privilege access strictly scoped to `private/orgs/{orgId}/jobs/{jobId}/attachments/{attachmentId}/{safeFilename}`.
3. Keep `src/lib/attachmentStorage.ts` enforcing safe filenames, MIME/magic-byte validation, retention clamping (30–2555 days), and short-lived signed URLs (max 300s).
4. Set `ATTACHMENT_STORAGE_PROVIDER=gcs` and `GCS_ATTACHMENTS_BUCKET=<private-bucket>` once the GCS SDK client is wired.
5. Migrate existing blobs from `jobAttachmentContents` while keeping authenticated `/api/technician/attachments/:attachmentId/content` live until backfill verification completes.

## 9. Troubleshooting Guide

- **401 Unauthorized on `/api/*`:** Verify the user is signed in with a fresh Firebase ID token and clock skew is normal.
- **403 Permission Denied from Firestore:** Confirm the user's email is verified, their `memberships/{orgId}_{uid}` status is `Active`, and the 68-collection rules are deployed to `careful-hold-93zd3`.
- **429 Too Many Requests:** `SlidingWindowRateLimiter` protects public forms, webhooks, analytics, AI queries, uploads, and sign-off routes; honor the `Retry-After` header.
- **Webhook returns `503` or `202 persisted: false`:** Set `STRIPE_WEBHOOK_SECRET` / `BILLING_WEBHOOK_SECRET` to enable HMAC verification, and set `FIREBASE_WEBHOOK_SERVICE_TOKEN` (or Admin SDK) to persist verified transitions.
- **Email / SMS / WhatsApp shows "Not Configured":** Expected until provider credentials are added server-side and verified.

## 10. Known Limitations & Phase 16 Readiness Decision

- **Remote Rules Deployment Pending:** All 68 rules pass local validation and static checks, but have **not** yet been deployed remotely from this environment.
- **Firestore Emulator Unavailable Locally:** No Java JDK is installed in this container; execute `tests/firestore.rules.emulator.mjs` in CI with Java 21+.
- **Attachment Size Cap:** Active Firestore storage caps uploads at **600 KB** until migrated to private Cloud Storage.
- **Unauthenticated Capability Routes:** Public capability-token endpoints (`estimateApprovalTokens`, `jobAcknowledgements`, unauthenticated billing webhooks) fail closed cleanly when no server-side Firestore credential or Admin SDK is configured.
- **In-Memory Telemetry & Rate Limiters:** Counters reset per instance restart; back with Redis / Cloud Monitoring when scaling horizontally.
- **Phase 16 Go/No-Go Decision:** **Conditional GO for Phase 16 Deployment & Controlled Staging QA** — code and security freeze complete, zero dependency vulnerabilities, all 87+ tests passing. Before onboarding real pilot customers: deploy the 68-collection `firestore.rules`, run the CI Firestore Emulator suite, verify signed-in multi-org QA, and keep Stripe in `sandbox` mode.
