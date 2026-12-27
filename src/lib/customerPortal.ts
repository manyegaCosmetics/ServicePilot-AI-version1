import { calculateBalanceDue, isInvoiceOverdue } from './finance.ts';
import type {
  Appointment,
  CustomerPortalConfig,
  CustomerPortalPublicOrg,
  CustomerSafeAppointment,
  CustomerSafeEstimate,
  CustomerSafeInvoice,
  CustomerSafeJob,
  Estimate,
  Invoice,
  Job,
  Organization,
} from '../types/domain.ts';

export const DEFAULT_PORTAL_CONFIG: CustomerPortalConfig = {
  showCompletedJobs: true,
  showServiceAddress: true,
  allowAppointmentRequests: true,
  allowEstimateApproval: true,
  allowFeedback: true,
  welcomeMessage: 'Welcome to your ServicePilot customer portal. Track active jobs, review estimates, manage appointments, and view invoices.',
};

/**
 * Simple in-memory sliding-window rate limiter suitable for protecting public
 * invitation/registration/token endpoints in a single Node.js instance.
 * Note: For multi-instance horizontal scaling, swap backing store to Redis/KV.
 */
export class SlidingWindowRateLimiter {
  private hits = new Map<string, number[]>();
  private readonly maxHits: number;
  private readonly windowMs: number;

  constructor(maxHits = 20, windowMs = 60_000) {
    this.maxHits = maxHits;
    this.windowMs = windowMs;
  }

