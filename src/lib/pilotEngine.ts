import { escapeCsvCell } from './analyticsEngine.ts';
import type {
  OnboardingProgress,
  OnboardingStepState,
  PilotAnalyticsSummary,
  PilotEnrollment,
  PilotFeedback,
  PilotFeedbackCategory,
  PricingExperimentTier,
} from '../types/domain';

/**
 * Pure domain helpers for Phase 14: Controlled Pilot, Guided Onboarding,
 * isolated first-job demo walkthrough, secret-safe feedback validation,
 * pricing experiments, and exportable pilot evaluation reports.
 */

export const PILOT_STATUS_BANNER =
  'Pilot preparation mode: no real customer organizations are marked live until explicitly enrolled and verified.';

export function buildDefaultOnboardingSteps(): OnboardingStepState[] {
  return [
    {
      key: 'business_profile',
      title: 'Business Profile',
      description: 'Confirm company name, trade, contact details, currency, and time zone.',
      completed: false,
    },
    {
      key: 'service_categories',
      title: 'Service Categories',
      description: 'Define your primary service trades and job categories.',
      completed: false,
    },
    {
      key: 'service_locations',
      title: 'Service Locations',
      description: 'Set cities, postal codes, or coverage territories served.',
      completed: false,
    },
    {
      key: 'working_hours',
      title: 'Working Hours',
      description: 'Configure business days, dispatch windows, and emergency hours.',
      completed: false,
    },
    {
      key: 'team_members',
      title: 'Team Members',
      description: 'Invite owners, administrators, and dispatch managers with least-privilege roles.',
      completed: false,
    },
    {
      key: 'technician_setup',
      title: 'Technician Setup',
      description: 'Confirm field technicians can access the mobile Field App and assigned jobs only.',
      completed: false,
    },
    {
      key: 'customer_import',
      title: 'Customer Import (Explicit Consent Required)',
      description: 'Import existing customer records ONLY after explicit owner authorization.',
      completed: false,
      requiresConsent: true,
      consentGranted: false,
    },
    {
      key: 'service_catalog',
      title: 'Service Catalog',
      description: 'Review common labor items, diagnostic fees, and parts SKUs.',
      completed: false,
    },
    {
      key: 'tax_configuration',
      title: 'Tax Configuration',
      description: 'Set default tax rates and taxable vs non-taxable item rules.',
      completed: false,
    },
    {
      key: 'notification_preferences',
      title: 'Notification Preferences',
      description: 'Configure privacy-safe job alerts hiding addresses and financial amounts on lock screens.',
      completed: false,
    },
    {
      key: 'website_checklist',
      title: 'Website Publishing Checklist',
      description: 'Review branding, contact info, and lead form behavior before publishing.',
      completed: false,
    },
  ];
}

export function computeOnboardingCompletionPct(steps: OnboardingStepState[]): number {
  if (!steps.length) return 0;
  const done = steps.filter((s) => s.completed).length;
  return Math.round((done / steps.length) * 100);
}

export function defaultOnboardingProgress(orgId: string, updatedBy = 'system'): OnboardingProgress {
  const steps = buildDefaultOnboardingSteps();
  return {
    id: orgId,
    orgId,
    steps,
    completionPct: 0,
    customerImportConsentGranted: false,
    updatedBy,
    updatedAtIso: new Date().toISOString(),
  };
}

/**
 * Isolated sample/demo walkthrough steps for the First-Job Guided Experience.
 * Strictly client-side preview — NEVER written into live organization Firestore collections.
 */
export interface DemoWalkthroughStep {
  index: number;
  stage: string;
  title: string;
  summary: string;
  sampleRecord: string;
  roleHint: string;
}

