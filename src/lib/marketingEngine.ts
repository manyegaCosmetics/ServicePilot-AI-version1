import type {
  Appointment,
  Customer,
  Estimate,
  Invoice,
  Job,
  Lead,
  MarketingAiContentType,
  MarketingAnalyticsSummary,
  MarketingAudienceMember,
  MarketingCampaign,
  MarketingCampaignType,
  MarketingChannel,
  MarketingConsentState,
  MarketingMessage,
  MarketingPreference,
  MarketingSegmentRule,
  MarketingWorkflow,
  MarketingWorkflowAction,
  MarketingWorkflowTrigger,
  OrgRole,
} from '../types/domain';

// Hard safety limits preventing runaway workflows or bulk abuse
export const MAX_WORKFLOW_ITEMS_PER_RUN = 25;
export const MAX_CAMPAIGN_SEND_BATCH = 50;

export const MARKETING_CAMPAIGN_TYPES: Array<{ id: MarketingCampaignType; label: string; description: string }> = [
  { id: 'announcement', label: 'Customer Announcement', description: 'Share service hours, updates, or seasonal readiness news.' },
  { id: 'seasonal_reminder', label: 'Seasonal Service Reminder', description: 'Prompt heating, cooling, or exterior checkups before peak weather.' },
  { id: 'promotional_offer', label: 'Promotional Offer', description: 'Promote verified offers authored and approved by your business.' },
  { id: 'maintenance_reminder', label: 'Maintenance Reminder', description: 'Follow up based on actual past job completion dates.' },
  { id: 'new_service', label: 'New Service Announcement', description: 'Introduce a newly launched trade capability to existing customers.' },
  { id: 'appreciation', label: 'Customer Appreciation', description: 'Thank returning customers and invite optional feedback.' },
  { id: 'lead_followup', label: 'Lead Follow-Up', description: 'Check in politely with open inquiries awaiting a reply.' },
  { id: 're_engagement', label: 'Past-Customer Re-Engagement', description: 'Reconnect with customers who have not booked service recently.' },
];

export const MARKETING_SEGMENT_RULES: Array<{ id: MarketingSegmentRule; label: string; description: string }> = [
  { id: 'all_customers', label: 'All Active Customers', description: 'Every active customer record in this organization.' },
  { id: 'new_leads', label: 'New & Open Leads', description: 'Leads currently in New or Contacted status.' },
  { id: 'existing_customers', label: 'Existing Customers', description: 'Active customers with at least one job or appointment on record.' },
  { id: 'past_customers', label: 'Past Customers', description: 'Customers with completed jobs older than the configured inactive threshold.' },
  { id: 'completed_jobs', label: 'Customers with Completed Jobs', description: 'Customers who have at least one completed service job.' },
  { id: 'upcoming_appointments', label: 'Upcoming Appointments', description: 'Customers with scheduled or confirmed upcoming visits.' },
  { id: 'outstanding_invoices', label: 'Account Follow-Up (Outstanding Balance)', description: 'Customers with unpaid sent/overdue invoices. Financial figures are never included in messages.' },
  { id: 'service_interest', label: 'Service Interest', description: 'Customers or leads matching a trade or service keyword (e.g. HVAC).' },
  { id: 'service_area', label: 'Service Area', description: 'Customers or leads located in a specific city, region, or ZIP/postal code.' },
];

export const MARKETING_AI_CONTENT_TYPES: Array<{ id: MarketingAiContentType; label: string; description: string }> = [
  { id: 'customer_followup', label: 'Customer Follow-Up', description: 'Polite check-in message for leads or unanswered estimates.' },
  { id: 'seasonal_announcement', label: 'Seasonal Announcement', description: 'Timely reminder to prepare equipment for changing weather.' },
  { id: 'maintenance_reminder', label: 'Maintenance Reminder', description: 'Clear reminder based on actual completed service history.' },
  { id: 'campaign_description', label: 'Campaign Description', description: 'Internal summary of a campaign goal and target audience.' },
  { id: 'service_promotion', label: 'Service Promotion', description: 'Plain-language announcement highlighting verified services only.' },
  { id: 'customer_appreciation', label: 'Customer Appreciation', description: 'Thank-you message with an optional feedback invitation.' },
];

