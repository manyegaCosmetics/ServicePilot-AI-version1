import { calculateBalanceDue, fromCents, isInvoiceOverdue, toCents } from './finance.ts';
import { isJobOverdue, todayInTimeZone } from './scheduling.ts';
import type {
  AnalyticsDateRange,
  AnalyticsFilters,
  AnalyticsForecasts,
  AnalyticsOverviewResponse,
  AnalyticsPeriod,
  Customer,
  Estimate,
  FinancialAnalytics,
  ForecastSeriesResult,
  InventoryIntelligence,
  InventoryItem,
  Invoice,
  Job,
  JobMaterial,
  JobTechAnalytics,
  Lead,
  MarketingBiAnalytics,
  MarketingCampaign,
  MarketingMessage,
  MarketingPreference,
  OrgRole,
  PurchaseOrder,
  RevenueTrendPoint,
  SalesCrmAnalytics,
  StockMovement,
  Supplier,
} from '../types/domain';

const MAX_DATE_RANGE_DAYS = 3660;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeAnalyticsText(input: unknown, maxLen = 200): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

/**
 * Converts a Firestore Timestamp, ISO string, or YYYY-MM-DD date string to YYYY-MM-DD in the org's timezone.
 */
export function extractLocalDateKey(value: unknown, timeZone = 'America/Chicago'): string | null {
  if (!value) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (DATE_RE.test(trimmed)) return trimmed;
    const ms = Date.parse(trimmed);
    if (!Number.isFinite(ms)) return null;
    return formatMsInTz(ms, timeZone);
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return formatMsInTz(value, timeZone);
  }
  if (typeof value === 'object' && value !== null) {
    const rec = value as { toDate?: () => Date; seconds?: number };
    if (typeof rec.toDate === 'function') {
      const d = rec.toDate();
      return Number.isNaN(d.getTime()) ? null : formatMsInTz(d.getTime(), timeZone);
    }
    if (typeof rec.seconds === 'number') {
      return formatMsInTz(rec.seconds * 1000, timeZone);
    }
  }
  return null;
}

export function extractEpochMs(value: unknown): number | null {
  if (!value) return null;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'object' && value !== null) {
    const rec = value as { toDate?: () => Date; seconds?: number };
    if (typeof rec.toDate === 'function') {
      const d = rec.toDate();
      return Number.isNaN(d.getTime()) ? null : d.getTime();
    }
    if (typeof rec.seconds === 'number') return rec.seconds * 1000;
  }
  return null;
}

function formatMsInTz(ms: number, timeZone: string): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return fmt.format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysBetweenKeys(startKey: string, endKey: string): number {
  const [y1, m1, d1] = startKey.split('-').map(Number);
  const [y2, m2, d2] = endKey.split('-').map(Number);
  const ms1 = Date.UTC(y1, m1 - 1, d1);
  const ms2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((ms2 - ms1) / 86_400_000);
}

export function isDateKeyInRange(dateKey: string | null, startDate: string, endDate: string): boolean {
  if (!dateKey) return false;
  return dateKey >= startDate && dateKey <= endDate;
}

export function resolveAnalyticsDateRange(params: {
  period?: string | null;
  timeZone?: string;
  startDate?: string | null;
  endDate?: string | null;
  nowMs?: number;
}): { ok: true; range: AnalyticsDateRange } | { ok: false; error: string } {
  const timeZone = params.timeZone || 'America/Chicago';
  const nowMs = params.nowMs ?? Date.now();
  const todayKey = formatMsInTz(nowMs, timeZone);
  const rawPeriod = (params.period || 'monthly').toLowerCase();
  const validPeriods: AnalyticsPeriod[] = ['daily', 'weekly', 'monthly', 'quarterly', 'annual', 'custom'];
  const period: AnalyticsPeriod = validPeriods.includes(rawPeriod as AnalyticsPeriod)
    ? (rawPeriod as AnalyticsPeriod)
    : 'monthly';

  let startDate = todayKey;
  let endDate = todayKey;
  let label = '';

  if (period === 'custom') {
    const s = sanitizeAnalyticsText(params.startDate, 16);
    const e = sanitizeAnalyticsText(params.endDate, 16);
    if (!DATE_RE.test(s) || !DATE_RE.test(e)) {
      return { ok: false, error: 'Custom date range requires valid YYYY-MM-DD startDate and endDate.' };
    }
    if (s > e) {
      return { ok: false, error: 'startDate must be on or before endDate.' };
    }
    const span = diffDaysBetweenKeys(s, e) + 1;
    if (span > MAX_DATE_RANGE_DAYS) {
      return { ok: false, error: `Date range cannot exceed ${MAX_DATE_RANGE_DAYS} days.` };
    }
    startDate = s;
    endDate = e;
    label = `${startDate} to ${endDate}`;
  } else if (period === 'daily') {
    startDate = todayKey;
    endDate = todayKey;
    label = `Daily (${todayKey})`;
  } else if (period === 'weekly') {
    startDate = addDaysToDateKey(todayKey, -6);
    endDate = todayKey;
    label = `Last 7 days (${startDate} to ${endDate})`;
  } else if (period === 'monthly') {
    startDate = addDaysToDateKey(todayKey, -29);
    endDate = todayKey;
    label = `Last 30 days (${startDate} to ${endDate})`;
  } else if (period === 'quarterly') {
    startDate = addDaysToDateKey(todayKey, -89);
    endDate = todayKey;
    label = `Last 90 days (${startDate} to ${endDate})`;
  } else {
    startDate = addDaysToDateKey(todayKey, -364);
    endDate = todayKey;
    label = `Last 12 months (${startDate} to ${endDate})`;
  }

  return {
    ok: true,
    range: {
      period,
      timeZone,
      startDate,
      endDate,
      label,
      dayCount: diffDaysBetweenKeys(startDate, endDate) + 1,
    },
  };
}