export const ISOLATED_FIRST_JOB_WALKTHROUGH: DemoWalkthroughStep[] = [
  {
    index: 1,
    stage: 'Lead',
    title: 'Capture incoming service request',
    summary: 'A website visitor requests AC cooling repair. Recorded strictly in this demo preview.',
    sampleRecord: 'DEMO-LEAD-01 • Sample Homeowner • "Cooling weak upstairs"',
    roleHint: 'Manager / Owner',
  },
  {
    index: 2,
    stage: 'Customer',
    title: 'Convert lead into customer',
    summary: 'Lead is converted into a structured customer record with service address and phone.',
    sampleRecord: 'DEMO-CUST-01 • 123 Sample Oak Ln, Dallas, TX',
    roleHint: 'Manager / Owner',
  },
  {
    index: 3,
    stage: 'Estimate',
    title: 'Generate itemized estimate',
    summary: 'Server calculates line totals, tax, and grand total ($478.88).',
    sampleRecord: 'DEMO-EST-01 • Capacitor + Labor ($350) + Diagnostic ($100) + Tax',
    roleHint: 'Manager / Owner',
  },
  {
    index: 4,
    stage: 'Approval',
    title: 'Customer reviews & approves',
    summary: 'Customer uses a private expiring capability link to approve the scope.',
    sampleRecord: 'DEMO-EST-01 • Status: Approved (no payment collected yet)',
    roleHint: 'Customer',
  },
  {
    index: 5,
    stage: 'Job',
    title: 'Create job from approved estimate',
    summary: 'Job inherits customer and service scope with clean job number tracking.',
    sampleRecord: 'DEMO-JOB-01 • Status: Scheduled',
    roleHint: 'Manager / Owner',
  },
  {
    index: 6,
    stage: 'Technician Assignment',
    title: 'Assign field technician',
    summary: 'Only the assigned technician can view this job in the mobile Field App.',
    sampleRecord: 'Assigned: Demo Tech A (Unassigned techs blocked)',
    roleHint: 'Manager / Owner',
  },
  {
    index: 7,
    stage: 'Materials',
    title: 'Reserve & consume inventory',
    summary: 'Parts are reserved and consumed via inventory actions without exposing unit costs to techs.',
    sampleRecord: 'DEMO-CAP-455 • Qty 1 consumed (stock 10 -> 9)',
    roleHint: 'Technician',
  },
  {
    index: 8,
    stage: 'Completion',
    title: 'Checklist, summary & acknowledgement',
    summary: 'Technician marks checklist items done, records summary, and requests optional non-payment sign-off.',
    sampleRecord: 'DEMO-JOB-01 • Status: Completed (Sign-off is NOT proof of payment)',
    roleHint: 'Technician / Customer',
  },
  {
    index: 9,
    stage: 'Invoice',
    title: 'Issue locked invoice',
    summary: 'Invoice is issued for $478.88 and remains "Sent" with $478.88 balance due until paid.',
    sampleRecord: 'DEMO-INV-01 • Status: Sent • Balance Due: $478.88',
    roleHint: 'Owner / Admin / Manager',
  },
  {
    index: 10,
    stage: 'Payment Recording',
    title: 'Record authorized payment & reconcile analytics',
    summary: 'Only after recording an authorized payment does the invoice flip to Paid and analytics update.',
    sampleRecord: 'DEMO-PAY-01 • $478.88 Card • Status: Paid • Balance: $0.00',
    roleHint: 'Owner / Admin',
  },
];

/**
 * Blocks feedback submissions that appear to contain passwords, API keys,
 * Bearer tokens, or payment card numbers (13-19 digits).
 */
