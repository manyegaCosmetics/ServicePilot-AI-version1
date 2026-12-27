# ServicePilot AI — Project Health Snapshot

**Last Audited:** 2026-12-27  
**Target Repository:** `manyegaCosmetics/ServicePilot-AI-version1` (`main`) — *manual sync only*  
**Firebase Project:** `careful-hold-93zd3`  
**Production Firestore Database:** `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c`  
**Hard-Blocked Unrelated Databases:** `ai-studio-235e9676-f7fd-45cb-b9ab-7074c6ec6854`, `ai-studio-e43f8a8e-81eb-4725-b9ab-779dc6206e0a`

## Overall Health Summary

| Area | Status | Notes |
| --- | --- | --- |
| React + TypeScript Frontend | **Verified successful** | 67 files under `src/`, `tsc --noEmit` passes (0 errors), `vite build` passes, global `ErrorBoundary` wraps `<App />`. |
| Express Backend & API Routes | **Verified successful** | 149 `/api/*` routes + 2 XML sitemaps + SPA fallback; zero duplicate routes; all protected routes require auth; `GET /api/health` verified under Node type-stripping and `tsx`. |
| Gemini Server-Side Integration | **Fixed and tested** | Zero Gemini keys or SDK imports in frontend bundle; all 10 `ai.interactions.create` calls routed through `runGeminiInteraction` (30s timeout, 1 bounded retry on transient `429`/`503`/network failures, redacted error classification). Live provider calls **Blocked by missing credentials** if `GEMINI_API_KEY` is unset. |
| Dependency & Lockfile Health | **Verified successful** | Bun `1.4.5`, `bun install --frozen-lockfile` passes with 0 changes across 837 packages, `bun audit --json` reports `{}` (0 vulnerabilities), `"overrides": { "glob": "14.0.9" }` intact. |
| Firebase Auth & Registration Flow | **Fixed and tested** | Self-only `users/{uid}` `get` (missing own doc returns `exists() === false`), `list` denied, `signInInProgressRef` race guard, forced `getIdToken(true)` after verification, UID/orgName validation, `extractFriendlyError` in `AuthContext` and `AuthPages`. Live production fix **Requires authorized human approval** to deploy rules. |
| Firestore Rules (68 Collections) | **Fixed but not yet tested (Emulator)** | 68/68 parity with `firebase-blueprint.json`, 0 `allow ...: if true;` rules, global default-deny retained, 1 read-only `isSignedIn()` rule (`subscriptionPlans/{planId}`). Remote deployment **Requires authorized human approval**; local emulator execution **Blocked by missing credentials or access** (Java not installed locally). |
| Firebase Storage Rules | **Fixed and tested (static)** | Default-deny `storage.rules` committed (`allow read, write: if false;`). Not wired to `firebase.json` until private Cloud Storage IAM is configured (**Requires external configuration**). |
| Vercel Deployment Config | **Verified successful** | `api/index.ts`, `vercel.json` (frozen Bun install, extensionless `/api/index` rewrites), and fail-closed `vite.config.ts` build guard intact. Live Vercel env vars **Requires external configuration**. |
| GitHub Actions CI | **Fixed but not yet tested (Remote)** | Upgraded `checkout`, `setup-node`, `setup-java` to `@v5` (Node 24 runtime), JDK `21` → `25` (`firebase-tools@16.0.1` requirement), runtime version logging, and early server-exit detection. YAML parsed cleanly with `js-yaml`. Remote execution pending manual GitHub sync. |
| File Editability | **Verified successful** | 0 read-only files detected across 89 repository files. |

## Core Business Workflow Inventory

All existing modules remain preserved inside the original architecture:
- **Lead → Estimate → Approval → Job → Scheduling → Completion → Invoice → Payment**: Intact; static/unit/engine & API auth tests pass in `tests/run-security-tests.ts`.
- **Customer Portal, Website Builder, Marketing Automation, Inventory & Purchasing, Subscriptions & SaaS Admin, Analytics & BI, Technician Mobile Field App, Readiness Dashboard, Pilot Onboarding**: All intact and regression-tested at the unit/engine/auth/rule-contract level.
- **End-to-end live Firestore write/read testing against production**: **Requires authorized human approval** and deployed rules first.

## Live Verification Scope Honesty
- **Executed locally:** `bun install --frozen-lockfile`, `bun audit --json`, `tsc --noEmit`, `vite build`, `node --check tests/firestore.rules.emulator.mjs`, `js-yaml` workflow parse, `node --experimental-strip-types server.ts` health check, and `bunx tsx --test tests/run-security-tests.ts` (**97 / 97 passing**).
- **Not executed locally:** `tests/firestore.rules.emulator.mjs` (Java JDK absent), live Gemini API calls (no live key test), remote GitHub Actions CI, remote Firebase rules deployment, live Vercel build/runtime.
