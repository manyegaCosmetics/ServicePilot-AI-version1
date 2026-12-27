# ServicePilot AI — Multi-Tenant Security Specification

## 1. Core Tenant Isolation Invariants
1. **Global Default-Deny**: `match /{document=**} { allow read, write: if false; }` is enforced at the root of `firestore.rules`.
2. **Membership Master Gate**: Every organization-scoped collection (`organizations`, `customers`, `leads`, `jobs`, `appointments`, `estimates`, `invoices`, `activities`, `subscriptions`) verifies an **Active** membership record at deterministic document path `/memberships/{orgId}_{uid}`.
3. **Immutable Ownership & Tenant Keys**: `orgId`, `createdBy`, and `createdAt` can never be mutated on update. Organization `ownerId` and `id` can never be mutated.
4. **Verified Identity Gate**: All writes to Firestore and all lead conversions on `/api/leads/:leadId/convert` require `email_verified == true`.
5. **Server-Side Token Verification (Zero IAM Required)**: `server.ts` verifies Firebase ID tokens (`RS256`, issuer, audience, expiry, issued-at) using Google's public x509 certificates and forwards the caller's own Bearer token to Cloud Firestore REST API so Firestore security rules independently authorize every server-initiated operation.
6. **Atomic Lead-to-Customer Duplicate Guard**: Converting a lead uses deterministic customer ID `cust_lead_${leadId}` with `currentDocument: { exists: false }` and mutual `getAfter`/`existsAfter` cross-checks in `firestore.rules` between `/customers/{customerId}` and `/leads/{leadId}`.

## 2. Role-Based Access Control (RBAC) Matrix

| Resource | Owner | Administrator | Manager | Technician | Non-Member |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `users/{uid}` | Own UID only | Own UID only | Own UID only | Own UID only | Denied |
| `organizations/{orgId}` | Read/Update | Read/Update | Read | Read | Denied |
| `memberships` (org) | Manage non-Owners | Manage non-Owners | Read | Read | Denied |
| `customers` | Full CRUD | Full CRUD | Create/Read/Update | Read | Denied |
| `leads` | Full CRUD + Convert | Full CRUD + Convert | Create/Read/Update + Convert (not Converted edit/delete) | Read | Denied |
| `jobs` | Full CRUD | Full CRUD | Create/Read/Update | **Assigned only** (`uid in assignedTechIds`): Read + update `status`/`internalNotes`/`completionNotes`/`actualCompletionDate`/`statusHistory` (if not Completed/Cancelled) | Denied |
| `jobCounters` | Read/Write monotonic | Read/Write monotonic | Read/Write monotonic | Denied | Denied |
| `appointments` | Full CRUD | Full CRUD | Create/Read/Update | Read + update `status`/`notes` | Denied |
| `estimates` | Full CRUD | Full CRUD | Create/Read/Update (Draft/non-Approved; delete Draft) | Read | Denied |
| `estimateCounters` | Read/Write monotonic | Read/Write monotonic | Read/Write monotonic | Denied | Denied |
| `invoices` | Full CRUD (Void issued; delete Draft only) | Full CRUD (Void issued; delete Draft only) | Create Draft / Read / Update payments (cannot alter issued totals or Void) | Read | Denied |
| `invoiceCounters` | Read/Write monotonic | Read/Write monotonic | Read/Write monotonic | Denied | Denied |
| `estimateApprovalTokens` | Create/Revoke | Create/Revoke | Create/Revoke | Denied | Single-doc `get` by SHA-256 hash only; `list: false`; one-time respond while unexpired & unrevoked |
| `activities` | Read + Create | Read + Create | Read + Create | Read + Create | Denied |
| `subscriptions` | Read/Update preview | Read/Update preview | Read | Read | Denied |

