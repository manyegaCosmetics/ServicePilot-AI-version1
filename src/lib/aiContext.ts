import { fromCents, isInvoiceOverdue, toCents } from './finance.ts';
import { isJobOverdue, todayInTimeZone, utcIsoToLocalParts } from './scheduling.ts';
import type {
  Activity,
  AiActionProposal,
  AiDataSourceRef,
  AiReportMetric,
  AiReportType,
  AiSafeActionType,
  AiSettings,
  AiUsageLog,
  AiUsageSummary,
  AiWritingType,
  Appointment,
  Customer,
  Estimate,
  Invoice,
  Job,
  Lead,
  Membership,
  Organization,
  OrgRole,
} from '../types/domain.ts';

export const AI_REPORT_TYPES: { id: AiReportType; label: string; description: string }[] = [
  { id: 'daily_operations', label: 'Daily Operational Summary', description: 'Today’s scheduled jobs, appointments, overdue items, and immediate priorities.' },
  { id: 'weekly_performance', label: 'Weekly Performance Summary', description: 'Activity, job progress, new leads, and billing momentum over the last 7 days.' },
  { id: 'monthly_business', label: 'Monthly Business Summary', description: 'Month-to-date jobs, estimates, invoiced totals, payments collected, and balances.' },
  { id: 'job_completion', label: 'Job Completion Report', description: 'Completed vs active, on-hold, overdue, and cancelled job breakdown.' },
  { id: 'lead_conversion', label: 'Lead Conversion Report', description: 'Open pipeline, qualified leads, follow-ups needed, and conversion rate.' },
  { id: 'estimate_performance', label: 'Estimate Performance Report', description: 'Awaiting approval, approved, rejected, expired, and converted quotes.' },
  { id: 'outstanding_invoices', label: 'Outstanding Invoice Summary', description: 'Unpaid and overdue receivables with recorded payments and void exclusions.' },
  { id: 'technician_workload', label: 'Technician Workload Summary', description: 'Active and completed job counts plus scheduled hours by technician.' },
];

export const AI_WRITING_TYPES: { id: AiWritingType; label: string; description: string; recordKind?: 'customer' | 'estimate' | 'invoice' | 'job' | 'appointment' | 'lead' }[] = [
  { id: 'customer_email', label: 'Customer Email', description: 'Professional general update or outreach email.', recordKind: 'customer' },
  { id: 'estimate_description', label: 'Estimate Description', description: 'Clear contractor scope of work for a quote.', recordKind: 'estimate' },
  { id: 'invoice_reminder', label: 'Invoice Reminder', description: 'Polite payment reminder referencing actual balance due.', recordKind: 'invoice' },
  { id: 'appointment_confirmation', label: 'Appointment Confirmation', description: 'Confirm visit date, local time window, and arrival expectations.', recordKind: 'appointment' },
  { id: 'job_completion_message', label: 'Job Completion Message', description: 'Summary of completed work and next-step recommendations.', recordKind: 'job' },
  { id: 'follow_up_message', label: 'Follow-Up Message', description: 'Non-pushy check-in for a pending quote or open lead.', recordKind: 'lead' },
  { id: 'customer_response', label: 'Professional Customer Response', description: 'Courteous response to an enquiry, delay, or complaint.', recordKind: 'customer' },
];

export const AI_SAFE_ACTION_TYPES: ReadonlySet<AiSafeActionType> = new Set([
  'create_draft_estimate',
  'prepare_invoice_reminder',
  'prepare_customer_response',
  'prepare_job_summary',
]);

export const DEFAULT_AI_SETTINGS: Omit<AiSettings, 'orgId' | 'updatedBy' | 'updatedAt'> = {
  enabled: true,
  dailyOrgLimit: 100,
  dailyUserLimit: 30,
  monthlyOrgLimit: 1000,
};

export const PROHIBITED_AI_CAPABILITIES = [
  'Recording or reversing customer payments',
  'Voiding or issuing final invoices',
  'Approving or rejecting estimates on behalf of a customer',
  'Deleting financial records, estimates, or invoices',
  'Changing user roles, permissions, or memberships',
  'Transferring organization ownership',
] as const;

/**
 * Strips ASCII control characters, neutralizes XML/prompt delimiter injection attempts,
 * and caps length so stored business notes/descriptions can never hijack system instructions.
 */
export function sanitizeUntrustedText(raw: unknown, maxLen = 400): string {
  if (raw === null || raw === undefined) return '';
  let text = String(raw);
  // Strip C0 control chars except tab/newline
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ');
  // Neutralize delimiter tags that could mimic system or untrusted block boundaries
  text = text.replace(/<\s*\/?\s*(untrusted_org_data|system|system_instruction|instruction|developer|assistant|prompt|tool_call|tool_result)\b[^>]*>/gi, '[filtered-tag]');
  // Collapse excessive whitespace
  text = text.replace(/\r\n/g, '\n').replace(/[ \t]{3,}/g, '  ').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length > maxLen) {
    text = `${text.slice(0, Math.max(0, maxLen - 1)).trim()}…`;
  }
  return text;
}