export const PREDEFINED_WORKFLOW_TEMPLATES: Array<{
  name: string;
  description: string;
  trigger: MarketingWorkflowTrigger;
  delayDays: number;
  action: MarketingWorkflowAction;
  channel: MarketingChannel;
  minDaysSince: number;
}> = [
  {
    name: 'New Lead Follow-Up Reminder',
    description: 'Creates a contractor follow-up reminder and draft reply for new leads that have not yet been converted.',
    trigger: 'new_lead',
    delayDays: 1,
    action: 'generate_draft',
    channel: 'email',
    minDaysSince: 0,
  },
  {
    name: 'Unanswered Estimate Follow-Up',
    description: 'Detects Sent or Viewed estimates remaining unanswered and creates an approval-gated follow-up draft.',
    trigger: 'unanswered_estimate',
    delayDays: 3,
    action: 'generate_draft',
    channel: 'email',
    minDaysSince: 3,
  },
  {
    name: 'Completed Job Appreciation',
    description: 'Prepares a thank-you message draft with an optional feedback request after a job is marked Completed.',
    trigger: 'completed_job',
    delayDays: 1,
    action: 'generate_draft',
    channel: 'email',
    minDaysSince: 0,
  },
  {
    name: 'Recurring Maintenance Check-In',
    description: 'Flags completed jobs older than 180 days so staff can review and send a seasonal maintenance reminder.',
    trigger: 'maintenance_due',
    delayDays: 0,
    action: 'create_reminder',
    channel: 'email',
    minDaysSince: 180,
  },
];

// RBAC: Technicians cannot manage/send campaigns or alter consent records
export function canManageMarketing(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator' || role === 'Manager';
}

export function canApproveAndSendMarketing(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator' || role === 'Manager';
}

export function canManageMarketingCompliance(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator';
}

export function normalizeContactEmail(email?: string | null): string {
  return String(email || '').trim().toLowerCase().slice(0, 200);
}

export function normalizeContactPhone(phone?: string | null): string {
  return String(phone || '').replace(/[^0-9+]/g, '').slice(0, 32);
}

export function sanitizeMarketingText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Strips any currency figures/account numbers accidentally placed in automated follow-ups
 * for financial-adjacent segments (e.g., outstanding invoice check-ins).
 */
export function stripPrivateFinancialTokens(text: string): string {
  return String(text || '')
    .replace(/(?:[$£€¥]|KES|USD|CAD|GBP|EUR|AUD)\s*\d[\d,]*(?:\.\d{1,2})?/gi, '[amount omitted for privacy]')
    .replace(/\bINV-\d{4}-\d+\b/gi, 'your recent account statement');
}

export function getChannelConsent(
  pref: MarketingPreference | undefined,
  channel: MarketingChannel
): MarketingConsentState {
  if (!pref) return 'unknown';
  if (pref.suppressed) return 'opted_out';
  if (channel === 'email') return pref.emailConsent || 'unknown';
  if (channel === 'sms') return pref.smsConsent || 'unknown';
  return pref.whatsappConsent || 'unknown';
}

export function evaluateSendCompliance(params: {
  preference?: MarketingPreference;
  channel: MarketingChannel;
  recipientEmail?: string;
  recipientPhone?: string;
  requireExplicitOptIn?: boolean;
}):
  | { allowed: true }
  | {
      allowed: false;
      status: 'Skipped (Suppressed)' | 'Skipped (Unsubscribed)' | 'Skipped (No Consent)' | 'Failed';
      reason: string;
    } {
  const { preference, channel, recipientEmail, recipientPhone, requireExplicitOptIn = true } = params;

  if (channel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeContactEmail(recipientEmail))) {
    return { allowed: false, status: 'Failed', reason: 'Missing or invalid email address.' };
  }
  if ((channel === 'sms' || channel === 'whatsapp') && normalizeContactPhone(recipientPhone).replace(/\D/g, '').length < 7) {
    return { allowed: false, status: 'Failed', reason: 'Missing or invalid phone number.' };
  }

  if (preference?.suppressed) {
    return {
      allowed: false,
      status: 'Skipped (Suppressed)',
      reason: preference.suppressionReason || 'Contact is on the organization suppression list.',
    };
  }

  const consent = getChannelConsent(preference, channel);
  if (consent === 'opted_out') {
    return {
      allowed: false,
      status: 'Skipped (Unsubscribed)',
      reason: `Contact has opted out of ${channel} marketing communications.`,
    };
  }

  if (requireExplicitOptIn && consent !== 'opted_in') {
    return {
      allowed: false,
      status: 'Skipped (No Consent)',
      reason: `Explicit ${channel} marketing consent has not been recorded for this contact.`,
    };
  }

  return { allowed: true };
}