## 3. Dirty Dozen Adversarial Test Payloads
1. **Cross-Tenant Read**: Authenticated Org A Owner reads `customers/{orgB_custId}` or queries `where('orgId', '==', 'orgB')` → **DENY**.
2. **Cross-Tenant Write**: Authenticated Org A Owner creates/updates a customer or lead with `orgId: 'orgB'` → **DENY**.
3. **Unauthenticated Access**: Unauthenticated caller reads any collection or calls `/api/auth/me` / `/api/leads/:id/convert` / `/api/jobs*` / `/api/appointments*` → **DENY / 401**.
4. **Forged JWT**: Caller sends `Authorization: Bearer eyJhbGciOiJub25lIn0.e30.` to any protected API endpoint → **401**.
5. **Unverified Email Write**: Signed-in user with `email_verified: false` creates organization, customer, job, appointment, or converts lead → **DENY / 403**.
6. **Self-Role Escalation**: Technician updates their own `memberships/{orgId}_{uid}` changing `role` to `'Owner'` or `'Administrator'` → **DENY**.
7. **Owner Demotion/Deletion**: Administrator attempts to update or delete the organization Owner's membership document → **DENY**.
8. **Duplicate Lead Conversion**: Manager converts an already-`Converted` lead via `/api/leads/:leadId/convert` or directly creates a second customer with `sourceLeadId: leadId` → **409 / DENY**.
9. **Uncoupled Customer Spoof**: Manager creates `customers/cust_lead_lead1` with `sourceLeadId: 'lead1'` without atomically transitioning `leads/lead1` to `Converted` → **DENY**.
10. **Terminal State Mutation**: Manager attempts to revert a `Converted` lead back to `New`, or edit an `Approved` estimate, or edit a `Paid` invoice → **DENY**.
11. **Shadow Field Injection**: Manager writes `{ isAdmin: true }` or `{ role: 'Owner' }` onto a customer, lead, job, or organization document → **DENY** (`hasOnly` rejects unknown keys).
12. **Client Timestamp / ID Poisoning**: Caller passes a backdated `createdAt` instead of `request.time`, or document ID containing `..` / `/` / spaces → **DENY**.
13. **Technician Unassigned Job Access (Phase 3)**: Technician attempts to read or modify a job where their UID is not in `assignedTechIds`, or attempts to mutate `assignedTechIds`/`jobNumber` → **DENY / 403**.
14. **Duplicate / Non-Approved Estimate-to-Job (Phase 3)**: Caller creates a job linked to a `Draft` estimate or creates a second job for an already-linked `Approved` estimate → **DENY / 409**.
15. **Double-Booking Without Override (Phase 3)**: Manager schedules an overlapping job or appointment for the same technician without `overrideConflict: true` and an audit reason → **409**.
16. **Cross-Org Reference Injection (Phase 3)**: Manager creates/updates a job referencing a `customerId`, `leadId`, `estimateId`, or `assignedTechIds` entry from another organization → **403**.
17. **Client Monetary Tampering (Phase 4)**: Caller posts forged `subtotal`, `taxAmount`, or `total` to `/api/estimates` or `/api/invoices` → Server ignores client totals and recalculates authoritatively using `BigInt` integer-cents/basis-points math in `/src/lib/finance.ts`.
18. **Issued Invoice Mutation / Deletion (Phase 4)**: Caller attempts to modify line items, tax, number, or totals on a `Sent`/`Partially Paid`/`Paid`/`Overdue` invoice, or delete an issued invoice → **DENY / 409**. Only Admin **Void** (with mandatory reason) preserves the audit trail.
19. **Overpayment & Negative Payment Rejection (Phase 4)**: Caller submits `amount <= 0` or `amount > balanceDue` to `/api/invoices/:id/payments` → **400 / DENY**.
20. **Duplicate Non-Void Job Invoice (Phase 4)**: Caller creates a second invoice for a job with an existing non-void invoice without Owner/Admin `allowDuplicate: true` + `duplicateReason` → **409**.
21. **Public Approval Enumeration & Replay (Phase 4)**: Unauthenticated caller lists `/estimateApprovalTokens`, reads `/estimates`, submits malformed token, or responds twice to an already-responded/expired/revoked link → **DENY / 400 / 409**.