export function bucketKeyForDate(dateKey: string, period: AnalyticsPeriod): { key: string; label: string } {
  if (period === 'daily' || period === 'weekly') {
    return { key: dateKey, label: dateKey.slice(5) }; // MM-DD
  }
  if (period === 'monthly') {
    return { key: dateKey, label: dateKey.slice(5) }; // MM-DD
  }
  if (period === 'quarterly' || period === 'annual' || period === 'custom') {
    const ym = dateKey.slice(0, 7);
    return { key: ym, label: ym }; // YYYY-MM
  }
  return { key: dateKey.slice(0, 7), label: dateKey.slice(0, 7) };
}

function pct(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const total = nums.reduce((s, n) => s + n, 0);
  return Math.round((total / nums.length) * 10) / 10;
}

export function canExportAnalytics(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator' || role === 'Manager';
}

export function canManageAnalyticsConfigs(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator' || role === 'Manager';
}

export function canViewOrgFinancialAnalytics(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator' || role === 'Manager';
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) before CSV quoting.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvContent(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return '';
  const headers = Array.from(
    rows.reduce((set, row) => {
      Object.keys(row).forEach((k) => set.add(k));
      return set;
    }, new Set<string>())
  );
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvCell(row[h])).join(','));
  }
  return lines.join('\r\n');
}

export interface ComputeAnalyticsInput {
  orgId: string;
  currency: string;
  role: OrgRole;
  userId: string;
  dateRange: AnalyticsDateRange;
  filters?: AnalyticsFilters;
  customers: Customer[];
  leads: Lead[];
  jobs: Job[];
  estimates: Estimate[];
  invoices: Invoice[];
  inventoryItems: InventoryItem[];
  stockMovements: StockMovement[];
  purchaseOrders: PurchaseOrder[];
  suppliers: Supplier[];
  jobMaterials: JobMaterial[];
  campaigns: MarketingCampaign[];
  marketingMessages: MarketingMessage[];
  marketingPreferences: MarketingPreference[];
  nowMs?: number;
}