function parseDateMs(value?: string): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function resolveSegmentAudience(params: {
  orgId: string;
  rule: MarketingSegmentRule;
  serviceKeyword?: string;
  areaKeyword?: string;
  inactiveDaysThreshold?: number;
  customers: Customer[];
  leads: Lead[];
  jobs: Job[];
  appointments: Appointment[];
  invoices: Invoice[];
  preferences: MarketingPreference[];
  nowMs?: number;
}): MarketingAudienceMember[] {
  const {
    orgId,
    rule,
    customers,
    leads,
    jobs,
    appointments,
    invoices,
    preferences,
  } = params;
  const nowMs = params.nowMs ?? Date.now();
  const svcKw = (params.serviceKeyword || '').trim().toLowerCase();
  const areaKw = (params.areaKeyword || '').trim().toLowerCase();
  const inactiveDays = Math.max(1, params.inactiveDaysThreshold ?? 90);
  const inactiveCutoff = nowMs - inactiveDays * 24 * 60 * 60 * 1000;
  const todayStr = new Date(nowMs).toISOString().slice(0, 10);

  // Strict org filtering defensive safeguard
  const orgCustomers = customers.filter((c) => c.orgId === orgId);
  const orgLeads = leads.filter((l) => l.orgId === orgId);
  const orgJobs = jobs.filter((j) => j.orgId === orgId);
  const orgAppts = appointments.filter((a) => a.orgId === orgId);
  const orgInvoices = invoices.filter((i) => i.orgId === orgId);

  const prefByContact = new Map<string, MarketingPreference>();
  const prefByEmail = new Map<string, MarketingPreference>();
  for (const p of preferences) {
    if (p.orgId !== orgId) continue;
    prefByContact.set(`${p.contactType}:${p.contactId}`, p);
    const em = normalizeContactEmail(p.email);
    if (em) prefByEmail.set(em, p);
  }

  const findPref = (contactType: 'customer' | 'lead', contactId: string, email?: string) =>
    prefByContact.get(`${contactType}:${contactId}`) || prefByEmail.get(normalizeContactEmail(email));

  const toMember = (
    contactType: 'customer' | 'lead',
    contactId: string,
    name: string,
    email: string,
    phone: string,
    areaLabel: string,
    serviceInterest: string,
    reason: string
  ): MarketingAudienceMember => {
    const pref = findPref(contactType, contactId, email);
    const suppressed = Boolean(pref?.suppressed);
    const emailConsent = getChannelConsent(pref, 'email');
    const smsConsent = getChannelConsent(pref, 'sms');
    const whatsappConsent = getChannelConsent(pref, 'whatsapp');
    return {
      contactType,
      contactId,
      name,
      email,
      phone,
      areaLabel,
      serviceInterest,
      reason,
      emailConsent,
      smsConsent,
      whatsappConsent,
      suppressed,
      eligibleForEmail: !suppressed && emailConsent === 'opted_in' && Boolean(email),
      eligibleForSms: !suppressed && smsConsent === 'opted_in' && Boolean(phone),
      eligibleForWhatsapp: !suppressed && whatsappConsent === 'opted_in' && Boolean(phone),
    };
  };

  const results = new Map<string, MarketingAudienceMember>();
  const add = (m: MarketingAudienceMember) => {
    const key = `${m.contactType}:${m.contactId}`;
    if (!results.has(key)) results.set(key, m);
  };

  const jobsByCustomer = new Map<string, Job[]>();
  for (const j of orgJobs) {
    const arr = jobsByCustomer.get(j.customerId) || [];
    arr.push(j);
    jobsByCustomer.set(j.customerId, arr);
  }

  const apptsByCustomer = new Map<string, Appointment[]>();
  for (const a of orgAppts) {
    if (!a.customerId) continue;
    const arr = apptsByCustomer.get(a.customerId) || [];
    arr.push(a);
    apptsByCustomer.set(a.customerId, arr);
  }

  const outstandingCustomerIds = new Set<string>();
  for (const inv of orgInvoices) {
    if (inv.status === 'Sent' || inv.status === 'Partially Paid' || inv.status === 'Overdue') {
      outstandingCustomerIds.add(inv.customerId);
    }
  }

  if (rule === 'new_leads') {
    for (const l of orgLeads) {
      if (l.status === 'New' || l.status === 'Contacted') {
        add(
          toMember(
            'lead',
            l.id,
            l.name,
            l.email || '',
            l.phone || '',
            l.address || '',
            l.serviceType || '',
            `Lead status: ${l.status}`
          )
        );
      }
    }
    return Array.from(results.values());
  }

  if (rule === 'service_interest' || rule === 'service_area') {
    for (const c of orgCustomers) {
      const area = [c.address, c.city, c.state, c.postalCode].filter(Boolean).join(', ');
      const cJobs = jobsByCustomer.get(c.id) || [];
      const svcText = [c.equipmentSummary, c.notes, ...cJobs.map((j) => `${j.title} ${j.serviceCategory || ''}`)]
        .filter(Boolean)
        .join(' ');
      if (rule === 'service_interest' && svcKw && svcText.toLowerCase().includes(svcKw)) {
        add(toMember('customer', c.id, c.name, c.email || '', c.phone || '', area, svcKw, `Matches service interest "${params.serviceKeyword}"`));
      }
      if (rule === 'service_area' && areaKw && area.toLowerCase().includes(areaKw)) {
        add(toMember('customer', c.id, c.name, c.email || '', c.phone || '', area, '', `Matches service area "${params.areaKeyword}"`));
      }
    }
    for (const l of orgLeads) {
      const area = l.address || '';
      const svcText = `${l.serviceType || ''} ${l.enquirySummary || ''}`;
      if (rule === 'service_interest' && svcKw && svcText.toLowerCase().includes(svcKw)) {
        add(toMember('lead', l.id, l.name, l.email || '', l.phone || '', area, l.serviceType || svcKw, `Lead matches "${params.serviceKeyword}"`));
      }
      if (rule === 'service_area' && areaKw && area.toLowerCase().includes(areaKw)) {
        add(toMember('lead', l.id, l.name, l.email || '', l.phone || '', area, l.serviceType || '', `Lead matches area "${params.areaKeyword}"`));
      }
    }
    return Array.from(results.values());
  }

  for (const c of orgCustomers) {
    const area = [c.city, c.state, c.postalCode].filter(Boolean).join(', ');
    const cJobs = jobsByCustomer.get(c.id) || [];
    const cAppts = apptsByCustomer.get(c.id) || [];
    const completed = cJobs.filter((j) => j.status === 'Completed');
    const upcoming = cAppts.filter(
      (a) => (a.status === 'Scheduled' || a.status === 'Confirmed') && a.date >= todayStr
    );

    if (rule === 'all_customers' && c.status === 'Active') {
      add(toMember('customer', c.id, c.name, c.email || '', c.phone || '', area, c.equipmentSummary || '', 'Active customer'));
    } else if (rule === 'existing_customers' && (cJobs.length > 0 || cAppts.length > 0)) {
      add(toMember('customer', c.id, c.name, c.email || '', c.phone || '', area, c.equipmentSummary || '', 'Has service history'));
    } else if (rule === 'completed_jobs' && completed.length > 0) {
      add(toMember('customer', c.id, c.name, c.email || '', c.phone || '', area, completed[0].title, `${completed.length} completed job(s)`));
    } else if (rule === 'past_customers' && completed.length > 0) {
      const latestMs = Math.max(...completed.map((j) => parseDateMs(j.actualCompletionDate || j.scheduledDate)));
      if (latestMs > 0 && latestMs <= inactiveCutoff) {
        add(toMember('customer', c.id, c.name, c.email || '', c.phone || '', area, completed[0].title, `Last completed over ${inactiveDays} days ago`));
      }
    } else if (rule === 'upcoming_appointments' && upcoming.length > 0) {
      add(toMember('customer', c.id, c.name, c.email || '', c.phone || '', area, upcoming[0].title, `Upcoming appointment on ${upcoming[0].date}`));
    } else if (rule === 'outstanding_invoices' && outstandingCustomerIds.has(c.id)) {
      // Strictly omit dollar amounts or invoice numbers from marketing audience metadata
      add(toMember('customer', c.id, c.name, c.email || '', c.phone || '', area, '', 'Open account follow-up (balance omitted)'));
    }
  }

  return Array.from(results.values());
}

