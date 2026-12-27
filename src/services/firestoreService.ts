import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { makeSafeId, offsetDateIso, todayIso } from '../lib/format';
import type { ScheduleConflict } from '../lib/scheduling';
import type {
  Activity,
  AiActionProposal,
  AiConversation,
  AiDataSourceRef,
  AiMessage,
  AiReportResult,
  AiReportType,
  AiSafeActionType,
  AiSettings,
  AiUsageLog,
  AiUsageMeta,
  AiUsageSummary,
  AiWritingResult,
  AiWritingType,
  Appointment,
  Customer,
  CustomerInvitation,
  CustomerMessage,
  CustomerMessageCategory,
  CustomerNotification,
  CustomerNotificationPrefs,
  CustomerPortalAccount,
  CustomerPortalActivity,
  CustomerPortalConfig,
  CustomerPortalPublicOrg,
  CustomerRequestType,
  CustomerSafeAppointment,
  CustomerSafeEstimate,
  CustomerSafeInvoice,
  CustomerSafeJob,
  CustomerServiceRequest,
  DateFormatOption,
  Estimate,
  Invoice,
  Job,
  Lead,
  Membership,
  Organization,
  OrgRole,
  Subscription,
  SupportedCurrency,
  UserProfile,
  ContractorWebsite,
  PublicWebsiteSnapshot,
  WebsiteAiContentType,
  WebsiteAiDraft,
  WebsiteAnalyticsSummary,
  WebsiteAuditLog,
  WebsiteContent,
  WebsiteCustomDomainConfig,
  WebsiteLeadSubmission,
  WebsitePermissionsConfig,
  WebsitePlanEntitlements,
  WebsiteTemplateId,
  MarketingAiContentType,
  MarketingAnalyticsSummary,
  MarketingAudienceMember,
  MarketingAuditLog,
  MarketingCampaign,
  MarketingCampaignStatus,
  MarketingCampaignType,
  MarketingChannel,
  MarketingChannelStatus,
  MarketingConsentState,
  MarketingMessage,
  MarketingPreference,
  MarketingSegment,
  MarketingSegmentRule,
  MarketingWorkflow,
  MarketingWorkflowAction,
  MarketingWorkflowConditions,
  MarketingWorkflowTrigger,
  InventoryAiTaskType,
  InventoryAuditLog,
  InventoryCategory,
  InventoryDashboardSummary,
  InventoryItem,
  InventoryReportsSummary,
  JobMaterial,
  LowStockAlert,
  PurchaseOrder,
  PurchaseOrderStatus,
  SafeInventoryItemForTech,
  StockMovement,
  StockMovementType,
  Supplier,
  SupplierStatus,
  EntitlementFeatureKey,
  OrgBillingOverviewResponse,
  SaasAdminOverviewResponse,
  SubscriptionAuditLog,
  SubscriptionEntitlements,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
  SubscriptionStatus,
  AnalyticsAiQueryResponse,
  AnalyticsAuditLog,
  AnalyticsFilters,
  AnalyticsOverviewResponse,
  AnalyticsPeriod,
  AnalyticsReportConfig,
  AnalyticsReportReminder,
  JobAcknowledgementSummary,
  JobAttachment,
  JobAttachmentKind,
  JobChecklist,
  JobChecklistItem,
  JobProgressUpdate,
  JobProgressUpdateKind,
  JobStatus,
  MaterialRequest,
  MaterialRequestStatus,
  MaterialRequestUrgency,
  OfflineSyncItemResult,
  OfflineSyncOperation,
  TechnicianDashboardResponse,
  TechnicianJobDetailResponse,
  TechnicianNotificationPrefs,
  ProductionReadinessOverview,
  OnboardingProgress,
  OnboardingStepState,
  PilotEnrollment,
  PilotEvaluationStatus,
  PilotFeedback,
  PilotFeedbackCategory,
  PilotFeedbackPriority,
  PilotFeedbackStatus,
  PilotOnboardingStatus,
  PilotOverviewResponse,
  PricingExperiment,
  PricingExperimentTier,
} from '../types/domain';

// Clean undefined values so Firestore never rejects payloads with undefined fields
function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val !== undefined) out[key] = val;
  }
  return out;
}

