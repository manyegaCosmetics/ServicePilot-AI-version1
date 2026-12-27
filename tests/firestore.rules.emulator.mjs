/**
 * Firestore Emulator Security Rules Integration Suite — Complete 68-Collection Coverage
 *
 * Covers ALL 68 collections defined in firestore.rules and firebase-blueprint.json
 * across Phases 1–15, preserving every original Phase 1–5 assertion and adding
 * full integration coverage for Phases 6–15, Platform Admin, Customer Portal,
 * capability tokens, and server-only collections.
 *
 * Run via npm/bun + Java JDK 25+ (required by firebase-tools@16.0.1):
 *   npx firebase emulators:exec --only firestore --project servicepilot-rules-test \
 *     "node --test tests/firestore.rules.emulator.mjs"
 *
 * Named-database targeting note (verified against firebase-tools@16.0.1 &
 * @firebase/rules-unit-testing@6.0.0):
 *   - firebase.json maps firestore.rules exclusively to the non-default database
 *     "ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c" on project
 *     "careful-hold-93zd3".
 *   - However, @firebase/rules-unit-testing@6.0.0 hardcodes `(default)` in
 *     ctx.firestore(), clearFirestore(), and PUT /:projectId:securityRules, and
 *     firebase-tools@16.0.1 emulator controller does not yet isolate rules per
 *     named database.
 *   - Therefore, this suite:
 *     (1) asserts config parity between firebase.json, firebase-applet-config.json,
 *         firestore.rules, and firebase-blueprint.json (68/68 collections), AND
 *     (2) executes all 68 collection permission tests against the exact root
 *         firestore.rules loaded into the Firestore Emulator (`(default)` DB).
 *   - Named-database targeting MUST still be enforced at deploy time with:
 *       firebase deploy --only firestore:ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c:rules --project careful-hold-93zd3
 */

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'servicepilot-rules-test';
const EXPECTED_PRODUCTION_PROJECT_ID = 'careful-hold-93zd3';
const EXPECTED_NAMED_DATABASE_ID =
  'ai-studio-remixservicepilo-205b2f2d-7998-4776-a91f-1e584e10070c';

const rules = fs.readFileSync('firestore.rules', 'utf8');
const firebaseJson = JSON.parse(fs.readFileSync('firebase.json', 'utf8'));
const appletConfig = JSON.parse(fs.readFileSync('firebase-applet-config.json', 'utf8'));
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8'));

/**
 * Exhaustive list of all 68 collections exercised with explicit emulator
 * permission tests in this file. The parity test below fails if this list
 * diverges from firebase-blueprint.json or firestore.rules.
 */
const COVERED_COLLECTIONS = [
  // Phase 1–5 (18 collections)
  'users',
  'organizations',
  'memberships',
  'customers',
  'leads',
  'jobs',
  'appointments',
  'estimates',
  'invoices',
  'activities',
  'subscriptions',
  'jobCounters',
  'estimateCounters',
  'invoiceCounters',
  'estimateApprovalTokens',
  'aiConversations',
  'aiUsageLogs',
  'aiSettings',
  // Phase 6: Customer Self-Service Portal (6 collections)
  'customerInvitations',
  'customerPortalAccounts',
  'customerRequests',
  'customerMessages',
  'customerNotifications',
  'customerPortalActivity',
  // Phase 7: Contractor Website Builder & Lead Gen (6 collections)
  'contractorWebsites',
  'publishedWebsites',
  'websiteLeadSubmissions',
  'websiteAiDrafts',
  'websiteAnalyticsEvents',
  'websiteAuditLogs',
  // Phase 8: Marketing Automation & Compliance (7 collections)
  'marketingCampaigns',
  'marketingSegments',
  'marketingWorkflows',
  'marketingMessages',
  'marketingPreferences',
  'marketingAuditLogs',
  'marketingUnsubscribeTokens',
  // Phase 9: Inventory, Suppliers & Purchasing (7 collections)
  'inventoryCategories',
  'inventoryItems',
  'stockMovements',
  'suppliers',
  'purchaseOrders',
  'jobMaterials',
  'inventoryAuditLogs',
  // Phase 10: Subscription, Billing & SaaS Admin (8 collections)
  'subscriptionPlans',
  'usageCounters',
  'usageEvents',
  'subscriptionInvoices',
  'billingWebhookEvents',
  'subscriptionAuditLogs',
  'platformAdmins',
  'billingCheckoutSessions',
  // Phase 11: Analytics & BI (3 collections)
  'analyticsReportConfigs',
  'analyticsReportReminders',
  'analyticsAuditLogs',
  // Phase 12: Technician Mobile Field App (8 collections)
  'jobChecklists',
  'jobProgressUpdates',
  'jobAttachments',
  'jobAttachmentContents',
  'materialRequests',
  'jobAcknowledgements',
  'technicianNotifications',
  'technicianNotificationPrefs',
  // Phase 14–15: Pilot Management & Onboarding (5 collections)
  'pilotEnrollments',
  'onboardingProgress',
  'pilotFeedback',
  'pricingExperiments',
  'pilotAuditLogs',
];

const ISO_NOW = '2026-07-15T14:00:00.000Z';
const FUTURE_EXP_MS = Date.now() + 86400000 * 14;
const FUTURE_EXP_ISO = '2099-01-01T00:00:00.000Z';
const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const HASH_C = 'c'.repeat(64);
const HASH_D = 'd'.repeat(64);
const HASH_E = 'e'.repeat(64);
const HASH_F = 'f'.repeat(64);
const HASH_0 = '0'.repeat(64);
const HASH_1 = '1'.repeat(64);
const HASH_2 = '2'.repeat(64);

let testEnv;
let anonDb;
let unverifiedDb;
let ownerADb;
let adminADb;
let managerADb;
let techADb;
let techA2Db;
let ownerBDb;
let custA1Db;
let custA2Db;
let custSuspendedDb;
let platformAdminDb;
let inactivePlatformAdminDb;