export function detectSensitiveDataInFeedback(text: string): string | null {
  if (/Bearer\s+[A-Za-z0-9._~+/=-]{12,}/i.test(text)) {
    return 'Please remove Bearer or access tokens before submitting feedback.';
  }
  if (/(sk_(?:live|test)_[A-Za-z0-9]{8,}|AIza[0-9A-Za-z_-]{16,}|re_[A-Za-z0-9_]{12,}|AC[0-9a-fA-F]{32})/.test(text)) {
    return 'Please remove API keys or secret credentials before submitting feedback.';
  }
  if (/\b(?:password|passcode|cvv|cvc)\s*[:=]\s*\S+/i.test(text)) {
    return 'Do not include passwords, passcodes, or card security codes in feedback.';
  }
  // Check for continuous or spaced/dashed 13-19 digit payment card-like numbers
  const stripped = text.replace(/[\s-]/g, '');
  if (/(?<!\d)(?:4\d{12}(?:\d{3})?|5[1-5]\d{14}|3[47]\d{13}|6(?:011|5\d{2})\d{12})(?!\d)/.test(stripped)) {
    return 'Please remove payment card numbers from your feedback before submitting.';
  }
  return null;
}

export function sanitizePilotText(input: unknown, maxLen = 500): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

/**
 * Default draft pricing experiment tiers — clearly marked experimental only.
 * Never activates live billing.
 */
export function buildDefaultPricingExperimentTiers(): PricingExperimentTier[] {
  return [
    {
      id: 'exp_starter',
      name: 'Pilot Starter (Draft)',
      monthlyPriceUsd: 49,
      annualPriceUsd: 490,
      maxUsers: 5,
      maxJobsPerMonth: 100,
      maxStorageMb: 500,
      includesAiAssistant: true,
      includesWebsiteBuilder: false,
      includesInventory: false,
      includesMobileFieldApp: true,
      notes: 'Draft hypothesis for small 1-3 van contractors.',
    },
    {
      id: 'exp_growth',
      name: 'Pilot Growth (Draft)',
      monthlyPriceUsd: 119,
      annualPriceUsd: 1190,
      maxUsers: 15,
      maxJobsPerMonth: 500,
      maxStorageMb: 2048,
      includesAiAssistant: true,
      includesWebsiteBuilder: true,
      includesInventory: true,
      includesMobileFieldApp: true,
      notes: 'Draft hypothesis for growing multi-crew teams.',
    },
    {
      id: 'exp_scale',
      name: 'Pilot Scale (Draft)',
      monthlyPriceUsd: 249,
      annualPriceUsd: 2490,
      maxUsers: 50,
      maxJobsPerMonth: 2500,
      maxStorageMb: 10240,
      includesAiAssistant: true,
      includesWebsiteBuilder: true,
      includesInventory: true,
      includesMobileFieldApp: true,
      notes: 'Draft hypothesis for larger multi-branch operations.',
    },
  ];
}

/**
 * Computes participant feedback & resolution statistics strictly separated from measured usage data.
 */
export function computeFeedbackOpinionStats(feedback: PilotFeedback[]): PilotAnalyticsSummary['opinionMetrics'] {
  const byCategory: Record<PilotFeedbackCategory, number> = {
    general_feedback: 0,
    feature_request: 0,
    usability_issue: 0,
    bug_report: 0,
    integration_issue: 0,
  };
  let openIssuesCount = 0;
  let resolvedIssuesCount = 0;
  const resolutionHours: number[] = [];

  for (const item of feedback) {
    if (item.category in byCategory) {
      byCategory[item.category] += 1;
    }
    if (item.status === 'Resolved' || item.status === 'Closed') {
      resolvedIssuesCount += 1;
      if (item.respondedAtIso && item.createdAtIso) {
        const diffMs = new Date(item.respondedAtIso).getTime() - new Date(item.createdAtIso).getTime();
        if (Number.isFinite(diffMs) && diffMs >= 0) {
          resolutionHours.push(diffMs / 3_600_000);
        }
      }
    } else {
      openIssuesCount += 1;
    }
  }

  const averageResolutionHours =
    resolutionHours.length > 0
      ? Math.round((resolutionHours.reduce((a, b) => a + b, 0) / resolutionHours.length) * 10) / 10
      : null;

  return {
    totalFeedbackItems: feedback.length,
    openIssuesCount,
    resolvedIssuesCount,
    averageResolutionHours,
    byCategory,
  };
}