export class ScheduleConflictError extends Error {
  conflicts: ScheduleConflict[];
  status: number;
  constructor(message: string, conflicts: ScheduleConflict[], status = 409) {
    super(message);
    this.name = 'ScheduleConflictError';
    this.conflicts = conflicts;
    this.status = status;
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function ensureUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<UserProfile> {
  if (!params.uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(params.uid)) {
    throw new Error('Invalid authenticated user identifier.');
  }
  const existing = await getUserProfile(params.uid);
  if (existing) return existing;
  const path = `users/${params.uid}`;
  const safeEmail = (params.email || '').trim().slice(0, 200);
  const safeDisplayName = (
    params.displayName ||
    safeEmail.split('@')[0] ||
    'User'
  )
    .trim()
    .slice(0, 120);
  const data = {
    uid: params.uid,
    email: safeEmail,
    displayName: safeDisplayName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', params.uid), data);
    return {
      uid: data.uid,
      email: data.email,
      displayName: data.displayName,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchUserMemberships(uid: string): Promise<Membership[]> {
  const path = 'memberships';
  try {
    const q = query(collection(db, 'memberships'), where('userId', '==', uid), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Membership, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchOrganization(orgId: string): Promise<Organization | null> {
  const path = `organizations/${orgId}`;
  try {
    const snap = await getDoc(doc(db, 'organizations', orgId));
    return snap.exists() ? (snap.data() as Organization) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createOrganizationWorkspace(params: {
  uid: string;
  email: string;
  displayName: string;
  orgName: string;
  trade?: string;
  businessEmail?: string;
  phone?: string;
  country?: string;
  state?: string;
  city?: string;
  currency?: SupportedCurrency;
  timeZone?: string;
  dateFormat?: DateFormatOption;
  taxLabel?: string;
  defaultTaxRate?: number;
}): Promise<{ org: Organization; membership: Membership }> {
  if (!params.uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(params.uid)) {
    throw new Error('Invalid authenticated user identifier.');
  }
  const safeOrgName = params.orgName.trim().slice(0, 140);
  if (safeOrgName.length < 2) {
    throw new Error('Organization name must be at least 2 characters.');
  }
  const safeEmail = (params.email || '').trim().slice(0, 200);
  const safeDisplayName = (params.displayName || safeEmail.split('@')[0] || 'Owner')
    .trim()
    .slice(0, 120);

  const orgId = makeSafeId('org');
  const membershipId = `${orgId}_${params.uid}`;
  const batch = writeBatch(db);
  const safeTaxRate = Math.max(0, Math.min(100, Number(params.defaultTaxRate ?? 0) || 0));

  const orgPayload = stripUndefined({
    id: orgId,
    name: safeOrgName,
    trade: (params.trade || 'HVAC').slice(0, 80),
    email: (params.businessEmail || safeEmail).trim().slice(0, 200),
    phone: (params.phone || '').trim().slice(0, 40),
    country: (params.country || 'United States').slice(0, 80),
    state: (params.state || 'Texas').slice(0, 80),
    city: (params.city || 'Austin').slice(0, 80),
    currency: params.currency || 'USD',
    timeZone: (params.timeZone || 'America/Chicago').slice(0, 80),
    dateFormat: params.dateFormat || 'MM/DD/YYYY',
    taxLabel: (params.taxLabel || 'Sales Tax').trim().slice(0, 40),
    defaultTaxRate: safeTaxRate,
    estimatePrefix: 'EST',
    invoicePrefix: 'INV',
    defaultTerms:
      'Estimate valid for 30 days. Work scheduled upon approval. Configure your local tax rate in Settings before issuing final quotes.',
    ownerId: params.uid,
    demoDataLoaded: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const membershipPayload = {
    orgId,
    userId: params.uid,
    role: 'Owner' as OrgRole,
    displayName: safeDisplayName,
    email: safeEmail,
    title: 'Owner',
    status: 'Active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const subscriptionPayload = {
    orgId,
    plan: 'Starter' as const,
    billingCycle: 'Monthly' as const,
    status: 'Trial' as const,
    billingMode: 'Development Preview' as const,
    currency: params.currency || 'USD',
    updatedAt: serverTimestamp(),
  };

  const userRef = doc(db, 'users', params.uid);
  const existingUser = await getUserProfile(params.uid);

  batch.set(doc(db, 'organizations', orgId), orgPayload);
  batch.set(doc(db, 'memberships', membershipId), membershipPayload);
  batch.set(doc(db, 'subscriptions', orgId), subscriptionPayload);

  if (existingUser) {
    batch.update(userRef, { activeOrgId: orgId, updatedAt: serverTimestamp() });
  } else {
    batch.set(userRef, {
      uid: params.uid,
      email: safeEmail,
      displayName: safeDisplayName,
      activeOrgId: orgId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `organizations/${orgId}`);
  }

  await logActivity({
    orgId,
    actorId: params.uid,
    actorName: membershipPayload.displayName,
    category: 'settings',
    message: `Created organization workspace "${orgPayload.name as string}".`,
  });

  return {
    org: orgPayload as unknown as Organization,
    membership: { id: membershipId, ...membershipPayload },
  };
}

export async function updateOrganization(
  orgId: string,
  patch: Partial<Organization>
): Promise<void> {
  const path = `organizations/${orgId}`;
  try {
    const allowed: Record<string, unknown> = stripUndefined({
      name: patch.name?.slice(0, 140),
      trade: patch.trade?.slice(0, 80),
      phone: patch.phone?.slice(0, 40),
      email: patch.email?.slice(0, 200),
      address: patch.address?.slice(0, 240),
      city: patch.city?.slice(0, 80),
      state: patch.state?.slice(0, 80),
      postalCode: patch.postalCode?.slice(0, 24),
      country: patch.country?.slice(0, 80),
      currency: patch.currency,
      timeZone: patch.timeZone?.slice(0, 80),
      dateFormat: patch.dateFormat,
      taxLabel: patch.taxLabel?.slice(0, 40),
      defaultTaxRate: patch.defaultTaxRate,
      estimatePrefix: patch.estimatePrefix?.slice(0, 16),
      invoicePrefix: patch.invoicePrefix?.slice(0, 16),
      defaultTerms: patch.defaultTerms?.slice(0, 2000),
      demoDataLoaded: patch.demoDataLoaded,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'organizations', orgId), allowed);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchSubscription(orgId: string): Promise<Subscription | null> {
  const path = `subscriptions/${orgId}`;
  try {
    const snap = await getDoc(doc(db, 'subscriptions', orgId));
    return snap.exists() ? (snap.data() as Subscription) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateSubscription(
  orgId: string,
  patch: Pick<Subscription, 'plan' | 'billingCycle' | 'currency'>
): Promise<void> {
  const path = `subscriptions/${orgId}`;
  try {
    await updateDoc(doc(db, 'subscriptions', orgId), {
      plan: patch.plan,
      billingCycle: patch.billingCycle,
      currency: patch.currency,
      status: 'Trial',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchOrgMembers(orgId: string): Promise<Membership[]> {
  const path = 'memberships';
  try {
    const q = query(collection(db, 'memberships'), where('orgId', '==', orgId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Membership, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addOrgMemberRecord(params: {
  orgId: string;
  displayName: string;
  email: string;
  role: Exclude<OrgRole, 'Owner'>;
  title?: string;
  phone?: string;
  skills?: string[];
  availability?: string;
}): Promise<Membership> {
  const pseudoUid = makeSafeId('member');
  const membershipId = `${params.orgId}_${pseudoUid}`;
  const path = `memberships/${membershipId}`;
  const cleanSkills = (params.skills || [])
    .map((s) => s.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 25);
  const payload = stripUndefined({
    orgId: params.orgId,
    userId: pseudoUid,
    role: params.role,
    displayName: params.displayName.trim().slice(0, 120),
    email: params.email.trim().slice(0, 200),
    phone: params.phone?.trim().slice(0, 40),
    title: (params.title || params.role).slice(0, 80),
    skills: cleanSkills.length > 0 ? cleanSkills : undefined,
    availability: params.availability?.trim().slice(0, 120),
    status: 'Invited',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  try {
    await setDoc(doc(db, 'memberships', membershipId), payload);
    return { id: membershipId, ...(payload as unknown as Omit<Membership, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMemberProfile(
  membershipId: string,
  patch: {
    displayName?: string;
    phone?: string;
    title?: string;
    skills?: string[];
    availability?: string;
    role?: Exclude<OrgRole, 'Owner'>;
    status?: 'Active' | 'Invited' | 'Suspended';
  },
  isOwnerSelf = false
): Promise<void> {
  const path = `memberships/${membershipId}`;
  const cleanSkills = patch.skills
    ? patch.skills.map((s) => s.trim().slice(0, 60)).filter(Boolean).slice(0, 25)
    : undefined;
  const data = isOwnerSelf
    ? stripUndefined({
        displayName: patch.displayName?.trim().slice(0, 120),
        phone: patch.phone?.trim().slice(0, 40),
        title: patch.title?.trim().slice(0, 80),
        skills: cleanSkills,
        availability: patch.availability?.trim().slice(0, 120),
        updatedAt: serverTimestamp(),
      })
    : stripUndefined({
        displayName: patch.displayName?.trim().slice(0, 120),
        phone: patch.phone?.trim().slice(0, 40),
        title: patch.title?.trim().slice(0, 80),
        skills: cleanSkills,
        availability: patch.availability?.trim().slice(0, 120),
        role: patch.role,
        status: patch.status,
        updatedAt: serverTimestamp(),
      });
  try {
    await updateDoc(doc(db, 'memberships', membershipId), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateMemberRole(
  membershipId: string,
  role: Exclude<OrgRole, 'Owner'>,
  status: 'Active' | 'Invited' | 'Suspended'
): Promise<void> {
  const path = `memberships/${membershipId}`;
  try {
    await updateDoc(doc(db, 'memberships', membershipId), {
      role,
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeMember(membershipId: string): Promise<void> {
  const path = `memberships/${membershipId}`;
  try {
    await deleteDoc(doc(db, 'memberships', membershipId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Generic org-scoped list fetcher
async function listOrgCollection<T extends { id: string }>(
  colName: string,
  orgId: string,
  maxDocs = 150
): Promise<T[]> {
  try {
    const q = query(collection(db, colName), where('orgId', '==', orgId), limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colName);
  }
}

async function listTechnicianJobs(orgId: string, uid: string, maxDocs = 150): Promise<Job[]> {
  try {
    const q = query(
      collection(db, 'jobs'),
      where('orgId', '==', orgId),
      where('assignedTechIds', 'array-contains', uid),
      limit(maxDocs)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as Job);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'jobs');
  }
}

export async function fetchAllOrgData(
  orgId: string,
  opts?: { role?: OrgRole; uid?: string }
) {
  const jobsPromise =
    opts?.role === 'Technician' && opts.uid
      ? listTechnicianJobs(orgId, opts.uid)
      : listOrgCollection<Job>('jobs', orgId);

  const [customers, leads, jobs, appointments, estimates, invoices, activities, members, subscription] =
    await Promise.all([
      listOrgCollection<Customer>('customers', orgId),
      listOrgCollection<Lead>('leads', orgId),
      jobsPromise,
      listOrgCollection<Appointment>('appointments', orgId),
      listOrgCollection<Estimate>('estimates', orgId),
      listOrgCollection<Invoice>('invoices', orgId),
      listOrgCollection<Activity>('activities', orgId, 60),
      fetchOrgMembers(orgId),
      fetchSubscription(orgId),
    ]);

  // Client-side sort newest first to avoid requiring composite Firestore indexes
  const toMs = (v: unknown) => {
    if (v && typeof v === 'object' && 'toMillis' in v && typeof (v as { toMillis: () => number }).toMillis === 'function') {
      return (v as { toMillis: () => number }).toMillis();
    }
    return 0;
  };
  activities.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));

  return { customers, leads, jobs, appointments, estimates, invoices, activities, members, subscription };
}

export async function logActivity(params: {
  orgId: string;
  actorId: string;
  actorName: string;
  category: Activity['category'];
  message: string;
}): Promise<void> {
  const id = makeSafeId('act');
  try {
    await setDoc(doc(db, 'activities', id), {
      orgId: params.orgId,
      actorId: params.actorId,
      actorName: params.actorName.slice(0, 120),
      category: params.category,
      message: params.message.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Activity log failed:', err);
  }
}

// Customers CRUD
export async function createCustomer(
  data: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('cust');
  try {
    await setDoc(
      doc(db, 'customers', id),
      stripUndefined({ ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
    );
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `customers/${id}`);
  }
}

export async function updateCustomer(
  id: string,
  patch: Partial<Customer>
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'customers', id),
      stripUndefined({
        name: patch.name,
        company: patch.company,
        type: patch.type,
        status: patch.status,
        email: patch.email,
        phone: patch.phone,
        address: patch.address,
        city: patch.city,
        state: patch.state,
        postalCode: patch.postalCode,
        equipmentSummary: patch.equipmentSummary,
        notes: patch.notes,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `customers/${id}`);
  }
}

export async function deleteCustomer(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'customers', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `customers/${id}`);
  }
}

// Leads CRUD
export async function createLead(
  data: Omit<Lead, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('lead');
  try {
    await setDoc(
      doc(db, 'leads', id),
      stripUndefined({ ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
    );
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `leads/${id}`);
  }
}

export async function updateLead(id: string, patch: Partial<Lead>): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'leads', id),
      stripUndefined({
        name: patch.name,
        company: patch.company,
        email: patch.email,
        phone: patch.phone,
        address: patch.address,
        source: patch.source,
        serviceType: patch.serviceType,
        enquirySummary: patch.enquirySummary,
        priority: patch.priority,
        followUpDate: patch.followUpDate,
        status: patch.status,
        assignedToName: patch.assignedToName,
        estimatedValue: patch.estimatedValue,
        notes: patch.notes,
        activityNotes: patch.activityNotes?.slice(0, 40),
        convertedCustomerId: patch.convertedCustomerId,
        convertedJobId: patch.convertedJobId,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leads/${id}`);
  }
}

export async function convertLeadOnServer(params: {
  leadId: string;
  orgId: string;
  token: string;
  createLinkedJob?: boolean;
}): Promise<{ converted: boolean; customerId: string; jobId: string | null; jobNumber: string | null }> {
  const resp = await fetch(`/api/leads/${encodeURIComponent(params.leadId)}/convert`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      orgId: params.orgId,
      createLinkedJob: Boolean(params.createLinkedJob),
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || 'Server rejected lead conversion.');
  }
  return data;
}

export async function deleteLead(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'leads', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `leads/${id}`);
  }
}

// Jobs CRUD
export async function createJob(
  data: Omit<Job, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('job');
  try {
    await setDoc(
      doc(db, 'jobs', id),
      stripUndefined({ ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
    );
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `jobs/${id}`);
  }
}

export async function updateJob(
  id: string,
  patch: Partial<Job>,
  technicianOnly = false
): Promise<void> {
  try {
    const payload = technicianOnly
      ? stripUndefined({
          status: patch.status,
          completionNotes: patch.completionNotes,
          updatedAt: serverTimestamp(),
        })
      : stripUndefined({
          title: patch.title,
          customerId: patch.customerId,
          customerName: patch.customerName,
          description: patch.description,
          location: patch.location,
          priority: patch.priority,
          status: patch.status,
          assignedTechName: patch.assignedTechName,
          scheduledDate: patch.scheduledDate,
          completionNotes: patch.completionNotes,
          updatedAt: serverTimestamp(),
        });
    await updateDoc(doc(db, 'jobs', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `jobs/${id}`);
  }
}

export async function deleteJob(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'jobs', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `jobs/${id}`);
  }
}

export interface ServerJobPayload {
  orgId: string;
  customerId?: string;
  customerName?: string;
  leadId?: string;
  estimateId?: string;
  title: string;
  serviceCategory?: string;
  description?: string;
  location?: string;
  priority: Job['priority'];
  status?: Job['status'];
  statusNote?: string;
  assignedTechIds?: string[];
  scheduledDate?: string;
  startTime?: string;
  endTime?: string;
  scheduledStart?: string;
  scheduledEnd?: string;
  estimatedDurationMinutes?: number;
  internalNotes?: string;
  completionNotes?: string;
  overrideConflict?: boolean;
  overrideReason?: string;
}

async function callSchedulingApi<T>(
  url: string,
  method: 'POST' | 'PATCH',
  token: string,
  body: Record<string, unknown>
): Promise<T> {
  const resp = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    const message = typeof data.error === 'string' ? data.error : `Request failed (${resp.status}).`;
    if (resp.status === 409 && Array.isArray(data.conflicts)) {
      throw new ScheduleConflictError(message, data.conflicts as ScheduleConflict[], 409);
    }
    throw new Error(message);
  }
  return data as T;
}

export async function createJobOnServer(
  token: string,
  payload: ServerJobPayload
): Promise<{
  id: string;
  jobNumber: string;
  status: string;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  conflictOverridden: boolean;
}> {
  return callSchedulingApi('/api/jobs', 'POST', token, payload as unknown as Record<string, unknown>);
}

export async function createJobFromEstimateOnServer(
  token: string,
  estimateId: string,
  payload: Partial<ServerJobPayload> & { orgId: string }
): Promise<{
  id: string;
  jobNumber: string;
  status: string;
  conflictOverridden: boolean;
}> {
  return callSchedulingApi(
    `/api/jobs/from-estimate/${encodeURIComponent(estimateId)}`,
    'POST',
    token,
    payload as unknown as Record<string, unknown>
  );
}

export async function updateJobOnServer(
  token: string,
  jobId: string,
  payload: Partial<ServerJobPayload>
): Promise<{ id: string; updated: boolean; status?: string; conflictOverridden?: boolean }> {
  return callSchedulingApi(
    `/api/jobs/${encodeURIComponent(jobId)}`,
    'PATCH',
    token,
    payload as unknown as Record<string, unknown>
  );
}

export async function scheduleJobOnServer(
  token: string,
  jobId: string,
  payload: {
    scheduledDate: string;
    startTime: string;
    endTime: string;
    assignedTechIds?: string[];
    status?: Job['status'];
    overrideConflict?: boolean;
    overrideReason?: string;
  }
): Promise<{
  id: string;
  scheduledDate: string;
  scheduledStart: string;
  scheduledEnd: string;
  conflictOverridden: boolean;
}> {
  return callSchedulingApi(
    `/api/jobs/${encodeURIComponent(jobId)}/schedule`,
    'POST',
    token,
    payload as unknown as Record<string, unknown>
  );
}

// Appointments CRUD
export interface ServerAppointmentPayload {
  orgId: string;
  title: string;
  customerId?: string;
  customerName?: string;
  jobId?: string;
  priority?: Appointment['priority'];
  assignedTechIds?: string[];
  assignedTechName?: string;
  date: string;
  startTime: string;
  endTime: string;
  location?: string;
  status?: Appointment['status'];
  notes?: string;
  overrideConflict?: boolean;
  overrideReason?: string;
}

export async function createAppointmentOnServer(
  token: string,
  payload: ServerAppointmentPayload
): Promise<{ id: string; startAtUtc: string; endAtUtc: string; conflictOverridden: boolean }> {
  return callSchedulingApi(
    '/api/appointments',
    'POST',
    token,
    payload as unknown as Record<string, unknown>
  );
}

export async function updateAppointmentOnServer(
  token: string,
  appointmentId: string,
  payload: Partial<ServerAppointmentPayload>
): Promise<{ id: string; updated: boolean; conflictOverridden: boolean }> {
  return callSchedulingApi(
    `/api/appointments/${encodeURIComponent(appointmentId)}`,
    'PATCH',
    token,
    payload as unknown as Record<string, unknown>
  );
}

export async function createAppointment(
  data: Omit<Appointment, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('appt');
  try {
    await setDoc(
      doc(db, 'appointments', id),
      stripUndefined({ ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
    );
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `appointments/${id}`);
  }
}

export async function updateAppointment(
  id: string,
  patch: Partial<Appointment>,
  technicianOnly = false
): Promise<void> {
  try {
    const payload = technicianOnly
      ? stripUndefined({
          status: patch.status,
          notes: patch.notes,
          updatedAt: serverTimestamp(),
        })
      : stripUndefined({
          title: patch.title,
          customerId: patch.customerId,
          customerName: patch.customerName,
          jobId: patch.jobId,
          assignedTechName: patch.assignedTechName,
          date: patch.date,
          startTime: patch.startTime,
          endTime: patch.endTime,
          location: patch.location,
          status: patch.status,
          notes: patch.notes,
          updatedAt: serverTimestamp(),
        });
    await updateDoc(doc(db, 'appointments', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${id}`);
  }
}

export async function deleteAppointment(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'appointments', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `appointments/${id}`);
  }
}

// Estimates CRUD
export async function createEstimate(
  data: Omit<Estimate, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('est');
  try {
    await setDoc(
      doc(db, 'estimates', id),
      stripUndefined({ ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
    );
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `estimates/${id}`);
  }
}

export async function updateEstimate(id: string, patch: Partial<Estimate>): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'estimates', id),
      stripUndefined({
        customerId: patch.customerId,
        customerName: patch.customerName,
        customerEmail: patch.customerEmail,
        customerAddress: patch.customerAddress,
        serviceTitle: patch.serviceTitle,
        serviceDescription: patch.serviceDescription,
        lineItems: patch.lineItems,
        subtotal: patch.subtotal,
        taxRate: patch.taxRate,
        taxLabel: patch.taxLabel,
        taxAmount: patch.taxAmount,
        total: patch.total,
        validUntil: patch.validUntil,
        terms: patch.terms,
        status: patch.status,
        currency: patch.currency,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `estimates/${id}`);
  }
}

export async function deleteEstimate(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'estimates', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `estimates/${id}`);
  }
}

// Invoices CRUD
export async function createInvoice(
  data: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeSafeId('inv');
  try {
    await setDoc(
      doc(db, 'invoices', id),
      stripUndefined({ ...data, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
    );
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `invoices/${id}`);
  }
}

export async function updateInvoice(id: string, patch: Partial<Invoice>): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'invoices', id),
      stripUndefined({
        customerId: patch.customerId,
        customerName: patch.customerName,
        customerEmail: patch.customerEmail,
        customerAddress: patch.customerAddress,
        jobId: patch.jobId,
        jobReference: patch.jobReference,
        estimateId: patch.estimateId,
        lineItems: patch.lineItems,
        subtotal: patch.subtotal,
        taxRate: patch.taxRate,
        taxLabel: patch.taxLabel,
        taxAmount: patch.taxAmount,
        total: patch.total,
        amountPaid: patch.amountPaid,
        dueDate: patch.dueDate,
        terms: patch.terms,
        status: patch.status,
        paymentMethodNote: patch.paymentMethodNote,
        currency: patch.currency,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `invoices/${id}`);
  }
}

export async function deleteInvoice(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'invoices', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `invoices/${id}`);
  }
}

// =========================================================================
// PHASE 4: Server-Authoritative Estimates, Invoicing, Payments & Approval APIs
// =========================================================================

export interface EmailIntegrationStatus {
  configured: boolean;
  provider: string | null;
  note: string;
}

export interface EmailSendResult {
  configured: boolean;
  sent: boolean;
  provider?: string;
  messageId?: string;
  error?: string;
  mailtoUrl?: string;
}

async function callFinanceApi<T>(
  url: string,
  method: 'GET' | 'POST' | 'PATCH',
  token: string,
  body?: Record<string, unknown>
): Promise<T> {
  const resp = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${resp.status}).`);
  }
  return data as T;
}

export async function fetchEmailIntegrationStatus(token: string): Promise<EmailIntegrationStatus> {
  return callFinanceApi<EmailIntegrationStatus>('/api/integrations/email-status', 'GET', token);
}

export async function createEstimateOnServer(
  token: string,
  payload: Record<string, unknown>
): Promise<{
  id: string;
  estimateNumber: string;
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  status: string;
}> {
  return callFinanceApi('/api/estimates', 'POST', token, payload);
}

export async function updateEstimateOnServer(
  token: string,
  estimateId: string,
  payload: Record<string, unknown>
): Promise<{ id: string; updated: boolean }> {
  return callFinanceApi(`/api/estimates/${encodeURIComponent(estimateId)}`, 'PATCH', token, payload);
}

export async function duplicateEstimateOnServer(
  token: string,
  estimateId: string
): Promise<{ id: string; estimateNumber: string; status: string }> {
  return callFinanceApi(`/api/estimates/${encodeURIComponent(estimateId)}/duplicate`, 'POST', token, {});
}

export async function createEstimateApprovalLinkOnServer(
  token: string,
  estimateId: string,
  expiresInDays = 14
): Promise<{ approvalUrl: string; expiresAtIso: string; status: string }> {
  return callFinanceApi(`/api/estimates/${encodeURIComponent(estimateId)}/approval-link`, 'POST', token, {
    expiresInDays,
  });
}

export async function syncEstimateApprovalOnServer(
  token: string,
  estimateId: string
): Promise<{ synced: boolean; status: string; respondedByName?: string; customerComment?: string }> {
  return callFinanceApi(`/api/estimates/${encodeURIComponent(estimateId)}/sync-approval`, 'POST', token, {});
}

export async function sendEstimateEmailOnServer(
  token: string,
  estimateId: string,
  payload: { to?: string; approvalUrl?: string }
): Promise<EmailSendResult> {
  const resp = await fetch(`/api/estimates/${encodeURIComponent(estimateId)}/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const data = (await resp.json().catch(() => ({}))) as EmailSendResult;
  if (!resp.ok && resp.status !== 503) {
    throw new Error(data.error || `Failed to send estimate (${resp.status}).`);
  }
  return data;
}

export async function createInvoiceOnServer(
  token: string,
  payload: Record<string, unknown>
): Promise<{
  id: string;
  invoiceNumber: string;
  subtotal: number;
  discountTotal: number;
  taxAmount: number;
  total: number;
  balanceDue: number;
  status: string;
}> {
  return callFinanceApi('/api/invoices', 'POST', token, payload);
}

export async function createInvoiceFromJobOnServer(
  token: string,
  jobId: string,
  payload: Record<string, unknown>
): Promise<{
  id: string;
  invoiceNumber: string;
  total: number;
  balanceDue: number;
  status: string;
}> {
  return callFinanceApi(`/api/invoices/from-job/${encodeURIComponent(jobId)}`, 'POST', token, payload);
}

export async function createInvoiceFromEstimateOnServer(
  token: string,
  estimateId: string,
  payload: Record<string, unknown>
): Promise<{
  id: string;
  invoiceNumber: string;
  total: number;
  balanceDue: number;
  status: string;
}> {
  return callFinanceApi(`/api/invoices/from-estimate/${encodeURIComponent(estimateId)}`, 'POST', token, payload);
}

export async function updateInvoiceOnServer(
  token: string,
  invoiceId: string,
  payload: Record<string, unknown>
): Promise<{ id: string; updated: boolean }> {
  return callFinanceApi(`/api/invoices/${encodeURIComponent(invoiceId)}`, 'PATCH', token, payload);
}

export async function issueInvoiceOnServer(
  token: string,
  invoiceId: string
): Promise<{ id: string; status: string; issuedAtIso: string }> {
  return callFinanceApi(`/api/invoices/${encodeURIComponent(invoiceId)}/issue`, 'POST', token, {});
}

export async function recordInvoicePaymentOnServer(
  token: string,
  invoiceId: string,
  payload: { amount: number; date: string; method: string; reference?: string; note?: string }
): Promise<{
  payment: Record<string, unknown>;
  amountPaid: number;
  balanceDue: number;
  status: string;
}> {
  return callFinanceApi(`/api/invoices/${encodeURIComponent(invoiceId)}/payments`, 'POST', token, payload);
}

export async function voidInvoiceOnServer(
  token: string,
  invoiceId: string,
  reason: string
): Promise<{ id: string; status: 'Void'; voidedAtIso: string; voidReason: string }> {
  return callFinanceApi(`/api/invoices/${encodeURIComponent(invoiceId)}/void`, 'POST', token, { reason });
}

export async function sendInvoiceEmailOnServer(
  token: string,
  invoiceId: string,
  payload: { to?: string }
): Promise<EmailSendResult> {
  const resp = await fetch(`/api/invoices/${encodeURIComponent(invoiceId)}/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const data = (await resp.json().catch(() => ({}))) as EmailSendResult;
  if (!resp.ok && resp.status !== 503) {
    throw new Error(data.error || `Failed to send invoice (${resp.status}).`);
  }
  return data;
}

// Explicitly-triggered, single-run Texas HVAC fictional demonstration dataset (<= 10 writes)
export async function loadTexasDemoData(params: {
  orgId: string;
  actorId: string;
  actorName: string;
  currency: SupportedCurrency;
}): Promise<void> {
  const { orgId, actorId, actorName, currency } = params;
  const batch = writeBatch(db);

  const cust1Id = makeSafeId('demo_c');
  const cust2Id = makeSafeId('demo_c');
  const lead1Id = makeSafeId('demo_l');
  const lead2Id = makeSafeId('demo_l');
  const job1Id = makeSafeId('demo_j');
  const job2Id = makeSafeId('demo_j');
  const appt1Id = makeSafeId('demo_a');
  const est1Id = makeSafeId('demo_e');
  const inv1Id = makeSafeId('demo_i');

  batch.set(doc(db, 'customers', cust1Id), {
    orgId,
    name: 'Sample Residence — Cedar Park',
    company: '',
    type: 'Residential',
    status: 'Active',
    email: 'demo.resident1@example.invalid',
    phone: '555-010-2410',
    address: '1040 Demo Oak Blvd',
    city: 'Austin',
    state: 'Texas',
    postalCode: '78701',
    equipmentSummary: '4-Ton Split Heat Pump (Demo Record)',
    notes: 'Demonstration record — no real customer personal information.',
    isDemo: true,
    createdBy: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'customers', cust2Id), {
    orgId,
    name: 'Lone Star Demo Office Plaza',
    company: 'Demo Commercial Properties LLC',
    type: 'Commercial',
    status: 'Active',
    email: 'facilities.demo@example.invalid',
    phone: '555-019-8840',
    address: '2200 Sample Commerce Pkwy',
    city: 'Round Rock',
    state: 'Texas',
    postalCode: '78664',
    equipmentSummary: '3× Commercial Rooftop Package Units (Demo)',
    notes: 'Demonstration commercial account.',
    isDemo: true,
    createdBy: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'leads', lead1Id), {
    orgId,
    name: 'Demo Inquiry — Barton Hills',
    email: 'inquiry1@example.invalid',
    phone: '555-014-3312',
    address: '412 Sample Ridge Dr, Austin, TX',
    source: 'Website Form',
    serviceType: 'AC Replacement Quote',
    enquirySummary: 'Existing 14-year-old condenser short-cycling during peak afternoon heat. Requesting dual-stage replacement options.',
    status: 'Qualified',
    assignedToName: actorName,
    estimatedValue: 8400,
    notes: 'Demonstration lead record.',
    isDemo: true,
    createdBy: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'leads', lead2Id), {
    orgId,
    name: 'Demo Inquiry — Retail Suite B',
    company: 'Sample Retail Group',
    email: 'inquiry2@example.invalid',
    phone: '555-017-9921',
    source: 'Phone Call',
    serviceType: 'Seasonal Maintenance Contract',
    enquirySummary: 'Interested in quarterly filter replacement and coil inspection agreement for two rooftop units.',
    status: 'New',
    assignedToName: actorName,
    estimatedValue: 3200,
    notes: 'Demonstration commercial maintenance lead.',
    isDemo: true,
    createdBy: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'jobs', job1Id), {
    orgId,
    jobNumber: 'JOB-1001',
    title: 'Condenser Capacitor & Contactor Replacement',
    customerId: cust1Id,
    customerName: 'Sample Residence — Cedar Park',
    description: 'Diagnose intermittent cooling loss, test dual-run capacitor, replace worn contactor, verify subcooling.',
    location: '1040 Demo Oak Blvd, Austin, TX',
    priority: 'High',
    status: 'In Progress',
    assignedTechName: actorName,
    scheduledDate: todayIso(),
    isDemo: true,
    createdBy: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'jobs', job2Id), {
    orgId,
    jobNumber: 'JOB-1002',
    title: 'Q4 Rooftop Preventive Maintenance',
    customerId: cust2Id,
    customerName: 'Lone Star Demo Office Plaza',
    description: 'Quarterly belt check, evaporator coil cleaning, condensate drain flush, and MERV-13 filter swap.',
    location: '2200 Sample Commerce Pkwy, Round Rock, TX',
    priority: 'Medium',
    status: 'Scheduled',
    assignedTechName: actorName,
    scheduledDate: offsetDateIso(2),
    isDemo: true,
    createdBy: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'appointments', appt1Id), {
    orgId,
    title: 'Diagnostic Visit — Cedar Park',
    customerId: cust1Id,
    customerName: 'Sample Residence — Cedar Park',
    jobId: job1Id,
    assignedTechName: actorName,
    date: todayIso(),
    startTime: '09:00',
    endTime: '11:00',
    location: '1040 Demo Oak Blvd, Austin, TX',
    status: 'Confirmed',
    notes: 'Demonstration scheduled appointment.',
    isDemo: true,
    createdBy: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'estimates', est1Id), {
    orgId,
    estimateNumber: 'EST-2026-101',
    customerId: cust2Id,
    customerName: 'Lone Star Demo Office Plaza',
    customerEmail: 'facilities.demo@example.invalid',
    customerAddress: '2200 Sample Commerce Pkwy, Round Rock, TX 78664',
    serviceTitle: 'Annual Commercial HVAC Preventive Maintenance',
    serviceDescription: 'Four scheduled inspections covering all three rooftop package units, coil cleaning, and electrical safety checks.',
    lineItems: [
      { id: 'li1', kind: 'Labor', description: 'Quarterly inspection labor (3 RTUs × 4 visits)', quantity: 12, unitPrice: 165 },
      { id: 'li2', kind: 'Material', description: 'Commercial MERV-13 pleated filters & belts', quantity: 12, unitPrice: 48 },
    ],
    subtotal: 2556,
    taxRate: 0,
    taxLabel: 'Configurable Tax',
    taxAmount: 0,
    total: 2556,
    validUntil: offsetDateIso(30),
    terms: 'Demonstration estimate. Tax rate is configurable in Settings before issuing real quotes.',
    status: 'Sent',
    currency,
    isDemo: true,
    createdBy: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'invoices', inv1Id), {
    orgId,
    invoiceNumber: 'INV-2026-1001',
    customerId: cust1Id,
    customerName: 'Sample Residence — Cedar Park',
    customerEmail: 'demo.resident1@example.invalid',
    customerAddress: '1040 Demo Oak Blvd, Austin, TX 78701',
    jobId: job1Id,
    jobReference: 'JOB-1001',
    lineItems: [
      { id: 'li1', kind: 'Labor', description: 'Diagnostic service call & electrical testing', quantity: 1, unitPrice: 145 },
      { id: 'li2', kind: 'Material', description: 'Dual-run capacitor & 2-pole contactor kit', quantity: 1, unitPrice: 195 },
    ],
    subtotal: 340,
    taxRate: 0,
    taxLabel: 'Configurable Tax',
    taxAmount: 0,
    total: 340,
    amountPaid: 0,
    dueDate: offsetDateIso(14),
    terms: 'Demonstration invoice record. Configure tax rate in Settings before sending real invoices.',
    status: 'Sent',
    paymentMethodNote: 'Development preview — no payment processed',
    currency,
    isDemo: true,
    createdBy: actorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'organizations', orgId), {
    demoDataLoaded: true,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `organizations/${orgId}`);
  }

  await logActivity({
    orgId,
    actorId,
    actorName,
    category: 'settings',
    message: 'Loaded clearly labelled Texas HVAC demonstration records.',
  });
}

// -----------------------------------------------------------------------------
// PHASE 5: AI OPERATIONS ASSISTANT PERSISTENCE & API WRAPPERS
// -----------------------------------------------------------------------------

function sanitizeMessageForFirestore(msg: AiMessage): Record<string, unknown> {
  return stripUndefined({
    id: msg.id,
    role: msg.role,
    content: msg.content.slice(0, 6000),
    facts: msg.facts?.slice(0, 10),
    recommendations: msg.recommendations?.slice(0, 8),
    followUpQuestions: msg.followUpQuestions?.slice(0, 5),
    dataSources: msg.dataSources?.slice(0, 10),
    proposedActions: msg.proposedActions?.slice(0, 5),
    usage: msg.usage,
    hasDemoData: msg.hasDemoData,
    blockedAction: msg.blockedAction,
    isError: msg.isError,
    createdAtIso: msg.createdAtIso,
  });
}

export async function listAiConversations(orgId: string, userId: string): Promise<AiConversation[]> {
  try {
    const q = query(
      collection(db, 'aiConversations'),
      where('orgId', '==', orgId),
      where('userId', '==', userId),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AiConversation, 'id'>) }))
      .sort((a, b) => (b.updatedAtIso || '').localeCompare(a.updatedAtIso || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'aiConversations');
    return [];
  }
}

export async function saveAiConversation(params: {
  id?: string;
  orgId: string;
  userId: string;
  title: string;
  messages: AiMessage[];
  createdAtIso?: string;
}): Promise<AiConversation> {
  const convId = params.id || makeSafeId('aiconv');
  const nowIso = new Date().toISOString();
  const boundedMessages = params.messages.slice(-60).map(sanitizeMessageForFirestore);
  const lastMsg = params.messages[params.messages.length - 1];
  const preview = (lastMsg?.content || '').replace(/\s+/g, ' ').trim().slice(0, 220);
  const title = (params.title || 'New Conversation').trim().slice(0, 140) || 'New Conversation';
  const createdAtIso = params.createdAtIso || nowIso;

  const ref = doc(db, 'aiConversations', convId);
  try {
    if (params.id) {
      await updateDoc(ref, {
        title,
        preview,
        messageCount: boundedMessages.length,
        messages: boundedMessages,
        updatedAtIso: nowIso,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        orgId: params.orgId,
        userId: params.userId,
        title,
        preview,
        messageCount: boundedMessages.length,
        messages: boundedMessages,
        createdAtIso,
        updatedAtIso: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id: convId,
      orgId: params.orgId,
      userId: params.userId,
      title,
      preview,
      messageCount: boundedMessages.length,
      messages: params.messages.slice(-60),
      createdAtIso,
      updatedAtIso: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `aiConversations/${convId}`);
    throw err;
  }
}

export async function deleteAiConversation(convId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'aiConversations', convId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `aiConversations/${convId}`);
  }
}

export interface AiChatResponse {
  answer: string;
  facts: string[];
  recommendations: string[];
  followUpQuestions: string[];
  proposedActions: AiActionProposal[];
  dataSources: AiDataSourceRef[];
  hasDemoData?: boolean;
  redactedModules?: string[];
  blockedAction?: boolean;
  model: string;
  usage?: AiUsageMeta;
  usageSummary?: AiUsageSummary;
  generatedAtIso: string;
}

async function callAiApi<T>(url: string, method: 'GET' | 'POST' | 'PATCH', token: string, body?: unknown): Promise<T> {
  const resp = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await resp.json().catch(() => ({}))) as { error?: string } & T;
  if (!resp.ok) {
    throw new Error(data.error || `AI request failed (${resp.status}).`);
  }
  return data;
}

export async function sendAiChatOnServer(
  token: string,
  payload: { orgId: string; message: string; history: Array<{ role: string; content: string }> }
): Promise<AiChatResponse> {
  return callAiApi<AiChatResponse>('/api/ai/chat', 'POST', token, payload);
}

export async function generateAiReportOnServer(
  token: string,
  payload: { orgId: string; reportType: AiReportType }
): Promise<AiReportResult> {
  return callAiApi<AiReportResult>('/api/ai/report', 'POST', token, payload);
}

export async function generateAiWritingDraftOnServer(
  token: string,
  payload: { orgId: string; writingType: AiWritingType; tone: string; instructions: string; recordId?: string }
): Promise<AiWritingResult> {
  return callAiApi<AiWritingResult>('/api/ai/write', 'POST', token, payload);
}

export async function executeConfirmedAiActionOnServer(
  token: string,
  payload: { orgId: string; actionType: AiSafeActionType; confirmed: true; parameters: Record<string, unknown> }
): Promise<{
  executed: boolean;
  actionType: AiSafeActionType;
  resultSummary: string;
  createdEntityId?: string;
  createdEntityNumber?: string;
  sent?: boolean;
  requiresReview?: boolean;
}> {
  return callAiApi('/api/ai/actions/execute', 'POST', token, payload);
}

export async function fetchAiUsageOnServer(
  token: string,
  orgId: string
): Promise<{
  aiConfigured: boolean;
  model: string;
  billingMode: string;
  settings: AiSettings;
  summary: AiUsageSummary;
  logs: AiUsageLog[];
}> {
  return callAiApi(`/api/ai/usage?orgId=${encodeURIComponent(orgId)}`, 'GET', token);
}

export async function updateAiSettingsOnServer(
  token: string,
  payload: { orgId: string; enabled: boolean; dailyOrgLimit: number; dailyUserLimit: number; monthlyOrgLimit: number }
): Promise<AiSettings> {
  return callAiApi<AiSettings>('/api/ai/settings', 'PATCH', token, payload);
}

// -----------------------------------------------------------------------------
// PHASE 6: CUSTOMER SELF-SERVICE PORTAL & CONTRACTOR PORTAL MANAGEMENT
// -----------------------------------------------------------------------------

async function callPortalApi<T>(
  url: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  token?: string,
  body?: unknown
): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const resp = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await resp.json().catch(() => ({}))) as { error?: string } & T;
  if (!resp.ok) {
    throw new Error(data.error || `Request failed (${resp.status}).`);
  }
  return data;
}

export interface PortalInvitePreview {
  orgName: string;
  customerName: string;
  email: string;
  expiresAtIso: string;
  status: string;
}

export interface CustomerPortalOverviewData {
  account: CustomerPortalAccount;
  org: CustomerPortalPublicOrg;
  emailConfigured: boolean;
  summary: {
    upcomingAppointmentsCount: number;
    activeJobsCount: number;
    pendingEstimatesCount: number;
    outstandingInvoicesCount: number;
    outstandingBalance: number;
    unreadNotificationsCount: number;
    pendingRequestsCount: number;
  };
  upcomingAppointments: CustomerSafeAppointment[];
  activeJobs: CustomerSafeJob[];
  pendingEstimates: CustomerSafeEstimate[];
  outstandingInvoices: CustomerSafeInvoice[];
  recentPayments: Array<{
    id: string;
    amount: number;
    date: string;
    method: string;
    reference?: string;
    invoiceId: string;
    invoiceNumber: string;
    currency: SupportedCurrency;
  }>;
  notifications: CustomerNotification[];
}

export interface PortalAdminOverviewData {
  role: OrgRole;
  canManageAccess: boolean;
  emailConfigured: boolean;
  portalConfig: CustomerPortalConfig;
  invitations: CustomerInvitation[];
  accounts: CustomerPortalAccount[];
  requests: CustomerServiceRequest[];
  messages: CustomerMessage[];
  activity: CustomerPortalActivity[];
}

export function fetchPublicPortalInvite(rawToken: string): Promise<PortalInvitePreview> {
  return callPortalApi(`/api/public/portal/invite/${encodeURIComponent(rawToken)}`, 'GET');
}

export function redeemPortalInviteOnServer(
  idToken: string,
  payload: { token: string; displayName: string; phone?: string; address?: string }
): Promise<{ ok: boolean; orgName: string; customerName: string }> {
  return callPortalApi('/api/public/portal/register', 'POST', idToken, payload);
}

export function fetchCustomerPortalOverview(idToken: string): Promise<CustomerPortalOverviewData> {
  return callPortalApi('/api/portal/overview', 'GET', idToken);
}

export function fetchCustomerPortalJobs(idToken: string): Promise<{ jobs: CustomerSafeJob[] }> {
  return callPortalApi('/api/portal/jobs', 'GET', idToken);
}

export function fetchCustomerPortalAppointments(idToken: string): Promise<{
  appointments: CustomerSafeAppointment[];
  requests: CustomerServiceRequest[];
}> {
  return callPortalApi('/api/portal/appointments', 'GET', idToken);
}

export function submitCustomerRequestOnServer(
  idToken: string,
  payload: {
    requestType: CustomerRequestType;
    serviceType: string;
    reason: string;
    preferredDate?: string;
    preferredTimeWindow?: string;
    appointmentId?: string;
  }
): Promise<CustomerServiceRequest> {
  return callPortalApi('/api/portal/requests', 'POST', idToken, payload);
}

export function fetchCustomerPortalEstimates(idToken: string): Promise<{ estimates: CustomerSafeEstimate[] }> {
  return callPortalApi('/api/portal/estimates', 'GET', idToken);
}

export function respondCustomerEstimateOnServer(
  idToken: string,
  estimateId: string,
  payload: { decision: 'Approved' | 'Rejected'; comment?: string; respondedByName?: string }
): Promise<{ ok: boolean; status: string; respondedByName: string; respondedAtIso: string; customerComment: string }> {
  return callPortalApi(`/api/portal/estimates/${encodeURIComponent(estimateId)}/respond`, 'POST', idToken, payload);
}

export function fetchCustomerPortalInvoices(idToken: string): Promise<{ invoices: CustomerSafeInvoice[] }> {
  return callPortalApi('/api/portal/invoices', 'GET', idToken);
}

export function fetchCustomerPortalMessages(idToken: string): Promise<{
  messages: CustomerMessage[];
  emailConfigured: boolean;
}> {
  return callPortalApi('/api/portal/messages', 'GET', idToken);
}

export function sendCustomerPortalMessageOnServer(
  idToken: string,
  payload: {
    category: CustomerMessageCategory;
    subject: string;
    body: string;
    threadId?: string;
    relatedJobId?: string;
    relatedEstimateId?: string;
    rating?: number;
  }
): Promise<CustomerMessage> {
  return callPortalApi('/api/portal/messages', 'POST', idToken, payload);
}

export function markCustomerNotificationReadOnServer(idToken: string, notifId: string): Promise<{ ok: boolean }> {
  return callPortalApi(`/api/portal/notifications/${encodeURIComponent(notifId)}/read`, 'PATCH', idToken);
}

export function updateCustomerPortalProfileOnServer(
  idToken: string,
  payload: { displayName: string; phone?: string; address?: string; notificationPrefs?: Partial<CustomerNotificationPrefs> }
): Promise<{ account: CustomerPortalAccount }> {
  return callPortalApi('/api/portal/profile', 'PATCH', idToken, payload);
}

export function fetchPortalAdminOverview(idToken: string, orgId: string): Promise<PortalAdminOverviewData> {
  return callPortalApi(`/api/portal-admin/overview?orgId=${encodeURIComponent(orgId)}`, 'GET', idToken);
}

export function createCustomerPortalInviteOnServer(
  idToken: string,
  payload: { orgId: string; customerId: string; email?: string; expiresDays?: number }
): Promise<{
  tokenHash: string;
  inviteUrl: string;
  email: string;
  customerName: string;
  expiresAtIso: string;
  deliveryStatus: string;
  deliveryNote: string;
}> {
  return callPortalApi('/api/portal-admin/invitations', 'POST', idToken, payload);
}

export function revokeCustomerPortalInviteOnServer(idToken: string, tokenHash: string): Promise<{ ok: boolean }> {
  return callPortalApi(`/api/portal-admin/invitations/${encodeURIComponent(tokenHash)}/revoke`, 'POST', idToken);
}

export function resendCustomerPortalInviteOnServer(
  idToken: string,
  tokenHash: string
): Promise<{ tokenHash: string; inviteUrl: string; expiresAtIso: string; deliveryStatus: string; deliveryNote: string }> {
  return callPortalApi(`/api/portal-admin/invitations/${encodeURIComponent(tokenHash)}/resend`, 'POST', idToken);
}

export function updateCustomerPortalAccountStatusOnServer(
  idToken: string,
  userId: string,
  payload: { status: 'Active' | 'Suspended'; reason?: string }
): Promise<{ ok: boolean; status: string }> {
  return callPortalApi(`/api/portal-admin/accounts/${encodeURIComponent(userId)}/status`, 'PATCH', idToken, payload);
}

export function updateCustomerPortalConfigOnServer(
  idToken: string,
  payload: { orgId: string; portalConfig: CustomerPortalConfig }
): Promise<{ portalConfig: CustomerPortalConfig }> {
  return callPortalApi('/api/portal-admin/config', 'PATCH', idToken, payload);
}

export function reviewCustomerRequestOnServer(
  idToken: string,
  requestId: string,
  payload: { decision: 'Approved' | 'Rejected'; contractorResponse?: string }
): Promise<{ ok: boolean; status: string; reviewedByName: string; reviewedAtIso: string }> {
  return callPortalApi(`/api/portal-admin/requests/${encodeURIComponent(requestId)}/review`, 'POST', idToken, payload);
}

export function replyCustomerPortalMessageOnServer(
  idToken: string,
  payload: { orgId: string; customerId: string; threadId: string; subject: string; body: string }
): Promise<CustomerMessage> {
  return callPortalApi('/api/portal-admin/messages/reply', 'POST', idToken, payload);
}

export function postJobCustomerUpdateOnServer(
  idToken: string,
  jobId: string,
  message: string
): Promise<{ update: { id: string; message: string; authorName: string; createdAtIso: string } }> {
  return callPortalApi(`/api/portal-admin/jobs/${encodeURIComponent(jobId)}/customer-update`, 'POST', idToken, { message });
}

// -----------------------------------------------------------------------------
// PHASE 7: MULTI-TENANT CONTRACTOR WEBSITE BUILDER & LEAD CAPTURE
// -----------------------------------------------------------------------------

export interface WebsitesOverviewResponse {
  role: OrgRole;
  canManagePermissions: boolean;
  entitlements: WebsitePlanEntitlements;
  plan: Subscription['plan'];
  aiConfigured: boolean;
  websites: ContractorWebsite[];
  submissions: WebsiteLeadSubmission[];
  aiDrafts: WebsiteAiDraft[];
  auditLogs: WebsiteAuditLog[];
  monthlyAiDraftCount: number;
  baseUrl: string;
}

export function fetchWebsitesData(idToken: string, orgId: string): Promise<WebsitesOverviewResponse> {
  return callPortalApi(`/api/websites?orgId=${encodeURIComponent(orgId)}`, 'GET', idToken);
}

export function createWebsiteOnServer(
  idToken: string,
  payload: {
    orgId: string;
    templateId: WebsiteTemplateId;
    businessName: string;
    slug?: string;
    contactPhone?: string;
    contactEmail?: string;
    contactAddress?: string;
    serviceLocations?: string[];
  }
): Promise<{ website: ContractorWebsite }> {
  return callPortalApi('/api/websites', 'POST', idToken, payload);
}

export function updateWebsiteOnServer(
  idToken: string,
  siteId: string,
  payload: {
    templateId?: WebsiteTemplateId;
    slug?: string;
    draftContent?: Partial<WebsiteContent>;
    privacyNoticeText?: string;
    analyticsEnabled?: boolean;
  }
): Promise<{ website: ContractorWebsite }> {
  return callPortalApi(`/api/websites/${encodeURIComponent(siteId)}`, 'PATCH', idToken, payload);
}

export function publishWebsiteOnServer(
  idToken: string,
  siteId: string
): Promise<{ website: ContractorWebsite; publicUrl: string }> {
  return callPortalApi(`/api/websites/${encodeURIComponent(siteId)}/publish`, 'POST', idToken, {});
}

export function unpublishWebsiteOnServer(
  idToken: string,
  siteId: string
): Promise<{ website: ContractorWebsite }> {
  return callPortalApi(`/api/websites/${encodeURIComponent(siteId)}/unpublish`, 'POST', idToken, {});
}

export function updateWebsiteDomainOnServer(
  idToken: string,
  siteId: string,
  hostname: string
): Promise<{ customDomain: WebsiteCustomDomainConfig }> {
  return callPortalApi(`/api/websites/${encodeURIComponent(siteId)}/domain`, 'PATCH', idToken, { hostname });
}

export function checkWebsiteDomainOnServer(
  idToken: string,
  siteId: string
): Promise<{ verified: boolean; customDomain: WebsiteCustomDomainConfig; message: string }> {
  return callPortalApi(`/api/websites/${encodeURIComponent(siteId)}/domain/check`, 'POST', idToken, {});
}

export function updateWebsitePermissionsOnServer(
  idToken: string,
  siteId: string,
  permissions: Partial<WebsitePermissionsConfig>
): Promise<{ permissions: WebsitePermissionsConfig }> {
  return callPortalApi(`/api/websites/${encodeURIComponent(siteId)}/permissions`, 'PATCH', idToken, permissions);
}

export function generateWebsiteAiDraftOnServer(
  idToken: string,
  siteId: string,
  payload: {
    contentType: WebsiteAiContentType;
    targetServiceName?: string;
    targetArea?: string;
    instructions?: string;
  }
): Promise<{ draft: WebsiteAiDraft }> {
  return callPortalApi(`/api/websites/${encodeURIComponent(siteId)}/ai-generate`, 'POST', idToken, payload);
}

export function reviewWebsiteAiDraftOnServer(
  idToken: string,
  siteId: string,
  draftId: string,
  decision: 'Approved' | 'Rejected'
): Promise<{ draft: WebsiteAiDraft }> {
  return callPortalApi(
    `/api/websites/${encodeURIComponent(siteId)}/ai-drafts/${encodeURIComponent(draftId)}/review`,
    'POST',
    idToken,
    { decision }
  );
}

export function syncWebsiteLeadsOnServer(
  idToken: string,
  orgId: string
): Promise<{ syncedCount: number; skippedCount: number; totalPending: number }> {
  return callPortalApi('/api/websites/leads/sync', 'POST', idToken, { orgId });
}

export function fetchWebsiteAnalyticsOnServer(
  idToken: string,
  siteId: string,
  rangeDays = 30
): Promise<{ analytics: WebsiteAnalyticsSummary; siteSlug: string; siteStatus: string }> {
  return callPortalApi(
    `/api/websites/${encodeURIComponent(siteId)}/analytics?rangeDays=${encodeURIComponent(String(rangeDays))}`,
    'GET',
    idToken
  );
}

export function fetchPublicWebsite(slug: string): Promise<{ site: PublicWebsiteSnapshot }> {
  return callPortalApi(`/api/public/sites/${encodeURIComponent(slug)}`, 'GET');
}

export async function submitPublicWebsiteLead(
  slug: string,
  payload: {
    name: string;
    email: string;
    phone: string;
    serviceRequested: string;
    serviceAddress: string;
    preferredContactTime: string;
    problemDescription: string;
    website_url?: string;
    company_fax?: string;
  }
): Promise<{ accepted: boolean; referenceCode: string; message: string }> {
  const resp = await fetch(`/api/public/sites/${encodeURIComponent(slug)}/leads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    accepted?: boolean;
    referenceCode?: string;
    message?: string;
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || `Could not submit request (${resp.status}).`);
  }
  return {
    accepted: Boolean(data.accepted),
    referenceCode: data.referenceCode || '',
    message: data.message || 'Thank you. Your service request has been received.',
  };
}

export async function trackPublicWebsiteEvent(
  slug: string,
  payload: {
    eventType: 'page_view' | 'service_view' | 'cta_click';
    serviceId?: string;
    serviceName?: string;
    consent?: boolean;
  }
): Promise<void> {
  try {
    await fetch(`/api/public/sites/${encodeURIComponent(slug)}/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    });
  } catch {
    // Analytics must never interrupt visitor navigation
  }
}

// -----------------------------------------------------------------------------
// PHASE 8: MARKETING AUTOMATION & CUSTOMER RETENTION CLIENT WRAPPERS
// -----------------------------------------------------------------------------

export interface MarketingOverviewResponse {
  role: OrgRole;
  aiConfigured: boolean;
  channels: MarketingChannelStatus[];
  campaigns: MarketingCampaign[];
  segments: MarketingSegment[];
  segmentCounts: Record<string, { total: number; emailEligible: number; smsEligible: number }>;
  workflows: MarketingWorkflow[];
  messages: MarketingMessage[];
  preferences: MarketingPreference[];
  auditLogs: MarketingAuditLog[];
  analytics: MarketingAnalyticsSummary;
}

export function fetchMarketingOverview(
  idToken: string,
  orgId: string
): Promise<MarketingOverviewResponse> {
  return callPortalApi(
    `/api/marketing/overview?orgId=${encodeURIComponent(orgId)}`,
    'GET',
    idToken
  );
}

export function createMarketingCampaignOnServer(
  idToken: string,
  payload: {
    orgId: string;
    name: string;
    description: string;
    campaignType: MarketingCampaignType;
    channel: MarketingChannel;
    segmentId?: string;
    segmentName?: string;
    audienceRule: MarketingSegmentRule;
    subject: string;
    messageBody: string;
    whatsappTemplateName?: string;
    scheduledForIso?: string;
    attributionTag?: string;
  }
): Promise<{ campaign: MarketingCampaign }> {
  return callPortalApi('/api/marketing/campaigns', 'POST', idToken, payload);
}

export function updateMarketingCampaignOnServer(
  idToken: string,
  campaignId: string,
  payload: Partial<{
    name: string;
    description: string;
    subject: string;
    messageBody: string;
    channel: MarketingChannel;
    audienceRule: MarketingSegmentRule;
    whatsappTemplateName: string;
    scheduledForIso: string;
    status: MarketingCampaignStatus;
  }>
): Promise<{ campaign: MarketingCampaign }> {
  return callPortalApi(
    `/api/marketing/campaigns/${encodeURIComponent(campaignId)}`,
    'PATCH',
    idToken,
    payload
  );
}

export function approveMarketingCampaignOnServer(
  idToken: string,
  campaignId: string,
  decision: 'Approved' | 'Rejected'
): Promise<{ campaign: MarketingCampaign }> {
  return callPortalApi(
    `/api/marketing/campaigns/${encodeURIComponent(campaignId)}/approve`,
    'POST',
    idToken,
    { decision }
  );
}

export function sendMarketingCampaignOnServer(
  idToken: string,
  campaignId: string
): Promise<{
  acceptedCount: number;
  skippedCount: number;
  duplicateCount: number;
  failedCount: number;
  deliveryStatus: string;
}> {
  return callPortalApi(
    `/api/marketing/campaigns/${encodeURIComponent(campaignId)}/send`,
    'POST',
    idToken,
    {}
  );
}

export function createMarketingSegmentOnServer(
  idToken: string,
  payload: {
    orgId: string;
    name: string;
    description: string;
    rule: MarketingSegmentRule;
    serviceKeyword?: string;
    areaKeyword?: string;
    inactiveDaysThreshold?: number;
  }
): Promise<{ segment: MarketingSegment }> {
  return callPortalApi('/api/marketing/segments', 'POST', idToken, payload);
}

export function previewMarketingSegmentOnServer(
  idToken: string,
  payload: {
    orgId: string;
    rule: MarketingSegmentRule;
    serviceKeyword?: string;
    areaKeyword?: string;
    inactiveDaysThreshold?: number;
  }
): Promise<{ total: number; members: MarketingAudienceMember[] }> {
  return callPortalApi('/api/marketing/segments/preview', 'POST', idToken, payload);
}

export function createMarketingWorkflowOnServer(
  idToken: string,
  payload: {
    orgId: string;
    name: string;
    description: string;
    trigger: MarketingWorkflowTrigger;
    conditions: MarketingWorkflowConditions;
    delayDays: number;
    action: MarketingWorkflowAction;
    channel: MarketingChannel;
    active: boolean;
    maxItemsPerRun: number;
  }
): Promise<{ workflow: MarketingWorkflow }> {
  return callPortalApi('/api/marketing/workflows', 'POST', idToken, payload);
}

export function updateMarketingWorkflowOnServer(
  idToken: string,
  workflowId: string,
  payload: Partial<{
    active: boolean;
    delayDays: number;
    maxItemsPerRun: number;
  }>
): Promise<{ workflow: MarketingWorkflow }> {
  return callPortalApi(
    `/api/marketing/workflows/${encodeURIComponent(workflowId)}`,
    'PATCH',
    idToken,
    payload
  );
}

export function runMarketingWorkflowOnServer(
  idToken: string,
  workflowId: string
): Promise<{ createdCount: number; duplicateSkipped: number; summary: string }> {
  return callPortalApi(
    `/api/marketing/workflows/${encodeURIComponent(workflowId)}/run`,
    'POST',
    idToken,
    {}
  );
}

export function reviewMarketingMessageOnServer(
  idToken: string,
  messageId: string,
  payload: { decision: 'Approved' | 'Rejected'; subject?: string; body?: string }
): Promise<{ message: MarketingMessage }> {
  return callPortalApi(
    `/api/marketing/messages/${encodeURIComponent(messageId)}/review`,
    'POST',
    idToken,
    payload
  );
}

export function sendMarketingMessageOnServer(
  idToken: string,
  messageId: string
): Promise<{
  deliveryStatus: string;
  provider: string;
  providerMessageId: string;
  failureReason: string;
}> {
  return callPortalApi(
    `/api/marketing/messages/${encodeURIComponent(messageId)}/send`,
    'POST',
    idToken,
    {}
  );
}

export function updateMarketingPreferenceOnServer(
  idToken: string,
  payload: {
    orgId: string;
    contactType: 'customer' | 'lead';
    contactId: string;
    displayName: string;
    email?: string;
    phone?: string;
    emailConsent: MarketingConsentState;
    smsConsent: MarketingConsentState;
    whatsappConsent: MarketingConsentState;
    suppressed: boolean;
    suppressionReason?: string;
    consentSource?: string;
    jurisdictionNote?: string;
  }
): Promise<{ preference: MarketingPreference }> {
  return callPortalApi('/api/marketing/preferences', 'PATCH', idToken, payload);
}

export function generateMarketingAiDraftOnServer(
  idToken: string,
  payload: {
    orgId: string;
    contentType: MarketingAiContentType;
    channel: MarketingChannel;
    instructions?: string;
  }
): Promise<{ draft: MarketingMessage }> {
  return callPortalApi('/api/marketing/ai-generate', 'POST', idToken, payload);
}

export async function submitMarketingUnsubscribe(
  token: string
): Promise<{ unsubscribed: boolean; message: string }> {
  const resp = await fetch('/api/public/marketing/unsubscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    unsubscribed?: boolean;
    message?: string;
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not process unsubscribe request.');
  }
  return {
    unsubscribed: Boolean(data.unsubscribed),
    message: data.message || 'You have been unsubscribed from marketing communications.',
  };
}

// -----------------------------------------------------------------------------
// PHASE 9: INVENTORY, SUPPLIER & PURCHASING CLIENT WRAPPERS
// -----------------------------------------------------------------------------

export interface InventoryOverviewResponse {
  role: OrgRole;
  aiConfigured: boolean;
  categories: InventoryCategory[];
  items: InventoryItem[];
  safeItems: SafeInventoryItemForTech[];
  movements: StockMovement[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  jobMaterials: JobMaterial[];
  auditLogs: InventoryAuditLog[];
  lowStockAlerts: LowStockAlert[];
  dashboard: InventoryDashboardSummary | null;
  reports: InventoryReportsSummary | null;
}

export function fetchInventoryOverview(
  idToken: string,
  orgId: string
): Promise<InventoryOverviewResponse> {
  return callPortalApi(`/api/inventory/overview?orgId=${encodeURIComponent(orgId)}`, 'GET', idToken);
}

export function createInventoryCategoryOnServer(
  idToken: string,
  payload: { orgId: string; name: string; description?: string }
): Promise<{ category: InventoryCategory }> {
  return callPortalApi('/api/inventory/categories', 'POST', idToken, payload);
}

export function createInventoryItemOnServer(
  idToken: string,
  payload: {
    orgId: string;
    name: string;
    sku: string;
    barcode?: string;
    description?: string;
    category: string;
    unit: string;
    currentQty: number;
    minThreshold: number;
    preferredSupplierId?: string;
    storageLocation?: string;
    unitCost: number;
    taxClass?: string;
    allowNegativeOverride?: boolean;
  }
): Promise<{ item: InventoryItem }> {
  return callPortalApi('/api/inventory/items', 'POST', idToken, payload);
}

export function updateInventoryItemOnServer(
  idToken: string,
  itemId: string,
  payload: Partial<{
    name: string;
    sku: string;
    barcode: string;
    description: string;
    category: string;
    unit: string;
    minThreshold: number;
    preferredSupplierId: string;
    storageLocation: string;
    unitCost: number;
    taxClass: string;
    status: InventoryItem['status'];
    allowNegativeOverride: boolean;
  }>
): Promise<{ item: InventoryItem }> {
  return callPortalApi(`/api/inventory/items/${encodeURIComponent(itemId)}`, 'PATCH', idToken, payload);
}

export function deleteInventoryItemOnServer(
  idToken: string,
  itemId: string
): Promise<{ deleted: boolean; id: string }> {
  return callPortalApi(`/api/inventory/items/${encodeURIComponent(itemId)}`, 'DELETE', idToken);
}

export function recordStockMovementOnServer(
  idToken: string,
  payload: {
    itemId: string;
    movementType: StockMovementType;
    quantity: number;
    reason: string;
    adjustmentDirection?: 'add' | 'subtract';
    jobId?: string;
    jobNumber?: string;
    requestId?: string;
  }
): Promise<{ movement: StockMovement; item: InventoryItem; lowStockTriggered: boolean }> {
  return callPortalApi('/api/inventory/movements', 'POST', idToken, payload);
}

export function createSupplierOnServer(
  idToken: string,
  payload: {
    orgId: string;
    name: string;
    contactPerson?: string;
    email?: string;
    phone?: string;
    address?: string;
    website?: string;
    category?: string;
    productsSupplied?: string;
    paymentTerms?: string;
    notes?: string;
    status?: SupplierStatus;
  }
): Promise<{ supplier: Supplier }> {
  return callPortalApi('/api/inventory/suppliers', 'POST', idToken, payload);
}

export function updateSupplierOnServer(
  idToken: string,
  supplierId: string,
  payload: Partial<Omit<Supplier, 'id' | 'orgId' | 'createdBy' | 'updatedBy' | 'createdAtIso'>>
): Promise<{ supplier: Supplier }> {
  return callPortalApi(`/api/inventory/suppliers/${encodeURIComponent(supplierId)}`, 'PATCH', idToken, payload);
}

export function createPurchaseOrderOnServer(
  idToken: string,
  payload: {
    orgId: string;
    supplierId: string;
    items: Array<{ itemId: string; orderedQty: number; unitCost: number; discountPercent?: number }>;
    taxRate?: number;
    taxLabel?: string;
    expectedDeliveryDate?: string;
    notes?: string;
    submitForApproval?: boolean;
  }
): Promise<{ purchaseOrder: PurchaseOrder }> {
  return callPortalApi('/api/inventory/purchase-orders', 'POST', idToken, payload);
}

export function updatePurchaseOrderOnServer(
  idToken: string,
  poId: string,
  payload: { status?: PurchaseOrderStatus; expectedDeliveryDate?: string; notes?: string; note?: string }
): Promise<{ purchaseOrder: PurchaseOrder }> {
  return callPortalApi(`/api/inventory/purchase-orders/${encodeURIComponent(poId)}`, 'PATCH', idToken, payload);
}

export function approvePurchaseOrderOnServer(
  idToken: string,
  poId: string,
  decision: 'Approved' | 'Rejected',
  note?: string
): Promise<{ purchaseOrder: PurchaseOrder }> {
  return callPortalApi(`/api/inventory/purchase-orders/${encodeURIComponent(poId)}/approve`, 'POST', idToken, { decision, note });
}

export function receivePurchaseOrderOnServer(
  idToken: string,
  poId: string,
  payload: { receiptKey: string; items: Array<{ itemId: string; quantity: number }> }
): Promise<{ purchaseOrder: PurchaseOrder }> {
  return callPortalApi(`/api/inventory/purchase-orders/${encodeURIComponent(poId)}/receive`, 'POST', idToken, payload);
}

export function fetchJobMaterialsOnServer(
  idToken: string,
  orgId: string,
  jobId: string
): Promise<{ materials: JobMaterial[]; items: InventoryItem[] }> {
  return callPortalApi(
    `/api/inventory/job-materials?orgId=${encodeURIComponent(orgId)}&jobId=${encodeURIComponent(jobId)}`,
    'GET',
    idToken
  );
}

export function addJobMaterialOnServer(
  idToken: string,
  payload: { orgId: string; jobId: string; itemId: string; plannedQty: number; reserveNow?: boolean; notes?: string }
): Promise<{ material: JobMaterial }> {
  return callPortalApi('/api/inventory/job-materials', 'POST', idToken, payload);
}

export function actOnJobMaterialOnServer(
  idToken: string,
  jobMaterialId: string,
  payload: { action: 'reserve' | 'release' | 'issue' | 'consume' | 'return'; quantity: number; reason?: string }
): Promise<{ material: JobMaterial }> {
  return callPortalApi(
    `/api/inventory/job-materials/${encodeURIComponent(jobMaterialId)}/action`,
    'POST',
    idToken,
    payload
  );
}

export function runInventoryAiAssistOnServer(
  idToken: string,
  payload: { orgId: string; taskType: InventoryAiTaskType; notes?: string; createDraftPo?: boolean }
): Promise<{
  result: {
    title: string;
    summary: string;
    facts: string[];
    recommendations: string[];
    suggestedPoItems: Array<{ itemId: string; quantity: number; reason: string }>;
    reviewNotice: string;
  };
  createdDraftPo: PurchaseOrder | null;
}> {
  return callPortalApi('/api/inventory/ai-assist', 'POST', idToken, payload);
}

// -----------------------------------------------------------------------------
// PHASE 10: SUBSCRIPTION, BILLING, ENTITLEMENTS & SAAS ADMIN CLIENT WRAPPERS
// -----------------------------------------------------------------------------

export function fetchOrgBillingOverview(
  idToken: string,
  orgId: string
): Promise<OrgBillingOverviewResponse> {
  return callPortalApi(
    `/api/billing/overview?orgId=${encodeURIComponent(orgId)}`,
    'GET',
    idToken
  );
}

export function createSandboxCheckoutSessionOnServer(
  idToken: string,
  payload: { orgId: string; plan: SubscriptionPlanId; billingCycle: 'Monthly' | 'Annual' }
): Promise<{
  session: {
    id: string;
    plan: SubscriptionPlanId;
    billingCycle: 'Monthly' | 'Annual';
    amount: number;
    currency: string;
    provider: string;
    sandboxMode: boolean;
    status: string;
    expiresAtIso: string;
  };
  checkoutUrl: string;
  notice: string;
}> {
  return callPortalApi('/api/billing/checkout-session', 'POST', idToken, payload);
}

export function changeSubscriptionPlanOnServer(
  idToken: string,
  payload: { orgId: string; plan: SubscriptionPlanId; billingCycle: 'Monthly' | 'Annual' }
): Promise<{ subscription: Subscription; note: string }> {
  return callPortalApi('/api/billing/change-plan', 'POST', idToken, payload);
}

export function cancelSubscriptionOnServer(
  idToken: string,
  payload: { orgId: string; immediate?: boolean; reason?: string }
): Promise<{ subscription: Subscription; dataRetentionNotice: string }> {
  return callPortalApi('/api/billing/cancel', 'POST', idToken, payload);
}

export function checkEntitlementOnServer(
  idToken: string,
  payload: { orgId: string; feature: EntitlementFeatureKey; incrementBy?: number }
): Promise<{
  allowed: boolean;
  feature: EntitlementFeatureKey;
  reason?: string;
  currentUsage?: number;
  limit?: number;
  suggestedUpgradePlan?: SubscriptionPlanId | null;
  preserveDataNotice?: string;
}> {
  return callPortalApi('/api/billing/entitlement-check', 'POST', idToken, payload);
}

export function fetchIsPlatformAdmin(idToken: string): Promise<{ isPlatformAdmin: boolean }> {
  return callPortalApi('/api/admin/me', 'GET', idToken);
}

export function fetchSaasAdminOverview(idToken: string): Promise<SaasAdminOverviewResponse> {
  return callPortalApi('/api/admin/overview', 'GET', idToken);
}

export function saveAdminPlanConfigOnServer(
  idToken: string,
  planId: SubscriptionPlanId,
  payload: {
    name?: string;
    description?: string;
    active?: boolean;
    monthlyPrice: number;
    annualPrice: number;
    currency?: string;
    trialDurationDays: number;
    entitlements: SubscriptionEntitlements;
  }
): Promise<{ plan: SubscriptionPlanConfig }> {
  return callPortalApi(
    `/api/admin/plans/${encodeURIComponent(planId)}`,
    'PUT',
    idToken,
    payload
  );
}

export function updateAdminSubscriptionOnServer(
  idToken: string,
  orgId: string,
  payload: {
    plan?: SubscriptionPlanId;
    status?: SubscriptionStatus;
    billingCycle?: 'Monthly' | 'Annual';
    reason?: string;
    entitlementOverrides?: Partial<SubscriptionEntitlements> | null;
  }
): Promise<{ subscription: Subscription }> {
  return callPortalApi(
    `/api/admin/subscriptions/${encodeURIComponent(orgId)}`,
    'PATCH',
    idToken,
    payload
  );
}

export function fetchAdminAuditLogs(
  idToken: string,
  orgId?: string
): Promise<{ auditLogs: SubscriptionAuditLog[] }> {
  const qs = orgId ? `?orgId=${encodeURIComponent(orgId)}` : '';
  return callPortalApi(`/api/admin/audit-logs${qs}`, 'GET', idToken);
}

// =============================================================================
// PHASE 11: ADVANCED ANALYTICS, BUSINESS INTELLIGENCE & GEMINI BI ASSISTANT
// =============================================================================

export function fetchAnalyticsOverview(
  idToken: string,
  orgId: string,
  params: {
    period: AnalyticsPeriod;
    startDate?: string;
    endDate?: string;
    filters?: AnalyticsFilters;
    refresh?: boolean;
  }
): Promise<AnalyticsOverviewResponse> {
  const qs = new URLSearchParams({
    orgId,
    period: params.period,
  });
  if (params.startDate) qs.set('startDate', params.startDate);
  if (params.endDate) qs.set('endDate', params.endDate);
  if (params.filters?.source) qs.set('source', params.filters.source);
  if (params.filters?.category) qs.set('category', params.filters.category);
  if (params.filters?.status) qs.set('status', params.filters.status);
  if (params.refresh) qs.set('refresh', '1');
  return callPortalApi(`/api/analytics/overview?${qs.toString()}`, 'GET', idToken);
}

export function exportAnalyticsOnServer(
  idToken: string,
  payload: {
    orgId: string;
    format: 'csv' | 'pdf';
    dataset:
      | 'financial_trends'
      | 'financial_customers'
      | 'sales_sources'
      | 'jobs_workload'
      | 'inventory_intelligence'
      | 'marketing';
    period: AnalyticsPeriod;
    startDate?: string;
    endDate?: string;
    source?: string;
    category?: string;
    status?: string;
  }
): Promise<{
  ok: boolean;
  format: 'csv' | 'pdf';
  dataset: string;
  filename: string;
  csv: string;
  recordCount: number;
  audited: boolean;
}> {
  return callPortalApi('/api/analytics/export', 'POST', idToken, payload);
}

export function fetchAnalyticsConfigs(
  idToken: string,
  orgId: string
): Promise<{
  configs: AnalyticsReportConfig[];
  reminders: AnalyticsReportReminder[];
  auditLogs: AnalyticsAuditLog[];
}> {
  return callPortalApi(
    `/api/analytics/configs?orgId=${encodeURIComponent(orgId)}`,
    'GET',
    idToken
  );
}

export function saveAnalyticsConfigOnServer(
  idToken: string,
  payload: {
    orgId: string;
    name: string;
    description?: string;
    period: AnalyticsPeriod;
    customStartDate?: string;
    customEndDate?: string;
    section: AnalyticsReportConfig['section'];
    filters: AnalyticsFilters;
  }
): Promise<{ config: AnalyticsReportConfig }> {
  return callPortalApi('/api/analytics/configs', 'POST', idToken, payload);
}

export function deleteAnalyticsConfigOnServer(
  idToken: string,
  configId: string
): Promise<{ deleted: boolean; id: string }> {
  return callPortalApi(
    `/api/analytics/configs/${encodeURIComponent(configId)}`,
    'DELETE',
    idToken
  );
}

export function createAnalyticsReminderOnServer(
  idToken: string,
  payload: {
    orgId: string;
    title: string;
    configId?: string;
    frequency: AnalyticsReportReminder['frequency'];
    nextRunDate: string;
    recipientNote?: string;
  }
): Promise<{ reminder: AnalyticsReportReminder }> {
  return callPortalApi('/api/analytics/reminders', 'POST', idToken, payload);
}

export function deleteAnalyticsReminderOnServer(
  idToken: string,
  reminderId: string
): Promise<{ deleted: boolean; id: string }> {
  return callPortalApi(
    `/api/analytics/reminders/${encodeURIComponent(reminderId)}`,
    'DELETE',
    idToken
  );
}

export function queryAnalyticsAiOnServer(
  idToken: string,
  payload: {
    orgId: string;
    question: string;
    period: AnalyticsPeriod;
    startDate?: string;
    endDate?: string;
  }
): Promise<AnalyticsAiQueryResponse> {
  return callPortalApi('/api/analytics/ai-query', 'POST', idToken, payload);
}

// ---------------------------------------------------------------------------
// PHASE 12 — Mobile Technician Experience & Field Service Operations
// ---------------------------------------------------------------------------

export function fetchTechnicianDashboard(
  idToken: string,
  orgId: string
): Promise<TechnicianDashboardResponse> {
  return callPortalApi(`/api/technician/dashboard?orgId=${encodeURIComponent(orgId)}`, 'GET', idToken);
}

export function fetchTechnicianJobDetail(
  idToken: string,
  jobId: string
): Promise<TechnicianJobDetailResponse> {
  return callPortalApi(`/api/technician/jobs/${encodeURIComponent(jobId)}`, 'GET', idToken);
}

export function updateTechnicianJobStatusOnServer(
  idToken: string,
  jobId: string,
  payload: {
    status: JobStatus;
    note?: string;
    expectedUpdatedAt?: string;
    clientRequestId?: string;
  }
): Promise<{ status: string; message?: string; serverData?: Record<string, unknown> }> {
  return callPortalApi(`/api/technician/jobs/${encodeURIComponent(jobId)}/status`, 'POST', idToken, payload);
}

export function createTechnicianJobUpdateOnServer(
  idToken: string,
  jobId: string,
  payload: {
    kind: JobProgressUpdateKind;
    body: string;
    clientRequestId?: string;
    syncedFromOffline?: boolean;
  }
): Promise<{ deduplicated: boolean; update: JobProgressUpdate }> {
  return callPortalApi(`/api/technician/jobs/${encodeURIComponent(jobId)}/updates`, 'POST', idToken, payload);
}

export function initJobChecklistOnServer(
  idToken: string,
  jobId: string,
  payload?: { title?: string; items?: Array<Pick<JobChecklistItem, 'id' | 'section' | 'label' | 'required'>> }
): Promise<{ checklist: JobChecklist }> {
  return callPortalApi(`/api/technician/jobs/${encodeURIComponent(jobId)}/checklist/init`, 'POST', idToken, payload || {});
}

export function toggleJobChecklistItemOnServer(
  idToken: string,
  jobId: string,
  checklistId: string,
  itemId: string,
  payload: { completed: boolean; expectedVersion?: number; note?: string }
): Promise<{ checklist: JobChecklist }> {
  return callPortalApi(
    `/api/technician/jobs/${encodeURIComponent(jobId)}/checklist/${encodeURIComponent(checklistId)}/items/${encodeURIComponent(itemId)}`,
    'PATCH',
    idToken,
    payload
  );
}

export function uploadJobAttachmentOnServer(
  idToken: string,
  jobId: string,
  payload: {
    filename: string;
    mimeType: string;
    dataBase64: string;
    kind: JobAttachmentKind;
    caption?: string;
    retentionDays?: number;
  }
): Promise<{ attachment: JobAttachment }> {
  return callPortalApi(`/api/technician/jobs/${encodeURIComponent(jobId)}/attachments`, 'POST', idToken, payload);
}

export function deleteJobAttachmentOnServer(
  idToken: string,
  attachmentId: string
): Promise<{ deleted: boolean; id: string }> {
  return callPortalApi(`/api/technician/attachments/${encodeURIComponent(attachmentId)}`, 'DELETE', idToken);
}

export function createMaterialRequestOnServer(
  idToken: string,
  payload: {
    jobId: string;
    itemId?: string;
    itemName: string;
    sku?: string;
    requestedQty: number;
    unit?: string;
    urgency?: MaterialRequestUrgency;
    notes?: string;
  }
): Promise<{ request: MaterialRequest }> {
  return callPortalApi('/api/technician/material-requests', 'POST', idToken, payload);
}

export function reviewMaterialRequestOnServer(
  idToken: string,
  requestId: string,
  payload: { status: MaterialRequestStatus; reviewNote?: string }
): Promise<{ request: MaterialRequest }> {
  return callPortalApi(
    `/api/technician/material-requests/${encodeURIComponent(requestId)}`,
    'PATCH',
    idToken,
    payload
  );
}

export function createJobAcknowledgementLinkOnServer(
  idToken: string,
  jobId: string,
  payload: { serviceSummary?: string; verificationPin?: string; expiresInDays?: number }
): Promise<{ token: string; url: string; acknowledgement: JobAcknowledgementSummary }> {
  return callPortalApi(
    `/api/technician/jobs/${encodeURIComponent(jobId)}/acknowledgement-link`,
    'POST',
    idToken,
    payload
  );
}

export function markTechNotificationReadOnServer(
  idToken: string,
  notifId: string
): Promise<{ ok: boolean; id: string; read: boolean }> {
  return callPortalApi(
    `/api/technician/notifications/${encodeURIComponent(notifId)}/read`,
    'PATCH',
    idToken
  );
}

export function saveTechNotificationPrefsOnServer(
  idToken: string,
  payload: {
    orgId: string;
    jobAssigned: boolean;
    scheduleChanged: boolean;
    jobCancelled: boolean;
    customerMessage: boolean;
    materialRequest: boolean;
    jobUpdate: boolean;
    hideSensitivePreview: boolean;
  }
): Promise<{ notificationPrefs: TechnicianNotificationPrefs }> {
  return callPortalApi('/api/technician/notification-prefs', 'PUT', idToken, payload);
}

export function syncTechnicianOfflineQueueOnServer(
  idToken: string,
  orgId: string,
  operations: Array<Pick<OfflineSyncOperation, 'clientRequestId' | 'type' | 'jobId' | 'payload'>>
): Promise<{ results: OfflineSyncItemResult[] }> {
  return callPortalApi('/api/technician/sync', 'POST', idToken, { orgId, operations });
}

// ---------------------------------------------------------------------------
// PHASE 13 — Production Readiness (Owner/Admin only)
// ---------------------------------------------------------------------------

export function fetchProductionReadiness(
  idToken: string,
  orgId: string
): Promise<ProductionReadinessOverview> {
  return callPortalApi(`/api/readiness/overview?orgId=${encodeURIComponent(orgId)}`, 'GET', idToken);
}

// ---------------------------------------------------------------------------
// PHASE 14 — Controlled Pilot, Guided Onboarding & Operational Validation
// ---------------------------------------------------------------------------

export function fetchPilotOverview(
  idToken: string,
  orgId: string
): Promise<PilotOverviewResponse> {
  return callPortalApi(`/api/pilot/overview?orgId=${encodeURIComponent(orgId)}`, 'GET', idToken);
}

export function savePilotEnrollmentOnServer(
  idToken: string,
  payload: {
    orgId: string;
    orgName?: string;
    trade?: string;
    contactName: string;
    contactEmail: string;
    pilotStartDate: string;
    reviewDate: string;
    onboardingStatus: PilotOnboardingStatus;
    evaluationStatus: PilotEvaluationStatus;
    notes?: string;
  }
): Promise<{ enrollment: PilotEnrollment }> {
  return callPortalApi('/api/pilot/enrollment', 'PUT', idToken, payload);
}

export function saveOnboardingProgressOnServer(
  idToken: string,
  payload: {
    orgId: string;
    steps: Array<Pick<OnboardingStepState, 'key' | 'completed' | 'notes'>>;
    customerImportConsentGranted?: boolean;
  }
): Promise<{ onboarding: OnboardingProgress }> {
  return callPortalApi('/api/pilot/onboarding', 'PUT', idToken, payload);
}

export function submitPilotFeedbackOnServer(
  idToken: string,
  payload: {
    orgId: string;
    category: PilotFeedbackCategory;
    priority: PilotFeedbackPriority;
    title: string;
    description: string;
  }
): Promise<{ feedback: PilotFeedback }> {
  return callPortalApi('/api/pilot/feedback', 'POST', idToken, payload);
}

export function respondToPilotFeedbackOnServer(
  idToken: string,
  feedbackId: string,
  payload: {
    status: PilotFeedbackStatus;
    adminResponse?: string;
  }
): Promise<{ feedback: PilotFeedback }> {
  return callPortalApi(`/api/pilot/feedback/${encodeURIComponent(feedbackId)}`, 'PATCH', idToken, payload);
}

export function savePricingExperimentOnServer(
  idToken: string,
  payload: {
    id?: string;
    orgId: string;
    name: string;
    hypothesis: string;
    status: PricingExperiment['status'];
    tiers: PricingExperimentTier[];
  }
): Promise<{ experiment: PricingExperiment }> {
  return callPortalApi('/api/pilot/pricing-experiments', 'POST', idToken, payload);
}

export function deletePricingExperimentOnServer(
  idToken: string,
  experimentId: string
): Promise<{ deleted: boolean; id: string }> {
  return callPortalApi(`/api/pilot/pricing-experiments/${encodeURIComponent(experimentId)}`, 'DELETE', idToken);
}

export async function downloadPilotEvaluationCsv(
  idToken: string,
  orgId: string
): Promise<string> {
  const resp = await fetch(`/api/pilot/report/export?orgId=${encodeURIComponent(orgId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (!resp.ok) {
    let message = 'Unable to export pilot evaluation report.';
    try {
      const json = (await resp.json()) as { error?: string };
      if (json.error) message = json.error;
    } catch {
      // Keep default error message
    }
    throw new Error(message);
  }
  return resp.text();
}