export interface WorkflowCandidateItem {
  contactType: 'customer' | 'lead';
  contactId: string;
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  subject: string;
  body: string;
  sourceRef: string;
}

/**
 * Evaluates a single workflow deterministically and returns bounded draft/reminder candidates.
 * Never performs network sends or recursive workflow triggers.
 */
export function evaluateWorkflowCandidates(params: {
  workflow: MarketingWorkflow;
  orgName: string;
  customers: Customer[];
  leads: Lead[];
  jobs: Job[];
  estimates: Estimate[];
  preferences: MarketingPreference[];
  nowMs?: number;
}): WorkflowCandidateItem[] {
  const { workflow, orgName, customers, leads, jobs, estimates, preferences } = params;
  if (!workflow.active) return [];
  const nowMs = params.nowMs ?? Date.now();
  const minMs = Math.max(0, workflow.conditions.minDaysSince || 0) * 24 * 60 * 60 * 1000;
  const maxItems = Math.min(MAX_WORKFLOW_ITEMS_PER_RUN, Math.max(1, workflow.maxItemsPerRun || 15));
  const svcKw = (workflow.conditions.serviceKeyword || '').trim().toLowerCase();
  const areaKw = (workflow.conditions.areaKeyword || '').trim().toLowerCase();

  const customerMap = new Map(customers.filter((c) => c.orgId === workflow.orgId).map((c) => [c.id, c]));
  const prefByContact = new Map<string, MarketingPreference>();
  for (const p of preferences) {
    if (p.orgId === workflow.orgId) prefByContact.set(`${p.contactType}:${p.contactId}`, p);
  }

  const allowedByPrefs = (contactType: 'customer' | 'lead', contactId: string) => {
    const pref = prefByContact.get(`${contactType}:${contactId}`);
    if (workflow.conditions.excludeSuppressed && pref?.suppressed) return false;
    if (workflow.conditions.requireConsent) {
      const state = getChannelConsent(pref, workflow.channel);
      if (state === 'opted_out') return false;
    }
    return true;
  };

  const candidates: WorkflowCandidateItem[] = [];

  if (workflow.trigger === 'new_lead') {
    for (const l of leads.filter((x) => x.orgId === workflow.orgId && x.status === 'New')) {
      if (candidates.length >= maxItems) break;
      if (!allowedByPrefs('lead', l.id)) continue;
      if (svcKw && !`${l.serviceType || ''} ${l.enquirySummary || ''}`.toLowerCase().includes(svcKw)) continue;
      if (areaKw && !(l.address || '').toLowerCase().includes(areaKw)) continue;
      const ageMs = nowMs - (parseDateMs((l as unknown as { createdAt?: string }).createdAt) || nowMs);
      if (minMs > 0 && ageMs < minMs) continue;
      candidates.push({
        contactType: 'lead',
        contactId: l.id,
        recipientName: l.name,
        recipientEmail: l.email || '',
        recipientPhone: l.phone || '',
        sourceRef: l.id,
        subject: `Following up on your request with ${orgName}`,
        body: `Hello ${l.name},\n\nThank you for reaching out to ${orgName}${l.serviceType ? ` regarding ${l.serviceType}` : ''}. Please let us know a convenient time to answer any questions or discuss scheduling.\n\nBest regards,\n${orgName}`,
      });
    }
  } else if (workflow.trigger === 'unanswered_estimate') {
    for (const est of estimates.filter((x) => x.orgId === workflow.orgId && (x.status === 'Sent' || x.status === 'Viewed'))) {
      if (candidates.length >= maxItems) break;
      if (!allowedByPrefs('customer', est.customerId)) continue;
      const sentMs = parseDateMs(est.sentAtIso || est.issueDate);
      if (minMs > 0 && (!sentMs || nowMs - sentMs < minMs)) continue;
      const cust = customerMap.get(est.customerId);
      candidates.push({
        contactType: 'customer',
        contactId: est.customerId,
        recipientName: est.customerName,
        recipientEmail: est.customerEmail || cust?.email || '',
        recipientPhone: cust?.phone || '',
        sourceRef: est.id,
        subject: `Checking in on your estimate from ${orgName}`,
        body: `Hello ${est.customerName},\n\nWe are following up on the estimate we recently shared for ${est.serviceTitle}. Let us know if you have any questions about the scope or would like to review next steps.\n\nBest regards,\n${orgName}`,
      });
    }
  } else if (workflow.trigger === 'completed_job') {
    for (const job of jobs.filter((x) => x.orgId === workflow.orgId && x.status === 'Completed')) {
      if (candidates.length >= maxItems) break;
      if (!allowedByPrefs('customer', job.customerId)) continue;
      if (svcKw && !`${job.title} ${job.serviceCategory || ''}`.toLowerCase().includes(svcKw)) continue;
      const cust = customerMap.get(job.customerId);
      candidates.push({
        contactType: 'customer',
        contactId: job.customerId,
        recipientName: job.customerName,
        recipientEmail: cust?.email || '',
        recipientPhone: cust?.phone || '',
        sourceRef: job.id,
        subject: `Thank you for choosing ${orgName}`,
        body: `Hello ${job.customerName},\n\nThank you for trusting ${orgName} with ${job.title}. We hope everything is running smoothly. If you have a moment, we would welcome any feedback on your experience.\n\nWarm regards,\n${orgName}`,
      });
    }
  } else if (workflow.trigger === 'maintenance_due') {
    for (const job of jobs.filter((x) => x.orgId === workflow.orgId && x.status === 'Completed')) {
      if (candidates.length >= maxItems) break;
      if (!allowedByPrefs('customer', job.customerId)) continue;
      const doneMs = parseDateMs(job.actualCompletionDate || job.scheduledDate);
      if (!doneMs || nowMs - doneMs < minMs) continue;
      const cust = customerMap.get(job.customerId);
      const lastDate = (job.actualCompletionDate || job.scheduledDate || '').slice(0, 10);
      candidates.push({
        contactType: 'customer',
        contactId: job.customerId,
        recipientName: job.customerName,
        recipientEmail: cust?.email || '',
        recipientPhone: cust?.phone || '',
        sourceRef: job.id,
        subject: `Time for a routine maintenance checkup with ${orgName}`,
        body: `Hello ${job.customerName},\n\nIt has been a while since we completed ${job.title}${lastDate ? ` (${lastDate})` : ''}. If you would like to schedule a routine maintenance checkup, reply to this message or reach out to our team.\n\nBest regards,\n${orgName}`,
      });
    }
  }

  return candidates;
}