  check(key: string, nowMs = Date.now()): { allowed: boolean; remaining: number; retryAfterSec: number } {
    const safeKey = key || 'unknown';
    const cutoff = nowMs - this.windowMs;
    const prev = (this.hits.get(safeKey) || []).filter((ts) => ts > cutoff);
    if (prev.length >= this.maxHits) {
      const oldest = prev[0] || nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      this.hits.set(safeKey, prev);
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    prev.push(nowMs);
    this.hits.set(safeKey, prev);
    // Opportunistic cleanup so map stays bounded
    if (this.hits.size > 5000) {
      for (const [k, arr] of this.hits.entries()) {
        const filtered = arr.filter((ts) => ts > cutoff);
        if (filtered.length === 0) this.hits.delete(k);
        else this.hits.set(k, filtered);
      }
    }
    return { allowed: true, remaining: Math.max(0, this.maxHits - prev.length), retryAfterSec: 0 };
  }
}

export function sanitizeOrgForCustomer(
  org: Partial<Organization> & { id: string; name: string },
  config?: Partial<CustomerPortalConfig>
): CustomerPortalPublicOrg {
  return {
    id: org.id,
    name: org.name,
    trade: org.trade || 'HVAC',
    phone: org.phone || '',
    email: org.email || '',
    city: org.city || '',
    state: org.state || '',
    country: org.country || 'United States',
    currency: org.currency || 'USD',
    timeZone: org.timeZone || 'America/Chicago',
    dateFormat: org.dateFormat || 'MM/DD/YYYY',
    portalConfig: { ...DEFAULT_PORTAL_CONFIG, ...(config || {}) },
  };
}

/**
 * Strips all internal contractor notes, private technician IDs/names,
 * conflict overrides, and internal statusHistory entries before returning to a customer.
 */
export function sanitizeJobForCustomer(
  job: Job,
  config: CustomerPortalConfig = DEFAULT_PORTAL_CONFIG
): CustomerSafeJob {
  return {
    id: job.id,
    jobNumber: job.jobNumber,
    title: job.title,
    serviceCategory: job.serviceCategory || 'Service',
    serviceAddress: config.showServiceAddress ? job.location || '' : '',
    priority: job.priority,
    status: job.status,
    scheduledDate: job.scheduledDate || '',
    scheduledStart: job.scheduledStart || '',
    scheduledEnd: job.scheduledEnd || '',
    actualCompletionDate: job.actualCompletionDate || '',
    completionSummary: job.status === 'Completed' ? job.completionNotes || '' : '',
    customerUpdates: Array.isArray(job.customerUpdates)
      ? job.customerUpdates.slice(-20).map((u) => ({
          id: u.id,
          message: u.message,
          authorName: u.authorName || 'Service Team',
          createdAtIso: u.createdAtIso,
        }))
      : [],
    isDemo: Boolean(job.isDemo),
  };
}

export function sanitizeAppointmentForCustomer(
  appt: Appointment,
  config: CustomerPortalConfig = DEFAULT_PORTAL_CONFIG
): CustomerSafeAppointment {
  return {
    id: appt.id,
    title: appt.title,
    jobId: appt.jobId || '',
    date: appt.date,
    startTime: appt.startTime,
    endTime: appt.endTime,
    location: config.showServiceAddress ? appt.location || '' : '',
    status: appt.status,
    isDemo: Boolean(appt.isDemo),
  };
}

export function sanitizeEstimateForCustomer(est: Estimate): CustomerSafeEstimate | null {
  // Customers should NOT see contractor Draft estimates
  if (est.status === 'Draft') return null;
  return {
    id: est.id,
    estimateNumber: est.estimateNumber,
    customerName: est.customerName,
    customerAddress: est.customerAddress || '',
    serviceTitle: est.serviceTitle,
    serviceDescription: est.serviceDescription || '',
    lineItems: Array.isArray(est.lineItems)
      ? est.lineItems.map((li) => ({
          id: li.id,
          kind: li.kind,
          description: li.description,
          quantity: li.quantity,
          unitPrice: li.unitPrice,
          discount: li.discount ?? 0,
          discountType: li.discountType ?? 'amount',
          taxable: li.taxable !== false,
          lineTotal: li.lineTotal,
        }))
      : [],
    subtotal: Number(est.subtotal) || 0,
    discountTotal: Number(est.discountTotal) || 0,
    taxableAmount: Number(est.taxableAmount) || 0,
    taxRate: Number(est.taxRate) || 0,
    taxLabel: est.taxLabel || 'Tax',
    taxAmount: Number(est.taxAmount) || 0,
    total: Number(est.total) || 0,
    currency: est.currency || 'USD',
    issueDate: est.issueDate || '',
    validUntil: est.validUntil || '',
    terms: est.terms || '',
    approvalInstructions: est.approvalInstructions || '',
    status: est.status,
    approvedAtIso: est.approvedAtIso || '',
    rejectedAtIso: est.rejectedAtIso || '',
    respondedByName: est.respondedByName || '',
    customerComment: est.customerComment || '',
    isDemo: Boolean(est.isDemo),
  };
}

export function sanitizeInvoiceForCustomer(
  inv: Invoice,
  todayIsoDate: string
): CustomerSafeInvoice | null {
  // STRICT: Draft invoices are never exposed to customers
  if (inv.status === 'Draft') return null;
  const total = Number(inv.total) || 0;
  const amountPaid = Number(inv.amountPaid) || 0;
  const balanceDue = inv.status === 'Void' ? 0 : calculateBalanceDue(total, amountPaid);
  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    customerName: inv.customerName,
    customerAddress: inv.customerAddress || '',
    jobReference: inv.jobReference || '',
    lineItems: Array.isArray(inv.lineItems)
      ? inv.lineItems.map((li) => ({
          id: li.id,
          kind: li.kind,
          description: li.description,
          quantity: li.quantity,
          unitPrice: li.unitPrice,
          discount: li.discount ?? 0,
          discountType: li.discountType ?? 'amount',
          taxable: li.taxable !== false,
          lineTotal: li.lineTotal,
        }))
      : [],
    subtotal: Number(inv.subtotal) || 0,
    discountTotal: Number(inv.discountTotal) || 0,
    taxableAmount: Number(inv.taxableAmount) || 0,
    taxRate: Number(inv.taxRate) || 0,
    taxLabel: inv.taxLabel || 'Tax',
    taxAmount: Number(inv.taxAmount) || 0,
    total,
    amountPaid,
    balanceDue,
    isOverdue: isInvoiceOverdue(inv, todayIsoDate),
    currency: inv.currency || 'USD',
    issueDate: inv.issueDate || '',
    dueDate: inv.dueDate || '',
    terms: inv.terms || '',
    status: inv.status,
    voidReason: inv.status === 'Void' ? inv.voidReason || 'Voided by contractor' : '',
    payments: Array.isArray(inv.payments)
      ? inv.payments.map((p) => ({
          id: p.id,
          amount: Number(p.amount) || 0,
          date: p.date,
          method: p.method,
          reference: p.reference || '',
        }))
      : [],
    isDemo: Boolean(inv.isDemo),
  };
}

/**
 * Validates customer self-service ownership strictly on (orgId, customerId, status).
 */
export function verifyCustomerRecordAccess(params: {
  account: { status: string; orgId: string; customerId: string } | null | undefined;
  recordOrgId: string;
  recordCustomerId: string;
}): { allowed: boolean; reason?: string } {
  const { account, recordOrgId, recordCustomerId } = params;
  if (!account) return { allowed: false, reason: 'Customer portal account not found.' };
  if (account.status !== 'Active') {
    return { allowed: false, reason: 'Your customer portal access has been suspended or revoked.' };
  }
  if (!recordOrgId || recordOrgId !== account.orgId) {
    return { allowed: false, reason: 'Cross-organization access denied.' };
  }
  if (!recordCustomerId || recordCustomerId !== account.customerId) {
    return { allowed: false, reason: 'Record does not belong to your customer account.' };
  }
  return { allowed: true };
}