export function computeAnalyticsOverview(input: ComputeAnalyticsInput): AnalyticsOverviewResponse {
  const {
    orgId,
    currency,
    role,
    userId,
    dateRange,
    filters = {},
    nowMs = Date.now(),
  } = input;
  const tz = dateRange.timeZone;
  const todayTz = todayInTimeZone(tz, new Date(nowMs));
  const isRedactedForTechnician = !canViewOrgFinancialAnalytics(role);

  // Strict organization isolation on every single input collection
  const customers = input.customers.filter((c) => c.orgId === orgId);
  const allLeads = input.leads.filter((l) => l.orgId === orgId);
  const allJobs = input.jobs.filter((j) => j.orgId === orgId);
  const allEstimates = input.estimates.filter((e) => e.orgId === orgId);
  const allInvoices = input.invoices.filter((i) => i.orgId === orgId);
  const inventoryItems = input.inventoryItems.filter((i) => i.orgId === orgId);
  const stockMovements = input.stockMovements.filter((m) => m.orgId === orgId);
  const purchaseOrders = input.purchaseOrders.filter((p) => p.orgId === orgId);
  const suppliers = input.suppliers.filter((s) => s.orgId === orgId);
  const jobMaterials = input.jobMaterials.filter((m) => m.orgId === orgId);
  const campaigns = input.campaigns.filter((c) => c.orgId === orgId);
  const marketingMessages = input.marketingMessages.filter((m) => m.orgId === orgId);
  const marketingPreferences = input.marketingPreferences.filter((p) => p.orgId === orgId);

  const srcFilter = sanitizeAnalyticsText(filters.source, 80).toLowerCase();
  const catFilter = sanitizeAnalyticsText(filters.category, 80).toLowerCase();
  const statusFilter = sanitizeAnalyticsText(filters.status, 80).toLowerCase();

  // Map jobId -> serviceCategory for category rollups
  const jobCategoryMap = new Map<string, string>();
  const jobMap = new Map<string, Job>();
  for (const j of allJobs) {
    jobMap.set(j.id, j);
    jobCategoryMap.set(j.id, (j.serviceCategory || 'Uncategorized').trim() || 'Uncategorized');
  }

  // Scope jobs for Technicians strictly to assigned jobs (never expose peer/org-wide private data)
  const visibleJobs = isRedactedForTechnician
    ? allJobs.filter((j) => Array.isArray(j.assignedTechIds) && j.assignedTechIds.includes(userId))
    : allJobs;

  const jobsInPeriod = visibleJobs.filter((j) => {
    const dk =
      j.scheduledDate ||
      extractLocalDateKey(j.actualCompletionDate, tz) ||
      extractLocalDateKey(j.createdAt, tz);
    if (!isDateKeyInRange(dk, dateRange.startDate, dateRange.endDate)) return false;
    if (catFilter && (j.serviceCategory || 'Uncategorized').toLowerCase() !== catFilter) return false;
    if (statusFilter && j.status.toLowerCase() !== statusFilter) return false;
    return true;
  });

  // Job & Technician Analytics
  const jobsCompleted = jobsInPeriod.filter((j) => j.status === 'Completed').length;
  const jobsInProgress = jobsInPeriod.filter((j) => j.status === 'In Progress' || j.status === 'Dispatched').length;
  const jobsOverdue = visibleJobs.filter((j) => isJobOverdue(j, todayTz)).length;
  const jobsCancelled = jobsInPeriod.filter((j) => j.status === 'Cancelled').length;

  const completionHours: number[] = [];
  let adheredCount = 0;
  let adherenceSample = 0;
  for (const j of jobsInPeriod) {
    if (j.status !== 'Completed') continue;
    const compMs = extractEpochMs(j.actualCompletionDate);
    const startMs = extractEpochMs(j.scheduledStart) ?? extractEpochMs(j.createdAt);
    if (compMs !== null && startMs !== null && compMs >= startMs) {
      const hours = (compMs - startMs) / 3_600_000;
      if (hours <= 24 * 365) completionHours.push(hours);
    }
    if (j.scheduledDate && compMs !== null) {
      const compDate = formatMsInTz(compMs, tz);
      adherenceSample += 1;
      if (compDate <= j.scheduledDate) adheredCount += 1;
    }
  }

  // Technician Workload (context-aware, NO ranking/leaderboard score, NO email/phone/pay)
  const techMap = new Map<
    string,
    {
      techKey: string;
      techName: string;
      assignedJobs: number;
      completedJobs: number;
      inProgressJobs: number;
      overdueJobs: number;
      cancelledJobs: number;
    }
  >();
  for (const j of jobsInPeriod) {
    const names =
      Array.isArray(j.assignedTechNames) && j.assignedTechNames.length > 0
        ? j.assignedTechNames
        : j.assignedTechName
          ? [j.assignedTechName]
          : ['Unassigned'];
    const ids = Array.isArray(j.assignedTechIds) && j.assignedTechIds.length === names.length ? j.assignedTechIds : names;
    names.forEach((rawName, idx) => {
      const techName = (rawName || 'Unassigned').trim() || 'Unassigned';
      const techKey = String(ids[idx] || techName);
      if (isRedactedForTechnician && techKey !== userId && techKey !== techName) return;
      const cur = techMap.get(techKey) || {
        techKey,
        techName,
        assignedJobs: 0,
        completedJobs: 0,
        inProgressJobs: 0,
        overdueJobs: 0,
        cancelledJobs: 0,
      };
      cur.assignedJobs += 1;
      if (j.status === 'Completed') cur.completedJobs += 1;
      if (j.status === 'In Progress' || j.status === 'Dispatched') cur.inProgressJobs += 1;
      if (isJobOverdue(j, todayTz)) cur.overdueJobs += 1;
      if (j.status === 'Cancelled') cur.cancelledJobs += 1;
      techMap.set(techKey, cur);
    });
  }

  const visibleJobIds = new Set(visibleJobs.map((j) => j.id));
  const matByJobMap = new Map<string, { jobId: string; jobNumber: string; jobTitle: string; serviceCategory: string; consumedUnits: number; itemCount: number }>();
  for (const jm of jobMaterials) {
    if (!visibleJobIds.has(jm.jobId)) continue;
    const job = jobMap.get(jm.jobId);
    const cur = matByJobMap.get(jm.jobId) || {
      jobId: jm.jobId,
      jobNumber: job?.jobNumber || jm.jobId,
      jobTitle: job?.title || 'Job',
      serviceCategory: job?.serviceCategory || 'Uncategorized',
      consumedUnits: 0,
      itemCount: 0,
    };
    cur.consumedUnits = Math.round((cur.consumedUnits + (Number(jm.consumedQty) || 0)) * 100) / 100;
    cur.itemCount += 1;
    matByJobMap.set(jm.jobId, cur);
  }

  const jobsByStatus = ['New', 'Pending', 'Scheduled', 'Dispatched', 'In Progress', 'On Hold', 'Completed', 'Cancelled']
    .map((status) => ({
      status,
      count: jobsInPeriod.filter((j) => j.status === status).length,
    }))
    .filter((x) => x.count > 0);

  const jobsAndTeam: JobTechAnalytics = {
    totalJobsInPeriod: jobsInPeriod.length,
    jobsCompleted,
    jobsInProgress,
    jobsOverdue,
    jobsCancelled,
    cancellationRate: pct(jobsCancelled, jobsInPeriod.length),
    averageCompletionHours: avg(completionHours),
    completionSampleSize: completionHours.length,
    scheduleAdherenceRate: pct(adheredCount, adherenceSample),
    adherenceSampleSize: adherenceSample,
    scheduleAdherenceNote:
      adherenceSample > 0
        ? `Based on ${adherenceSample} completed job(s) with both scheduledDate and actualCompletionDate.`
        : 'Insufficient completion timestamp data to calculate schedule adherence.',
    technicianWorkload: Array.from(techMap.values())
      .map((t) => ({
        ...t,
        note: 'Job count does not reflect travel distance, job complexity, or multi-tech assists.',
      }))
      .sort((a, b) => a.techName.localeCompare(b.techName)),
    workloadContextNote:
      'Workload counts are shown for scheduling balance only — never as simplistic productivity rankings. Private employee contact details and compensation are excluded.',
    materialConsumptionByJob: Array.from(matByJobMap.values())
      .sort((a, b) => b.consumedUnits - a.consumedUnits)
      .slice(0, 25),
    byStatus: jobsByStatus,
  };

  // Completeness disclosures
  const completenessNotes: string[] = [];
  const dataSources: string[] = ['jobs', 'jobMaterials'];

  if (isRedactedForTechnician) {
    completenessNotes.push(
      'Technician role view: organization-wide revenue, customer financials, supplier costs, marketing analytics, and peer employee metrics are redacted.'
    );
    return {
      orgId,
      currency,
      role,
      isRedactedForTechnician: true,
      dateRange,
      filters,
      kpis: {
        totalCustomers: 0,
        newLeads: 0,
        leadConversionRate: null,
        jobsCompleted,
        jobsOverdue,
        estimateApprovalRate: null,
        invoicedRevenue: null,
        outstandingReceivables: null,
        recordedPayments: null,
        marketingCampaignsActive: null,
        marketingWebsiteLeads: null,
        estimatedInventoryValuation: null,
        customerRetentionRate: null,
      },
      financial: null,
      salesCrm: null,
      jobsAndTeam,
      inventory: null,
      marketing: null,
      forecasts: null,
      dataSources,
      completenessNotes,
      cached: false,
      generatedAtIso: new Date(nowMs).toISOString(),
    };
  }

  dataSources.push(
    'customers',
    'leads',
    'estimates',
    'invoices',
    'inventoryItems',
    'stockMovements',
    'purchaseOrders',
    'suppliers',
    'marketingCampaigns',
    'marketingMessages',
    'marketingPreferences'
  );

  // ---------------------------------------------------------------------------
  // FINANCIAL PERFORMANCE (strictly separates issued invoices vs recorded payments)
  // ---------------------------------------------------------------------------
  let invoicedCents = 0;
  let recordedPaymentsCents = 0;
  let outstandingCents = 0;
  let overdueCount = 0;
  let overdueCents = 0;
  let draftExcluded = 0;
  let voidExcluded = 0;
  let legacyPaidNoLedgerCount = 0;

  const trendMap = new Map<string, { bucket: string; label: string; invCents: number; payCents: number; invoiceCount: number; paymentCount: number }>();
  const ensureBucket = (dk: string) => {
    const b = bucketKeyForDate(dk, dateRange.period);
    let entry = trendMap.get(b.key);
    if (!entry) {
      entry = { bucket: b.key, label: b.label, invCents: 0, payCents: 0, invoiceCount: 0, paymentCount: 0 };
      trendMap.set(b.key, entry);
    }
    return entry;
  };

  const revByCat = new Map<string, { category: string; invCents: number; invoiceCount: number }>();
  const revByCustomer = new Map<string, { customerId: string; customerName: string; invCents: number; payCents: number; outCents: number; invoiceCount: number }>();
  const overdueInvoices: FinancialAnalytics['overdueInvoices'] = [];

  for (const inv of allInvoices) {
    if (inv.status === 'Void') {
      voidExcluded += 1;
      continue;
    }
    if (inv.status === 'Draft') {
      draftExcluded += 1;
      continue;
    }

    const cat = inv.jobId ? jobCategoryMap.get(inv.jobId) || 'Uncategorized' : 'Direct / Unlinked';
    if (catFilter && cat.toLowerCase() !== catFilter) continue;
    if (statusFilter && inv.status.toLowerCase() !== statusFilter) continue;

    const bal = calculateBalanceDue(inv.total, inv.amountPaid);
    const balCents = toCents(bal);
    outstandingCents += balCents;

    if (isInvoiceOverdue(inv, todayTz)) {
      overdueCount += 1;
      overdueCents += balCents;
      const dueKey = inv.dueDate || todayTz;
      overdueInvoices.push({
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerName: inv.customerName,
        dueDate: dueKey,
        total: inv.total,
        amountPaid: inv.amountPaid,
        balanceDue: bal,
        daysOverdue: Math.max(0, diffDaysBetweenKeys(dueKey, todayTz)),
      });
    }

    const issueDateKey = inv.issueDate || extractLocalDateKey(inv.issuedAtIso, tz) || extractLocalDateKey(inv.createdAt, tz);
    if (isDateKeyInRange(issueDateKey, dateRange.startDate, dateRange.endDate)) {
      const totCents = toCents(inv.total);
      invoicedCents += totCents;
      const bucket = ensureBucket(issueDateKey!);
      bucket.invCents += totCents;
      bucket.invoiceCount += 1;

      const cRow = revByCat.get(cat) || { category: cat, invCents: 0, invoiceCount: 0 };
      cRow.invCents += totCents;
      cRow.invoiceCount += 1;
      revByCat.set(cat, cRow);

      const custRow = revByCustomer.get(inv.customerId) || {
        customerId: inv.customerId,
        customerName: inv.customerName,
        invCents: 0,
        payCents: 0,
        outCents: 0,
        invoiceCount: 0,
      };
      custRow.invCents += totCents;
      custRow.outCents += balCents;
      custRow.invoiceCount += 1;
      revByCustomer.set(inv.customerId, custRow);
    }

    // Actual recorded payments ledger entries strictly dated in range
    const payments = Array.isArray(inv.payments) ? inv.payments : [];
    if (payments.length > 0) {
      for (const p of payments) {
        const payDateKey = p.date || extractLocalDateKey(p.recordedAtIso, tz);
        if (isDateKeyInRange(payDateKey, dateRange.startDate, dateRange.endDate)) {
          const pCents = toCents(p.amount);
          recordedPaymentsCents += pCents;
          const bucket = ensureBucket(payDateKey!);
          bucket.payCents += pCents;
          bucket.paymentCount += 1;

          const custRow = revByCustomer.get(inv.customerId) || {
            customerId: inv.customerId,
            customerName: inv.customerName,
            invCents: 0,
            payCents: 0,
            outCents: 0,
            invoiceCount: 0,
          };
          custRow.payCents += pCents;
          revByCustomer.set(inv.customerId, custRow);
        }
      }
    } else if ((inv.amountPaid || 0) > 0) {
      legacyPaidNoLedgerCount += 1;
    }
  }

  const trends: RevenueTrendPoint[] = Array.from(trendMap.values())
    .sort((a, b) => a.bucket.localeCompare(b.bucket))
    .map((b) => ({
      bucket: b.bucket,
      label: b.label,
      invoicedAmount: fromCents(b.invCents),
      recordedPayments: fromCents(b.payCents),
      invoiceCount: b.invoiceCount,
      paymentCount: b.paymentCount,
    }));

  const legacyNote =
    legacyPaidNoLedgerCount > 0
      ? `${legacyPaidNoLedgerCount} invoice(s) have amountPaid > 0 without dated payment ledger entries; excluded from period cash trends to avoid inventing payment dates.`
      : null;
  if (legacyNote) completenessNotes.push(legacyNote);

  const financial: FinancialAnalytics = {
    invoicedAmount: fromCents(invoicedCents),
    recordedPayments: fromCents(recordedPaymentsCents),
    outstandingBalance: fromCents(outstandingCents),
    overdueInvoicesCount: overdueCount,
    overdueBalance: fromCents(overdueCents),
    draftInvoicesExcludedCount: draftExcluded,
    voidedInvoicesExcludedCount: voidExcluded,
    legacyPaymentsWithoutLedgerNote: legacyNote,
    netProfit: null,
    netProfitNote:
      'Unavailable — verified operating expense, payroll, and COGS records are not tracked in ServicePilot AI. Do not treat invoiced revenue or inventory valuation as profit.',
    trends,
    byServiceCategory: Array.from(revByCat.values())
      .map((r) => ({ category: r.category, invoicedAmount: fromCents(r.invCents), invoiceCount: r.invoiceCount }))
      .sort((a, b) => b.invoicedAmount - a.invoicedAmount),
    byCustomer: Array.from(revByCustomer.values())
      .map((c) => ({
        customerId: c.customerId,
        customerName: c.customerName,
        invoicedAmount: fromCents(c.invCents),
        recordedPayments: fromCents(c.payCents),
        outstandingBalance: fromCents(c.outCents),
        invoiceCount: c.invoiceCount,
      }))
      .sort((a, b) => b.invoicedAmount - a.invoicedAmount)
      .slice(0, 25),
    byPeriod: trends,
    overdueInvoices: overdueInvoices.sort((a, b) => b.daysOverdue - a.daysOverdue).slice(0, 30),
  };

  // ---------------------------------------------------------------------------
  // SALES & CRM ANALYTICS
  // ---------------------------------------------------------------------------
  const availableSources = Array.from(new Set(allLeads.map((l) => (l.source || 'Unspecified').trim() || 'Unspecified'))).sort();
  const availableCategories = Array.from(new Set(allJobs.map((j) => (j.serviceCategory || 'Uncategorized').trim() || 'Uncategorized'))).sort();
  const availableStatuses = ['New', 'Contacted', 'Qualified', 'Estimate Sent', 'Converted', 'Lost'];

  const leadsInPeriod = allLeads.filter((l) => {
    const dk = extractLocalDateKey(l.createdAt, tz);
    if (!isDateKeyInRange(dk, dateRange.startDate, dateRange.endDate)) return false;
    const src = (l.source || 'Unspecified').trim().toLowerCase();
    if (srcFilter && src !== srcFilter) return false;
    if (statusFilter && l.status.toLowerCase() !== statusFilter) return false;
    return true;
  });

  const convertedLeads = leadsInPeriod.filter((l) => l.status === 'Converted').length;
  const lostLeads = leadsInPeriod.filter((l) => l.status === 'Lost').length;

  const responseHours: number[] = [];
  for (const l of leadsInPeriod) {
    const createdMs = extractEpochMs(l.createdAt);
    const firstNote = Array.isArray(l.activityNotes) && l.activityNotes.length > 0 ? l.activityNotes[0] : null;
    const noteMs = firstNote ? extractEpochMs(firstNote.createdAtIso) : null;
    if (createdMs !== null && noteMs !== null && noteMs >= createdMs) {
      responseHours.push((noteMs - createdMs) / 3_600_000);
    }
  }

  const estimatesInPeriod = allEstimates.filter((e) => {
    const dk = e.issueDate || extractLocalDateKey(e.sentAtIso, tz) || extractLocalDateKey(e.createdAt, tz);
    return isDateKeyInRange(dk, dateRange.startDate, dateRange.endDate);
  });
  const issuedEstimates = estimatesInPeriod.filter((e) => e.status !== 'Draft');
  const approvedEstimates = issuedEstimates.filter((e) => e.status === 'Approved' || e.status === 'Converted');
  const avgEstValue =
    issuedEstimates.length > 0
      ? fromCents(Math.round(issuedEstimates.reduce((s, e) => s + toCents(e.total), 0) / issuedEstimates.length))
      : null;

  const sourceStatsMap = new Map<string, { source: string; leads: number; converted: number; lost: number }>();
  for (const l of leadsInPeriod) {
    const s = (l.source || 'Unspecified').trim() || 'Unspecified';
    const cur = sourceStatsMap.get(s) || { source: s, leads: 0, converted: 0, lost: 0 };
    cur.leads += 1;
    if (l.status === 'Converted') cur.converted += 1;
    if (l.status === 'Lost') cur.lost += 1;
    sourceStatsMap.set(s, cur);
  }
  const leadSources = Array.from(sourceStatsMap.values())
    .map((r) => ({ ...r, conversionRate: pct(r.converted, r.leads) }))
    .sort((a, b) => b.leads - a.leads);

  const leadById = new Map(allLeads.map((l) => [l.id, l]));
  const acqMap = new Map<string, number>();
  for (const c of customers) {
    const srcLead = c.sourceLeadId ? leadById.get(c.sourceLeadId) : undefined;
    const src = srcLead?.source ? srcLead.source.trim() : c.sourceLeadId ? 'Converted Lead' : 'Direct Entry';
    acqMap.set(src, (acqMap.get(src) || 0) + 1);
  }
  const acquisitionSources = Array.from(acqMap.entries())
    .map(([source, count]) => ({ source, customers: count }))
    .sort((a, b) => b.customers - a.customers);

  // Customer retention (repeat customers = 2+ completed or active non-cancelled jobs)
  const jobsPerCustomer = new Map<string, number>();
  for (const j of allJobs) {
    if (j.status === 'Cancelled' || !j.customerId) continue;
    jobsPerCustomer.set(j.customerId, (jobsPerCustomer.get(j.customerId) || 0) + 1);
  }
  const activeCustomersWithJobs = jobsPerCustomer.size;
  const repeatCustomersCount = Array.from(jobsPerCustomer.values()).filter((n) => n >= 2).length;

  const salesCrm: SalesCrmAnalytics = {
    totalLeadsInPeriod: leadsInPeriod.length,
    convertedLeads,
    lostLeads,
    leadConversionRate: pct(convertedLeads, leadsInPeriod.length),
    averageResponseHours: avg(responseHours),
    responseTimeSampleSize: responseHours.length,
    responseTimeNote:
      responseHours.length > 0
        ? `Calculated from ${responseHours.length} lead(s) with recorded initial activity notes.`
        : 'Unavailable — no leads in this period have timestamped first-response activity notes.',
    estimateApprovalRate: pct(approvedEstimates.length, issuedEstimates.length),
    averageEstimateValue: avgEstValue,
    estimatesIssuedCount: issuedEstimates.length,
    estimatesApprovedCount: approvedEstimates.length,
    leadSources,
    acquisitionSources,
    leadsByStatus: availableStatuses.map((status) => ({
      status,
      count: leadsInPeriod.filter((l) => l.status === status).length,
    })),
    customerRetention: {
      activeCustomersWithJobs,
      repeatCustomersCount,
      retentionRate: pct(repeatCustomersCount, activeCustomersWithJobs),
      note: 'Share of customers with non-cancelled jobs who have 2 or more jobs on record.',
    },
    availableSources,
    availableCategories,
    availableStatuses,
  };

  // ---------------------------------------------------------------------------
  // INVENTORY INTELLIGENCE (estimated stock valuation clearly separated from actual PO spend)
  // ---------------------------------------------------------------------------
  const valuationCents = inventoryItems
    .filter((i) => i.status !== 'Discontinued')
    .reduce((s, i) => s + toCents(Math.max(0, i.currentQty) * Math.max(0, i.unitCost)), 0);

  const movementsInPeriod = stockMovements.filter((m) =>
    isDateKeyInRange(extractLocalDateKey(m.occurredAtIso || m.createdAt, tz), dateRange.startDate, dateRange.endDate)
  );
  const moveSummaryMap = new Map<string, { type: string; count: number; totalUnits: number }>();
  const matUsageMap = new Map<string, { itemId: string; itemName: string; sku: string; category: string; consumedQty: number; issuedQty: number; unit: string }>();
  const itemMap = new Map(inventoryItems.map((i) => [i.id, i]));
  for (const m of movementsInPeriod) {
    const cur = moveSummaryMap.get(m.movementType) || { type: m.movementType, count: 0, totalUnits: 0 };
    cur.count += 1;
    cur.totalUnits = Math.round((cur.totalUnits + m.quantity) * 100) / 100;
    moveSummaryMap.set(m.movementType, cur);

    if (m.movementType === 'consume' || m.movementType === 'issue') {
      const it = itemMap.get(m.itemId);
      const u = matUsageMap.get(m.itemId) || {
        itemId: m.itemId,
        itemName: m.itemName || it?.name || 'Item',
        sku: m.sku || it?.sku || '',
        category: it?.category || 'Uncategorized',
        consumedQty: 0,
        issuedQty: 0,
        unit: it?.unit || 'each',
      };
      if (m.movementType === 'consume') u.consumedQty = Math.round((u.consumedQty + m.quantity) * 100) / 100;
      if (m.movementType === 'issue') u.issuedQty = Math.round((u.issuedQty + m.quantity) * 100) / 100;
      matUsageMap.set(m.itemId, u);
    }
  }

  const posInPeriod = purchaseOrders.filter((p) =>
    isDateKeyInRange(extractLocalDateKey(p.createdAtIso || p.createdAt, tz), dateRange.startDate, dateRange.endDate)
  );
  const supMap = new Map(suppliers.map((s) => [s.id, s]));
  const supSpendMap = new Map<string, { supplierId: string; supplierName: string; poCount: number; orderedCents: number; receivedCents: number }>();
  let totalUnitsReceived = 0;
  let actualReceivedSpendCents = 0;
  let receivedOrdersInPeriod = 0;

  for (const p of posInPeriod) {
    if (p.status === 'Cancelled') continue;
    const isReceived = p.status === 'Received' || p.status === 'Partially Received';
    if (isReceived) receivedOrdersInPeriod += 1;
    let poReceivedCents = 0;
    for (const line of p.items || []) {
      const rQty = Number(line.receivedQty) || 0;
      totalUnitsReceived += rQty;
      poReceivedCents += toCents(rQty * (Number(line.unitCost) || 0));
    }
    actualReceivedSpendCents += poReceivedCents;
    const supName = p.supplierName || supMap.get(p.supplierId)?.name || 'Unknown Supplier';
    const cur = supSpendMap.get(p.supplierId) || {
      supplierId: p.supplierId,
      supplierName: supName,
      poCount: 0,
      orderedCents: 0,
      receivedCents: 0,
    };
    cur.poCount += 1;
    cur.orderedCents += toCents(p.total);
    cur.receivedCents += poReceivedCents;
    supSpendMap.set(p.supplierId, cur);
  }

  const catConsMap = new Map<string, { category: string; consumedUnits: number; itemCount: number }>();
  for (const jm of jobMaterials) {
    const cat = jobCategoryMap.get(jm.jobId) || 'Uncategorized';
    const cur = catConsMap.get(cat) || { category: cat, consumedUnits: 0, itemCount: 0 };
    cur.consumedUnits = Math.round((cur.consumedUnits + (Number(jm.consumedQty) || 0)) * 100) / 100;
    cur.itemCount += 1;
    catConsMap.set(cat, cur);
  }

  const inventory: InventoryIntelligence = {
    totalItems: inventoryItems.length,
    lowStockCount: inventoryItems.filter((i) => i.status === 'Low Stock').length,
    outOfStockCount: inventoryItems.filter((i) => i.status === 'Out of Stock').length,
    estimatedStockValuation: fromCents(valuationCents),
    actualReceivedPoSpend: fromCents(actualReceivedSpendCents),
    valuationNote:
      'Estimated stock valuation = currentQty × unitCost on active catalog items (NOT actual accounting profit or realized cash). Actual received PO spend reflects verified purchase order receipts in this period.',
    frequentlyUsedMaterials: Array.from(matUsageMap.values())
      .sort((a, b) => b.consumedQty + b.issuedQty - (a.consumedQty + a.issuedQty))
      .slice(0, 15),
    stockMovementsSummary: Array.from(moveSummaryMap.values()).sort((a, b) => b.totalUnits - a.totalUnits),
    replenishmentFrequency: {
      purchaseOrdersInPeriod: posInPeriod.filter((p) => p.status !== 'Cancelled').length,
      receivedOrdersInPeriod,
      totalUnitsReceived: Math.round(totalUnitsReceived * 100) / 100,
      averageUnitsPerPo:
        receivedOrdersInPeriod > 0 ? Math.round((totalUnitsReceived / receivedOrdersInPeriod) * 10) / 10 : null,
    },
    lowStockItems: inventoryItems
      .filter((i) => i.status === 'Low Stock' || i.status === 'Out of Stock')
      .map((i) => ({
        itemId: i.id,
        itemName: i.name,
        sku: i.sku,
        availableQty: i.availableQty,
        minThreshold: i.minThreshold,
        status: i.status,
      }))
      .slice(0, 20),
    supplierPurchasing: Array.from(supSpendMap.values())
      .map((s) => ({
        supplierId: s.supplierId,
        supplierName: s.supplierName,
        poCount: s.poCount,
        orderedTotal: fromCents(s.orderedCents),
        receivedTotal: fromCents(s.receivedCents),
      }))
      .sort((a, b) => b.orderedTotal - a.orderedTotal),
    consumptionByServiceCategory: Array.from(catConsMap.values()).sort((a, b) => b.consumedUnits - a.consumedUnits),
  };

  // ---------------------------------------------------------------------------
  // MARKETING ANALYTICS (never treats attempted messages as delivered)
  // ---------------------------------------------------------------------------
  const msgsInPeriod = marketingMessages.filter((m) =>
    isDateKeyInRange(extractLocalDateKey(m.createdAtIso || m.createdAt, tz), dateRange.startDate, dateRange.endDate)
  );
  const deliveryBreakdown = {
    attempted: 0,
    accepted: 0,
    delivered: 0,
    bounced: 0,
    failed: 0,
    skippedNoConsent: 0,
    skippedSuppressed: 0,
    skippedUnsubscribed: 0,
  };
  for (const m of msgsInPeriod) {
    if (m.deliveryStatus === 'Attempted' || m.deliveryStatus === 'Queued') deliveryBreakdown.attempted += 1;
    else if (m.deliveryStatus === 'Accepted') deliveryBreakdown.accepted += 1;
    else if (m.deliveryStatus === 'Delivered' || m.deliveryStatus === 'Opened') deliveryBreakdown.delivered += 1;
    else if (m.deliveryStatus === 'Bounced') deliveryBreakdown.bounced += 1;
    else if (m.deliveryStatus === 'Failed') deliveryBreakdown.failed += 1;
    else if (m.deliveryStatus === 'Skipped (No Consent)') deliveryBreakdown.skippedNoConsent += 1;
    else if (m.deliveryStatus === 'Skipped (Suppressed)') deliveryBreakdown.skippedSuppressed += 1;
    else if (m.deliveryStatus === 'Skipped (Unsubscribed)') deliveryBreakdown.skippedUnsubscribed += 1;
  }

  const unsubscribedCount = marketingPreferences.filter(
    (p) => p.emailConsent === 'opted_out' || p.smsConsent === 'opted_out' || p.whatsappConsent === 'opted_out' || p.suppressed
  ).length;
  const websiteGeneratedLeads = leadsInPeriod.filter((l) => (l.source || '').toLowerCase() === 'website').length;

  const marketing: MarketingBiAnalytics = {
    totalCampaigns: campaigns.length,
    activeCampaigns: campaigns.filter((c) => c.status === 'Active' || c.status === 'Scheduled').length,
    websiteGeneratedLeads,
    leadConversionBySource: leadSources.map((s) => ({
      source: s.source,
      leads: s.leads,
      converted: s.converted,
      conversionRate: s.conversionRate,
    })),
    reEngagementContactsCount: new Set(
      msgsInPeriod.filter((m) => m.messageKind === 'campaign_send' || m.messageKind === 'reminder').map((m) => m.contactId)
    ).size,
    unsubscribeRate: pct(unsubscribedCount, marketingPreferences.length),
    unsubscribedCount,
    totalPreferencesTracked: marketingPreferences.length,
    deliveryBreakdown,
    deliveryTruthNote:
      'Only provider-confirmed "Delivered"/"Opened" records are counted as delivered. Queued, Attempted, and Accepted messages are tracked separately.',
    campaigns: campaigns.slice(0, 20).map((c) => ({
      id: c.id,
      name: c.name,
      channel: c.channel,
      status: c.status,
      deliveryStatus: c.deliveryStatus,
      createdAtIso: c.createdAtIso,
    })),
  };

  // ---------------------------------------------------------------------------
  // OPTIONAL FORECASTING (strictly labeled as estimates — never accounting records)
  // ---------------------------------------------------------------------------
  const forecasts = computeAnalyticsForecasts({
    dateRange,
    leadsCount: leadsInPeriod.length,
    jobsCount: jobsInPeriod.length,
    recordedPayments: financial.recordedPayments,
    outstandingBalance: financial.outstandingBalance,
    inventoryItems,
    movementsInPeriod,
  });

  if (allLeads.length === 0 && allJobs.length === 0 && allInvoices.length === 0) {
    completenessNotes.push('No operational records exist yet for this organization. Figures reflect verified zeros.');
  }

  return {
    orgId,
    currency,
    role,
    isRedactedForTechnician: false,
    dateRange,
    filters,
    kpis: {
      totalCustomers: customers.length,
      newLeads: leadsInPeriod.length,
      leadConversionRate: salesCrm.leadConversionRate,
      jobsCompleted,
      jobsOverdue,
      estimateApprovalRate: salesCrm.estimateApprovalRate,
      invoicedRevenue: financial.invoicedAmount,
      outstandingReceivables: financial.outstandingBalance,
      recordedPayments: financial.recordedPayments,
      marketingCampaignsActive: marketing.activeCampaigns,
      marketingWebsiteLeads: marketing.websiteGeneratedLeads,
      estimatedInventoryValuation: inventory.estimatedStockValuation,
      customerRetentionRate: salesCrm.customerRetention.retentionRate,
    },
    financial,
    salesCrm,
    jobsAndTeam,
    inventory,
    marketing,
    forecasts,
    dataSources,
    completenessNotes,
    cached: false,
    generatedAtIso: new Date(nowMs).toISOString(),
  };
}

