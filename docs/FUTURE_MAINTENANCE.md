# ServicePilot AI — Future Maintenance & Continuous Safeguards Policy

## 1. Mandatory Change Procedure (Every Future Update)
1. **Inspect** the existing implementation and every caller before editing.
2. **Identify** affected collections, API routes, environment variables, and tests.
3. **Preserve** existing working modules, branding, tenant isolation, and all 68 Firestore collection policies.
4. **Apply** the smallest complete fix — never remove failing tests or widen permissions.
5. **Run** the verification suite locally:
   - `bun install --frozen-lockfile`
   - `bun audit --json`
   - `bun run lint` (`tsc --noEmit`)
   - `bun run build` (`vite build`)
   - `bunx tsx --test tests/run-security-tests.ts`
   - `node --check tests/firestore.rules.emulator.mjs`
6. **Confirm** GitHub Actions CI passes under Node `24`, Temurin Java `25`, and Bun `1.4.5` (including all 68 Firestore Emulator tests).
7. **Update** `docs/MASTER_ISSUE_REGISTER.md` and `docs/REPAIR_HISTORY.md` with honest status labels.
8. **Obtain explicit owner approval** before any production rules deploy, Vercel production env change, billing mode switch, or destructive database operation.

## 2. Automated Safeguards Already Enforced
- **Fail-Closed Environment Isolation (`src/lib/firebaseConfig.ts`, `vite.config.ts`)**: Preview/Production builds abort if Firebase env vars are missing, partial, mismatched, forbidden, or cross-environment.
- **UI Crash Recovery (`src/components/ErrorBoundary.tsx`)**: Unexpected React render errors display a branded recovery screen instead of a blank page.
- **Resilient AI Calls (`server.ts` → `runGeminiInteraction` / `classifyGeminiError`)**: 30s timeout, 1 bounded retry on transient `429`/`503`/network errors, redacted error responses, and monitoring hooks across all 10 Gemini routes.
- **Default-Deny Security Baselines**: `firestore.rules` (68/68 parity, 0 `if true` rules, global default-deny) and `storage.rules` (`allow read, write: if false;`).
- **Frozen Lockfile & Vulnerability Gate**: CI and Vercel both enforce `bun install --frozen-lockfile` and `bun audit --json` with Bun `1.4.5`.
- **Regression Test Suite (`tests/run-security-tests.ts`)**: 97 automated tests covering static config, auth/RBAC, engines, API 401/400/404 guards, isolation, registration flow, and self-healing safeguards.

## 3. Recommended Recurring Checks
- **Weekly**: Review CI status, `bun audit --json` output, and `/api/health` uptime.
- **Monthly**: Check Vercel Preview/Production env parity, Firebase Auth Authorized Domains, and Gemini quota usage.
- **Quarterly**: Run Firestore restore drill to staging, review `PLATFORM_ADMIN_EMAILS`, and check major version advisories for `firebase-tools`, `vite`, `react`, and GitHub Actions.

## 4. Non-Negotiable Safety Boundaries
- Never allow automated repairs to weaken `firestore.rules`, `storage.rules`, auth checks, tenant isolation, or billing guards.
- Never run `firebase deploy --only firestore:rules` without pinning the explicit database ID (`ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c`).
- Never claim a remote test, CI run, or deployment succeeded without actual verification output.