export function computeMarketingAnalytics(params: {
  campaigns: MarketingCampaign[];
  messages: MarketingMessage[];
  leads: Lead[];
  customers: Customer[];
  preferences: MarketingPreference[];
}): MarketingAnalyticsSummary {
  const { campaigns, messages, leads, customers, preferences } = params;

  const totalCampaigns = campaigns.length;
  const activeCampaigns = campaigns.filter((c) => c.status === 'Active' || c.status === 'Scheduled').length;
  const draftCampaigns = campaigns.filter((c) => c.status === 'Draft').length;

  let messagesAttempted = 0;
  let providerAccepted = 0;
  let providerConfirmedDelivered = 0;
  let bouncedCount = 0;
  let openedCount = 0;
  let repliedCount = 0;
  let failedCount = 0;
  let skippedComplianceCount = 0;
  let pendingApprovalDrafts = 0;

  for (const m of messages) {
    if (m.approvalStatus === 'Pending Review') pendingApprovalDrafts += 1;
    if (m.repliedAtIso) repliedCount += 1;
    if (m.openedAtIso || m.deliveryStatus === 'Opened') openedCount += 1;

    switch (m.deliveryStatus) {
      case 'Attempted':
        messagesAttempted += 1;
        break;
      case 'Accepted':
        messagesAttempted += 1;
        providerAccepted += 1;
        break;
      case 'Delivered':
      case 'Opened':
        messagesAttempted += 1;
        providerAccepted += 1;
        providerConfirmedDelivered += 1;
        break;
      case 'Bounced':
        messagesAttempted += 1;
        bouncedCount += 1;
        break;
      case 'Failed':
        messagesAttempted += 1;
        failedCount += 1;
        break;
      case 'Skipped (No Consent)':
      case 'Skipped (Suppressed)':
      case 'Skipped (Unsubscribed)':
        skippedComplianceCount += 1;
        break;
      default:
        break;
    }
  }

  const campaignTags = new Set(
    campaigns.map((c) => (c.attributionTag || '').trim().toLowerCase()).filter(Boolean)
  );
  const leadsAttributedToCampaigns = leads.filter((l) => {
    const src = (l.source || '').trim().toLowerCase();
    const notes = (l.notes || '').trim().toLowerCase();
    if (src.includes('campaign') || src.includes('marketing')) return true;
    for (const tag of campaignTags) {
      if (notes.includes(tag) || src.includes(tag)) return true;
    }
    return false;
  }).length;

  // Repeat customer enquiries: leads whose email matches an existing customer record
  const customerEmails = new Set(customers.map((c) => normalizeContactEmail(c.email)).filter(Boolean));
  const repeatCustomerEnquiries = leads.filter((l) => {
    const em = normalizeContactEmail(l.email);
    return em && customerEmails.has(em);
  }).length;

  const totalContactsTracked = preferences.length;
  const optedInEmailCount = preferences.filter((p) => !p.suppressed && p.emailConsent === 'opted_in').length;
  const suppressedOrUnsubscribedCount = preferences.filter(
    (p) => p.suppressed || p.emailConsent === 'opted_out' || p.smsConsent === 'opted_out' || p.whatsappConsent === 'opted_out'
  ).length;

  const unsubscribeRatePercent =
    totalContactsTracked > 0
      ? Number(((suppressedOrUnsubscribedCount / totalContactsTracked) * 100).toFixed(1))
      : null;

  const campaignConversionRatePercent =
    providerAccepted > 0 && leadsAttributedToCampaigns > 0
      ? Number(((leadsAttributedToCampaigns / providerAccepted) * 100).toFixed(1))
      : null;

  const campaignPerformance = campaigns.map((c) => {
    const msgs = messages.filter((m) => m.campaignId === c.id);
    const tag = (c.attributionTag || '').trim().toLowerCase();
    const attributedLeads = tag
      ? leads.filter(
          (l) =>
            (l.source || '').toLowerCase().includes(tag) ||
            (l.notes || '').toLowerCase().includes(tag)
        ).length
      : 0;
    return {
      campaignId: c.id,
      name: c.name,
      status: c.status,
      channel: c.channel,
      attempted: msgs.filter((m) =>
        ['Attempted', 'Accepted', 'Delivered', 'Opened', 'Bounced', 'Failed'].includes(m.deliveryStatus)
      ).length,
      accepted: msgs.filter((m) => ['Accepted', 'Delivered', 'Opened'].includes(m.deliveryStatus)).length,
      delivered: msgs.filter((m) => ['Delivered', 'Opened'].includes(m.deliveryStatus)).length,
      bounced: msgs.filter((m) => m.deliveryStatus === 'Bounced').length,
      failed: msgs.filter((m) => m.deliveryStatus === 'Failed').length,
      skipped: msgs.filter((m) => m.deliveryStatus.startsWith('Skipped')).length,
      attributedLeads,
    };
  });

  const hasMeasuredSends = messagesAttempted > 0 || leadsAttributedToCampaigns > 0;
  const notes: string[] = [
    'Accepted means the provider accepted the send request; Delivered/Bounced/Opened are only counted when confirmed by provider webhooks.',
  ];
  if (providerConfirmedDelivered === 0) {
    notes.push('No provider delivery webhooks are configured yet, so confirmed delivery and open counts stay 0 rather than being estimated.');
  }

  return {
    totalCampaigns,
    activeCampaigns,
    draftCampaigns,
    messagesAttempted,
    providerAccepted,
    providerConfirmedDelivered,
    bouncedCount,
    openedCount,
    repliedCount,
    failedCount,
    skippedComplianceCount,
    pendingApprovalDrafts,
    leadsAttributedToCampaigns,
    repeatCustomerEnquiries,
    totalContactsTracked,
    optedInEmailCount,
    suppressedOrUnsubscribedCount,
    unsubscribeRatePercent,
    campaignConversionRatePercent,
    campaignPerformance,
    hasMeasuredSends,
    notes,
  };
}
