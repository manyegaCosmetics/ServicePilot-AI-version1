# ServicePilot AI — Deployment Readiness Checklist

**Target Repository:** `manyegaCosmetics/ServicePilot-AI-version1` (`main`)  
**Production Firebase Project:** `careful-hold-93zd3`  
**Production Firestore Database:** `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c`

## Gate Summary

| Gate | Status | Details |
| --- | --- | --- |
| Vercel Configuration (`vercel.json`, `api/index.ts`) | **Verified successful** | Frozen Bun install (`bun install --frozen-lockfile`), `vite build`, `outputDirectory: dist`, extensionless `/api/index` rewrites for all 149 API routes + 2 sitemaps + SPA fallback. |
| Lockfile & Dependency Integrity | **Verified successful** | `package.json` and `bun.lock` in sync under Bun `1.4.5`; `bun audit --json` reports 0 vulnerabilities; `"overrides": { "glob": "14.0.9" }` intact. |
| TypeScript & Production Build | **Verified successful** | `tsc --noEmit` (0 errors) and `vite build` pass. |
| Automated Static/Engine/API Security Tests | **Verified successful** | `bunx tsx --test tests/run-security-tests.ts`: **97 / 97 passed**. |
| GitHub Actions CI Workflow | **Fixed but not yet tested** (remote) | Upgraded to `checkout@v5`, `setup-node@v5`, `setup-java@v5`, JDK `25` (`firebase-tools@16.0.1`), Node `24`, Bun `1.4.5`. Sync required to execute remotely. |
| 68-Collection Firestore Emulator Suite | **Blocked by missing credentials or access** (local) | Java JDK is not installed locally; runs automatically in GitHub Actions under Temurin JDK `25`. |
| Production Firestore Rules Deployment | **Requires authorized human approval** | Live database rules are still default-deny until deployed. |
| Vercel Production & Preview Environment Variables | **Requires external configuration** | Configure exact scopes per `.env.example` and `docs/PRODUCTION_READINESS.md`. |
| Firebase Auth Authorized Domains | **Requires external configuration** | Ensure Vercel production domain is added under Auth → Settings → Authorized domains. |
| Staging Firebase Project (Option B) | **Requires external configuration** | Create separate staging Firebase project/DB for Preview deployments; staging hard-blocks `careful-hold-93zd3`. |
| Optional Providers (Gemini, Resend, Twilio, WhatsApp, Stripe) | **Requires external configuration** | Server-side secrets only; never use `VITE_*`. Keep `BILLING_PROVIDER_MODE=sandbox`. |

## Ordered Manual Release Procedure

1. **Sync verified files manually** to `manyegaCosmetics/ServicePilot-AI-version1` (`main`).
2. **Confirm green GitHub Actions CI** (`ServicePilot AI — Rules Emulator & Verification CI`) — verify Node `24`, Java `25`, Bun `1.4.5`, 97/97 tests, and the full 68-collection emulator suite all pass.
3. **Authenticate & deploy ONLY the production Firestore database rules** (never generic `firebase deploy --only firestore:rules`):
   ```bash
   firebase login
   firebase deploy --only firestore:ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c:rules --project careful-hold-93zd3
   ```
4. **Verify Vercel Production env vars** (`APP_ENV=production`, `VITE_APP_ENV=production`, `FIREBASE_PROJECT_ID=careful-hold-93zd3`, `FIRESTORE_DATABASE_ID=ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c`, matching `VITE_FIREBASE_*` keys, `GEMINI_API_KEY`, `APP_URL`, `BILLING_PROVIDER_MODE=sandbox`).
5. **Verify Firebase Console** → Auth → Authorized domains includes your production domain, and **Firestore → Rules** attaches the 68-collection ruleset exclusively to `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c`.
6. **Live smoke test**: Google sign-in → email verification → `users/{uid}` profile creation → workspace creation → Lead → Estimate → Approval → Job → Completion → Invoice → Payment record → cross-tenant denial check.

## Never Touch
- `ai-studio-235e9676-f7fd-45cb-b9ab-7074c6ec6854`
- `ai-studio-e43f8a8e-81eb-4725-b9ab-779dc6206e0a`
