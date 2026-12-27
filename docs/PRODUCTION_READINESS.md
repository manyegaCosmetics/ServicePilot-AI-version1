# ServicePilot AI — Final Operations, Configuration & Production Readiness Guide (Phase 15 Feature Freeze)

> **Security Notice:** Never commit real API keys, webhook secrets, service account tokens, or customer PII to this file or any repository file. Configure all secrets strictly through the hosting environment's secret manager.

## 1. Product Completion Status & Feature Freeze

Phases 1–14 are **feature-frozen** inside the existing ServicePilot AI architecture:
- Brand palette preserved: `#09172D` (dark navy), `#087FE8` (electric blue), `#35B6FF` (bright blue), `Inter` typography.
- **17 Workspace & Platform Modules**: Authentication & Accounts, Organizations & Memberships, Customers & CRM, Lead Pipeline, Jobs & Scheduling, Estimates & Approvals, Invoicing & Payment Records, Gemini AI Assistant, Customer Self-Service Portal, Contractor Website Builder, Marketing Automation, Inventory & Purchasing, Subscription & SaaS Administration, Advanced Analytics & BI, Technician Mobile Field App, Production Readiness Dashboard, and Pilot Management & Guided Onboarding.
- **68 Firestore Collections**: Full 1:1 parity between `firestore.rules` and `firebase-blueprint.json`, zero open `allow ...: if true` rules, zero blanket `isSignedIn()` rules, and strict organization isolation.
- **149 `/api/*` Server Routes** (plus XML sitemaps and SPA fallback).

## 2. Two-Project Firebase Architecture (Phase 17B — Option B) & Rules Deployment

ServicePilot AI is prepared for **completely separate Firebase staging and production projects** so Auth users, ID tokens, Firestore databases, quotas, IAM, and backups never cross between environments.

| Environment | Firebase Project ID | Firestore Database ID | Status |
| --- | --- | --- | --- |
| **Production** | `careful-hold-93zd3` | `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c` | Existing production target (`firebase.json`, `.firebaserc`). Remote 68-collection rules deployment **PENDING**. |
| **Staging** | `<STAGING_FIREBASE_PROJECT_ID>` *(to be created manually)* | `<STAGING_FIRESTORE_DATABASE_ID>` *(to be created manually)* | Separate Firebase project; not yet created. |
| **Local AI Studio Dev** | Fallback to `firebase-applet-config.json` | `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c` | Used **only** when `APP_ENV` / `VITE_APP_ENV` / `VERCEL_ENV` is `development` and zero Firebase env vars are set. |

> **Unrelated Databases Hard-Blocked:** `careful-hold-93zd3` also contains two unrelated databases (`ai-studio-235e9676-f7fd-45cb-b9ab-7074c6ec6854` and `ai-studio-e43f8a8e-81eb-4725-b9ab-779dc6206e0a`). Both are explicitly blocked in `src/lib/firebaseConfig.ts`. Never read, modify, or deploy rules to them.

### Safe Environment Isolation Guarantees (`src/lib/firebaseConfig.ts`)
- **Fail-Closed Env Resolution:** When `APP_ENV`, `VITE_APP_ENV`, or `VERCEL_ENV` (`preview` → `staging`, `production` → `production`) is non-development — or when any Firebase env var is partially provided — missing values throw immediately instead of falling back to production.
- **No Production Reuse in Staging:** Staging hard-blocks `careful-hold-93zd3`, `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c`, and production `authDomain`.
- **Frontend/Backend Parity:** If `VITE_FIREBASE_PROJECT_ID` / `VITE_FIRESTORE_DATABASE_ID` are present on the server, they must exactly match `FIREBASE_PROJECT_ID` / `FIRESTORE_DATABASE_ID`.
- **Strict Auth Token Isolation:** `verifyFirebaseIdToken()` validates `aud`, `iss`, `sub`, `exp`, and `iat` strictly against the active project ID — staging tokens are rejected by production and vice versa.
- **Vercel Preview Safeguard:** `vite.config.ts` forwards only the non-secret `VERCEL_ENV` tier to `import.meta.env.VERCEL_ENV` during Vercel builds so Preview/Production client bundles always fail closed if `VITE_FIREBASE_*` vars are missing.
- **Firestore Rules Note:** `firebase.json` remains pinned strictly to the single production database (`ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c`). Do **not** use the generic `firebase deploy --only firestore:rules` command (in `firebase-tools@16.x`, that selects all databases configured in `firebase.json`).

### Explicit Database-Specific Rules Deployment Commands (DO NOT RUN Until Gate Clears)
1. Confirm the active Firebase CLI project:
   ```bash
   firebase use
   ```
