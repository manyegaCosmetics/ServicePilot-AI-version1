# ServicePilot AI — Recovery and Backup Guide

## 1. Firestore Backup Strategy (**Requires external configuration**)
- Target ONLY the production database: `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c` in project `careful-hold-93zd3`.
- Enable **daily scheduled exports** to a private, versioned Cloud Storage bucket in the same region.
- Enable **Point-in-Time Recovery (PITR)** before onboarding paying pilot customers.
- Run a **quarterly restore drill** into a separate staging database (never restore directly over production or touch either unrelated `ai-studio-*` database).
- Verify post-restore document counts across: `users`, `organizations`, `memberships`, `customers`, `leads`, `jobs`, `estimates`, `invoices`, `stockMovements`, `jobAttachments`.

## 2. Application Rollback (**Verified procedure**)
- Redeploy the previous known-good Vercel deployment / Git commit tag.
- Keep at least the last 3 immutable deployments available.
- Schema changes across Phases 1–17B are additive, so reverting app code does not require destructive database migrations.

## 3. Firestore Rules Rollback (**Requires authorized human approval**)
- Option A (Firebase Console): **Firestore → Databases → `ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c` → Rules → History → Roll back**.
- Option B (CLI, explicit DB target only):
  ```bash
  git checkout <previous-good-commit> -- firestore.rules
  firebase deploy --only firestore:ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c:rules --project careful-hold-93zd3
  ```
- Never deploy rules to `ai-studio-235e9676-f7fd-45cb-b9ab-7074c6ec6854` or `ai-studio-e43f8a8e-81eb-4725-b9ab-779dc6206e0a`.

## 4. Secret Rotation (**Requires external configuration**)
Rotate immediately on suspected exposure or team offboarding:
- `GEMINI_API_KEY` (Google AI Studio / Cloud Console)
- `BILLING_WEBHOOK_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- `RESEND_API_KEY`, `TWILIO_AUTH_TOKEN`, `WHATSAPP_ACCESS_TOKEN`
- `FIREBASE_WEBHOOK_SERVICE_TOKEN`

Re-deploy Vercel after rotating secrets so serverless instances pick up new values.

## 5. Immutable Record Protection (**Verified successful**)
Issued invoices, `activities`, `stockMovements`, `jobProgressUpdates`, `aiUsageLogs`, `billingWebhookEvents`, and all audit log collections disallow client deletion/modification in `firestore.rules`. Never delete audit or financial history during incident recovery.

## 6. Attachment Storage Recovery
- Active attachments reside in server-only Firestore `jobAttachmentContents` (600 KB limit) and are covered by Firestore exports.
- `storage.rules` defaults to deny-all (`allow read, write: if false;`) until a private Cloud Storage bucket with uniform bucket-level access and public access prevention is provisioned.