/**
 * Builds a formula-injection-safe CSV pilot evaluation report clearly separating
 * Measured Usage Data from Participant Feedback Opinions.
 */
export function buildPilotEvaluationCsv(params: {
  orgName: string;
  enrollment: PilotEnrollment | null;
  onboarding: OnboardingProgress;
  analytics: PilotAnalyticsSummary;
  feedback: PilotFeedback[];
}): string {
  const lines: string[] = [];
  const row = (cells: Array<string | number | boolean | null | undefined>) =>
    lines.push(cells.map((c) => escapeCsvCell(c ?? '')).join(','));

  row(['Section', 'Metric / Item', 'Value', 'Source Classification', 'Notes']);
  row(['Summary', 'Organization', params.orgName, 'Measured Record', 'Demo records excluded']);
  row(['Summary', 'Onboarding Completion (%)', params.onboarding.completionPct, 'Measured Record', `${params.onboarding.steps.filter((s) => s.completed).length}/${params.onboarding.steps.length} steps complete`]);
  row(['Summary', 'Pilot Evaluation Status', params.enrollment?.evaluationStatus || 'Not Enrolled', 'Measured Record', '']);
  row(['Measured Usage', 'Active Organizations', params.analytics.measuredMetrics.activeOrganizations, 'Measured Record', '']);
  row(['Measured Usage', 'Active Users', params.analytics.measuredMetrics.activeUsers, 'Measured Record', '']);
  row(['Measured Usage', 'Leads Created', params.analytics.measuredMetrics.leadsCreated, 'Measured Record', '']);
  row(['Measured Usage', 'Estimates Generated', params.analytics.measuredMetrics.estimatesGenerated, 'Measured Record', '']);
  row(['Measured Usage', 'Jobs Completed', params.analytics.measuredMetrics.jobsCompleted, 'Measured Record', '']);
  row(['Measured Usage', 'Technician Adoption Count', params.analytics.measuredMetrics.technicianAdoptionCount, 'Measured Record', '']);
  row(['Measured Usage', 'Customer Portal Accounts', params.analytics.measuredMetrics.customerPortalAccountsCount, 'Measured Record', '']);
  row(['Measured Usage', 'Inventory Items', params.analytics.measuredMetrics.inventoryItemsCount, 'Measured Record', '']);
  row(['Measured Usage', 'Repeat Customers', params.analytics.measuredMetrics.repeatCustomersCount, 'Measured Record', '']);
  row(['Measured Financials', 'Invoiced Total', params.analytics.measuredMetrics.invoicedTotal, 'Measured Record', 'Issued invoices (NOT paid)']);
  row(['Measured Financials', 'Recorded Payments Total', params.analytics.measuredMetrics.recordedPaymentsTotal, 'Measured Record', 'Verified recorded payments only']);
  row(['Measured Financials', 'Outstanding Balance', params.analytics.measuredMetrics.outstandingBalance, 'Measured Record', '']);
  row(['Opinion Summary', 'Total Feedback Submitted', params.analytics.opinionMetrics.totalFeedbackItems, 'Participant Opinion', '']);
  row(['Opinion Summary', 'Open Issues', params.analytics.opinionMetrics.openIssuesCount, 'Participant Opinion', '']);
  row(['Opinion Summary', 'Resolved Issues', params.analytics.opinionMetrics.resolvedIssuesCount, 'Participant Opinion', '']);
  row(['Opinion Summary', 'Avg Resolution Hours', params.analytics.opinionMetrics.averageResolutionHours ?? 'Insufficient data', 'Measured From Feedback', '']);

  for (const fb of params.feedback) {
    row([
      'Feedback Detail',
      `${fb.category} (${fb.priority})`,
      `${fb.title} — ${fb.status}`,
      'Participant Opinion',
      fb.adminResponse ? `Admin response: ${fb.adminResponse}` : 'Awaiting review',
    ]);
  }

  return lines.join('\r\n');
}