export function computeAnalyticsForecasts(params: {
  dateRange: AnalyticsDateRange;
  leadsCount: number;
  jobsCount: number;
  recordedPayments: number;
  outstandingBalance: number;
  inventoryItems: InventoryItem[];
  movementsInPeriod: StockMovement[];
}): AnalyticsForecasts {
  const { dateRange, leadsCount, jobsCount, recordedPayments, outstandingBalance, inventoryItems, movementsInPeriod } = params;
  const days = Math.max(1, dateRange.dayCount);
  const scaleTo30 = 30 / days;
  const histLabel = dateRange.label;
  const disclaimer =
    'Estimate only — linear run-rate scenario based on historical records, NOT a guarantee or verified accounting figure.';

  const leadVolume: ForecastSeriesResult =
    leadsCount >= 3
      ? {
          available: true,
          isEstimate: true,
          label: '30-Day Lead Volume Projection',
          unit: 'leads',
          historicalPeriodLabel: histLabel,
          dataPointsUsed: leadsCount,
          projectedValue: Math.round(leadsCount * scaleTo30),
          lowScenario: Math.max(0, Math.round(leadsCount * scaleTo30 * 0.75)),
          highScenario: Math.round(leadsCount * scaleTo30 * 1.25),
          assumptions: [
            `Uses ${leadsCount} leads recorded across ${days} day(s), scaled to a 30-day run rate.`,
            'Applies ±25% variance band for seasonality and marketing shifts.',
          ],
          disclaimer,
        }
      : {
          available: false,
          isEstimate: true,
          label: '30-Day Lead Volume Projection',
          unit: 'leads',
          historicalPeriodLabel: histLabel,
          dataPointsUsed: leadsCount,
          projectedValue: null,
          assumptions: ['Requires at least 3 leads in the selected historical window.'],
          disclaimer,
        };

  const workload: ForecastSeriesResult =
    jobsCount >= 3
      ? {
          available: true,
          isEstimate: true,
          label: '30-Day Job Workload Projection',
          unit: 'jobs',
          historicalPeriodLabel: histLabel,
          dataPointsUsed: jobsCount,
          projectedValue: Math.round(jobsCount * scaleTo30),
          lowScenario: Math.max(0, Math.round(jobsCount * scaleTo30 * 0.8)),
          highScenario: Math.round(jobsCount * scaleTo30 * 1.2),
          assumptions: [
            `Uses ${jobsCount} jobs in ${days} day(s), scaled linearly to 30 days.`,
            'Does not account for crew vacations, emergencies, or weather spikes.',
          ],
          disclaimer,
        }
      : {
          available: false,
          isEstimate: true,
          label: '30-Day Job Workload Projection',
          unit: 'jobs',
          historicalPeriodLabel: histLabel,
          dataPointsUsed: jobsCount,
          projectedValue: null,
          assumptions: ['Requires at least 3 jobs in the selected historical window.'],
          disclaimer,
        };

  const reorderCandidates = inventoryItems
    .filter((i) => i.status !== 'Discontinued')
    .map((i) => {
      const consumed = movementsInPeriod
        .filter((m) => m.itemId === i.id && (m.movementType === 'consume' || m.movementType === 'issue'))
        .reduce((s, m) => s + m.quantity, 0);
      const projected30 = Math.round(consumed * scaleTo30 * 10) / 10;
      const deficit = Math.max(0, Math.ceil(Math.max(i.minThreshold, projected30) - i.availableQty));
      return {
        label: `${i.name} (${i.sku})`,
        value: deficit,
        note: `Avail: ${i.availableQty} · Min: ${i.minThreshold} · Est 30d use: ${projected30}`,
      };
    })
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  const inventoryReplenishment: ForecastSeriesResult = {
    available: reorderCandidates.length > 0,
    isEstimate: true,
    label: 'Inventory Replenishment Needs (30-Day Estimate)',
    unit: 'units',
    historicalPeriodLabel: histLabel,
    dataPointsUsed: movementsInPeriod.length,
    projectedValue: reorderCandidates.reduce((s, r) => s + r.value, 0),
    assumptions: [
      'Compares available stock against max(minimum threshold, 30-day extrapolated consume/issue rate).',
      'Lead times from suppliers are not included automatically.',
    ],
    disclaimer,
    items: reorderCandidates,
  };

  const monthlyRunRate = fromCents(Math.round(toCents(recordedPayments) * scaleTo30));
  const cashFlowScenarios: ForecastSeriesResult =
    recordedPayments > 0 || outstandingBalance > 0
      ? {
          available: true,
          isEstimate: true,
          label: '30-Day Recorded Cash-Flow Scenarios',
          unit: 'currency',
          historicalPeriodLabel: histLabel,
          dataPointsUsed: recordedPayments > 0 ? 1 : 0,
          projectedValue: fromCents(Math.round(toCents(monthlyRunRate) + toCents(outstandingBalance) * 0.45)),
          lowScenario: fromCents(Math.round(toCents(monthlyRunRate) * 0.7 + toCents(outstandingBalance) * 0.2)),
          highScenario: fromCents(Math.round(toCents(monthlyRunRate) * 1.15 + toCents(outstandingBalance) * 0.75)),
          assumptions: [
            `Conservative: 70% of payment run-rate (${monthlyRunRate}) + 20% of current open receivables (${outstandingBalance}).`,
            `Baseline: 100% of payment run-rate + 45% of open receivables.`,
            `Optimistic: 115% of payment run-rate + 75% of open receivables.`,
            'Excludes unrecorded operating expenses, taxes, payroll, and debt service.',
          ],
          disclaimer,
        }
      : {
          available: false,
          isEstimate: true,
          label: '30-Day Recorded Cash-Flow Scenarios',
          unit: 'currency',
          historicalPeriodLabel: histLabel,
          dataPointsUsed: 0,
          projectedValue: null,
          assumptions: ['Requires recorded payments or open receivables to model cash-flow scenarios.'],
          disclaimer,
        };

  return { leadVolume, workload, inventoryReplenishment, cashFlowScenarios };
}
