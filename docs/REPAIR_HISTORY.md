# ServicePilot AI — Repair History

Chronological record of verified repairs made inside the existing codebase.

## 2026-12-27 — Master Project Recovery, Self-Healing & Future-Proofing Pass
- **Added `src/components/ErrorBoundary.tsx` and wrapped `<App />` in `src/main.tsx`** — **Fixed and tested**: prevents unexpected render exceptions from producing a blank screen; offers branded `Try Again` and `Reload App` recovery actions without exposing raw stack traces.
- **Added `storage.rules` (default-deny)** — **Fixed and tested (static)**: locks down Firebase Cloud Storage (`allow read, write: if false;`) without changing `firebase.json` single-DB Firestore targeting.
- **Hardened Gemini API integration in `server.ts`** — **Fixed and tested**: added `GEMINI_TIMEOUT_MS = 30_000`, `classifyGeminiError(...)`, and `runGeminiInteraction(...)` (1 controlled retry on transient `429`/`503`/network failures); routed all 10 `ai.interactions.create(...)` calls through `runGeminiInteraction(...)` and wired redacted status mapping (`429`, `502`, `503`, `504`) plus `runtimeMonitor.recordServerError` into `/api/ai/assist` and `/api/ai/estimate-draft`.
- **Extended `tests/run-security-tests.ts` (Test #97)** — **Verified successful**: asserts `ErrorBoundary`, default-deny `storage.rules`, zero bare `ai.interactions.create(` calls, and CI JDK 25 / Node 24 / Bun 1.4.5 invariants (**97 / 97 passed**).
- **Updated `docs/PRODUCTION_READINESS.md` & created 6 master operations docs** — **Verified successful**.

## 2026-12-27 — GitHub Actions CI Fix (Commit `3720244` Follow-Up)
- **`.github/workflows/firestore-rules-ci.yml`** — **Fixed but not yet tested (remote CI)**:
  - Upgraded `actions/checkout@v4` → `@v5`, `actions/setup-node@v4` → `@v5`, `actions/setup-java@v4` → `@v5`.
  - Upgraded `java-version` from `'21'` → `'25'` after confirming `node_modules/firebase-tools/lib/emulator/commandUtils.js` enforces `MIN_SUPPORTED_JAVA_MAJOR_VERSION = 25` (`controller.js:184` throws `FirebaseError` on Java < 25).
  - Added `Verify runtime versions` step (`node -v`, `java -version`, `bun --version`) and early server-exit detection (`kill -0 "$SERVER_PID"`).
- **`.github/workflows/vercel-deploy.yml`** — **Fixed and tested (YAML parse)**: upgraded `checkout`/`setup-node` to `@v5`, updated stale comment `94` → `96`.
- **`tests/firestore.rules.emulator.mjs`** — **Fixed and tested (syntax)**: updated JDK header comment to `25+`.

## 2026-12-27 — Registration & Firestore Security Polish
- **`src/context/AuthContext.tsx`** — **Fixed and tested**: added `signInInProgressRef` before `signInWithPopup`/`signInWithEmailAndPassword` to prevent `onAuthStateChanged` race with `ensureUserProfile`; switched `loadWorkspace` error formatting to `extractFriendlyError(err)`.
- **`src/services/firestoreService.ts`** — **Fixed and tested**: added UID regex and `orgName` minimum-length validation plus trimmed/bounded `safeEmail`/`safeDisplayName` in `createOrganizationWorkspace`.
- **`src/components/AuthPages.tsx`** — **Fixed and tested**: wrapped `refreshUserAndOrg()` in `try/catch/finally` with `loading` state and `extractFriendlyError(err)`; routed resend-verification errors through `mapFirebaseAuthError(e)`.
- **`tests/firestore.rules.emulator.mjs`** — **Fixed but not yet tested (emulator)**: added negative `setDoc` tests blocking retroactive Owner creation or `Active`/`Live` self-escalation on `subscriptions/{orgId}`.
- **`tests/run-security-tests.ts`** — **Verified successful**: extended Test #96 to cover all new auth/validation guards.

## Earlier Completed Work (Preserved Intact)
- **Firestore rules repair (`firestore.rules`)**: Self-only `users/{uid}` `get` without `resource.data` read (missing own doc returns `exists() === false`), explicit `allow list: if false;`, and `!exists(/organizations/...)` atomic guards on Owner `memberships` and initial Trial `subscriptions`.
- **Vercel serverless migration (`api/index.ts`, `vercel.json`)**: Exposed all 149 API routes and both XML sitemaps via extensionless `/api/index` rewrites with `bun install --frozen-lockfile` and `vite build`.
- **Phase 17B two-project Firebase isolation (`src/lib/firebaseConfig.ts`, `vite.config.ts`, `server.ts`)**: Fail-closed environment validation, strict frontend/backend parity, hard-blocking both unrelated `ai-studio-*` databases, and strict token `aud`/`iss` validation.
- **Dependency security resolution (`package.json`, `bun.lock`)**: `firebase-tools@16.0.1` + `"overrides": { "glob": "14.0.9" }`, resulting in 0 vulnerabilities from `bun audit --json`.