2. Run the Firestore Emulator rules suite in CI or a local machine with **Node.js 24+** and **Java JDK 25+** (required by `firebase-tools@16.0.1`):
   ```bash
   bunx firebase emulators:exec --only firestore --project servicepilot-rules-test "node --test tests/firestore.rules.emulator.mjs"
   ```
3. **Production rules deploy** (explicit database target only; never wipes records):
   ```bash
   firebase deploy --only firestore:ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c:rules --project careful-hold-93zd3
   ```
4. **Staging rules deploy** (once the staging Firebase project & DB exist, use a dedicated `firebase.staging.json` referencing only the staging DB):
   ```bash
   firebase deploy --config firebase.staging.json --only firestore:<STAGING_FIRESTORE_DATABASE_ID>:rules --project <STAGING_FIREBASE_PROJECT_ID>
   ```
5. Confirm in Firebase Console that each deployed ruleset is attached only to the intended database.

### Manual Firebase Console Setup Checklist (Staging Project)
1. Create a brand-new Firebase staging project (e.g., `servicepilot-staging-<suffix>`).
2. Enable **Firebase Authentication** with Email/Password and Google sign-in providers.
3. Add **only** your staging domains (`*.vercel.app` preview domain or dedicated staging domain + `localhost`) under **Auth → Settings → Authorized domains**. Keep production Authorized Domains restricted to your production domain.
4. Create a Firestore database in staging (record its database ID — `(default)` or a named ID).
5. Register a Web App in the staging project and copy its public `VITE_FIREBASE_*` identifiers into **Vercel → Project Settings → Environment Variables → Preview**.
6. Set matching `FIREBASE_PROJECT_ID` and `FIRESTORE_DATABASE_ID` in **Vercel → Preview** (plus `APP_ENV=staging` and `VITE_APP_ENV=staging`).
7. Set production `VITE_FIREBASE_*`, `FIREBASE_PROJECT_ID=careful-hold-93zd3`, `FIRESTORE_DATABASE_ID=ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c`, `APP_ENV=production`, and `VITE_APP_ENV=production` in **Vercel → Production** only.
8. Deploy the 68-collection `firestore.rules` explicitly to staging first, verify cross-org & role tests in staging, and only then approve production rules deployment.

## 3. Complete Environment Configuration Checklist (Names Only — Zero Secret Values)