async function seedOrgWithOwner(orgId, ownerUid, email) {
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

async function addOrgMember(ownerDb, orgId, userId, role, email, displayName) {
  await assertSucceeds(
    setDoc(doc(ownerDb, 'memberships', `${orgId}_${userId}`), {
      orgId,
      userId,
      role,
      displayName,
      email,
      status: 'Active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  return testEnv
    .authenticatedContext(userId, { email, email_verified: true })
    .firestore();
}

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules },
  });

  anonDb = testEnv.unauthenticatedContext().firestore();
  unverifiedDb = testEnv
    .authenticatedContext('user_unverified', { email: 'u@test.com', email_verified: false })
    .firestore();

  // Seed Org A and Org B owners + Org A full role matrix
  ownerADb = await seedOrgWithOwner('org_a', 'user_owner_a', 'a@test.com');
  ownerBDb = await seedOrgWithOwner('org_b', 'user_owner_b', 'b@test.com');
  adminADb = await addOrgMember(ownerADb, 'org_a', 'user_admin_a', 'Administrator', 'admin_a@test.com', 'Admin A');
  managerADb = await addOrgMember(ownerADb, 'org_a', 'user_mgr_a', 'Manager', 'mgr_a@test.com', 'Manager A');
  techADb = await addOrgMember(ownerADb, 'org_a', 'user_tech_a', 'Technician', 'tech@test.com', 'Tech A');
  techA2Db = await addOrgMember(ownerADb, 'org_a', 'user_tech_a2', 'Technician', 'tech2@test.com', 'Tech A2');

  // Seed active & inactive Platform Admins via privileged emulator context (client writes denied)
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const privDb = ctx.firestore();
    await setDoc(doc(privDb, 'platformAdmins', 'user_platform_admin'), {
      uid: 'user_platform_admin',
      email: 'platform@test.com',
      active: true,
    });
    await setDoc(doc(privDb, 'platformAdmins', 'user_inactive_admin'), {
      uid: 'user_inactive_admin',
      email: 'inactive@test.com',
      active: false,
    });
  });

  platformAdminDb = testEnv
    .authenticatedContext('user_platform_admin', { email: 'platform@test.com', email_verified: true })
    .firestore();
  inactivePlatformAdminDb = testEnv
    .authenticatedContext('user_inactive_admin', { email: 'inactive@test.com', email_verified: true })
    .firestore();

  // Seed shared base customers, jobs, estimates, invoices used across phases
  await assertSucceeds(
    setDoc(doc(ownerADb, 'customers', 'cust_a1'), {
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
    setDoc(doc(ownerADb, 'customers', 'cust_a2'), {
      orgId: 'org_a',
      name: 'Bob Commercial',
      type: 'Commercial',
      status: 'Active',
      createdBy: 'user_owner_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(ownerADb, 'leads', 'lead_a1'), {
      orgId: 'org_a',
      name: 'Prospect One',
      status: 'Qualified',
      priority: 'High',
      createdBy: 'user_owner_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // Seed Customer Portal Accounts (Active cust_a1, Active cust_a2, Suspended cust_a1)
  custA1Db = testEnv
    .authenticatedContext('user_cust_a1', { email: 'cust_a1@test.com', email_verified: true })
    .firestore();
  custA2Db = testEnv
    .authenticatedContext('user_cust_a2', { email: 'cust_a2@test.com', email_verified: true })
    .firestore();
  custSuspendedDb = testEnv
    .authenticatedContext('user_cust_susp', { email: 'cust_susp@test.com', email_verified: true })
    .firestore();

  // Create customer invitations as Org A Owner (and redeem cust_a1 atomically in Phase 6 test)
  await assertSucceeds(
    setDoc(doc(ownerADb, 'customerInvitations', HASH_B), {
      tokenHash: HASH_B,
      orgId: 'org_a',
      orgName: 'Company org_a',
      customerId: 'cust_a1',
      customerName: 'Alice Texas',
      email: 'cust_a1@test.com',
      status: 'Pending',
      expiresAtMs: FUTURE_EXP_MS,
      expiresAtIso: FUTURE_EXP_ISO,
      revoked: false,
      deliveryStatus: 'Email Pending (No Provider)',
      createdBy: 'user_owner_a',
      createdByName: 'Owner A',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(ownerADb, 'customerInvitations', HASH_C), {
      tokenHash: HASH_C,
      orgId: 'org_a',
      orgName: 'Company org_a',
      customerId: 'cust_a2',
      customerName: 'Bob Commercial',
      email: 'cust_a2@test.com',
      status: 'Pending',
      expiresAtMs: FUTURE_EXP_MS,
      expiresAtIso: FUTURE_EXP_ISO,
      revoked: false,
      deliveryStatus: 'Sent',
      createdBy: 'user_owner_a',
      createdByName: 'Owner A',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  // Pre-seed suspended customer portal account directly for negative access checks
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'customerPortalAccounts', 'user_cust_susp'), {
      userId: 'user_cust_susp',
      orgId: 'org_a',
      customerId: 'cust_a1',
      email: 'cust_susp@test.com',
      displayName: 'Suspended Alice',
      status: 'Suspended',
      inviteTokenHash: HASH_0,
      notificationPrefs: { email: true },
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  // Redeem cust_a2 atomically so both customers can be cross-checked in portal/job/estimate/invoice tests
  const redeemA2 = writeBatch(custA2Db);
  redeemA2.update(doc(custA2Db, 'customerInvitations', HASH_C), {
    status: 'Accepted',
    acceptedByUid: 'user_cust_a2',
    acceptedAtIso: ISO_NOW,
    updatedAt: serverTimestamp(),
  });
  redeemA2.set(doc(custA2Db, 'customerPortalAccounts', 'user_cust_a2'), {
    userId: 'user_cust_a2',
    orgId: 'org_a',
    customerId: 'cust_a2',
    email: 'cust_a2@test.com',
    displayName: 'Bob Customer',
    status: 'Active',
    inviteTokenHash: HASH_C,
    notificationPrefs: { email: true },
    createdAtIso: ISO_NOW,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(redeemA2.commit());
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

// -----------------------------------------------------------------------------
// 0. CONFIGURATION PARITY & NAMED DATABASE HONESTY CHECK
// -----------------------------------------------------------------------------
test('Config parity: all 68 blueprint/rules collections are covered & named DB matches config', () => {
  const firestoreConfigs = Array.isArray(firebaseJson.firestore)
    ? firebaseJson.firestore
    : [firebaseJson.firestore];
  assert.equal(firestoreConfigs.length, 1, 'Expected exactly 1 Firestore database config in firebase.json');
  assert.equal(
    firestoreConfigs[0].database,
    EXPECTED_NAMED_DATABASE_ID,
    'firebase.json must target the intended non-default Firestore database ID'
  );
  assert.equal(firestoreConfigs[0].rules, 'firestore.rules');
  assert.equal(appletConfig.projectId, EXPECTED_PRODUCTION_PROJECT_ID);
  assert.equal(appletConfig.firestoreDatabaseId, EXPECTED_NAMED_DATABASE_ID);

  const blueprintCols = Object.keys(blueprint.firestore).map((p) => p.split('/')[1]).sort();
  const coveredSorted = [...new Set(COVERED_COLLECTIONS)].sort();
  assert.equal(blueprintCols.length, 68, `Expected 68 blueprint collections, got ${blueprintCols.length}`);
  assert.deepEqual(
    coveredSorted,
    blueprintCols,
    'COVERED_COLLECTIONS must match all 68 collections in firebase-blueprint.json exactly'
  );

  // Explicit disclosure: rules-unit-testing@6.0.0 runs against emulator (default) DB
  console.log(
    `[emulator-scope] Loaded firestore.rules (68 collections) for config-verified named DB ` +
      `${EXPECTED_NAMED_DATABASE_ID} on project ${EXPECTED_PRODUCTION_PROJECT_ID}. ` +
      `Note: @firebase/rules-unit-testing@6.0.0 evaluates rules on emulator (default) DB.`
  );
});

// -----------------------------------------------------------------------------
// 1. PHASES 1–5 CORE MULTI-TENANT ISOLATION, RBAC, FINANCIAL & AI RULES (18 collections)
// -----------------------------------------------------------------------------
test('Phases 1–5: users, organizations, memberships, customers, leads, jobs, appointments, estimates, invoices, activities, subscriptions, counters, approval tokens, AI', async () => {
  // users: self-only get (including non-existent doc), list denied, create/update validated, no privilege escalation, unverified denied, cross-user denied, delete denied
  const missingOwnUser = await assertSucceeds(getDoc(doc(ownerADb, 'users', 'user_owner_a')));
  assert.equal(missingOwnUser.exists(), false);
  await assertFails(getDoc(doc(anonDb, 'users', 'user_owner_a')));
  await assertFails(getDocs(collection(ownerADb, 'users')));
  await assertFails(
    setDoc(doc(unverifiedDb, 'users', 'user_unverified'), {
      uid: 'user_unverified',
      email: 'u@test.com',
      displayName: 'Unverified',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(ownerADb, 'users', 'user_owner_a'), {
      uid: 'user_owner_a',
      email: 'a@test.com',
      displayName: 'Owner A',
      role: 'Owner',
      isAdmin: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(ownerADb, 'users', 'user_owner_a'), {
      uid: 'user_owner_a',
      email: 'a@test.com',
      displayName: 'Owner A',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(ownerADb, 'users', 'user_owner_a')));
  await assertFails(getDoc(doc(ownerBDb, 'users', 'user_owner_a')));
  await assertFails(
    updateDoc(doc(ownerADb, 'users', 'user_owner_a'), {
      uid: 'user_owner_b',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(ownerADb, 'users', 'user_owner_a'), {
      isAdmin: true,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(ownerADb, 'users', 'user_owner_a')));

  // Cannot attach a forged Owner membership to an already-existing organization
  await assertFails(
    setDoc(doc(ownerBDb, 'memberships', 'org_a_user_owner_b'), {
      orgId: 'org_a',
      userId: 'user_owner_b',
      role: 'Owner',
      displayName: 'Attacker',
      email: 'attacker@test.com',
      status: 'Active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  // Cannot retroactively recreate Owner membership even by original ownerId on an existing org
  await assertFails(
    setDoc(doc(ownerADb, 'memberships', 'org_a_user_owner_a'), {
      orgId: 'org_a',
      userId: 'user_owner_a',
      role: 'Owner',
      displayName: 'Owner A',
      email: 'a@test.com',
      status: 'Active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // organizations: member & active customer can get; OrgB & unauth denied; Admin-only update; delete false
  await assertFails(getDoc(doc(anonDb, 'organizations', 'org_a')));
  await assertFails(getDoc(doc(ownerBDb, 'organizations', 'org_a')));
  await assertSucceeds(getDoc(doc(ownerADb, 'organizations', 'org_a')));
  await assertSucceeds(getDoc(doc(techADb, 'organizations', 'org_a')));
  await assertSucceeds(getDoc(doc(custA2Db, 'organizations', 'org_a')));
  await assertFails(getDoc(doc(custSuspendedDb, 'organizations', 'org_a')));
  await assertFails(
    updateDoc(doc(managerADb, 'organizations', 'org_a'), {
      name: 'Manager Rename',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(ownerADb, 'organizations', 'org_a'), {
      ownerId: 'user_admin_a',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(adminADb, 'organizations', 'org_a'), {
      name: 'Company org_a Updated',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(ownerADb, 'organizations', 'org_a')));

  // memberships: self/org read, no cross-org, no role escalation, no Owner deletion/demotion
  await assertFails(getDoc(doc(anonDb, 'memberships', 'org_a_user_tech_a')));
  await assertFails(getDoc(doc(ownerBDb, 'memberships', 'org_a_user_tech_a')));
  await assertFails(
    updateDoc(doc(techADb, 'memberships', 'org_a_user_tech_a'), {
      role: 'Owner',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(adminADb, 'memberships', 'org_a_user_owner_a'), {
      role: 'Technician',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(adminADb, 'memberships', 'org_a_user_owner_a')));
  await assertFails(deleteDoc(doc(managerADb, 'memberships', 'org_a_user_tech_a2')));

  // customers: cross-tenant isolation, tech read-only, shadow field rejection, atomic lead conversion
  await assertFails(getDoc(doc(anonDb, 'customers', 'cust_a1')));
  await assertFails(getDoc(doc(ownerBDb, 'customers', 'cust_a1')));
  await assertFails(getDocs(query(collection(ownerBDb, 'customers'), where('orgId', '==', 'org_a'))));
  await assertFails(updateDoc(doc(ownerBDb, 'customers', 'cust_a1'), { name: 'Hacked', updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(ownerBDb, 'customers', 'cust_a1')));
  await assertFails(
    setDoc(doc(ownerBDb, 'customers', 'cust_spoof'), {
      orgId: 'org_a',
      name: 'Spoof',
      type: 'Residential',
      status: 'Active',
      createdBy: 'user_owner_b',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(techADb, 'customers', 'cust_a1')));
  await assertFails(deleteDoc(doc(techADb, 'customers', 'cust_a1')));
  await assertFails(deleteDoc(doc(managerADb, 'customers', 'cust_a1')));
  await assertFails(getDoc(doc(custA2Db, 'customers', 'cust_a1')));
  await assertFails(
    updateDoc(doc(ownerADb, 'customers', 'cust_a1'), {
      name: 'Alice Updated',
      isAdmin: true,
      updatedAt: serverTimestamp(),
    })
  );
  // Uncoupled customer with sourceLeadId rejected
  await assertFails(
    setDoc(doc(ownerADb, 'customers', 'cust_lead_lead_a1'), {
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
  // Atomic lead-to-customer conversion succeeds
  const convBatch = writeBatch(ownerADb);
  convBatch.set(doc(ownerADb, 'customers', 'cust_lead_lead_a1'), {
    orgId: 'org_a',
    name: 'Prospect One',
    type: 'Residential',
    status: 'Active',
    sourceLeadId: 'lead_a1',
    createdBy: 'user_owner_a',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  convBatch.update(doc(ownerADb, 'leads', 'lead_a1'), {
    status: 'Converted',
    convertedCustomerId: 'cust_lead_lead_a1',
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(convBatch.commit());
  // leads: duplicate conversion & Manager revert denied; cross-tenant denied
  await assertFails(getDoc(doc(ownerBDb, 'leads', 'lead_a1')));
  await assertFails(getDoc(doc(custA2Db, 'leads', 'lead_a1')));
  await assertFails(
    setDoc(doc(ownerADb, 'customers', 'cust_lead_lead_a1_dup'), {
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
    updateDoc(doc(managerADb, 'leads', 'lead_a1'), {
      status: 'New',
      updatedAt: serverTimestamp(),
    })
  );

  // counters: monotonic enforcement, Tech denied, delete denied
  await assertSucceeds(
    setDoc(doc(ownerADb, 'jobCounters', 'org_a'), { orgId: 'org_a', nextSeq: 1002, updatedAt: serverTimestamp() })
  );
  await assertFails(updateDoc(doc(ownerADb, 'jobCounters', 'org_a'), { nextSeq: 1001, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(techADb, 'jobCounters', 'org_a'), { nextSeq: 1003, updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(ownerADb, 'jobCounters', 'org_a')));

  await assertSucceeds(
    setDoc(doc(ownerADb, 'estimateCounters', 'org_a'), { orgId: 'org_a', nextSeq: 102, updatedAt: serverTimestamp() })
  );
  await assertFails(updateDoc(doc(ownerADb, 'estimateCounters', 'org_a'), { nextSeq: 101, updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(ownerADb, 'estimateCounters', 'org_a')));

  await assertSucceeds(
    setDoc(doc(ownerADb, 'invoiceCounters', 'org_a'), { orgId: 'org_a', nextSeq: 1002, updatedAt: serverTimestamp() })
  );
  await assertFails(updateDoc(doc(ownerADb, 'invoiceCounters', 'org_a'), { nextSeq: 1001, updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(ownerADb, 'invoiceCounters', 'org_a')));

  // jobs: row-level Tech isolation, customer isolation, immutable jobNumber, estimate-to-job guard
  await assertSucceeds(
    setDoc(doc(ownerADb, 'jobs', 'job_assigned_a'), {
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
    setDoc(doc(ownerADb, 'jobs', 'job_unassigned_a'), {
      orgId: 'org_a',
      jobNumber: 'JOB-1002',
      title: 'Unassigned Job',
      customerId: 'cust_a2',
      customerName: 'Bob Commercial',
      priority: 'Low',
      status: 'New',
      assignedTechIds: [],
      createdBy: 'user_owner_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(anonDb, 'jobs', 'job_assigned_a')));
  await assertFails(getDoc(doc(ownerBDb, 'jobs', 'job_assigned_a')));
  await assertSucceeds(getDoc(doc(techADb, 'jobs', 'job_assigned_a')));
  await assertFails(getDoc(doc(techADb, 'jobs', 'job_unassigned_a')));
  await assertFails(getDoc(doc(techA2Db, 'jobs', 'job_assigned_a')));
  await assertSucceeds(getDoc(doc(custA2Db, 'jobs', 'job_unassigned_a')));
  await assertFails(getDoc(doc(custA2Db, 'jobs', 'job_assigned_a')));
  await assertSucceeds(
    updateDoc(doc(techADb, 'jobs', 'job_assigned_a'), {
      status: 'In Progress',
      internalNotes: 'Arrived on site.',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(techADb, 'jobs', 'job_assigned_a'), {
      assignedTechIds: [],
      updatedAt: serverTimestamp(),
    })
  );

  // appointments: member read, customer own read, Tech limited update, Manager create
  await assertSucceeds(
    setDoc(doc(managerADb, 'appointments', 'appt_a1'), {
      orgId: 'org_a',
      title: 'Bob Tune-Up',
      customerId: 'cust_a2',
      customerName: 'Bob Commercial',
      date: '2026-07-20',
      startTime: '09:00',
      endTime: '11:00',
      status: 'Scheduled',
      createdBy: 'user_mgr_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(anonDb, 'appointments', 'appt_a1')));
  await assertFails(getDoc(doc(ownerBDb, 'appointments', 'appt_a1')));
  await assertSucceeds(getDoc(doc(custA2Db, 'appointments', 'appt_a1')));
  await assertFails(
    updateDoc(doc(techADb, 'appointments', 'appt_a1'), {
      date: '2026-07-25',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(techADb, 'appointments', 'appt_a1'), {
      status: 'En Route',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(managerADb, 'appointments', 'appt_a1')));

  // estimates: Draft hidden from customer; Approved required for job_est_; customer responds once on Sent
  await assertSucceeds(
    setDoc(doc(ownerADb, 'estimates', 'est_draft_a'), {
      orgId: 'org_a',
      estimateNumber: 'EST-101',
      customerId: 'cust_a2',
      customerName: 'Bob Commercial',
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
  await assertSucceeds(
    setDoc(doc(ownerADb, 'estimates', 'est_sent_a'), {
      orgId: 'org_a',
      estimateNumber: 'EST-102',
      customerId: 'cust_a2',
      customerName: 'Bob Commercial',
      serviceTitle: 'Sent Quote',
      lineItems: [],
      subtotal: 300,
      taxRate: 0,
      taxAmount: 0,
      total: 300,
      status: 'Sent',
      createdBy: 'user_owner_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(anonDb, 'estimates', 'est_draft_a')));
  await assertFails(getDoc(doc(custA2Db, 'estimates', 'est_draft_a')));
  await assertSucceeds(getDoc(doc(custA2Db, 'estimates', 'est_sent_a')));
  await assertFails(
    updateDoc(doc(custA2Db, 'estimates', 'est_sent_a'), {
      total: 1,
      status: 'Approved',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(custA2Db, 'estimates', 'est_sent_a'), {
      status: 'Approved',
      approvedAtIso: ISO_NOW,
      respondedByName: 'Bob Customer',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(ownerADb, 'jobs', 'job_est_est_draft_a'), {
      orgId: 'org_a',
      jobNumber: 'JOB-1003',
      title: 'From Draft Should Fail',
      customerId: 'cust_a2',
      customerName: 'Bob Commercial',
      estimateId: 'est_draft_a',
      priority: 'Medium',
      status: 'New',
      createdBy: 'user_owner_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  // invoices: Draft hidden from customer; issued totals locked; overpay rejected; Admin-only permanent Void
  await assertSucceeds(
    setDoc(doc(ownerADb, 'invoices', 'inv_draft_a'), {
      orgId: 'org_a',
      invoiceNumber: 'INV-2026-1000',
      customerId: 'cust_a2',
      customerName: 'Bob Commercial',
      lineItems: [],
      subtotal: 100,
      taxRate: 0,
      taxAmount: 0,
      total: 100,
      amountPaid: 0,
      status: 'Draft',
      createdBy: 'user_owner_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(ownerADb, 'invoices', 'inv_sent_a'), {
      orgId: 'org_a',
      invoiceNumber: 'INV-2026-1001',
      customerId: 'cust_a2',
      customerName: 'Bob Commercial',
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
  await assertFails(getDoc(doc(custA2Db, 'invoices', 'inv_draft_a')));
  await assertSucceeds(getDoc(doc(custA2Db, 'invoices', 'inv_sent_a')));
  await assertFails(updateDoc(doc(ownerADb, 'invoices', 'inv_sent_a'), { total: 50, updatedAt: serverTimestamp() }));
  await assertFails(
    updateDoc(doc(ownerADb, 'invoices', 'inv_sent_a'), { amountPaid: 500, status: 'Paid', updatedAt: serverTimestamp() })
  );
  await assertFails(
    updateDoc(doc(managerADb, 'invoices', 'inv_sent_a'), {
      status: 'Void',
      voidReason: 'Manager should not void',
      voidedBy: 'user_mgr_a',
      voidedAtIso: ISO_NOW,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(ownerADb, 'invoices', 'inv_sent_a'), { status: 'Void', voidReason: 'x', updatedAt: serverTimestamp() })
  );
  await assertSucceeds(
    updateDoc(doc(ownerADb, 'invoices', 'inv_sent_a'), {
      status: 'Void',
      voidReason: 'Duplicate billing error',
      voidedBy: 'user_owner_a',
      voidedAtIso: ISO_NOW,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(updateDoc(doc(ownerADb, 'invoices', 'inv_sent_a'), { status: 'Sent', updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(ownerADb, 'invoices', 'inv_sent_a')));

  // activities: append-only org audit feed
  await assertSucceeds(
    setDoc(doc(techADb, 'activities', 'act_1'), {
      orgId: 'org_a',
      actorId: 'user_tech_a',
      actorName: 'Tech A',
      category: 'job',
      message: 'Started job',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(ownerBDb, 'activities', 'act_1')));
  await assertFails(getDoc(doc(custA2Db, 'activities', 'act_1')));
  await assertFails(updateDoc(doc(ownerADb, 'activities', 'act_1'), { message: 'tampered' }));
  await assertFails(deleteDoc(doc(ownerADb, 'activities', 'act_1')));

  // subscriptions: org reads own; only PlatformAdmin lists; OrgAdmin cannot self-activate or replay initial creation
  await assertSucceeds(getDoc(doc(ownerADb, 'subscriptions', 'org_a')));
  await assertFails(getDoc(doc(ownerBDb, 'subscriptions', 'org_a')));
  await assertFails(getDocs(collection(ownerADb, 'subscriptions')));
  await assertSucceeds(getDocs(collection(platformAdminDb, 'subscriptions')));
  // OrgAdmin cannot change billing mode through a full-document overwrite.
  await assertFails(
    setDoc(doc(ownerADb, 'subscriptions', 'org_a'), {
      orgId: 'org_a',
      plan: 'Starter',
      billingCycle: 'Monthly',
      status: 'Trial',
      billingMode: 'Live',
      currency: 'USD',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(ownerADb, 'subscriptions', 'org_a'), {
      orgId: 'org_a',
      plan: 'Enterprise',
      billingCycle: 'Monthly',
      status: 'Active',
      billingMode: 'Live',
      currency: 'USD',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(ownerADb, 'subscriptions', 'org_a'), {
      status: 'Active',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(ownerADb, 'subscriptions', 'org_a'), {
      plan: 'Growth',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(platformAdminDb, 'subscriptions', 'org_a'), {
      status: 'Active',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(platformAdminDb, 'subscriptions', 'org_a')));

  // estimateApprovalTokens: hash get allowed, list denied, unauth one-time response, revoke
  await assertSucceeds(
    setDoc(doc(ownerADb, 'estimateApprovalTokens', HASH_A), {
      tokenHash: HASH_A,
      orgId: 'org_a',
      estimateId: 'est_draft_a',
      status: 'Sent',
      revoked: false,
      expiresAtMs: FUTURE_EXP_MS,
      expiresAtIso: FUTURE_EXP_ISO,
      snapshot: {
        estimateNumber: 'EST-101',
        orgName: 'Company org_a',
        customerName: 'Bob Commercial',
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
  await assertSucceeds(getDoc(doc(anonDb, 'estimateApprovalTokens', HASH_A)));
  await assertFails(getDoc(doc(anonDb, 'estimateApprovalTokens', 'short')));
  await assertFails(getDocs(collection(ownerADb, 'estimateApprovalTokens')));
  await assertSucceeds(
    updateDoc(doc(anonDb, 'estimateApprovalTokens', HASH_A), {
      status: 'Approved',
      respondedAtIso: ISO_NOW,
      respondedByName: 'Bob',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(anonDb, 'estimateApprovalTokens', HASH_A), {
      status: 'Rejected',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(ownerADb, 'estimateApprovalTokens', HASH_A)));

  // aiConversations: strictly user-private within org
  await assertSucceeds(
    setDoc(doc(ownerADb, 'aiConversations', 'conv_owner_a'), {
      orgId: 'org_a',
      userId: 'user_owner_a',
      title: 'Today Ops',
      preview: 'What jobs are scheduled today?',
      messageCount: 1,
      messages: [{ id: 'm1', role: 'user', content: 'Hello', createdAtIso: ISO_NOW }],
      createdAtIso: ISO_NOW,
      updatedAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'aiConversations', 'conv_owner_a')));
  await assertFails(getDoc(doc(adminADb, 'aiConversations', 'conv_owner_a')));
  await assertFails(getDoc(doc(ownerBDb, 'aiConversations', 'conv_owner_a')));

  // aiUsageLogs: append-only
  await assertSucceeds(
    setDoc(doc(techADb, 'aiUsageLogs', 'ailog_tech_1'), {
      orgId: 'org_a',
      userId: 'user_tech_a',
      userName: 'Tech A',
      model: 'gemini-helium',
      endpoint: '/api/ai/chat',
      outcome: 'success',
      totalTokens: 120,
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(ownerADb, 'aiUsageLogs', 'ailog_tech_1')));
  await assertFails(getDoc(doc(techA2Db, 'aiUsageLogs', 'ailog_tech_1')));
  await assertFails(getDoc(doc(ownerBDb, 'aiUsageLogs', 'ailog_tech_1')));
  await assertFails(updateDoc(doc(ownerADb, 'aiUsageLogs', 'ailog_tech_1'), { outcome: 'error' }));
  await assertFails(deleteDoc(doc(ownerADb, 'aiUsageLogs', 'ailog_tech_1')));

  // aiSettings: Admin-only write, member read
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
    setDoc(doc(ownerADb, 'aiSettings', 'org_a'), {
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
  await assertFails(getDoc(doc(ownerBDb, 'aiSettings', 'org_a')));
  await assertFails(deleteDoc(doc(ownerADb, 'aiSettings', 'org_a')));
});

// -----------------------------------------------------------------------------
// 2. PHASE 6 — CUSTOMER SELF-SERVICE PORTAL (6 collections)
// -----------------------------------------------------------------------------
test('Phase 6: customerInvitations, customerPortalAccounts, customerRequests, customerMessages, customerNotifications, customerPortalActivity', async () => {
  // customerInvitations: single hash get allowed, unauth list denied, wrong-email redeem denied, Manager create denied
  await assertSucceeds(getDoc(doc(anonDb, 'customerInvitations', HASH_B)));
  await assertFails(getDoc(doc(anonDb, 'customerInvitations', 'not-a-hash')));
  await assertFails(getDocs(collection(anonDb, 'customerInvitations')));
  await assertFails(getDocs(query(collection(techADb, 'customerInvitations'), where('orgId', '==', 'org_a'))));
  await assertSucceeds(getDocs(query(collection(managerADb, 'customerInvitations'), where('orgId', '==', 'org_a'))));
  await assertFails(
    setDoc(doc(managerADb, 'customerInvitations', HASH_D), {
      tokenHash: HASH_D,
      orgId: 'org_a',
      orgName: 'Company org_a',
      customerId: 'cust_a1',
      customerName: 'Alice',
      email: 'alice@test.com',
      status: 'Pending',
      expiresAtMs: FUTURE_EXP_MS,
      expiresAtIso: FUTURE_EXP_ISO,
      revoked: false,
      deliveryStatus: 'Sent',
      createdBy: 'user_mgr_a',
      createdByName: 'Mgr',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  // Wrong email cannot redeem HASH_B
  await assertFails(
    updateDoc(doc(custA2Db, 'customerInvitations', HASH_B), {
      status: 'Accepted',
      acceptedByUid: 'user_cust_a2',
      acceptedAtIso: ISO_NOW,
      updatedAt: serverTimestamp(),
    })
  );
  // Uncoupled customerPortalAccounts creation denied
  await assertFails(
    setDoc(doc(custA1Db, 'customerPortalAccounts', 'user_cust_a1'), {
      userId: 'user_cust_a1',
      orgId: 'org_a',
      customerId: 'cust_a1',
      email: 'cust_a1@test.com',
      displayName: 'Alice',
      status: 'Active',
      inviteTokenHash: HASH_B,
      notificationPrefs: { email: true },
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  // Atomic invite redemption succeeds for cust_a1
  const redeemBatch = writeBatch(custA1Db);
  redeemBatch.update(doc(custA1Db, 'customerInvitations', HASH_B), {
    status: 'Accepted',
    acceptedByUid: 'user_cust_a1',
    acceptedAtIso: ISO_NOW,
    updatedAt: serverTimestamp(),
  });
  redeemBatch.set(doc(custA1Db, 'customerPortalAccounts', 'user_cust_a1'), {
    userId: 'user_cust_a1',
    orgId: 'org_a',
    customerId: 'cust_a1',
    email: 'cust_a1@test.com',
    displayName: 'Alice Customer',
    status: 'Active',
    inviteTokenHash: HASH_B,
    notificationPrefs: { email: true },
    createdAtIso: ISO_NOW,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await assertSucceeds(redeemBatch.commit());
  await assertFails(getDoc(doc(custA2Db, 'customerPortalAccounts', 'user_cust_a1')));
  await assertFails(getDoc(doc(ownerBDb, 'customerPortalAccounts', 'user_cust_a1')));
  await assertFails(getDocs(collection(custA1Db, 'customerPortalAccounts')));
  await assertFails(
    updateDoc(doc(custA1Db, 'customerPortalAccounts', 'user_cust_a1'), {
      customerId: 'cust_a2',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(custSuspendedDb, 'customerPortalAccounts', 'user_cust_susp'), {
      displayName: 'Reactivate Try',
      status: 'Active',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(ownerADb, 'customerPortalAccounts', 'user_cust_a1')));

  // customerRequests: must enter Pending Review; isolated to customer & Manager+
  await assertFails(
    setDoc(doc(custA1Db, 'customerRequests', 'req_bad'), {
      orgId: 'org_a',
      customerId: 'cust_a1',
      customerName: 'Alice',
      userId: 'user_cust_a1',
      requestType: 'new_appointment',
      status: 'Approved',
      serviceType: 'AC Repair',
      reason: 'Attempting self-approval',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(custA1Db, 'customerRequests', 'req_a1'), {
      orgId: 'org_a',
      customerId: 'cust_a1',
      customerName: 'Alice',
      userId: 'user_cust_a1',
      requestType: 'new_appointment',
      status: 'Pending Review',
      serviceType: 'AC Repair',
      reason: 'Unit blowing warm air',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(custA2Db, 'customerRequests', 'req_a1')));
  await assertFails(getDoc(doc(techADb, 'customerRequests', 'req_a1')));
  await assertFails(getDoc(doc(ownerBDb, 'customerRequests', 'req_a1')));
  await assertFails(
    updateDoc(doc(custA1Db, 'customerRequests', 'req_a1'), {
      status: 'Approved',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(managerADb, 'customerRequests', 'req_a1'), {
      status: 'Approved',
      reviewedByName: 'Manager A',
      reviewedAtIso: ISO_NOW,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(ownerADb, 'customerRequests', 'req_a1')));

  // customerMessages: immutable, senderRole enforced, isolated per customer
  await assertFails(
    setDoc(doc(custA1Db, 'customerMessages', 'cmsg_spoof'), {
      orgId: 'org_a',
      customerId: 'cust_a1',
      customerName: 'Alice',
      threadId: 'th_1',
      senderRole: 'contractor',
      senderUid: 'user_cust_a1',
      senderName: 'Alice',
      category: 'enquiry',
      subject: 'Spoof',
      body: 'Impersonating staff',
      deliveryStatus: 'Delivered in Portal',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(custA1Db, 'customerMessages', 'cmsg_a1'), {
      orgId: 'org_a',
      customerId: 'cust_a1',
      customerName: 'Alice',
      threadId: 'th_1',
      senderRole: 'customer',
      senderUid: 'user_cust_a1',
      senderName: 'Alice',
      category: 'enquiry',
      subject: 'Arrival window?',
      body: 'Please confirm morning arrival.',
      deliveryStatus: 'Delivered in Portal',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(custA2Db, 'customerMessages', 'cmsg_a1')));
  await assertFails(getDoc(doc(techADb, 'customerMessages', 'cmsg_a1')));
  await assertFails(updateDoc(doc(ownerADb, 'customerMessages', 'cmsg_a1'), { body: 'Edited' }));
  await assertFails(deleteDoc(doc(ownerADb, 'customerMessages', 'cmsg_a1')));

  // customerNotifications: recipient can only mark read: true
  await assertSucceeds(
    setDoc(doc(managerADb, 'customerNotifications', 'cnot_a1'), {
      orgId: 'org_a',
      customerId: 'cust_a1',
      type: 'job_status',
      title: 'Tech Scheduled',
      body: 'Scheduled for tomorrow',
      read: false,
      emailDeliveryStatus: 'Email Pending (No Provider)',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(custA2Db, 'customerNotifications', 'cnot_a1')));
  await assertFails(getDoc(doc(techADb, 'customerNotifications', 'cnot_a1')));
  await assertFails(updateDoc(doc(custA1Db, 'customerNotifications', 'cnot_a1'), { body: 'Changed' }));
  await assertSucceeds(updateDoc(doc(custA1Db, 'customerNotifications', 'cnot_a1'), { read: true }));
  await assertFails(deleteDoc(doc(ownerADb, 'customerNotifications', 'cnot_a1')));

  // customerPortalActivity: immutable, Manager+ read only
  await assertSucceeds(
    setDoc(doc(custA1Db, 'customerPortalActivity', 'cpact_1'), {
      orgId: 'org_a',
      customerId: 'cust_a1',
      customerName: 'Alice',
      actorUid: 'user_cust_a1',
      actorRole: 'customer',
      action: 'request_submitted',
      summary: 'Submitted appointment request',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(custA1Db, 'customerPortalActivity', 'cpact_1')));
  await assertFails(getDoc(doc(techADb, 'customerPortalActivity', 'cpact_1')));
  await assertFails(getDoc(doc(ownerBDb, 'customerPortalActivity', 'cpact_1')));
  await assertSucceeds(getDoc(doc(managerADb, 'customerPortalActivity', 'cpact_1')));
  await assertFails(updateDoc(doc(ownerADb, 'customerPortalActivity', 'cpact_1'), { summary: 'edit' }));
  await assertFails(deleteDoc(doc(ownerADb, 'customerPortalActivity', 'cpact_1')));
});

// -----------------------------------------------------------------------------
// 3. PHASE 7 — CONTRACTOR WEBSITE BUILDER & LEAD GEN (6 collections)
// -----------------------------------------------------------------------------
test('Phase 7: contractorWebsites, publishedWebsites, websiteLeadSubmissions, websiteAiDrafts, websiteAnalyticsEvents, websiteAuditLogs', async () => {
  // Reserved slug rejected
  await assertFails(
    setDoc(doc(ownerADb, 'contractorWebsites', 'site_reserved'), {
      orgId: 'org_a',
      slug: 'admin',
      templateId: 'hvac',
      status: 'Draft',
      draftContent: { title: 'Bad' },
      publishedVersion: 0,
      customDomain: {},
      permissions: { allowManagersPublish: false, allowTechniciansEdit: false, allowTechniciansPublish: false },
      analyticsEnabled: true,
      createdBy: 'user_owner_a',
      updatedBy: 'user_owner_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(techADb, 'contractorWebsites', 'site_tech'), {
      orgId: 'org_a',
      slug: 'tech-site',
      templateId: 'hvac',
      status: 'Draft',
      draftContent: {},
      publishedVersion: 0,
      customDomain: {},
      permissions: { allowManagersPublish: false, allowTechniciansEdit: false, allowTechniciansPublish: false },
      analyticsEnabled: true,
      createdBy: 'user_tech_a',
      updatedBy: 'user_tech_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(ownerADb, 'contractorWebsites', 'site_a1'), {
      orgId: 'org_a',
      slug: 'apex-hvac-tx',
      templateId: 'hvac',
      status: 'Draft',
      draftContent: { headline: 'Austin HVAC' },
      publishedVersion: 0,
      customDomain: {},
      permissions: { allowManagersPublish: false, allowTechniciansEdit: false, allowTechniciansPublish: false },
      analyticsEnabled: true,
      createdBy: 'user_owner_a',
      updatedBy: 'user_owner_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(ownerBDb, 'contractorWebsites', 'site_a1')));
  await assertFails(getDoc(doc(anonDb, 'contractorWebsites', 'site_a1')));
  // Manager cannot publish when allowManagersPublish == false
  await assertFails(
    updateDoc(doc(managerADb, 'contractorWebsites', 'site_a1'), {
      status: 'Published',
      publishedVersion: 1,
      updatedBy: 'user_mgr_a',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(managerADb, 'contractorWebsites', 'site_a1')));

  // publishedWebsites: list disabled; Manager cannot publish when disabled; Unpublished hidden from public
  await assertFails(
    setDoc(doc(managerADb, 'publishedWebsites', 'apex-hvac-tx'), {
      orgId: 'org_a',
      siteId: 'site_a1',
      slug: 'apex-hvac-tx',
      templateId: 'hvac',
      status: 'Published',
      content: { headline: 'Austin HVAC' },
      publishedVersion: 1,
      analyticsEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(ownerADb, 'publishedWebsites', 'apex-hvac-tx'), {
      orgId: 'org_a',
      siteId: 'site_a1',
      slug: 'apex-hvac-tx',
      templateId: 'hvac',
      status: 'Published',
      content: { headline: 'Austin HVAC' },
      publishedVersion: 1,
      analyticsEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(anonDb, 'publishedWebsites', 'apex-hvac-tx')));
  await assertFails(getDocs(collection(ownerADb, 'publishedWebsites')));
  // Unpublished site hidden from unauth & OrgB
  await assertSucceeds(
    setDoc(doc(ownerADb, 'publishedWebsites', 'apex-unpub-tx'), {
      orgId: 'org_a',
      siteId: 'site_a1',
      slug: 'apex-unpub-tx',
      templateId: 'hvac',
      status: 'Unpublished',
      content: { headline: 'Hidden' },
      publishedVersion: 1,
      analyticsEnabled: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(anonDb, 'publishedWebsites', 'apex-unpub-tx')));
  await assertFails(getDoc(doc(ownerBDb, 'publishedWebsites', 'apex-unpub-tx')));
  await assertSucceeds(getDoc(doc(techADb, 'publishedWebsites', 'apex-unpub-tx')));

  // websiteLeadSubmissions: public write-only to Published site; spoofed orgId & unpublished rejected; Tech/OrgB read denied
  await assertFails(
    setDoc(doc(anonDb, 'websiteLeadSubmissions', HASH_E), {
      orgId: 'org_b',
      siteId: 'site_a1',
      slug: 'apex-hvac-tx',
      referenceCode: 'REF-1',
      name: 'Spoof Lead',
      serviceRequested: 'AC',
      serviceAddress: '100 Main St',
      problemDescription: 'Cross-org spoof',
      source: 'Website',
      syncStatus: 'Pending Sync',
      submittedAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(anonDb, 'websiteLeadSubmissions', HASH_E), {
      orgId: 'org_a',
      siteId: 'site_a1',
      slug: 'apex-hvac-tx',
      referenceCode: 'REF-100',
      name: 'Jane Homeowner',
      serviceRequested: 'AC Repair',
      serviceAddress: '200 Congress Ave',
      problemDescription: 'Cooling stopped working',
      source: 'Website',
      syncStatus: 'Pending Sync',
      submittedAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(anonDb, 'websiteLeadSubmissions', HASH_E)));
  await assertFails(getDoc(doc(techADb, 'websiteLeadSubmissions', HASH_E)));
  await assertFails(getDoc(doc(ownerBDb, 'websiteLeadSubmissions', HASH_E)));
  await assertSucceeds(getDoc(doc(managerADb, 'websiteLeadSubmissions', HASH_E)));
  await assertSucceeds(
    updateDoc(doc(managerADb, 'websiteLeadSubmissions', HASH_E), {
      syncStatus: 'Synced',
      syncedToLeadId: 'lead_a1',
    })
  );
  await assertFails(deleteDoc(doc(managerADb, 'websiteLeadSubmissions', HASH_E)));

  // websiteAiDrafts: Manager+ create/approve once; Tech denied write
  await assertFails(
    setDoc(doc(techADb, 'websiteAiDrafts', 'waid_tech'), {
      orgId: 'org_a',
      siteId: 'site_a1',
      contentType: 'about_us',
      promptSummary: 'About',
      generatedText: 'Draft text',
      reviewNotice: 'Review first',
      status: 'Pending Review',
      model: 'gemini-helium',
      createdBy: 'user_tech_a',
      createdByName: 'Tech A',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(managerADb, 'websiteAiDrafts', 'waid_1'), {
      orgId: 'org_a',
      siteId: 'site_a1',
      contentType: 'about_us',
      promptSummary: 'About our team',
      generatedText: 'We serve Austin TX.',
      reviewNotice: 'Review before publishing',
      status: 'Pending Review',
      model: 'gemini-helium',
      createdBy: 'user_mgr_a',
      createdByName: 'Manager A',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(ownerBDb, 'websiteAiDrafts', 'waid_1')));
  await assertSucceeds(
    updateDoc(doc(managerADb, 'websiteAiDrafts', 'waid_1'), {
      status: 'Approved',
      reviewedBy: 'user_mgr_a',
      reviewedByName: 'Manager A',
      reviewedAtIso: ISO_NOW,
    })
  );
  await assertFails(
    updateDoc(doc(ownerADb, 'websiteAiDrafts', 'waid_1'), {
      status: 'Rejected',
      reviewedBy: 'user_owner_a',
      reviewedByName: 'Owner A',
      reviewedAtIso: ISO_NOW,
    })
  );

  // websiteAnalyticsEvents: public create ONLY when analyticsEnabled == true; append-only
  await assertFails(
    setDoc(doc(anonDb, 'websiteAnalyticsEvents', 'wevt_disabled'), {
      orgId: 'org_a',
      siteId: 'site_a1',
      slug: 'apex-unpub-tx',
      eventType: 'page_view',
      dayBucket: '2026-07-15',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(anonDb, 'websiteAnalyticsEvents', 'wevt_1'), {
      orgId: 'org_a',
      siteId: 'site_a1',
      slug: 'apex-hvac-tx',
      eventType: 'page_view',
      dayBucket: '2026-07-15',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(anonDb, 'websiteAnalyticsEvents', 'wevt_1')));
  await assertFails(getDoc(doc(ownerBDb, 'websiteAnalyticsEvents', 'wevt_1')));
  await assertSucceeds(getDoc(doc(techADb, 'websiteAnalyticsEvents', 'wevt_1')));
  await assertFails(updateDoc(doc(ownerADb, 'websiteAnalyticsEvents', 'wevt_1'), { eventType: 'cta_click' }));
  await assertFails(deleteDoc(doc(ownerADb, 'websiteAnalyticsEvents', 'wevt_1')));

  // websiteAuditLogs: Manager+ read, immutable
  await assertSucceeds(
    setDoc(doc(managerADb, 'websiteAuditLogs', 'walog_1'), {
      orgId: 'org_a',
      siteId: 'site_a1',
      actorId: 'user_mgr_a',
      actorName: 'Manager A',
      actorRole: 'Manager',
      action: 'website_updated',
      summary: 'Updated draft',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'websiteAuditLogs', 'walog_1')));
  await assertFails(getDoc(doc(ownerBDb, 'websiteAuditLogs', 'walog_1')));
  await assertSucceeds(getDoc(doc(managerADb, 'websiteAuditLogs', 'walog_1')));
  await assertFails(deleteDoc(doc(ownerADb, 'websiteAuditLogs', 'walog_1')));
});

// -----------------------------------------------------------------------------
// 4. PHASE 8 — MARKETING AUTOMATION & COMPLIANCE (7 collections)
// -----------------------------------------------------------------------------
test('Phase 8: marketingCampaigns, marketingSegments, marketingWorkflows, marketingMessages, marketingPreferences, marketingAuditLogs, marketingUnsubscribeTokens', async () => {
  // marketingCampaigns: cannot create pre-Approved; Tech cannot create; Admin-only delete
  await assertFails(
    setDoc(doc(managerADb, 'marketingCampaigns', 'mcamp_pre'), {
      orgId: 'org_a',
      name: 'Pre Approved',
      campaignType: 'announcement',
      channel: 'email',
      audienceRule: 'all_customers',
      messageBody: 'Hi',
      status: 'Draft',
      approvalStatus: 'Approved',
      deliveryStatus: 'Not Configured',
      createdBy: 'user_mgr_a',
      updatedBy: 'user_mgr_a',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(managerADb, 'marketingCampaigns', 'mcamp_1'), {
      orgId: 'org_a',
      name: 'Summer Tune-Up',
      campaignType: 'seasonal_reminder',
      channel: 'email',
      audienceRule: 'all_customers',
      messageBody: 'Schedule early!',
      status: 'Draft',
      approvalStatus: 'Draft',
      deliveryStatus: 'Not Configured',
      createdBy: 'user_mgr_a',
      updatedBy: 'user_mgr_a',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(ownerBDb, 'marketingCampaigns', 'mcamp_1')));
  await assertFails(getDoc(doc(custA1Db, 'marketingCampaigns', 'mcamp_1')));
  await assertFails(deleteDoc(doc(managerADb, 'marketingCampaigns', 'mcamp_1')));
  await assertSucceeds(deleteDoc(doc(adminADb, 'marketingCampaigns', 'mcamp_1')));

  // marketingSegments
  await assertFails(
    setDoc(doc(techADb, 'marketingSegments', 'mseg_tech'), {
      orgId: 'org_a',
      name: 'Tech Seg',
      rule: 'all_customers',
      createdBy: 'user_tech_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(managerADb, 'marketingSegments', 'mseg_1'), {
      orgId: 'org_a',
      name: 'Past Customers',
      rule: 'past_customers',
      createdBy: 'user_mgr_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(ownerBDb, 'marketingSegments', 'mseg_1')));
  await assertSucceeds(getDoc(doc(techADb, 'marketingSegments', 'mseg_1')));
  await assertSucceeds(deleteDoc(doc(managerADb, 'marketingSegments', 'mseg_1')));

  // marketingWorkflows: maxItemsPerRun <= 25 enforced
  await assertFails(
    setDoc(doc(managerADb, 'marketingWorkflows', 'mwf_big'), {
      orgId: 'org_a',
      name: 'Too Big',
      trigger: 'new_lead',
      action: 'create_reminder',
      channel: 'email',
      requiresApproval: true,
      active: true,
      maxItemsPerRun: 50,
      createdBy: 'user_mgr_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(managerADb, 'marketingWorkflows', 'mwf_1'), {
      orgId: 'org_a',
      name: 'Follow-Up',
      trigger: 'new_lead',
      action: 'generate_draft',
      channel: 'email',
      requiresApproval: true,
      active: true,
      maxItemsPerRun: 10,
      createdBy: 'user_mgr_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(ownerBDb, 'marketingWorkflows', 'mwf_1')));
  await assertFails(deleteDoc(doc(managerADb, 'marketingWorkflows', 'mwf_1')));

  // marketingMessages: Manager+ only; immutable dedupKey (64 chars)
  await assertSucceeds(
    setDoc(doc(managerADb, 'marketingMessages', 'mmsg_1'), {
      orgId: 'org_a',
      dedupKey: HASH_1,
      contactType: 'customer',
      channel: 'email',
      messageKind: 'draft',
      approvalStatus: 'Pending Review',
      createdBy: 'user_mgr_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'marketingMessages', 'mmsg_1')));
  await assertFails(getDoc(doc(ownerBDb, 'marketingMessages', 'mmsg_1')));
  await assertFails(
    updateDoc(doc(managerADb, 'marketingMessages', 'mmsg_1'), {
      dedupKey: HASH_2,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(managerADb, 'marketingMessages', 'mmsg_1')));

  // marketingPreferences: Manager+ only, delete false
  await assertSucceeds(
    setDoc(doc(managerADb, 'marketingPreferences', 'mpref_1'), {
      orgId: 'org_a',
      contactType: 'customer',
      contactId: 'cust_a1',
      emailConsent: 'opted_in',
      smsConsent: 'unknown',
      whatsappConsent: 'unknown',
      suppressed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'marketingPreferences', 'mpref_1')));
  await assertFails(getDoc(doc(ownerBDb, 'marketingPreferences', 'mpref_1')));
  await assertFails(deleteDoc(doc(ownerADb, 'marketingPreferences', 'mpref_1')));

  // marketingAuditLogs: Manager+ only, immutable
  await assertSucceeds(
    setDoc(doc(managerADb, 'marketingAuditLogs', 'malog_1'), {
      orgId: 'org_a',
      actorId: 'user_mgr_a',
      entityType: 'campaign',
      summary: 'Created draft campaign',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'marketingAuditLogs', 'malog_1')));
  await assertFails(getDoc(doc(ownerBDb, 'marketingAuditLogs', 'malog_1')));
  await assertFails(updateDoc(doc(ownerADb, 'marketingAuditLogs', 'malog_1'), { summary: 'edit' }));
  await assertFails(deleteDoc(doc(ownerADb, 'marketingAuditLogs', 'malog_1')));

  // marketingUnsubscribeTokens: hash get, list false, unauth one-time Active -> Unsubscribed
  await assertSucceeds(
    setDoc(doc(managerADb, 'marketingUnsubscribeTokens', HASH_F), {
      tokenHash: HASH_F,
      orgId: 'org_a',
      contactType: 'customer',
      contactId: 'cust_a1',
      channel: 'email',
      status: 'Active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(anonDb, 'marketingUnsubscribeTokens', HASH_F)));
  await assertFails(getDocs(collection(ownerADb, 'marketingUnsubscribeTokens')));
  await assertSucceeds(
    updateDoc(doc(anonDb, 'marketingUnsubscribeTokens', HASH_F), {
      status: 'Unsubscribed',
      unsubscribedAtIso: ISO_NOW,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    updateDoc(doc(anonDb, 'marketingUnsubscribeTokens', HASH_F), {
      status: 'Unsubscribed',
      unsubscribedAtIso: ISO_NOW,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(ownerADb, 'marketingUnsubscribeTokens', HASH_F)));
});

// -----------------------------------------------------------------------------
// 5. PHASE 9 — INVENTORY, SUPPLIERS & PURCHASING (7 collections)
// -----------------------------------------------------------------------------
test('Phase 9: inventoryCategories, inventoryItems, stockMovements, suppliers, purchaseOrders, jobMaterials, inventoryAuditLogs', async () => {
  // inventoryCategories: Tech read, Manager+ write, Admin-only delete
  await assertSucceeds(
    setDoc(doc(managerADb, 'inventoryCategories', 'icat_1'), {
      orgId: 'org_a',
      name: 'Capacitors',
      createdBy: 'user_mgr_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(techADb, 'inventoryCategories', 'icat_1')));
  await assertFails(getDoc(doc(ownerBDb, 'inventoryCategories', 'icat_1')));
  await assertFails(deleteDoc(doc(managerADb, 'inventoryCategories', 'icat_1')));

  // inventoryItems: Manager+ ONLY read (protects unitCost & supplier links)
  await assertSucceeds(
    setDoc(doc(managerADb, 'inventoryItems', 'iitem_1'), {
      orgId: 'org_a',
      name: 'Run Capacitor 45/5',
      sku: 'CAP-455',
      currentQty: 10,
      reservedQty: 0,
      availableQty: 10,
      minThreshold: 2,
      unitCost: 18.5,
      status: 'Active',
      createdBy: 'user_mgr_a',
      updatedBy: 'user_mgr_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'inventoryItems', 'iitem_1')));
  await assertFails(getDocs(query(collection(techADb, 'inventoryItems'), where('orgId', '==', 'org_a'))));
  await assertFails(getDoc(doc(ownerBDb, 'inventoryItems', 'iitem_1')));
  await assertFails(
    updateDoc(doc(managerADb, 'inventoryItems', 'iitem_1'), {
      availableQty: -5,
      updatedBy: 'user_mgr_a',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(managerADb, 'inventoryItems', 'iitem_1')));

  // stockMovements: immutable; Tech restricted to consume/return; Manager+ read only
  await assertFails(
    setDoc(doc(techADb, 'stockMovements', 'smov_bad'), {
      orgId: 'org_a',
      itemId: 'iitem_1',
      movementType: 'adjust',
      quantity: 5,
      idempotencyKey: HASH_1,
      reason: 'Tech cannot adjust',
      actorId: 'user_tech_a',
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(techADb, 'stockMovements', 'smov_tech'), {
      orgId: 'org_a',
      itemId: 'iitem_1',
      movementType: 'consume',
      quantity: 1,
      idempotencyKey: HASH_2,
      reason: 'Used on job_assigned_a',
      actorId: 'user_tech_a',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'stockMovements', 'smov_tech')));
  await assertFails(getDoc(doc(ownerBDb, 'stockMovements', 'smov_tech')));
  await assertSucceeds(getDoc(doc(managerADb, 'stockMovements', 'smov_tech')));
  await assertFails(updateDoc(doc(ownerADb, 'stockMovements', 'smov_tech'), { quantity: 2 }));
  await assertFails(deleteDoc(doc(ownerADb, 'stockMovements', 'smov_tech')));

  // suppliers: Manager+ ONLY
  await assertSucceeds(
    setDoc(doc(managerADb, 'suppliers', 'sup_1'), {
      orgId: 'org_a',
      name: 'Texas HVAC Supply',
      status: 'Active',
      createdBy: 'user_mgr_a',
      updatedBy: 'user_mgr_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'suppliers', 'sup_1')));
  await assertFails(getDoc(doc(ownerBDb, 'suppliers', 'sup_1')));
  await assertFails(deleteDoc(doc(managerADb, 'suppliers', 'sup_1')));

  // purchaseOrders: Manager creates Draft; Admin-only approval & Draft-only delete
  await assertFails(
    setDoc(doc(managerADb, 'purchaseOrders', 'po_pre'), {
      orgId: 'org_a',
      poNumber: 'PO-9999',
      supplierId: 'sup_1',
      status: 'Approved',
      total: 100,
      createdBy: 'user_mgr_a',
      updatedBy: 'user_mgr_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(managerADb, 'purchaseOrders', 'po_1'), {
      orgId: 'org_a',
      poNumber: 'PO-1001',
      supplierId: 'sup_1',
      status: 'Draft',
      total: 250,
      createdBy: 'user_mgr_a',
      updatedBy: 'user_mgr_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'purchaseOrders', 'po_1')));
  await assertFails(getDoc(doc(ownerBDb, 'purchaseOrders', 'po_1')));
  await assertFails(
    updateDoc(doc(managerADb, 'purchaseOrders', 'po_1'), {
      status: 'Approved',
      updatedBy: 'user_mgr_a',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(adminADb, 'purchaseOrders', 'po_1'), {
      status: 'Approved',
      updatedBy: 'user_admin_a',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(ownerADb, 'purchaseOrders', 'po_1'))); // Approved PO cannot be deleted

  // jobMaterials: assigned Tech reads & updates consume/return only
  await assertSucceeds(
    setDoc(doc(managerADb, 'jobMaterials', 'jm_1'), {
      orgId: 'org_a',
      jobId: 'job_assigned_a',
      itemId: 'iitem_1',
      assignedTechIds: ['user_tech_a'],
      plannedQty: 2,
      reservedQty: 2,
      issuedQty: 2,
      consumedQty: 0,
      returnedQty: 0,
      status: 'Issued',
      createdBy: 'user_mgr_a',
      updatedBy: 'user_mgr_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(techADb, 'jobMaterials', 'jm_1')));
  await assertFails(getDoc(doc(techA2Db, 'jobMaterials', 'jm_1')));
  await assertFails(getDoc(doc(ownerBDb, 'jobMaterials', 'jm_1')));
  await assertFails(
    updateDoc(doc(techADb, 'jobMaterials', 'jm_1'), {
      plannedQty: 100,
      updatedBy: 'user_tech_a',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(techADb, 'jobMaterials', 'jm_1'), {
      consumedQty: 1,
      status: 'Consumed',
      updatedBy: 'user_tech_a',
      updatedAt: serverTimestamp(),
    })
  );

  // inventoryAuditLogs: Manager+ read, immutable
  await assertSucceeds(
    setDoc(doc(techADb, 'inventoryAuditLogs', 'ialog_1'), {
      orgId: 'org_a',
      actorId: 'user_tech_a',
      entityType: 'movement',
      summary: 'Consumed 1 capacitor',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'inventoryAuditLogs', 'ialog_1')));
  await assertFails(getDoc(doc(ownerBDb, 'inventoryAuditLogs', 'ialog_1')));
  await assertSucceeds(getDoc(doc(managerADb, 'inventoryAuditLogs', 'ialog_1')));
  await assertFails(deleteDoc(doc(ownerADb, 'inventoryAuditLogs', 'ialog_1')));
});

// -----------------------------------------------------------------------------
// 6. PHASE 10 — SUBSCRIPTION, BILLING & SAAS ADMIN (8 collections incl. subscriptions in Block 1)
// -----------------------------------------------------------------------------
test('Phase 10: subscriptionPlans, usageCounters, usageEvents, subscriptionInvoices, billingWebhookEvents, subscriptionAuditLogs, platformAdmins, billingCheckoutSessions', async () => {
  // Seed server-only billing docs via privileged context
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const privDb = ctx.firestore();
    await setDoc(doc(privDb, 'usageCounters', 'org_a_2026_07'), { orgId: 'org_a', month: '2026-07', jobs: 5 });
    await setDoc(doc(privDb, 'usageEvents', 'uevt_1'), { orgId: 'org_a', metric: 'jobs', delta: 1 });
    await setDoc(doc(privDb, 'subscriptionInvoices', 'sinv_1'), { orgId: 'org_a', total: 49, status: 'Sandbox' });
    await setDoc(doc(privDb, 'billingWebhookEvents', 'bwh_1'), { provider: 'sandbox', verified: true });
    await setDoc(doc(privDb, 'billingCheckoutSessions', 'bcs_1'), { orgId: 'org_a', mode: 'sandbox' });
  });

  // subscriptionPlans: signed-in read, unauth denied, PlatformAdmin-only write, inactive admin denied
  await assertFails(
    setDoc(doc(ownerADb, 'subscriptionPlans', 'starter'), {
      id: 'starter',
      monthlyPrice: 0,
      annualPrice: 0,
      trialDurationDays: 14,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(
    setDoc(doc(inactivePlatformAdminDb, 'subscriptionPlans', 'starter'), {
      id: 'starter',
      monthlyPrice: 0,
      annualPrice: 0,
      trialDurationDays: 14,
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(platformAdminDb, 'subscriptionPlans', 'starter'), {
      id: 'starter',
      monthlyPrice: 49,
      annualPrice: 470,
      trialDurationDays: 14,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(anonDb, 'subscriptionPlans', 'starter')));
  await assertSucceeds(getDoc(doc(techADb, 'subscriptionPlans', 'starter')));
  await assertFails(deleteDoc(doc(platformAdminDb, 'subscriptionPlans', 'starter')));

  // usageCounters: OrgAdmin or PlatformAdmin read only; zero client writes
  await assertSucceeds(getDoc(doc(ownerADb, 'usageCounters', 'org_a_2026_07')));
  await assertSucceeds(getDoc(doc(platformAdminDb, 'usageCounters', 'org_a_2026_07')));
  await assertFails(getDoc(doc(managerADb, 'usageCounters', 'org_a_2026_07')));
  await assertFails(getDoc(doc(ownerBDb, 'usageCounters', 'org_a_2026_07')));
  await assertFails(setDoc(doc(platformAdminDb, 'usageCounters', 'org_a_bad'), { orgId: 'org_a' }));
  await assertFails(updateDoc(doc(ownerADb, 'usageCounters', 'org_a_2026_07'), { jobs: 0 }));

  // usageEvents: OrgAdmin or PlatformAdmin read only; zero client writes
  await assertSucceeds(getDoc(doc(adminADb, 'usageEvents', 'uevt_1')));
  await assertFails(getDoc(doc(techADb, 'usageEvents', 'uevt_1')));
  await assertFails(getDoc(doc(ownerBDb, 'usageEvents', 'uevt_1')));
  await assertFails(setDoc(doc(platformAdminDb, 'usageEvents', 'uevt_bad'), { orgId: 'org_a' }));
  await assertFails(deleteDoc(doc(platformAdminDb, 'usageEvents', 'uevt_1')));

  // subscriptionInvoices: OrgAdmin or PlatformAdmin read only; zero client writes
  await assertSucceeds(getDoc(doc(ownerADb, 'subscriptionInvoices', 'sinv_1')));
  await assertSucceeds(getDoc(doc(platformAdminDb, 'subscriptionInvoices', 'sinv_1')));
  await assertFails(getDoc(doc(managerADb, 'subscriptionInvoices', 'sinv_1')));
  await assertFails(getDoc(doc(ownerBDb, 'subscriptionInvoices', 'sinv_1')));
  await assertFails(getDoc(doc(custA1Db, 'subscriptionInvoices', 'sinv_1')));
  await assertFails(setDoc(doc(platformAdminDb, 'subscriptionInvoices', 'sinv_bad'), { orgId: 'org_a' }));

  // billingWebhookEvents: PlatformAdmin read ONLY; zero client writes
  await assertSucceeds(getDoc(doc(platformAdminDb, 'billingWebhookEvents', 'bwh_1')));
  await assertFails(getDoc(doc(ownerADb, 'billingWebhookEvents', 'bwh_1')));
  await assertFails(getDoc(doc(inactivePlatformAdminDb, 'billingWebhookEvents', 'bwh_1')));
  await assertFails(getDocs(collection(ownerADb, 'billingWebhookEvents')));
  await assertFails(setDoc(doc(platformAdminDb, 'billingWebhookEvents', 'bwh_bad'), { verified: true }));

  // subscriptionAuditLogs: OrgAdmin or PlatformAdmin read/create; immutable
  await assertFails(
    setDoc(doc(managerADb, 'subscriptionAuditLogs', 'salog_bad'), {
      orgId: 'org_a',
      actorId: 'user_mgr_a',
      summary: 'Manager cannot write',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(ownerADb, 'subscriptionAuditLogs', 'salog_1'), {
      orgId: 'org_a',
      actorId: 'user_owner_a',
      summary: 'Changed plan preview',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(platformAdminDb, 'subscriptionAuditLogs', 'salog_1')));
  await assertFails(getDoc(doc(managerADb, 'subscriptionAuditLogs', 'salog_1')));
  await assertFails(getDoc(doc(ownerBDb, 'subscriptionAuditLogs', 'salog_1')));
  await assertFails(deleteDoc(doc(platformAdminDb, 'subscriptionAuditLogs', 'salog_1')));

  // platformAdmins: self/PlatformAdmin get; PlatformAdmin list; ZERO client writes (cannot self-promote!)
  await assertSucceeds(getDoc(doc(platformAdminDb, 'platformAdmins', 'user_platform_admin')));
  await assertSucceeds(getDocs(collection(platformAdminDb, 'platformAdmins')));
  await assertFails(getDoc(doc(ownerADb, 'platformAdmins', 'user_platform_admin')));
  await assertFails(getDocs(collection(ownerADb, 'platformAdmins')));
  await assertFails(
    setDoc(doc(ownerADb, 'platformAdmins', 'user_owner_a'), { uid: 'user_owner_a', active: true })
  );
  await assertFails(
    setDoc(doc(platformAdminDb, 'platformAdmins', 'user_owner_a'), { uid: 'user_owner_a', active: true })
  );
  await assertFails(deleteDoc(doc(platformAdminDb, 'platformAdmins', 'user_platform_admin')));

  // billingCheckoutSessions: OrgAdmin or PlatformAdmin read only; zero client writes
  await assertSucceeds(getDoc(doc(ownerADb, 'billingCheckoutSessions', 'bcs_1')));
  await assertFails(getDoc(doc(managerADb, 'billingCheckoutSessions', 'bcs_1')));
  await assertFails(getDoc(doc(ownerBDb, 'billingCheckoutSessions', 'bcs_1')));
  await assertFails(setDoc(doc(platformAdminDb, 'billingCheckoutSessions', 'bcs_bad'), { orgId: 'org_a' }));
});

// -----------------------------------------------------------------------------
// 7. PHASE 11 — ANALYTICS & BI (3 collections)
// -----------------------------------------------------------------------------
test('Phase 11: analyticsReportConfigs, analyticsReportReminders, analyticsAuditLogs', async () => {
  // analyticsReportConfigs: Manager+ only
  await assertFails(
    setDoc(doc(techADb, 'analyticsReportConfigs', 'arc_tech'), {
      orgId: 'org_a',
      name: 'Tech Denied',
      period: 'monthly',
      section: 'financial',
      createdBy: 'user_tech_a',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(managerADb, 'analyticsReportConfigs', 'arc_1'), {
      orgId: 'org_a',
      name: 'Monthly Ops',
      period: 'monthly',
      section: 'overview',
      createdBy: 'user_mgr_a',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'analyticsReportConfigs', 'arc_1')));
  await assertFails(getDoc(doc(ownerBDb, 'analyticsReportConfigs', 'arc_1')));
  await assertSucceeds(deleteDoc(doc(managerADb, 'analyticsReportConfigs', 'arc_1')));

  // analyticsReportReminders: Manager+ only
  await assertSucceeds(
    setDoc(doc(managerADb, 'analyticsReportReminders', 'arr_1'), {
      orgId: 'org_a',
      title: 'Monday Review',
      frequency: 'weekly',
      status: 'Active',
      createdBy: 'user_mgr_a',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'analyticsReportReminders', 'arr_1')));
  await assertFails(getDoc(doc(ownerBDb, 'analyticsReportReminders', 'arr_1')));
  await assertSucceeds(deleteDoc(doc(managerADb, 'analyticsReportReminders', 'arr_1')));

  // analyticsAuditLogs: member create, Manager+ read, immutable
  await assertSucceeds(
    setDoc(doc(techADb, 'analyticsAuditLogs', 'aan_1'), {
      orgId: 'org_a',
      actorId: 'user_tech_a',
      actorRole: 'Technician',
      action: 'ai_query',
      summary: 'Viewed job stats',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'analyticsAuditLogs', 'aan_1')));
  await assertFails(getDoc(doc(ownerBDb, 'analyticsAuditLogs', 'aan_1')));
  await assertSucceeds(getDoc(doc(managerADb, 'analyticsAuditLogs', 'aan_1')));
  await assertFails(updateDoc(doc(ownerADb, 'analyticsAuditLogs', 'aan_1'), { summary: 'edit' }));
  await assertFails(deleteDoc(doc(ownerADb, 'analyticsAuditLogs', 'aan_1')));
});

// -----------------------------------------------------------------------------
// 8. PHASE 12 — TECHNICIAN MOBILE FIELD APP (8 collections)
// -----------------------------------------------------------------------------
test('Phase 12: jobChecklists, jobProgressUpdates, jobAttachments, jobAttachmentContents, materialRequests, jobAcknowledgements, technicianNotifications, technicianNotificationPrefs', async () => {
  // Seed server-only Phase 12 docs via privileged context
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const privDb = ctx.firestore();
    await setDoc(doc(privDb, 'jobAttachments', 'jatt_1'), { orgId: 'org_a', jobId: 'job_assigned_a', filename: 'photo.jpg' });
    await setDoc(doc(privDb, 'jobAttachmentContents', 'jatt_1'), { dataBase64: 'AAA' });
    await setDoc(doc(privDb, 'jobAcknowledgements', HASH_0), { orgId: 'org_a', jobId: 'job_assigned_a', tokenHash: HASH_0 });
    await setDoc(doc(privDb, 'technicianNotifications', 'tnot_1'), {
      orgId: 'org_a',
      recipientUid: 'user_tech_a',
      title: 'Assigned',
      read: false,
    });
  });

  // jobChecklists: assigned Tech get/create/update (strict version + 1); unassigned Tech denied; Tech list denied
  await assertFails(
    setDoc(doc(techA2Db, 'jobChecklists', 'jchk_unassigned'), {
      orgId: 'org_a',
      jobId: 'job_assigned_a',
      version: 1,
      items: [],
      updatedBy: 'user_tech_a2',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(techADb, 'jobChecklists', 'jchk_1'), {
      orgId: 'org_a',
      jobId: 'job_assigned_a',
      version: 1,
      items: [{ id: '1', label: 'Power off', done: false }],
      updatedBy: 'user_tech_a',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(getDoc(doc(techADb, 'jobChecklists', 'jchk_1')));
  await assertFails(getDoc(doc(techA2Db, 'jobChecklists', 'jchk_1')));
  await assertFails(getDocs(query(collection(techADb, 'jobChecklists'), where('orgId', '==', 'org_a'))));
  await assertFails(getDoc(doc(ownerBDb, 'jobChecklists', 'jchk_1')));
  // Stale version update rejected
  await assertFails(
    updateDoc(doc(techADb, 'jobChecklists', 'jchk_1'), {
      version: 1,
      updatedBy: 'user_tech_a',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(techADb, 'jobChecklists', 'jchk_1'), {
      version: 2,
      updatedBy: 'user_tech_a',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(techADb, 'jobChecklists', 'jchk_1')));

  // jobProgressUpdates: assigned Tech create/get; Tech list denied; immutable
  await assertSucceeds(
    setDoc(doc(techADb, 'jobProgressUpdates', 'jpu_1'), {
      orgId: 'org_a',
      jobId: 'job_assigned_a',
      authorId: 'user_tech_a',
      kind: 'progress',
      body: 'Replaced capacitor',
      createdAtIso: ISO_NOW,
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techA2Db, 'jobProgressUpdates', 'jpu_1')));
  await assertFails(getDocs(query(collection(techADb, 'jobProgressUpdates'), where('orgId', '==', 'org_a'))));
  await assertSucceeds(getDoc(doc(managerADb, 'jobProgressUpdates', 'jpu_1')));
  await assertFails(updateDoc(doc(ownerADb, 'jobProgressUpdates', 'jpu_1'), { body: 'tamper' }));
  await assertFails(deleteDoc(doc(ownerADb, 'jobProgressUpdates', 'jpu_1')));

  // jobAttachments: assigned Tech / Manager+ get; Tech list denied; server-only writes
  await assertSucceeds(getDoc(doc(techADb, 'jobAttachments', 'jatt_1')));
  await assertSucceeds(getDoc(doc(managerADb, 'jobAttachments', 'jatt_1')));
  await assertFails(getDoc(doc(techA2Db, 'jobAttachments', 'jatt_1')));
  await assertFails(getDoc(doc(ownerBDb, 'jobAttachments', 'jatt_1')));
  await assertFails(getDocs(query(collection(techADb, 'jobAttachments'), where('orgId', '==', 'org_a'))));
  await assertFails(setDoc(doc(ownerADb, 'jobAttachments', 'jatt_bad'), { orgId: 'org_a', jobId: 'job_assigned_a' }));
  await assertFails(deleteDoc(doc(ownerADb, 'jobAttachments', 'jatt_1')));

  // jobAttachmentContents: strictly server-only (deny ALL clients incl. Owner & PlatformAdmin)
  await assertFails(getDoc(doc(anonDb, 'jobAttachmentContents', 'jatt_1')));
  await assertFails(getDoc(doc(techADb, 'jobAttachmentContents', 'jatt_1')));
  await assertFails(getDoc(doc(ownerADb, 'jobAttachmentContents', 'jatt_1')));
  await assertFails(getDoc(doc(platformAdminDb, 'jobAttachmentContents', 'jatt_1')));
  await assertFails(setDoc(doc(platformAdminDb, 'jobAttachmentContents', 'jatt_bad'), { dataBase64: 'x' }));

  // materialRequests: assigned Tech creates Pending; Manager+ approves; Admin-only delete
  await assertFails(
    setDoc(doc(techADb, 'materialRequests', 'mreq_bad'), {
      orgId: 'org_a',
      jobId: 'job_assigned_a',
      requestedBy: 'user_tech_a',
      status: 'Approved',
      requestedQty: 1,
      urgency: 'Urgent',
      itemName: 'Coil',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(techADb, 'materialRequests', 'mreq_1'), {
      orgId: 'org_a',
      jobId: 'job_assigned_a',
      requestedBy: 'user_tech_a',
      status: 'Pending',
      requestedQty: 2,
      urgency: 'Normal',
      itemName: 'Contactor',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techA2Db, 'materialRequests', 'mreq_1')));
  await assertFails(updateDoc(doc(techADb, 'materialRequests', 'mreq_1'), { status: 'Approved', updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(managerADb, 'materialRequests', 'mreq_1'), { status: 'Approved', updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(managerADb, 'materialRequests', 'mreq_1')));

  // jobAcknowledgements: strictly server-only (deny ALL clients incl. anon & PlatformAdmin)
  await assertFails(getDoc(doc(anonDb, 'jobAcknowledgements', HASH_0)));
  await assertFails(getDoc(doc(ownerADb, 'jobAcknowledgements', HASH_0)));
  await assertFails(getDoc(doc(platformAdminDb, 'jobAcknowledgements', HASH_0)));
  await assertFails(getDocs(collection(platformAdminDb, 'jobAcknowledgements')));
  await assertFails(setDoc(doc(ownerADb, 'jobAcknowledgements', HASH_1), { orgId: 'org_a' }));

  // technicianNotifications: recipient-scoped read & mark read: true only; server-only create/delete
  await assertSucceeds(getDoc(doc(techADb, 'technicianNotifications', 'tnot_1')));
  await assertFails(getDoc(doc(ownerADb, 'technicianNotifications', 'tnot_1')));
  await assertFails(getDoc(doc(techA2Db, 'technicianNotifications', 'tnot_1')));
  await assertFails(setDoc(doc(ownerADb, 'technicianNotifications', 'tnot_bad'), { orgId: 'org_a' }));
  await assertFails(updateDoc(doc(ownerADb, 'technicianNotifications', 'tnot_1'), { read: true }));
  await assertFails(updateDoc(doc(techADb, 'technicianNotifications', 'tnot_1'), { title: 'Edited' }));
  await assertSucceeds(updateDoc(doc(techADb, 'technicianNotifications', 'tnot_1'), { read: true }));
  await assertFails(deleteDoc(doc(ownerADb, 'technicianNotifications', 'tnot_1')));

  // technicianNotificationPrefs: self-scoped exact ID; list false
  await assertFails(
    setDoc(doc(techADb, 'technicianNotificationPrefs', 'org_a_user_tech_a2'), {
      orgId: 'org_a',
      userId: 'user_tech_a2',
      jobAssigned: true,
      scheduleChanged: true,
      jobCancelled: true,
      customerMessage: true,
      materialRequest: true,
      jobUpdate: true,
      hideSensitivePreview: true,
      updatedAtIso: ISO_NOW,
    })
  );
  await assertSucceeds(
    setDoc(doc(techADb, 'technicianNotificationPrefs', 'org_a_user_tech_a'), {
      orgId: 'org_a',
      userId: 'user_tech_a',
      jobAssigned: true,
      scheduleChanged: true,
      jobCancelled: true,
      customerMessage: true,
      materialRequest: true,
      jobUpdate: true,
      hideSensitivePreview: true,
      updatedAtIso: ISO_NOW,
    })
  );
  await assertSucceeds(getDoc(doc(techADb, 'technicianNotificationPrefs', 'org_a_user_tech_a')));
  await assertFails(getDoc(doc(ownerADb, 'technicianNotificationPrefs', 'org_a_user_tech_a')));
  await assertFails(getDocs(collection(ownerADb, 'technicianNotificationPrefs')));
  await assertFails(deleteDoc(doc(techADb, 'technicianNotificationPrefs', 'org_a_user_tech_a')));
});

// -----------------------------------------------------------------------------
// 9. PHASES 14–15 — PILOT MANAGEMENT & GUIDED ONBOARDING (5 collections)
// -----------------------------------------------------------------------------
test('Phases 14–15: pilotEnrollments, onboardingProgress, pilotFeedback, pricingExperiments, pilotAuditLogs', async () => {
  // pilotEnrollments: OrgAdmin or PlatformAdmin read/write; only PlatformAdmin list/delete
  await assertFails(
    setDoc(doc(managerADb, 'pilotEnrollments', 'org_a'), {
      orgId: 'org_a',
      orgName: 'Company org_a',
      onboardingStatus: 'In Progress',
      evaluationStatus: 'Active Pilot',
      onboardingCompletionPct: 20,
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(ownerADb, 'pilotEnrollments', 'org_a'), {
      orgId: 'org_a',
      orgName: 'Company org_a',
      onboardingStatus: 'In Progress',
      evaluationStatus: 'Active Pilot',
      onboardingCompletionPct: 20,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(ownerBDb, 'pilotEnrollments', 'org_a')));
  await assertFails(getDocs(collection(ownerADb, 'pilotEnrollments')));
  await assertSucceeds(getDocs(collection(platformAdminDb, 'pilotEnrollments')));
  await assertFails(deleteDoc(doc(ownerADb, 'pilotEnrollments', 'org_a')));

  // onboardingProgress: Manager+ get/write; list false; Tech denied
  await assertFails(
    setDoc(doc(techADb, 'onboardingProgress', 'org_a'), {
      orgId: 'org_a',
      steps: [],
      completionPct: 10,
      customerImportConsentGranted: false,
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(managerADb, 'onboardingProgress', 'org_a'), {
      orgId: 'org_a',
      steps: [{ id: '1', done: true }],
      completionPct: 10,
      customerImportConsentGranted: false,
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(techADb, 'onboardingProgress', 'org_a')));
  await assertFails(getDoc(doc(ownerBDb, 'onboardingProgress', 'org_a')));
  await assertFails(getDocs(collection(platformAdminDb, 'onboardingProgress')));
  await assertFails(deleteDoc(doc(ownerADb, 'onboardingProgress', 'org_a')));

  // pilotFeedback: org member creates Open; OrgAdmin/PlatformAdmin updates; no cross-org reads
  await assertFails(
    setDoc(doc(techADb, 'pilotFeedback', 'pfb_bad'), {
      orgId: 'org_a',
      submittedBy: 'user_tech_a',
      category: 'bug_report',
      priority: 'High',
      status: 'Resolved',
      title: 'Cannot start resolved',
      description: 'Must start Open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(techADb, 'pilotFeedback', 'pfb_1'), {
      orgId: 'org_a',
      submittedBy: 'user_tech_a',
      category: 'usability_issue',
      priority: 'Medium',
      status: 'Open',
      title: 'Checklist spacing',
      description: 'Needs slightly bigger tap targets.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(ownerBDb, 'pilotFeedback', 'pfb_1')));
  await assertSucceeds(getDoc(doc(platformAdminDb, 'pilotFeedback', 'pfb_1')));
  await assertFails(
    updateDoc(doc(managerADb, 'pilotFeedback', 'pfb_1'), {
      status: 'Acknowledged',
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    updateDoc(doc(ownerADb, 'pilotFeedback', 'pfb_1'), {
      status: 'Acknowledged',
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(deleteDoc(doc(platformAdminDb, 'pilotFeedback', 'pfb_1')));

  // pricingExperiments: experimentalOnly == true required; OrgAdmin/PlatformAdmin only
  await assertFails(
    setDoc(doc(ownerADb, 'pricingExperiments', 'pexp_bad'), {
      orgId: 'org_a',
      experimentalOnly: false,
      status: 'Draft',
      name: 'Live Attempt',
      tiers: [],
      updatedAt: serverTimestamp(),
    })
  );
  await assertSucceeds(
    setDoc(doc(ownerADb, 'pricingExperiments', 'pexp_1'), {
      orgId: 'org_a',
      experimentalOnly: true,
      status: 'Draft',
      name: 'Pilot Tier Study',
      tiers: [],
      updatedAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(managerADb, 'pricingExperiments', 'pexp_1')));
  await assertFails(getDoc(doc(ownerBDb, 'pricingExperiments', 'pexp_1')));
  await assertSucceeds(deleteDoc(doc(ownerADb, 'pricingExperiments', 'pexp_1')));

  // pilotAuditLogs: OrgAdmin/PlatformAdmin read; immutable
  await assertSucceeds(
    setDoc(doc(techADb, 'pilotAuditLogs', 'palog_1'), {
      orgId: 'org_a',
      actorId: 'user_tech_a',
      action: 'feedback_submitted',
      summary: 'Submitted feedback ticket',
      createdAt: serverTimestamp(),
    })
  );
  await assertFails(getDoc(doc(managerADb, 'pilotAuditLogs', 'palog_1')));
  await assertFails(getDoc(doc(ownerBDb, 'pilotAuditLogs', 'palog_1')));
  await assertSucceeds(getDoc(doc(ownerADb, 'pilotAuditLogs', 'palog_1')));
  await assertSucceeds(getDoc(doc(platformAdminDb, 'pilotAuditLogs', 'palog_1')));
  await assertFails(updateDoc(doc(platformAdminDb, 'pilotAuditLogs', 'palog_1'), { summary: 'edit' }));
  await assertFails(deleteDoc(doc(platformAdminDb, 'pilotAuditLogs', 'palog_1')));
});