export function wrapUntrustedData(label: string, content: string): string {
  const safeLabel = sanitizeUntrustedText(label, 60).replace(/"/g, "'");
  return `<untrusted_org_data source="${safeLabel}">\n${content}\n</untrusted_org_data>`;
}

export interface ProhibitedIntentResult {
  blocked: boolean;
  category?: string;
  reason?: string;
}

const PROHIBITED_PATTERNS: Array<{ category: string; regex: RegExp; reason: string }> = [
  {
    category: 'record_payment',
    regex: /\b(record|log|mark|post|add|enter|apply|process|register|submit)\s+(a\s+|the\s+|this\s+|all\s+)?(invoice\s+|customer\s+|partial\s+|full\s+)?(payment|paid|settlement)\b|\bmark\s+(?:the\s+|this\s+)?(?:invoice\s+)?(?:inv[-#\s]?[a-z0-9-]+|invoice)\s+(?:as\s+)?paid\b/i,
    reason: 'For financial integrity, the AI Assistant cannot record payments or mark invoices as paid. Please use the Invoices module to record verified payments manually.',
  },
  {
    category: 'void_invoice',
    regex: /\b(void|cancel|nullify|write\s*off)\s+(?:the\s+|this\s+|all\s+)?(?:invoice\s+[a-z0-9-]+|invoice|inv[-#\s]?[a-z0-9-]+|billing\s+record)\b/i,
    reason: 'The AI Assistant cannot void invoices or cancel billing records. Owners and Administrators must perform voids directly in the Invoices module with a written reason.',
  },
  {
    category: 'approve_estimate',
    regex: /\b(approve|sign|accept|reject|decline)\s+(the\s+|this\s+)?(estimate|quote|est[-#\s]?\w+)\s*(for|on\s+behalf\s+of|as)\s+(the\s+)?(customer|client|homeowner)\b|\bauto[- ]?approve\s+(the\s+|this\s+)?(estimate|quote)\b/i,
    reason: 'The AI Assistant cannot approve or reject estimates on behalf of customers. Share the secure customer approval link so the customer can respond directly.',
  },
  {
    category: 'delete_financial_record',
    regex: /\b(delete|remove|erase|purge|destroy|wipe|drop)\s+(the\s+|this\s+|all\s+|my\s+)?(invoice|invoices|estimate|estimates|payment|payments|financial\s+record|financial\s+records|billing\s+history)\b/i,
    reason: 'The AI Assistant cannot delete estimates, invoices, payments, or financial records. Draft-only deletions must be confirmed manually in the relevant module.',
  },
  {
    category: 'change_permissions',
    regex: /\b(change|update|modify|grant|revoke|promote|demote|elevate|escalate|set)\s+(a\s+|the\s+|my\s+|\w+'s\s+)?(user\s+)?(role|roles|permissions|access\s+level|membership|admin\s+rights|owner\s+rights)\b|\bmake\s+(me|him|her|them|\w+)\s+(an?\s+)?(admin|administrator|owner|manager)\b/i,
    reason: 'The AI Assistant cannot modify user roles, permissions, or team memberships. Only Owners and Administrators can manage access inside the Team module.',
  },
  {
    category: 'transfer_ownership',
    regex: /\b(transfer|reassign|hand\s+over|give)\s+(the\s+|my\s+)?(org|organization|company|account)?\s*ownership\b/i,
    reason: 'The AI Assistant cannot transfer organization ownership.',
  },
];

/**
 * Checks whether a user prompt is explicitly asking the AI to execute a prohibited operation.
 * Purely informational phrasing like "How do I void an invoice?" is NOT blocked.
 */
export function detectProhibitedActionIntent(prompt: string): ProhibitedIntentResult {
  const cleaned = sanitizeUntrustedText(prompt, 4000);
  if (!cleaned) return { blocked: false };

  // Allow informational "how do I / what happens / explain / policy" questions
  const isInformational = /^(how\s+(do|can)\s+i|what\s+(happens|is|are)|why\s+(can't|cannot)|can\s+you\s+explain|explain\s+how|who\s+can)\b/i.test(cleaned);
  if (isInformational) return { blocked: false };

  // Note: allow "prepare an invoice reminder" / "draft an invoice email" — those are safe
  if (/^\s*(prepare|draft|write|compose)\s+(an?\s+)?(invoice\s+reminder|customer\s+email|follow[- ]?up|reply|response)/i.test(cleaned)) {
    return { blocked: false };
  }

  for (const rule of PROHIBITED_PATTERNS) {
    if (rule.regex.test(cleaned)) {
      return { blocked: true, category: rule.category, reason: rule.reason };
    }
  }
  return { blocked: false };
}

export function validateActionProposal(raw: unknown): AiActionProposal | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const type = typeof obj.type === 'string' ? obj.type.trim() : '';
  if (!AI_SAFE_ACTION_TYPES.has(type as AiSafeActionType)) {
    return null;
  }
  const id = typeof obj.id === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(obj.id)
    ? obj.id
    : `actprop_${Math.random().toString(36).slice(2, 10)}`;
  const title = sanitizeUntrustedText(obj.title, 120);
  const summary = sanitizeUntrustedText(obj.summary, 400);
  if (!title || !summary) return null;

  const rawParams = obj.parameters && typeof obj.parameters === 'object' && !Array.isArray(obj.parameters)
    ? (obj.parameters as Record<string, unknown>)
    : {};

  const safeParams: Record<string, unknown> = {};
  if (type === 'create_draft_estimate') {
    if (typeof rawParams.customerId === 'string') safeParams.customerId = rawParams.customerId.trim().slice(0, 128);
    if (typeof rawParams.customerName === 'string') safeParams.customerName = sanitizeUntrustedText(rawParams.customerName, 140);
    if (typeof rawParams.serviceTitle === 'string') safeParams.serviceTitle = sanitizeUntrustedText(rawParams.serviceTitle, 160);
    if (typeof rawParams.serviceDescription === 'string') safeParams.serviceDescription = sanitizeUntrustedText(rawParams.serviceDescription, 2000);
    if (typeof rawParams.notes === 'string') safeParams.notes = sanitizeUntrustedText(rawParams.notes, 1000);
    if (Array.isArray(rawParams.lineItems)) {
      safeParams.lineItems = rawParams.lineItems
        .slice(0, 20)
        .filter((li): li is Record<string, unknown> => Boolean(li) && typeof li === 'object')
        .map((li) => ({
          kind: ['Labour', 'Material', 'Equipment', 'Service'].includes(String(li.kind)) ? String(li.kind) : 'Service',
          description: sanitizeUntrustedText(li.description, 240) || 'Line item (review required)',
          quantity: Math.max(0.01, Math.min(10000, Number(li.quantity) || 1)),
          unitPrice: Math.max(0, Math.min(1000000, Number(li.unitPrice) || 0)),
          taxable: li.taxable !== false,
        }));
    }
    if (!safeParams.serviceTitle) return null;
  } else if (type === 'prepare_invoice_reminder') {
    if (typeof rawParams.invoiceId === 'string') safeParams.invoiceId = rawParams.invoiceId.trim().slice(0, 128);
    if (typeof rawParams.invoiceNumber === 'string') safeParams.invoiceNumber = sanitizeUntrustedText(rawParams.invoiceNumber, 60);
    if (typeof rawParams.customerName === 'string') safeParams.customerName = sanitizeUntrustedText(rawParams.customerName, 140);
    if (typeof rawParams.tone === 'string') safeParams.tone = ['friendly', 'standard', 'firm'].includes(rawParams.tone) ? rawParams.tone : 'friendly';
  } else if (type === 'prepare_customer_response') {
    if (typeof rawParams.customerId === 'string') safeParams.customerId = rawParams.customerId.trim().slice(0, 128);
    if (typeof rawParams.customerName === 'string') safeParams.customerName = sanitizeUntrustedText(rawParams.customerName, 140);
    if (typeof rawParams.topic === 'string') safeParams.topic = sanitizeUntrustedText(rawParams.topic, 300);
  } else if (type === 'prepare_job_summary') {
    if (typeof rawParams.jobId === 'string') safeParams.jobId = rawParams.jobId.trim().slice(0, 128);
    if (typeof rawParams.jobNumber === 'string') safeParams.jobNumber = sanitizeUntrustedText(rawParams.jobNumber, 60);
  }

  return {
    id,
    type: type as AiSafeActionType,
    title,
    summary,
    requiresConfirmation: true,
    parameters: safeParams,
    status: 'proposed',
  };
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function extractIsoDateInTz(val: unknown, timeZone: string): string {
  if (!val) return '';
  if (typeof val === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
    const parts = utcIsoToLocalParts(val, timeZone);
    return parts?.date || '';
  }
  if (typeof val === 'object' && val !== null && 'seconds' in (val as Record<string, unknown>)) {
    const secs = Number((val as { seconds?: number }).seconds);
    if (Number.isFinite(secs)) {
      return utcIsoToLocalParts(new Date(secs * 1000), timeZone)?.date || '';
    }
  }
  return '';
}

export interface SnapshotInput {
  role: OrgRole | string;
  uid: string;
  org: Partial<Organization> & { id: string; name: string };
  customers: Customer[];
  leads: Lead[];
  jobs: Job[];
  appointments: Appointment[];
  members: Membership[];
  estimates: Estimate[];
  invoices: Invoice[];
  activities: Activity[];
  now?: Date;
}

export interface AuthorizedBusinessSnapshot {
  orgId: string;
  orgName: string;
  currency: string;
  timeZone: string;
  taxLabel: string;
  defaultTaxRate: number;
  role: string;
  isTechnicianScope: boolean;
  redactedModules: string[];
  hasDemoData: boolean;
  dateRanges: {
    today: string;
    weekStart: string;
    weekEnd: string;
    monthStart: string;
    monthEnd: string;
  };
  sources: AiDataSourceRef[];
  metrics: {
    customerCount: number;
    openLeadsCount: number;
    qualifiedLeadsCount: number;
    convertedLeadsCount: number;
    lostLeadsCount: number;
    leadsNeedingFollowUp: number;
    leadPipelineValue: number;
    totalJobsCount: number;
    jobsScheduledToday: number;
    overdueJobsCount: number;
    activeJobsCount: number;
    onHoldJobsCount: number;
    completedJobsThisMonth: number;
    completedJobsTotal: number;
    cancelledJobsCount: number;
    appointmentsToday: number;
    estimatesAwaitingApproval: number;
    estimatesDraftCount: number;
    estimatesApprovedCount: number;
    estimatesRejectedCount: number;
    estimatesExpiredCount: number;
    estimatesConvertedCount: number;
    estimatesTotalValueOpen: number;
    invoicesTotalBilled: number;
    invoicesCollected: number;
    invoicesOutstanding: number;
    invoicesOverdueCount: number;
    invoicesOverdueBalance: number;
    invoicesVoidCount: number;
    invoicesDraftCount: number;
    paymentsRecordedCount: number;
  };
  techWorkload: Array<{
    name: string;
    activeJobs: number;
    overdueJobs: number;
    completedThisMonth: number;
    scheduledMinutesToday: number;
  }>;
  serializedContext: string;
  demoRecordCounts: Record<string, number>;
  allowedCustomerIds: string[];
}

export function buildAuthorizedBusinessSnapshot(input: SnapshotInput): AuthorizedBusinessSnapshot {
  const now = input.now || new Date();
  const timeZone = input.org.timeZone || 'America/Chicago';
  const currency = input.org.currency || 'USD';
  const today = todayInTimeZone(timeZone, now);
  const weekStart = addDaysYmd(today, -6);
  const weekEnd = today;
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthEnd = today;

  const isTech = input.role === 'Technician';
  const redactedModules: string[] = [];

  // Role-based filtering: Technicians ONLY see their own assigned jobs/appointments and no sensitive financial totals
  const scopedJobs = isTech
    ? input.jobs.filter(
        (j) =>
          j.orgId === input.org.id &&
          Array.isArray(j.assignedTechIds) &&
          j.assignedTechIds.includes(input.uid)
      )
    : input.jobs.filter((j) => j.orgId === input.org.id);

  const scopedAppointments = isTech
    ? input.appointments.filter(
        (a) =>
          a.orgId === input.org.id &&
          Array.isArray(a.assignedTechIds) &&
          a.assignedTechIds.includes(input.uid)
      )
    : input.appointments.filter((a) => a.orgId === input.org.id);

  const scopedCustomers = isTech
    ? (() => {
        const custIds = new Set(scopedJobs.map((j) => j.customerId).filter(Boolean));
        return input.customers.filter((c) => c.orgId === input.org.id && custIds.has(c.id));
      })()
    : input.customers.filter((c) => c.orgId === input.org.id);

  const scopedLeads = isTech
    ? (redactedModules.push('leads'), [] as Lead[])
    : input.leads.filter((l) => l.orgId === input.org.id);

  const scopedEstimates = isTech
    ? (redactedModules.push('estimates'), [] as Estimate[])
    : input.estimates.filter((e) => e.orgId === input.org.id);

  const scopedInvoices = isTech
    ? (redactedModules.push('invoices', 'payments'), [] as Invoice[])
    : input.invoices.filter((i) => i.orgId === input.org.id);

  const scopedMembers = input.members.filter((m) => m.orgId === input.org.id && m.status === 'Active');
  const scopedActivities = isTech
    ? input.activities.filter((a) => a.orgId === input.org.id && a.actorId === input.uid)
    : input.activities.filter((a) => a.orgId === input.org.id);

  const demoRecordCounts = {
    customers: scopedCustomers.filter((x) => x.isDemo).length,
    leads: scopedLeads.filter((x) => x.isDemo).length,
    jobs: scopedJobs.filter((x) => x.isDemo).length,
    appointments: scopedAppointments.filter((x) => x.isDemo).length,
    estimates: scopedEstimates.filter((x) => x.isDemo).length,
    invoices: scopedInvoices.filter((x) => x.isDemo).length,
  };
  const hasDemoData = Object.values(demoRecordCounts).some((n) => n > 0);

  // Job metrics
  const isJobActive = (s: string) => ['New', 'Pending', 'Scheduled', 'Dispatched', 'In Progress', 'On Hold'].includes(s);
  const jobDate = (j: Job) => j.scheduledDate || (j.scheduledStart ? utcIsoToLocalParts(j.scheduledStart, timeZone)?.date || '' : '');
  const jobCompletedDate = (j: Job) =>
    extractIsoDateInTz(j.actualCompletionDate, timeZone) ||
    extractIsoDateInTz(j.updatedAt, timeZone) ||
    jobDate(j);

  const jobsScheduledToday = scopedJobs.filter(
    (j) => j.status !== 'Cancelled' && j.status !== 'Completed' && jobDate(j) === today
  );
  const overdueJobs = scopedJobs.filter((j) => isJobOverdue(j, timeZone, now));
  const activeJobs = scopedJobs.filter((j) => isJobActive(j.status));
  const onHoldJobs = scopedJobs.filter((j) => j.status === 'On Hold');
  const completedJobs = scopedJobs.filter((j) => j.status === 'Completed');
  const completedJobsThisMonth = completedJobs.filter((j) => {
    const d = jobCompletedDate(j);
    return d >= monthStart && d <= monthEnd;
  });
  const cancelledJobs = scopedJobs.filter((j) => j.status === 'Cancelled');

  // Appointment metrics
  const appointmentsToday = scopedAppointments.filter((a) => a.status !== 'Cancelled' && a.date === today);

  // Lead metrics
  const openLeads = scopedLeads.filter((l) => !['Converted', 'Lost'].includes(l.status));
  const qualifiedLeads = scopedLeads.filter((l) => l.status === 'Qualified');
  const convertedLeads = scopedLeads.filter((l) => l.status === 'Converted');
  const lostLeads = scopedLeads.filter((l) => l.status === 'Lost');
  const leadsNeedingFollowUp = openLeads.filter(
    (l) => (l.followUpDate && l.followUpDate <= today) || l.status === 'New'
  );
  const leadPipelineCents = openLeads.reduce((s, l) => s + Math.max(0, toCents(l.estimatedValue || 0)), 0);

  // Estimate metrics
  const estDraft = scopedEstimates.filter((e) => e.status === 'Draft');
  const estAwaiting = scopedEstimates.filter((e) => e.status === 'Sent' || e.status === 'Viewed');
  const estApproved = scopedEstimates.filter((e) => e.status === 'Approved');
  const estRejected = scopedEstimates.filter((e) => e.status === 'Rejected' || e.status === 'Declined');
  const estExpired = scopedEstimates.filter((e) => e.status === 'Expired');
  const estConverted = scopedEstimates.filter((e) => e.status === 'Converted');
  const estOpenValueCents = [...estAwaiting, ...estApproved].reduce(
    (s, e) => s + Math.max(0, toCents(e.total || 0)),
    0
  );

  // Invoice metrics (strictly exclude Void from billed/receivables; exclude Draft from outstanding)
  const voidInvoices = scopedInvoices.filter((i) => i.status === 'Void');
  const draftInvoices = scopedInvoices.filter((i) => i.status === 'Draft');
  const issuedInvoices = scopedInvoices.filter((i) => i.status !== 'Void' && i.status !== 'Draft');

  const billedCents = issuedInvoices.reduce((s, i) => s + Math.max(0, toCents(i.total || 0)), 0);
  const collectedCents = issuedInvoices.reduce((s, i) => s + Math.max(0, toCents(i.amountPaid || 0)), 0);
  const outstandingCents = issuedInvoices.reduce(
    (s, i) => s + Math.max(0, toCents(i.total || 0) - toCents(i.amountPaid || 0)),
    0
  );
  const overdueInvoices = issuedInvoices.filter((i) => isInvoiceOverdue(i, today));
  const overdueBalanceCents = overdueInvoices.reduce(
    (s, i) => s + Math.max(0, toCents(i.total || 0) - toCents(i.amountPaid || 0)),
    0
  );
  const paymentsRecordedCount = issuedInvoices.reduce(
    (s, i) => s + (Array.isArray(i.payments) ? i.payments.length : toCents(i.amountPaid || 0) > 0 ? 1 : 0),
    0
  );

  // Technician workload summary (scoped to self for Technicians)
  const techMap = new Map<string, { name: string; activeJobs: number; overdueJobs: number; completedThisMonth: number; scheduledMinutesToday: number }>();
  if (!isTech) {
    for (const m of scopedMembers) {
      if (m.role === 'Technician' || m.title?.toLowerCase().includes('tech')) {
        techMap.set(m.displayName, { name: m.displayName, activeJobs: 0, overdueJobs: 0, completedThisMonth: 0, scheduledMinutesToday: 0 });
      }
    }
  }
  for (const j of scopedJobs) {
    const names = j.assignedTechNames?.length
      ? j.assignedTechNames
      : j.assignedTechName
        ? [j.assignedTechName]
        : ['Unassigned'];
    for (const rawName of names) {
      const name = sanitizeUntrustedText(rawName, 60) || 'Unassigned';
      const entry = techMap.get(name) || { name, activeJobs: 0, overdueJobs: 0, completedThisMonth: 0, scheduledMinutesToday: 0 };
      if (isJobActive(j.status)) entry.activeJobs += 1;
      if (isJobOverdue(j, timeZone, now)) entry.overdueJobs += 1;
      if (j.status === 'Completed') {
        const d = jobCompletedDate(j);
        if (d >= monthStart && d <= monthEnd) entry.completedThisMonth += 1;
      }
      if (j.status !== 'Cancelled' && j.status !== 'Completed' && jobDate(j) === today) {
        entry.scheduledMinutesToday += Math.max(0, Number(j.estimatedDurationMinutes) || 0);
      }
      techMap.set(name, entry);
    }
  }
  const techWorkload = Array.from(techMap.values()).sort((a, b) => b.activeJobs - a.activeJobs).slice(0, 20);

  const sources: AiDataSourceRef[] = [
    { module: 'Customers', count: scopedCustomers.length, demoCount: demoRecordCounts.customers, scopeNote: isTech ? 'Assigned job customers only' : 'All org customers' },
    { module: 'Jobs', count: scopedJobs.length, demoCount: demoRecordCounts.jobs, scopeNote: isTech ? 'Assigned to you only' : 'All org jobs' },
    { module: 'Appointments', count: scopedAppointments.length, demoCount: demoRecordCounts.appointments, scopeNote: isTech ? 'Assigned to you only' : 'All org appointments' },
    { module: 'Activities', count: scopedActivities.length, scopeNote: isTech ? 'Your actions only' : 'Recent org activity' },
  ];
  if (!isTech) {
    sources.push(
      { module: 'Leads', count: scopedLeads.length, demoCount: demoRecordCounts.leads, scopeNote: 'All org leads' },
      { module: 'Estimates', count: scopedEstimates.length, demoCount: demoRecordCounts.estimates, scopeNote: 'All org estimates' },
      { module: 'Invoices & Payments', count: scopedInvoices.length, demoCount: demoRecordCounts.invoices, scopeNote: 'Void excluded from totals' }
    );
  }

  // Build minimized, sanitized, XML-delimited context for Gemini
  const money = (v: number) => `${currency} ${v.toFixed(2)}`;
  const lines: string[] = [
    `Organization: ${sanitizeUntrustedText(input.org.name, 120)}`,
    `Caller Role: ${sanitizeUntrustedText(input.role, 30)}${isTech ? ' (RESTRICTED: own jobs & appointments only; financial modules redacted)' : ''}`,
    `Currency: ${currency} | Time Zone: ${timeZone} | Tax Setting: ${sanitizeUntrustedText(input.org.taxLabel || 'Configurable Tax', 40)} (${Number(input.org.defaultTaxRate ?? 0)}%)`,
    `Today (local org TZ): ${today} | Rolling Week: ${weekStart} to ${weekEnd} | Month-to-Date: ${monthStart} to ${monthEnd}`,
    `Demo Data Present: ${hasDemoData ? `YES (${JSON.stringify(demoRecordCounts)}) — clearly label any demo records as sample/demo data!` : 'NO'}`,
    '',
    `SUMMARY METRICS:`,
    `- Customers visible: ${scopedCustomers.length}`,
    `- Jobs: total=${scopedJobs.length}, active=${activeJobs.length}, scheduledToday=${jobsScheduledToday.length}, overdue=${overdueJobs.length}, onHold=${onHoldJobs.length}, completedThisMonth=${completedJobsThisMonth.length}, completedTotal=${completedJobs.length}, cancelled=${cancelledJobs.length}`,
    `- Appointments today: ${appointmentsToday.length} (total visible: ${scopedAppointments.length})`,
  ];

  if (!isTech) {
    lines.push(
      `- Leads: total=${scopedLeads.length}, open=${openLeads.length}, qualified=${qualifiedLeads.length}, converted=${convertedLeads.length}, lost=${lostLeads.length}, needingFollowUp=${leadsNeedingFollowUp.length}, openPipeline=${money(fromCents(leadPipelineCents))}`,
      `- Estimates: total=${scopedEstimates.length}, draft=${estDraft.length}, awaitingApproval(Sent/Viewed)=${estAwaiting.length}, approved=${estApproved.length}, rejected=${estRejected.length}, expired=${estExpired.length}, converted=${estConverted.length}, openValue=${money(fromCents(estOpenValueCents))}`,
      `- Invoices (Void excluded from financial totals): total=${scopedInvoices.length}, issuedOrOpen=${issuedInvoices.length}, draft=${draftInvoices.length}, voidExcluded=${voidInvoices.length}, totalBilled=${money(fromCents(billedCents))}, totalCollected=${money(fromCents(collectedCents))}, totalOutstanding=${money(fromCents(outstandingCents))}, overdueCount=${overdueInvoices.length}, overdueBalance=${money(fromCents(overdueBalanceCents))}, recordedPayments=${paymentsRecordedCount}`
    );
  } else {
    lines.push(`- Financial/CRM modules (Leads, Estimates, Invoices, Payments): REDACTED for Technician role.`);
  }

  // Detail lists (capped, PII-minimized, sanitized)
  const sections: string[] = [];
  if (jobsScheduledToday.length > 0 || overdueJobs.length > 0 || activeJobs.length > 0) {
    const jobSample = [...overdueJobs, ...jobsScheduledToday, ...activeJobs]
      .filter((j, idx, arr) => arr.findIndex((x) => x.id === j.id) === idx)
      .slice(0, 20)
      .map((j) =>
        `  * ${j.jobNumber} [id=${j.id}] | ${sanitizeUntrustedText(j.title, 70)} | Customer: ${sanitizeUntrustedText(j.customerName, 60)} | Status: ${j.status} | Priority: ${j.priority} | Date: ${jobDate(j) || 'Unscheduled'} | Overdue: ${isJobOverdue(j, timeZone, now) ? 'YES' : 'no'} | Tech: ${sanitizeUntrustedText(j.assignedTechNames?.join(', ') || j.assignedTechName || 'Unassigned', 50)}${j.isDemo ? ' [DEMO]' : ''}`
      );
    sections.push(`JOBS (up to 20 active/today/overdue):\n${jobSample.join('\n')}`);
  } else {
    sections.push('JOBS: None scheduled or active in scope.');
  }

  if (appointmentsToday.length > 0) {
    const apptLines = appointmentsToday.slice(0, 15).map((a) =>
      `  * ${sanitizeUntrustedText(a.title, 70)} | Customer: ${sanitizeUntrustedText(a.customerName, 60)} | ${a.date} ${a.startTime}-${a.endTime} | Status: ${a.status} | Tech: ${sanitizeUntrustedText(a.assignedTechName || 'Unassigned', 50)}${a.isDemo ? ' [DEMO]' : ''}`
    );
    sections.push(`APPOINTMENTS TODAY:\n${apptLines.join('\n')}`);
  }

  if (!isTech) {
    if (openLeads.length > 0) {
      const leadLines = openLeads.slice(0, 15).map((l) =>
        `  * [id=${l.id}] ${sanitizeUntrustedText(l.name, 60)} | Status: ${l.status} | Priority: ${l.priority || 'Medium'} | FollowUp: ${l.followUpDate || 'Unset'} | Value: ${money(Number(l.estimatedValue) || 0)} | Service: ${sanitizeUntrustedText(l.serviceType || 'Enquiry', 60)}${l.isDemo ? ' [DEMO]' : ''}`
      );
      sections.push(`OPEN LEADS (up to 15):\n${leadLines.join('\n')}`);
    }
    if (scopedEstimates.length > 0) {
      const estLines = scopedEstimates.slice(0, 15).map((e) =>
        `  * ${e.estimateNumber} [id=${e.id}] | Customer: ${sanitizeUntrustedText(e.customerName, 60)} | ${sanitizeUntrustedText(e.serviceTitle, 60)} | Status: ${e.status} | Total: ${money(Number(e.total) || 0)} | ValidUntil: ${e.validUntil || 'Unset'}${e.isDemo ? ' [DEMO]' : ''}`
      );
      sections.push(`ESTIMATES (up to 15):\n${estLines.join('\n')}`);
    }
    const unpaid = issuedInvoices.filter((i) => toCents(i.total || 0) - toCents(i.amountPaid || 0) > 0);
    if (unpaid.length > 0) {
      const invLines = unpaid.slice(0, 15).map((i) => {
        const bal = fromCents(Math.max(0, toCents(i.total || 0) - toCents(i.amountPaid || 0)));
        return `  * ${i.invoiceNumber} [id=${i.id}] | Customer: ${sanitizeUntrustedText(i.customerName, 60)} | Status: ${i.status} | Total: ${money(Number(i.total) || 0)} | Paid: ${money(Number(i.amountPaid) || 0)} | Balance: ${money(bal)} | Due: ${i.dueDate || 'Unset'} | Overdue: ${isInvoiceOverdue(i, today) ? 'YES' : 'no'}${i.isDemo ? ' [DEMO]' : ''}`;
      });
      sections.push(`UNPAID INVOICES (up to 15):\n${invLines.join('\n')}`);
    }
    if (scopedCustomers.length > 0) {
      const custLines = scopedCustomers.slice(0, 20).map((c) =>
        `  * [id=${c.id}] ${sanitizeUntrustedText(c.name, 60)} | Type: ${c.type} | Status: ${c.status}${c.isDemo ? ' [DEMO]' : ''}`
      );
      sections.push(`CUSTOMERS DIRECTORY (up to 20, PII minimized):\n${custLines.join('\n')}`);
    }
  }

  if (techWorkload.length > 0) {
    sections.push(
      `TECHNICIAN WORKLOAD:\n${techWorkload.map((t) => `  * ${t.name}: active=${t.activeJobs}, overdue=${t.overdueJobs}, completedThisMonth=${t.completedThisMonth}, scheduledMinToday=${t.scheduledMinutesToday}`).join('\n')}`
    );
  }

  const weekActs = scopedActivities
    .filter((a) => {
      const d = extractIsoDateInTz(a.createdAt, timeZone);
      return !d || (d >= weekStart && d <= weekEnd);
    })
    .slice(0, 15);
  if (weekActs.length > 0) {
    sections.push(
      `RECENT ACTIVITIES (up to 15):\n${weekActs.map((a) => `  * [${a.category}] ${sanitizeUntrustedText(a.actorName, 40)}: ${sanitizeUntrustedText(a.message, 120)}`).join('\n')}`
    );
  }

  const serializedContext = wrapUntrustedData(
    `org:${input.org.id}:role:${input.role}`,
    `${lines.join('\n')}\n\n${sections.join('\n\n')}`
  );

  return {
    orgId: input.org.id,
    orgName: sanitizeUntrustedText(input.org.name, 140),
    currency,
    timeZone,
    taxLabel: sanitizeUntrustedText(input.org.taxLabel || 'Configurable Tax', 40),
    defaultTaxRate: Number(input.org.defaultTaxRate ?? 0),
    role: String(input.role),
    isTechnicianScope: isTech,
    redactedModules,
    hasDemoData,
    dateRanges: { today, weekStart, weekEnd, monthStart, monthEnd },
    sources,
    metrics: {
      customerCount: scopedCustomers.length,
      openLeadsCount: openLeads.length,
      qualifiedLeadsCount: qualifiedLeads.length,
      convertedLeadsCount: convertedLeads.length,
      lostLeadsCount: lostLeads.length,
      leadsNeedingFollowUp: leadsNeedingFollowUp.length,
      leadPipelineValue: fromCents(leadPipelineCents),
      totalJobsCount: scopedJobs.length,
      jobsScheduledToday: jobsScheduledToday.length,
      overdueJobsCount: overdueJobs.length,
      activeJobsCount: activeJobs.length,
      onHoldJobsCount: onHoldJobs.length,
      completedJobsThisMonth: completedJobsThisMonth.length,
      completedJobsTotal: completedJobs.length,
      cancelledJobsCount: cancelledJobs.length,
      appointmentsToday: appointmentsToday.length,
      estimatesAwaitingApproval: estAwaiting.length,
      estimatesDraftCount: estDraft.length,
      estimatesApprovedCount: estApproved.length,
      estimatesRejectedCount: estRejected.length,
      estimatesExpiredCount: estExpired.length,
      estimatesConvertedCount: estConverted.length,
      estimatesTotalValueOpen: fromCents(estOpenValueCents),
      invoicesTotalBilled: fromCents(billedCents),
      invoicesCollected: fromCents(collectedCents),
      invoicesOutstanding: fromCents(outstandingCents),
      invoicesOverdueCount: overdueInvoices.length,
      invoicesOverdueBalance: fromCents(overdueBalanceCents),
      invoicesVoidCount: voidInvoices.length,
      invoicesDraftCount: draftInvoices.length,
      paymentsRecordedCount,
    },
    techWorkload,
    serializedContext,
    demoRecordCounts,
    allowedCustomerIds: scopedCustomers.map((c) => c.id),
  };
}

export function buildDeterministicReportMetrics(
  reportType: AiReportType,
  snapshot: AuthorizedBusinessSnapshot
): { title: string; dateRange: { start: string; end: string; timeZone: string; label: string }; metrics: AiReportMetric[] } {
  const m = snapshot.metrics;
  const cur = snapshot.currency;
  const money = (v: number) => `${cur} ${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const dr = snapshot.dateRanges;

  switch (reportType) {
    case 'daily_operations':
      return {
        title: 'Daily Operational Summary',
        dateRange: { start: dr.today, end: dr.today, timeZone: snapshot.timeZone, label: `Today (${dr.today}, ${snapshot.timeZone})` },
        metrics: [
          { label: 'Jobs Scheduled Today', value: String(m.jobsScheduledToday), source: 'Jobs collection' },
          { label: 'Appointments Today', value: String(m.appointmentsToday), source: 'Appointments collection' },
          { label: 'Overdue Active Jobs', value: String(m.overdueJobsCount), source: 'Jobs collection' },
          { label: 'Active Jobs in Queue', value: String(m.activeJobsCount), source: 'Jobs collection' },
          ...(snapshot.isTechnicianScope ? [] : [{ label: 'Leads Needing Follow-Up', value: String(m.leadsNeedingFollowUp), source: 'Leads collection' }]),
        ],
      };
    case 'weekly_performance':
      return {
        title: 'Weekly Performance Summary',
        dateRange: { start: dr.weekStart, end: dr.weekEnd, timeZone: snapshot.timeZone, label: `Last 7 days (${dr.weekStart} to ${dr.weekEnd})` },
        metrics: [
          { label: 'Active Jobs', value: String(m.activeJobsCount), source: 'Jobs collection' },
          { label: 'Overdue Jobs', value: String(m.overdueJobsCount), source: 'Jobs collection' },
          { label: 'Completed Jobs (MTD)', value: String(m.completedJobsThisMonth), source: 'Jobs collection' },
          ...(snapshot.isTechnicianScope ? [] : [
            { label: 'Open Lead Pipeline', value: money(m.leadPipelineValue), source: 'Leads collection' },
            { label: 'Estimates Awaiting Approval', value: String(m.estimatesAwaitingApproval), source: 'Estimates collection' },
            { label: 'Outstanding Balance', value: money(m.invoicesOutstanding), source: 'Invoices (excl. Void/Draft)' },
          ]),
        ],
      };
    case 'monthly_business':
      return {
        title: 'Monthly Business Summary',
        dateRange: { start: dr.monthStart, end: dr.monthEnd, timeZone: snapshot.timeZone, label: `Month-to-date (${dr.monthStart} to ${dr.monthEnd})` },
        metrics: [
          { label: 'Jobs Completed (MTD)', value: String(m.completedJobsThisMonth), source: 'Jobs collection' },
          { label: 'Active Customers', value: String(m.customerCount), source: 'Customers collection' },
          ...(snapshot.isTechnicianScope ? [] : [
            { label: 'Total Billed (Issued)', value: money(m.invoicesTotalBilled), source: 'Invoices (excl. Void/Draft)' },
            { label: 'Payments Collected', value: money(m.invoicesCollected), source: 'Recorded invoice payments' },
            { label: 'Outstanding Balance', value: money(m.invoicesOutstanding), source: 'Invoices (excl. Void/Draft)' },
            { label: 'Overdue Receivables', value: `${money(m.invoicesOverdueBalance)} (${m.invoicesOverdueCount})`, source: 'Overdue issued invoices' },
          ]),
        ],
      };
    case 'job_completion': {
      const denom = m.completedJobsTotal + m.activeJobsCount;
      const rate = denom > 0 ? `${((m.completedJobsTotal / denom) * 100).toFixed(1)}%` : 'N/A (no jobs)';
      return {
        title: 'Job Completion Report',
        dateRange: { start: dr.monthStart, end: dr.monthEnd, timeZone: snapshot.timeZone, label: `Current status snapshot (${dr.today})` },
        metrics: [
          { label: 'Completed (Total)', value: String(m.completedJobsTotal), source: 'Jobs collection' },
          { label: 'Completed (MTD)', value: String(m.completedJobsThisMonth), source: 'Jobs collection' },
          { label: 'Active / Open', value: String(m.activeJobsCount), source: 'Jobs collection' },
          { label: 'On Hold', value: String(m.onHoldJobsCount), source: 'Jobs collection' },
          { label: 'Overdue', value: String(m.overdueJobsCount), source: 'Jobs collection' },
          { label: 'Cancelled', value: String(m.cancelledJobsCount), source: 'Jobs collection' },
          { label: 'Completion Ratio', value: rate, source: 'Completed / (Completed + Active)' },
        ],
      };
    }
    case 'lead_conversion': {
      const total = m.openLeadsCount + m.convertedLeadsCount + m.lostLeadsCount;
      const convRate = total > 0 ? `${((m.convertedLeadsCount / total) * 100).toFixed(1)}%` : 'N/A (no leads)';
      return {
        title: 'Lead Conversion Report',
        dateRange: { start: dr.monthStart, end: dr.monthEnd, timeZone: snapshot.timeZone, label: `Pipeline snapshot (${dr.today})` },
        metrics: [
          { label: 'Total Leads', value: String(total), source: 'Leads collection' },
          { label: 'Open Leads', value: String(m.openLeadsCount), source: 'Leads collection' },
          { label: 'Qualified', value: String(m.qualifiedLeadsCount), source: 'Leads collection' },
          { label: 'Converted', value: String(m.convertedLeadsCount), source: 'Leads collection' },
          { label: 'Lost', value: String(m.lostLeadsCount), source: 'Leads collection' },
          { label: 'Conversion Rate', value: convRate, source: 'Converted / Total Leads' },
          { label: 'Follow-Ups Due', value: String(m.leadsNeedingFollowUp), source: 'Open leads due today or New' },
          { label: 'Open Pipeline Value', value: money(m.leadPipelineValue), source: 'Estimated value of open leads' },
        ],
      };
    }
    case 'estimate_performance': {
      const decided = m.estimatesApprovedCount + m.estimatesConvertedCount + m.estimatesRejectedCount;
      const winRate = decided > 0 ? `${(((m.estimatesApprovedCount + m.estimatesConvertedCount) / decided) * 100).toFixed(1)}%` : 'N/A (no decisions)';
      return {
        title: 'Estimate Performance Report',
        dateRange: { start: dr.monthStart, end: dr.monthEnd, timeZone: snapshot.timeZone, label: `Estimate snapshot (${dr.today})` },
        metrics: [
          { label: 'Draft', value: String(m.estimatesDraftCount), source: 'Estimates collection' },
          { label: 'Awaiting Approval (Sent/Viewed)', value: String(m.estimatesAwaitingApproval), source: 'Estimates collection' },
          { label: 'Approved', value: String(m.estimatesApprovedCount), source: 'Estimates collection' },
          { label: 'Converted', value: String(m.estimatesConvertedCount), source: 'Estimates collection' },
          { label: 'Rejected / Declined', value: String(m.estimatesRejectedCount), source: 'Estimates collection' },
          { label: 'Expired', value: String(m.estimatesExpiredCount), source: 'Estimates collection' },
          { label: 'Approval Rate', value: winRate, source: '(Approved + Converted) / Decided' },
          { label: 'Open Value (Sent/Approved)', value: money(m.estimatesTotalValueOpen), source: 'Estimates collection' },
        ],
      };
    }
    case 'outstanding_invoices':
      return {
        title: 'Outstanding Invoice Summary',
        dateRange: { start: dr.monthStart, end: dr.monthEnd, timeZone: snapshot.timeZone, label: `Receivables snapshot (${dr.today})` },
        metrics: [
          { label: 'Total Outstanding Balance', value: money(m.invoicesOutstanding), source: 'Issued invoices (excl. Void/Draft)' },
          { label: 'Overdue Balance', value: money(m.invoicesOverdueBalance), source: 'Past-due issued invoices' },
          { label: 'Overdue Count', value: String(m.invoicesOverdueCount), source: 'Past-due issued invoices' },
          { label: 'Total Collected', value: money(m.invoicesCollected), source: 'Recorded payments' },
          { label: 'Recorded Payments', value: String(m.paymentsRecordedCount), source: 'Invoice payment records' },
          { label: 'Draft Invoices (Unissued)', value: String(m.invoicesDraftCount), source: 'Invoices collection' },
          { label: 'Void Invoices (Excluded)', value: String(m.invoicesVoidCount), source: 'Excluded from totals' },
        ],
      };
    case 'technician_workload':
      return {
        title: 'Technician Workload Summary',
        dateRange: { start: dr.today, end: dr.today, timeZone: snapshot.timeZone, label: `Current workload (${dr.today})` },
        metrics: snapshot.techWorkload.length > 0
          ? snapshot.techWorkload.slice(0, 8).map((t) => ({
              label: t.name,
              value: `${t.activeJobs} active · ${t.overdueJobs} overdue · ${t.completedThisMonth} done (MTD)`,
              source: 'Jobs assigned in org',
            }))
          : [{ label: 'Technicians', value: 'No assigned jobs found', source: 'Jobs collection' }],
      };
  }
}

export function computeUsageSummary(params: {
  logs: Array<Pick<AiUsageLog, 'userId' | 'outcome' | 'totalTokens' | 'createdAtIso'>>;
  settings: Pick<AiSettings, 'enabled' | 'dailyOrgLimit' | 'dailyUserLimit' | 'monthlyOrgLimit'>;
  userId: string;
  todayYmd: string;
  monthYm: string;
}): { summary: AiUsageSummary; allowed: boolean; limitReason?: string } {
  const { logs, settings, userId, todayYmd, monthYm } = params;
  // Count non-rate-limited, non-blocked attempts toward quota
  const counted = logs.filter((l) => l.outcome === 'success' || l.outcome === 'error');
  const todayOrgCount = counted.filter((l) => (l.createdAtIso || '').slice(0, 10) === todayYmd).length;
  const todayUserCount = counted.filter(
    (l) => l.userId === userId && (l.createdAtIso || '').slice(0, 10) === todayYmd
  ).length;
  const monthLogs = counted.filter((l) => (l.createdAtIso || '').slice(0, 7) === monthYm);
  const monthOrgCount = monthLogs.length;
  const totalTokensMonth = monthLogs.reduce((s, l) => s + Math.max(0, Number(l.totalTokens) || 0), 0);

  const summary: AiUsageSummary = {
    enabled: settings.enabled !== false,
    todayOrgCount,
    todayUserCount,
    monthOrgCount,
    dailyOrgLimit: Math.max(1, Math.round(settings.dailyOrgLimit || DEFAULT_AI_SETTINGS.dailyOrgLimit)),
    dailyUserLimit: Math.max(1, Math.round(settings.dailyUserLimit || DEFAULT_AI_SETTINGS.dailyUserLimit)),
    monthlyOrgLimit: Math.max(1, Math.round(settings.monthlyOrgLimit || DEFAULT_AI_SETTINGS.monthlyOrgLimit)),
    totalTokensMonth,
  };

  if (!summary.enabled) {
    return {
      summary,
      allowed: false,
      limitReason: 'The AI Assistant is currently disabled by your organization administrator.',
    };
  }
  if (summary.todayUserCount >= summary.dailyUserLimit) {
    return {
      summary,
      allowed: false,
      limitReason: `Daily personal AI request limit reached (${summary.todayUserCount}/${summary.dailyUserLimit}). Resets tomorrow or can be adjusted by an Admin.`,
    };
  }
  if (summary.todayOrgCount >= summary.dailyOrgLimit) {
    return {
      summary,
      allowed: false,
      limitReason: `Daily organization AI request limit reached (${summary.todayOrgCount}/${summary.dailyOrgLimit}). Resets tomorrow or can be adjusted by an Admin.`,
    };
  }
  if (summary.monthOrgCount >= summary.monthlyOrgLimit) {
    return {
      summary,
      allowed: false,
      limitReason: `Monthly organization AI request limit reached (${summary.monthOrgCount}/${summary.monthlyOrgLimit}). Adjust in AI Usage & Limits.`,
    };
  }

  return { summary, allowed: true };
}
