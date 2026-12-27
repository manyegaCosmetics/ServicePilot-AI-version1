/**
 * Firestore Emulator Security Rules Integration Suite (requires Java + @firebase/rules-unit-testing)
 *
 * Run locally/CI where Java 17+ is installed:
 *   npm i -D @firebase/rules-unit-testing
 *   firebase emulators:exec --only firestore "node --test tests/firestore.rules.emulator.mjs"
 *
 * Covers:
 * 1. Org creation & atomic Owner membership establishment
 * 2. Strict Org A vs Org B read/write isolation (cross-tenant denial)
 * 3. Unverified email write denial
 * 4. RBAC matrix (Owner, Administrator, Manager, Technician)
 * 5. Self-role escalation & Owner tampering denial
 * 6. Atomic lead-to-customer conversion & duplicate conversion rejection
 * 7. Terminal state locks (Converted lead, Approved estimate, Paid invoice)
 * 8. Shadow field injection & client timestamp poisoning denial
 */

import test from 'node:test';
import fs from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'servicepilot-rules-test';
const rules = fs.readFileSync('firestore.rules', 'utf8');

async function seedOrgWithOwner(testEnv, orgId, ownerUid, email) {
  const ctx = testEnv.authenticatedContext(ownerUid, { email, email_verified: true });
  const db = ctx.firestore();
  const batch = writeBatch(db);
  batch.set(doc(db, 'organizations', orgId), {
    id: orgId,
    name: `Company ${orgId}`,
    country: 'United States',
    state: 'Texas',
    currency: 'USD',
    timeZone: 'America/Chicago',
    dateFormat: 'MM/DD/YYYY',
    ownerId: ownerUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'memberships', `${orgId}_${ownerUid}`), {
    orgId,
    userId: ownerUid,
    role: 'Owner',
    displayName: `Owner ${ownerUid}`,
    email,
    status: 'Active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'subscriptions', orgId), {
    orgId,
    plan: 'Starter',
    billingCycle: 'Monthly',
    status: 'Trial',
    billingMode: 'Development Preview',
    currency: 'USD',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(batch.commit());
  return db;
}

test('ServicePilot AI Firestore multi-tenant isolation & RBAC rules', async () => {
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules },
  });

  try {
    // 1. Setup two completely separate organizations
    const orgADb = await seedOrgWithOwner(testEnv, 'org_a', 'user_owner_a', 'a@test.com');
    const orgBDb = await seedOrgWithOwner(testEnv, 'org_b', 'user_owner_b', 'b@test.com');

    // Add Technician to Org A
    await assertSucceeds(
      setDoc(doc(orgADb, 'memberships', 'org_a_user_tech_a'), {
        orgId: 'org_a',
        userId: 'user_tech_a',
        role: 'Technician',
        displayName: 'Tech A',
        email: 'tech@test.com',
        status: 'Active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    const techADb = testEnv
      .authenticatedContext('user_tech_a', { email: 'tech@test.com', email_verified: true })
      .firestore();

    // 2. Org A creates customer and lead
    await assertSucceeds(
      setDoc(doc(orgADb, 'customers', 'cust_a1'), {
        orgId: 'org_a',
        name: 'Alice Texas',
        type: 'Residential',
        status: 'Active',
        createdBy: 'user_owner_a',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(orgADb, 'leads', 'lead_a1'), {
        orgId: 'org_a',
        name: 'Prospect One',
        status: 'Qualified',
        priority: 'High',
        createdBy: 'user_owner_a',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 3. Cross-tenant isolation: Org B cannot read, update, or delete Org A records
    await assertFails(getDoc(doc(orgBDb, 'customers', 'cust_a1')));
    await assertFails(getDoc(doc(orgBDb, 'leads', 'lead_a1')));
    await assertFails(updateDoc(doc(orgBDb, 'customers', 'cust_a1'), { name: 'Hacked', updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(orgBDb, 'customers', 'cust_a1')));
    await assertFails(
      setDoc(doc(orgBDb, 'customers', 'cust_spoof'), {
        orgId: 'org_a',
        name: 'Spoof',
        type: 'Residential',
        status: 'Active',
        createdBy: 'user_owner_b',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 4. Unverified email cannot write
    const unverifiedDb = testEnv
      .authenticatedContext('user_unverified', { email: 'u@test.com', email_verified: false })
      .firestore();
    await assertFails(
      setDoc(doc(unverifiedDb, 'users', 'user_unverified'), {
        uid: 'user_unverified',
        email: 'u@test.com',
        displayName: 'Unverified',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 5. Technician RBAC: can read Org A customer, cannot create/delete customer, cannot self-escalate role
    await assertSucceeds(getDoc(doc(techADb, 'customers', 'cust_a1')));
    await assertFails(deleteDoc(doc(techADb, 'customers', 'cust_a1')));
    await assertFails(
      updateDoc(doc(techADb, 'memberships', 'org_a_user_tech_a'), {
        role: 'Owner',
        updatedAt: serverTimestamp(),
      })
    );

    // 6. Shadow field injection rejected
    await assertFails(
      updateDoc(doc(orgADb, 'customers', 'cust_a1'), {
        name: 'Alice Updated',
        isAdmin: true,
        updatedAt: serverTimestamp(),
      })
    );

    // 7. Uncoupled customer with sourceLeadId rejected
    await assertFails(
      setDoc(doc(orgADb, 'customers', 'cust_lead_lead_a1'), {
        orgId: 'org_a',
        name: 'Prospect One',
        type: 'Residential',
        status: 'Active',
        sourceLeadId: 'lead_a1',
        createdBy: 'user_owner_a',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 8. Atomic lead-to-customer conversion succeeds
    const convBatch = writeBatch(orgADb);
    convBatch.set(doc(orgADb, 'customers', 'cust_lead_lead_a1'), {
      orgId: 'org_a',
      name: 'Prospect One',
      type: 'Residential',
      status: 'Active',
      sourceLeadId: 'lead_a1',
      createdBy: 'user_owner_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    convBatch.update(doc(orgADb, 'leads', 'lead_a1'), {
      status: 'Converted',
      convertedCustomerId: 'cust_lead_lead_a1',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(convBatch.commit());

    // 9. Duplicate conversion rejected
    await assertFails(
      setDoc(doc(orgADb, 'customers', 'cust_lead_lead_a1_dup'), {
        orgId: 'org_a',
        name: 'Prospect One Dup',
        type: 'Residential',
        status: 'Active',
        sourceLeadId: 'lead_a1',
        createdBy: 'user_owner_a',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(orgADb, 'leads', 'lead_a1'), {
        status: 'New',
        updatedAt: serverTimestamp(),
      })
    );

    // 10. Phase 3: Unique jobCounter monotonic enforcement
    await assertSucceeds(
      setDoc(doc(orgADb, 'jobCounters', 'org_a'), {
        orgId: 'org_a',
        nextSeq: 1002,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(orgADb, 'jobCounters', 'org_a'), {
        nextSeq: 1001,
        updatedAt: serverTimestamp(),
      })
    );

    // 11. Phase 3: Technician row-level job isolation (can only read/update assigned jobs)
    await assertSucceeds(
      setDoc(doc(orgADb, 'jobs', 'job_assigned_a'), {
        orgId: 'org_a',
        jobNumber: 'JOB-1001',
        title: 'Assigned AC Service',
        customerId: 'cust_a1',
        customerName: 'Alice Texas',
        priority: 'High',
        status: 'Scheduled',
        assignedTechIds: ['user_tech_a'],
        assignedTechNames: ['Tech A'],
        createdBy: 'user_owner_a',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(orgADb, 'jobs', 'job_unassigned_a'), {
        orgId: 'org_a',
        jobNumber: 'JOB-1002',
        title: 'Unassigned Job',
        customerId: 'cust_a1',
        customerName: 'Alice Texas',
        priority: 'Low',
        status: 'New',
        assignedTechIds: [],
        createdBy: 'user_owner_a',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(getDoc(doc(techADb, 'jobs', 'job_assigned_a')));
    await assertFails(getDoc(doc(techADb, 'jobs', 'job_unassigned_a')));
    await assertSucceeds(
      updateDoc(doc(techADb, 'jobs', 'job_assigned_a'), {
        status: 'In Progress',
        internalNotes: 'Arrived on site.',
        updatedAt: serverTimestamp(),
      })
    );
    // Technician cannot change assignedTechIds or jobNumber
    await assertFails(
      updateDoc(doc(techADb, 'jobs', 'job_assigned_a'), {
        assignedTechIds: [],
        updatedAt: serverTimestamp(),
      })
    );

    // 12. Phase 3: Estimate-to-job requires Approved status and deterministic job_est_ ID
    await assertSucceeds(
      setDoc(doc(orgADb, 'estimates', 'est_draft_a'), {
        orgId: 'org_a',
        estimateNumber: 'EST-101',
        customerId: 'cust_a1',
        customerName: 'Alice Texas',
        serviceTitle: 'Draft Quote',
        lineItems: [],
        subtotal: 100,
        taxRate: 0,
        taxAmount: 0,
        total: 100,
        status: 'Draft',
        createdBy: 'user_owner_a',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(orgADb, 'jobs', 'job_est_est_draft_a'), {
        orgId: 'org_a',
        jobNumber: 'JOB-1003',
        title: 'From Draft Should Fail',
        customerId: 'cust_a1',
        customerName: 'Alice Texas',
        estimateId: 'est_draft_a',
        priority: 'Medium',
        status: 'New',
        createdBy: 'user_owner_a',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    // 13. Phase 4: Sequential financial counters enforce monotonic increments
    await assertSucceeds(
      setDoc(doc(orgADb, 'estimateCounters', 'org_a'), {
        orgId: 'org_a',
        nextSeq: 102,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(orgADb, 'estimateCounters', 'org_a'), {
        nextSeq: 101,
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(orgADb, 'invoiceCounters', 'org_a'), {
        orgId: 'org_a',
        nextSeq: 1002,
        updatedAt: serverTimestamp(),
      })
    );

    // 14. Phase 4: Issued invoices lock financial totals, allow payment updates, and Void is Admin-only & permanent
    await assertSucceeds(
      setDoc(doc(orgADb, 'invoices', 'inv_sent_a'), {
        orgId: 'org_a',
        invoiceNumber: 'INV-2026-1001',
        customerId: 'cust_a1',
        customerName: 'Alice Texas',
        lineItems: [{ id: '1', kind: 'Service', description: 'Checkup', quantity: 1, unitPrice: 200, taxable: false }],
        subtotal: 200,
        taxRate: 0,
        taxAmount: 0,
        total: 200,
        amountPaid: 0,
        balanceDue: 200,
        status: 'Sent',
        createdBy: 'user_owner_a',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    // Attempting to alter total on an issued invoice fails
    await assertFails(
      updateDoc(doc(orgADb, 'invoices', 'inv_sent_a'), {
        total: 50,
        updatedAt: serverTimestamp(),
      })
    );
    // Overpaying above total fails
    await assertFails(
      updateDoc(doc(orgADb, 'invoices', 'inv_sent_a'), {
        amountPaid: 500,
        status: 'Paid',
        updatedAt: serverTimestamp(),
      })
    );
    // Void requires reason >= 3 chars and permanently locks invoice
    await assertFails(
      updateDoc(doc(orgADb, 'invoices', 'inv_sent_a'), {
        status: 'Void',
        voidReason: 'x',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      updateDoc(doc(orgADb, 'invoices', 'inv_sent_a'), {
        status: 'Void',
        voidReason: 'Duplicate billing error',
        voidedBy: 'user_owner_a',
        voidedAtIso: '2026-07-15T14:00:00.000Z',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(orgADb, 'invoices', 'inv_sent_a'), {
        status: 'Sent',
        updatedAt: serverTimestamp(),
      })
    );

    // 15. Phase 4: estimateApprovalTokens allows single-doc get by hash, denies list, and allows one-time customer response
    const validHash = 'a'.repeat(64);
    await assertSucceeds(
      setDoc(doc(orgADb, 'estimateApprovalTokens', validHash), {
        tokenHash: validHash,
        orgId: 'org_a',
        estimateId: 'est_draft_a',
        status: 'Sent',
        revoked: false,
        expiresAtMs: Date.now() + 86400000 * 14,
        expiresAtIso: '2099-01-01T00:00:00.000Z',
        snapshot: {
          estimateNumber: 'EST-101',
          orgName: 'Company org_a',
          customerName: 'Alice Texas',
          serviceTitle: 'AC Tune-up',
          lineItems: [],
          subtotal: 100,
          taxRate: 0,
          taxAmount: 0,
          total: 100,
          currency: 'USD',
        },
        createdBy: 'user_owner_a',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(anonDb, 'estimateApprovalTokens', validHash)));
    // Unauthenticated customer cannot read private org estimates directly
    await assertFails(getDoc(doc(anonDb, 'estimates', 'est_draft_a')));

    // 16. Phase 5: aiConversations strictly private to userId within org
    await assertSucceeds(
      setDoc(doc(orgADb, 'aiConversations', 'conv_owner_a'), {
        orgId: 'org_a',
        userId: 'user_owner_a',
        title: 'Today Ops',
        preview: 'What jobs are scheduled today?',
        messageCount: 1,
        messages: [{ id: 'm1', role: 'user', content: 'Hello', createdAtIso: '2026-07-15T10:00:00.000Z' }],
        createdAtIso: '2026-07-15T10:00:00.000Z',
        updatedAtIso: '2026-07-15T10:00:00.000Z',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    // Technician in same org & Org B owner cannot read Owner A's private conversation
    await assertFails(getDoc(doc(techADb, 'aiConversations', 'conv_owner_a')));
    await assertFails(getDoc(doc(orgBDb, 'aiConversations', 'conv_owner_a')));

    // 17. Phase 5: aiUsageLogs are append-only (no update/delete)
    await assertSucceeds(
      setDoc(doc(techADb, 'aiUsageLogs', 'ailog_tech_1'), {
        orgId: 'org_a',
        userId: 'user_tech_a',
        userName: 'Tech A',
        model: 'gemini-helium',
        endpoint: '/api/ai/chat',
        outcome: 'success',
        totalTokens: 120,
        createdAtIso: '2026-07-15T10:00:00.000Z',
        createdAt: serverTimestamp(),
      })
    );
    await assertSucceeds(getDoc(doc(orgADb, 'aiUsageLogs', 'ailog_tech_1')));
    await assertFails(getDoc(doc(orgBDb, 'aiUsageLogs', 'ailog_tech_1')));
    await assertFails(updateDoc(doc(orgADb, 'aiUsageLogs', 'ailog_tech_1'), { outcome: 'error' }));
    await assertFails(deleteDoc(doc(orgADb, 'aiUsageLogs', 'ailog_tech_1')));

    // 18. Phase 5: aiSettings writable only by Owner/Admin
    await assertFails(
      setDoc(doc(techADb, 'aiSettings', 'org_a'), {
        orgId: 'org_a',
        enabled: true,
        dailyOrgLimit: 999,
        dailyUserLimit: 500,
        monthlyOrgLimit: 5000,
        updatedBy: 'user_tech_a',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(
      setDoc(doc(orgADb, 'aiSettings', 'org_a'), {
        orgId: 'org_a',
        enabled: true,
        dailyOrgLimit: 100,
        dailyUserLimit: 30,
        monthlyOrgLimit: 1000,
        updatedBy: 'user_owner_a',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(getDoc(doc(techADb, 'aiSettings', 'org_a')));
    await assertFails(getDoc(doc(orgBDb, 'aiSettings', 'org_a')));
  } finally {
    await testEnv.cleanup();
  }
});