| Variable | Scope | Secret? | Default / Mode | Purpose |
| --- | --- | --- | --- | --- |
| `PORT` | Server | No | `3000` | Express listening port |
| `NODE_ENV` | Server | No | `development` / `production` | Serves built `dist/` static assets in production |
| `VERCEL` | Server | No | Auto (`1` on Vercel) | Skips standalone `app.listen()` on Vercel serverless runtime |
| `VERCEL_ENV` | Server + Build | No | Auto (`preview` / `production`) | Auto-maps `preview` → `staging` and `production` → `production` |
| `APP_ENV` | Server | No | `development` / `staging` / `production` | Explicit server environment selector (overrides `VERCEL_ENV`) |
| `FIREBASE_PROJECT_ID` | Server | No | Required in staging/prod | Active Firebase project ID for token `aud`/`iss` validation & Firestore REST |
| `FIRESTORE_DATABASE_ID` | Server | No | Required in staging/prod | Active Firestore database ID (blocks unrelated `ai-studio-*` DBs) |
| `VITE_APP_ENV` | Frontend Build | No | `development` / `staging` / `production` | Explicit client environment selector |
| `VITE_FIREBASE_API_KEY` | Frontend (Public) | No (public web key) | Required in staging/prod | Firebase Web SDK API key (distinct per project) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Frontend (Public) | No | Required in staging/prod | Firebase Auth domain (distinct per project) |
| `VITE_FIREBASE_PROJECT_ID` | Frontend (Public) | No | Required in staging/prod | Must match server `FIREBASE_PROJECT_ID` |
| `VITE_FIREBASE_STORAGE_BUCKET` | Frontend (Public) | No | Required in staging/prod | Firebase project storage bucket identifier |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Frontend (Public) | No | Required in staging/prod | Firebase Web SDK sender ID |
| `VITE_FIREBASE_APP_ID` | Frontend (Public) | No | Required in staging/prod | Firebase Web App ID |
| `VITE_FIRESTORE_DATABASE_ID` | Frontend (Public) | No | Required in staging/prod | Must match server `FIRESTORE_DATABASE_ID` |
| `VITE_FIREBASE_MEASUREMENT_ID` | Frontend (Public) | No | Optional | Optional Firebase Analytics measurement ID |
| `APP_URL` | Server | No | Required | Public base URL for shareable approval, sign-off, invite, and unsubscribe links |
| `GEMINI_API_KEY` | Server | **Yes** | Required for AI | Server-side Gemini AI Assistant, drafting, and BI Q&A (never `VITE_*`) |
| `PLATFORM_ADMIN_EMAILS` | Server | **Yes** | Optional | Comma-separated verified emails permitted into SaaS Admin (`/api/admin/*`) |
| `BILLING_PROVIDER_MODE` | Server | No | `sandbox` | Keep `sandbox` until live Stripe checkout & webhooks are verified |
| `BILLING_WEBHOOK_SECRET` | Server | **Yes** | Optional | HMAC-SHA256 signing secret for `/api/webhooks/billing/:provider` |
| `STRIPE_SECRET_KEY` | Server | **Yes** | Optional | Stripe server secret key (sandbox first; never `VITE_*`) |
| `STRIPE_WEBHOOK_SECRET` | Server | **Yes** | Optional | Stripe webhook signature verification secret |
| `FIREBASE_WEBHOOK_SERVICE_TOKEN` | Server | **Yes** | Optional | Server credential for persisting verified billing webhook events |
| `RESEND_API_KEY` | Server | **Yes** | Optional | Transactional email sending (estimates, invoices, invites) |
| `EMAIL_FROM` | Server | No | Optional | Verified sender address in Resend (SPF/DKIM required) |
| `TWILIO_ACCOUNT_SID` | Server | **Yes** | Optional | Official Twilio SMS account SID |
| `TWILIO_AUTH_TOKEN` | Server | **Yes** | Optional | Official Twilio SMS auth token |
| `TWILIO_FROM_NUMBER` | Server | No | Optional | Registered Twilio sender phone number (A2P 10DLC required) |
| `WHATSAPP_ACCESS_TOKEN` | Server | **Yes** | Optional | WhatsApp Business Cloud API access token |
| `WHATSAPP_PHONE_NUMBER_ID` | Server | No | Optional | WhatsApp Business Cloud sender phone number ID |
| `ATTACHMENT_STORAGE_PROVIDER` | Server | No | `firestore` | `firestore` (active, 600 KB cap) or `gcs` (private migration target) |
| `GCS_ATTACHMENTS_BUCKET` | Server | No | Optional | Private Cloud Storage bucket name when migrating attachments |

> **Honesty Rule:** Having an environment variable populated only reports `configured_unverified` in the Readiness dashboard. Integrations are never claimed live-verified until tested end-to-end against the real provider.
> **Note on `firebase-applet-config.json`:** Retained strictly for local AI Studio development fallback when `APP_ENV` / `VITE_APP_ENV` / `VERCEL_ENV` is `development` and zero Firebase env vars are set. Never used in staging or production.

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
- **Firestore Rules Rollback:** Re-deploy the previous ruleset version from the Firebase Console (**Firestore → Rules → History → Roll back**) or from the prior git commit via `firebase deploy --only firestore:ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c:rules --project careful-hold-93zd3`.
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
- **Firestore Emulator Unavailable Locally:** No Java JDK is installed in this container; execute `tests/firestore.rules.emulator.mjs` in CI with **Java JDK 25+** (required by `firebase-tools@16.0.1`).
- **Attachment Size Cap:** Active Firestore storage caps uploads at **600 KB** until migrated to private Cloud Storage (default-deny `storage.rules` is committed for safety).
- **Unauthenticated Capability Routes:** Public capability-token endpoints (`estimateApprovalTokens`, `jobAcknowledgements`, unauthenticated billing webhooks) fail closed cleanly when no server-side Firestore credential or Admin SDK is configured.
- **In-Memory Telemetry & Rate Limiters:** Counters reset per instance restart; back with Redis / Cloud Monitoring when scaling horizontally.
- **Master Maintenance Docs:** See `docs/PROJECT_HEALTH.md`, `docs/MASTER_ISSUE_REGISTER.md`, `docs/REPAIR_HISTORY.md`, `docs/DEPLOYMENT_READINESS.md`, `docs/RECOVERY_AND_BACKUP.md`, and `docs/FUTURE_MAINTENANCE.md`.
- **Phase 16+ Go/No-Go Decision:** **Conditional GO for Staging QA & Controlled Rules Deployment** — code and security freeze preserved, zero dependency vulnerabilities, **97 / 97** automated tests passing. Before onboarding real pilot customers: sync to GitHub, confirm green CI under Java 25, deploy the 68-collection `firestore.rules` explicitly to `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c`, verify signed-in multi-org QA, and keep Stripe in `sandbox` mode.
