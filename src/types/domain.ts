export type OrgRole = 'Owner' | 'Administrator' | 'Manager' | 'Technician';

export type SupportedCurrency = 'USD' | 'CAD' | 'GBP' | 'EUR' | 'AUD' | 'KES';
export type DateFormatOption = 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD';

export type CustomerType = 'Residential' | 'Commercial';
export type CustomerStatus = 'Active' | 'Inactive';

export type LeadStatus =
  | 'New'
  | 'Contacted'
  | 'Qualified'
  | 'Estimate Sent'
  | 'Converted'
  | 'Lost';

export type JobPriority = 'Low' | 'Medium' | 'High' | 'Emergency';
export type JobStatus =
  | 'New'
  | 'Pending'
  | 'Scheduled'
  | 'Dispatched'
  | 'In Progress'
  | 'On Hold'
  | 'Completed'
  | 'Cancelled';

export type AppointmentStatus =
  | 'Scheduled'
  | 'Confirmed'
  | 'En Route'
  | 'Completed'
  | 'Cancelled';

export type LineItemKind = 'Labour' | 'Material' | 'Equipment' | 'Service' | 'Labor';
export type DiscountType = 'amount' | 'percent';

export type EstimateStatus =
  | 'Draft'
  | 'Sent'
  | 'Viewed'
  | 'Approved'
  | 'Rejected'
  | 'Declined'
  | 'Expired'
  | 'Converted';
export type InvoiceStatus =
  | 'Draft'
  | 'Sent'
  | 'Partially Paid'
  | 'Paid'
  | 'Overdue'
  | 'Void';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  activeOrgId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Organization {
  id: string;
  name: string;
  trade?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state: string;
  postalCode?: string;
  country: string;
  currency: SupportedCurrency;
  timeZone: string;
  dateFormat: DateFormatOption;
  taxLabel?: string;
  defaultTaxRate?: number;
  estimatePrefix?: string;
  invoicePrefix?: string;
  defaultTerms?: string;
  ownerId: string;
  demoDataLoaded?: boolean;
  portalConfig?: CustomerPortalConfig;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Membership {
  id: string;
  orgId: string;
  userId: string;
  role: OrgRole;
  displayName: string;
  email: string;
  phone?: string;
  title?: string;
  skills?: string[];
  availability?: string;
  status: 'Active' | 'Invited' | 'Suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  orgId: string;
  name: string;
  company?: string;
  type: CustomerType;
  status: CustomerStatus;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  equipmentSummary?: string;
  notes?: string;
  sourceLeadId?: string;
  isDemo?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeadActivityNote {
  id: string;
  authorName: string;
  text: string;
  createdAtIso: string;
}

export interface Lead {
  id: string;
  orgId: string;
  name: string;
  company?: string;
  email?: string;
  phone?: string;
  address?: string;
  source?: string;
  serviceType?: string;
  enquirySummary?: string;
  priority?: JobPriority;
  followUpDate?: string;
  status: LeadStatus;
  assignedToName?: string;
  estimatedValue?: number;
  notes?: string;
  activityNotes?: LeadActivityNote[];
  convertedCustomerId?: string;
  convertedJobId?: string;
  isDemo?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobStatusHistoryEntry {
  status: JobStatus;
  changedBy: string;
  changedByName: string;
  changedAtIso: string;
  note?: string;
}

export interface ConflictOverrideInfo {
  overriddenBy: string;
  overriddenByName: string;
  overriddenAtIso: string;
  reason: string;
  conflictingIds: string[];
}

export interface Job {
  id: string;
  orgId: string;
  jobNumber: string;
  title: string;
  serviceCategory?: string;
  customerId: string;
  customerName: string;
  leadId?: string;
  estimateId?: string;
  description?: string;
  location?: string;
  priority: JobPriority;
  status: JobStatus;
  assignedTechName?: string;
  assignedTechIds?: string[];
  assignedTechNames?: string[];
  scheduledDate?: string; // YYYY-MM-DD in org time zone
  scheduledStart?: string; // ISO UTC string
  scheduledEnd?: string; // ISO UTC string
  estimatedDurationMinutes?: number;
  actualCompletionDate?: string; // ISO UTC string
  internalNotes?: string;
  completionNotes?: string;
  customerUpdates?: Array<{
    id: string;
    message: string;
    authorName: string;
    createdAtIso: string;
  }>;
  statusHistory?: JobStatusHistoryEntry[];
  conflictOverride?: ConflictOverrideInfo;
  isDemo?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Appointment {
  id: string;
  orgId: string;
  title: string;
  customerId?: string;
  customerName: string;
  jobId?: string;
  priority?: JobPriority;
  assignedTechName?: string;
  assignedTechIds?: string[];
  date: string; // YYYY-MM-DD in org time zone
  startTime: string; // HH:mm in org time zone
  endTime: string; // HH:mm in org time zone
  startAtUtc?: string; // ISO UTC string
  endAtUtc?: string; // ISO UTC string
  location?: string;
  status: AppointmentStatus;
  notes?: string;
  conflictOverrideReason?: string;
  isDemo?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LineItem {
  id: string;
  kind: LineItemKind;
  description: string;
  quantity: number;
  unitPrice: number;
  discount?: number;
  discountType?: DiscountType;
  taxable?: boolean;
  lineTotal?: number;
}

export interface PaymentRecord {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  method: string;
  reference?: string;
  note?: string;
  recordedBy: string;
  recordedByName: string;
  recordedAtIso: string;
}

export interface Estimate {
  id: string;
  orgId: string;
  estimateNumber: string;
  customerId: string;
  customerName: string;
  customerEmail?: string;
  customerAddress?: string;
  serviceTitle: string;
  serviceDescription?: string;
  lineItems: LineItem[];
  subtotal: number;
  discountTotal?: number;
  taxableAmount?: number;
  taxRate: number;
  taxLabel?: string;
  taxAmount: number;
  total: number;
  issueDate?: string;
  validUntil?: string;
  terms?: string;
  notes?: string;
  approvalInstructions?: string;
  status: EstimateStatus;
  currency?: string;
  approvalTokenHash?: string;
  approvalExpiresAtIso?: string;
  sentAtIso?: string;
  viewedAtIso?: string;
  approvedAtIso?: string;
  rejectedAtIso?: string;
  respondedByName?: string;
  customerComment?: string;
  linkedJobId?: string;
  linkedInvoiceId?: string;
  duplicatedFromId?: string;
  isDemo?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Invoice {
  id: string;
  orgId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerEmail?: string;
  customerAddress?: string;
  jobId?: string;
  jobReference?: string;
  estimateId?: string;
  lineItems: LineItem[];
  subtotal: number;
  discountTotal?: number;
  taxableAmount?: number;
  taxRate: number;
  taxLabel?: string;
  taxAmount: number;
  total: number;
  amountPaid: number;
  balanceDue?: number;
  issueDate?: string;
  dueDate?: string;
  terms?: string;
  notes?: string;
  status: InvoiceStatus;
  paymentMethodNote?: string;
  payments?: PaymentRecord[];
  currency?: string;
  issuedAtIso?: string;
  sentAtIso?: string;
  voidedAtIso?: string;
  voidedBy?: string;
  voidReason?: string;
  duplicateOverrideReason?: string;
  isDemo?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Activity {
  id: string;
  orgId: string;
  actorId: string;
  actorName: string;
  category: 'customer' | 'lead' | 'job' | 'appointment' | 'estimate' | 'invoice' | 'team' | 'settings' | 'ai' | 'website' | 'marketing' | 'inventory' | 'billing' | 'analytics' | 'technician' | 'pilot';
  message: string;
  createdAt?: unknown;
}

export type SubscriptionStatus =
  | 'Trial'
  | 'Active'
  | 'Past Due'
  | 'Suspended'
  | 'Cancelled'
  | 'Expired';

export type SubscriptionPlanId = 'Starter' | 'Growth' | 'Enterprise';

export type BillingProviderId = 'sandbox' | 'stripe';

export interface SubscriptionEntitlements {
  maxTeamMembers: number;
  maxCustomers: number;
  maxActiveJobs: number;
  maxPublishedWebsites: number;
  monthlyAiRequests: number;
  monthlyAiContentGenerations: number;
  monthlyMarketingCampaigns: number;
  monthlyStorageMb: number;
  inventoryEnabled: boolean;
  analyticsEnabled: boolean;
  customerPortalEnabled: boolean;
  customDomainEnabled: boolean;
  gracePeriodDays: number;
}

export interface Subscription {
  orgId: string;
  plan: SubscriptionPlanId;
  billingCycle: 'Monthly' | 'Annual';
  status: SubscriptionStatus;
  billingMode: 'Development Preview' | 'Sandbox' | 'Live';
  currency: string;
  provider?: BillingProviderId;
  providerCustomerId?: string;
  providerSubscriptionId?: string;
  trialEndsAtIso?: string;
  currentPeriodStartIso?: string;
  currentPeriodEndIso?: string;
  gracePeriodEndsAtIso?: string;
  cancelAtPeriodEnd?: boolean;
  cancelledAtIso?: string;
  cancellationReason?: string;
  suspendedReason?: string;
  entitlementOverrides?: Partial<SubscriptionEntitlements>;
  sandboxMode?: boolean;
  updatedAt?: unknown;
}

export type PublicRoute =
  | 'home'
  | 'features'
  | 'solutions'
  | 'pricing'
  | 'about'
  | 'contact'
  | 'login'
  | 'register';

export type AppSection =
  | 'dashboard'
  | 'customers'
  | 'leads'
  | 'jobs'
  | 'appointments'
  | 'estimates'
  | 'invoices'
  | 'ai'
  | 'reports'
  | 'team'
  | 'portal'
  | 'website'
  | 'marketing'
  | 'inventory'
  | 'billing'
  | 'analytics'
  | 'admin'
  | 'settings'
  | 'technician'
  | 'readiness'
  | 'pilot';

export type AiReportType =
  | 'daily_operations'
  | 'weekly_performance'
  | 'monthly_business'
  | 'job_completion'
  | 'lead_conversion'
  | 'estimate_performance'
  | 'outstanding_invoices'
  | 'technician_workload';

export type AiWritingType =
  | 'customer_email'
  | 'estimate_description'
  | 'invoice_reminder'
  | 'appointment_confirmation'
  | 'job_completion_message'
  | 'follow_up_message'
  | 'customer_response';

export type AiSafeActionType =
  | 'create_draft_estimate'
  | 'prepare_invoice_reminder'
  | 'prepare_customer_response'
  | 'prepare_job_summary';

export type AiUsageOutcome = 'success' | 'error' | 'rate_limited' | 'blocked';

export interface AiDataSourceRef {
  module: string;
  count: number;
  demoCount?: number;
  scopeNote?: string;
}

export interface AiUsageMeta {
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface AiActionProposal {
  id: string;
  type: AiSafeActionType;
  title: string;
  summary: string;
  requiresConfirmation: true;
  parameters: Record<string, unknown>;
  status?: 'proposed' | 'executed' | 'dismissed';
  resultSummary?: string;
  createdEntityId?: string;
  createdEntityNumber?: string;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  facts?: string[];
  recommendations?: string[];
  followUpQuestions?: string[];
  dataSources?: AiDataSourceRef[];
  proposedActions?: AiActionProposal[];
  usage?: AiUsageMeta;
  hasDemoData?: boolean;
  blockedAction?: boolean;
  isError?: boolean;
  createdAtIso: string;
}

export interface AiConversation {
  id: string;
  orgId: string;
  userId: string;
  title: string;
  preview: string;
  messageCount: number;
  messages: AiMessage[];
  createdAtIso: string;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AiUsageLog {
  id: string;
  orgId: string;
  userId: string;
  userName: string;
  model: string;
  endpoint: string;
  outcome: AiUsageOutcome;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  reason?: string;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface AiSettings {
  orgId: string;
  enabled: boolean;
  dailyOrgLimit: number;
  dailyUserLimit: number;
  monthlyOrgLimit: number;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface AiUsageSummary {
  enabled: boolean;
  todayOrgCount: number;
  todayUserCount: number;
  monthOrgCount: number;
  dailyOrgLimit: number;
  dailyUserLimit: number;
  monthlyOrgLimit: number;
  totalTokensMonth: number;
}

export interface AiReportMetric {
  label: string;
  value: string;
  source: string;
}

export interface AiReportResult {
  reportType: AiReportType;
  title: string;
  dateRange: {
    start: string;
    end: string;
    timeZone: string;
    label: string;
  };
  computedMetrics: AiReportMetric[];
  sources: AiDataSourceRef[];
  narrative: string;
  facts: string[];
  recommendations: string[];
  followUpQuestions: string[];
  hasDemoData: boolean;
  model: string;
  usage?: AiUsageMeta;
  generatedAtIso: string;
}

export interface AiWritingResult {
  writingType: AiWritingType;
  subject: string;
  body: string;
  reviewNotes: string[];
  requiresReview: true;
  sent: false;
  sourceSummary?: string;
  model: string;
  usage?: AiUsageMeta;
  generatedAtIso: string;
}

// -----------------------------------------------------------------------------
// PHASE 6: CUSTOMER SELF-SERVICE PORTAL TYPES
// -----------------------------------------------------------------------------

export interface CustomerPortalConfig {
  showCompletedJobs: boolean;
  showServiceAddress: boolean;
  allowAppointmentRequests: boolean;
  allowEstimateApproval: boolean;
  allowFeedback: boolean;
  welcomeMessage?: string;
}

export interface CustomerNotificationPrefs {
  emailAppointments: boolean;
  emailEstimates: boolean;
  emailJobs: boolean;
  emailInvoices: boolean;
  emailMessages: boolean;
}

export type CustomerPortalStatus = 'Active' | 'Suspended';

export interface CustomerPortalAccount {
  userId: string;
  orgId: string;
  customerId: string;
  status: CustomerPortalStatus;
  suspendedReason?: string;
  inviteTokenHash?: string;
  email: string;
  displayName: string;
  phone?: string;
  address?: string;
  notificationPrefs: CustomerNotificationPrefs;
  lastLoginAtIso?: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CustomerInvitationStatus = 'Pending' | 'Accepted' | 'Revoked' | 'Expired';

export interface CustomerInvitation {
  id?: string;
  tokenHash: string;
  orgId: string;
  orgName?: string;
  customerId: string;
  customerName: string;
  email: string;
  status: CustomerInvitationStatus;
  expiresAtMs: number;
  expiresAtIso: string;
  revoked: boolean;
  acceptedByUid?: string;
  acceptedAtIso?: string;
  revokedAtIso?: string;
  deliveryStatus: 'Sent' | 'Email Pending (No Provider)' | 'Failed';
  deliveryNote?: string;
  createdBy: string;
  createdByName?: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CustomerRequestType = 'new_appointment' | 'reschedule' | 'cancel';
export type CustomerRequestStatus = 'Pending Review' | 'Approved' | 'Rejected';

export interface CustomerServiceRequest {
  id: string;
  orgId: string;
  customerId: string;
  customerName: string;
  userId: string;
  requestType: CustomerRequestType;
  appointmentId?: string;
  preferredDate?: string;
  preferredTimeWindow?: string;
  serviceType: string;
  reason: string;
  status: CustomerRequestStatus;
  contractorResponse?: string;
  reviewedByName?: string;
  reviewedAtIso?: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CustomerMessageCategory = 'enquiry' | 'job_question' | 'estimate_clarification' | 'feedback';

export interface CustomerMessage {
  id: string;
  orgId: string;
  customerId: string;
  customerName: string;
  threadId: string;
  category: CustomerMessageCategory;
  relatedJobId?: string;
  relatedEstimateId?: string;
  subject: string;
  body: string;
  senderRole: 'customer' | 'contractor';
  senderUid: string;
  senderName: string;
  deliveryStatus: 'Delivered in Portal' | 'Email Pending (No Provider)' | 'Sent via Email';
  rating?: number;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface CustomerNotification {
  id: string;
  orgId: string;
  customerId: string;
  type:
    | 'appointment_confirmed'
    | 'appointment_changed'
    | 'estimate_available'
    | 'estimate_response'
    | 'job_status'
    | 'job_completed'
    | 'invoice_issued'
    | 'message_reply';
  title: string;
  body: string;
  linkSection?: string;
  read: boolean;
  emailDeliveryStatus: 'Sent' | 'Email Pending (No Provider)' | 'Skipped (Preference)' | 'Not Applicable';
  createdAtIso: string;
  createdAt?: unknown;
}

export interface CustomerPortalActivity {
  id: string;
  orgId: string;
  customerId: string;
  customerName: string;
  actorUid: string;
  actorRole: 'customer' | 'contractor';
  action: string;
  summary: string;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface CustomerPortalPublicOrg {
  id: string;
  name: string;
  trade: string;
  phone: string;
  email: string;
  city: string;
  state: string;
  country: string;
  currency: SupportedCurrency;
  timeZone: string;
  dateFormat: DateFormatOption;
  portalConfig: CustomerPortalConfig;
}

export interface CustomerSafeJob {
  id: string;
  jobNumber: string;
  title: string;
  serviceCategory: string;
  serviceAddress: string;
  priority: JobPriority;
  status: JobStatus;
  scheduledDate: string;
  scheduledStart: string;
  scheduledEnd: string;
  actualCompletionDate: string;
  completionSummary: string;
  customerUpdates: Array<{ id: string; message: string; authorName: string; createdAtIso: string }>;
  isDemo: boolean;
}

export interface CustomerSafeAppointment {
  id: string;
  title: string;
  jobId: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  status: AppointmentStatus;
  isDemo: boolean;
}

export interface CustomerSafeEstimate {
  id: string;
  estimateNumber: string;
  customerName: string;
  customerAddress: string;
  serviceTitle: string;
  serviceDescription: string;
  lineItems: LineItem[];
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  taxRate: number;
  taxLabel: string;
  taxAmount: number;
  total: number;
  currency: string;
  issueDate: string;
  validUntil: string;
  terms: string;
  approvalInstructions: string;
  status: EstimateStatus;
  approvedAtIso: string;
  rejectedAtIso: string;
  respondedByName: string;
  customerComment: string;
  isDemo: boolean;
}

export interface CustomerSafeInvoice {
  id: string;
  invoiceNumber: string;
  customerName: string;
  customerAddress: string;
  jobReference: string;
  lineItems: LineItem[];
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  taxRate: number;
  taxLabel: string;
  taxAmount: number;
  total: number;
  amountPaid: number;
  balanceDue: number;
  isOverdue: boolean;
  currency: string;
  issueDate: string;
  dueDate: string;
  terms: string;
  status: InvoiceStatus;
  voidReason: string;
  payments: Array<{ id: string; amount: number; date: string; method: string; reference: string }>;
  isDemo: boolean;
}

// -----------------------------------------------------------------------------
// PHASE 7: MULTI-TENANT CONTRACTOR WEBSITE BUILDER & LEAD GENERATION ENGINE
// -----------------------------------------------------------------------------

export type WebsiteTemplateId =
  | 'hvac'
  | 'plumbing'
  | 'electrical'
  | 'roofing'
  | 'cleaning'
  | 'home_services';

export type WebsiteStatus = 'Draft' | 'Published' | 'Unpublished';

export type WebsiteDomainStatus = 'Not Configured' | 'Pending Verification' | 'Verified';

export interface WebsiteServiceItem {
  id: string;
  name: string;
  shortDescription: string;
  fullDescription?: string;
  priceNote?: string;
  featured?: boolean;
}

export interface WebsiteHourEntry {
  day: string;
  hours: string;
  closed?: boolean;
}

export interface WebsiteTestimonialItem {
  id: string;
  authorName: string;
  locationOrRole: string;
  quote: string;
  approved: boolean;
}

export interface WebsiteFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface WebsiteBrandColors {
  primary: string;
  accent: string;
  surface: string;
  text: string;
}

export interface WebsiteSeoSettings {
  pageTitle: string;
  metaDescription: string;
  ogImageUrl?: string;
  noIndex?: boolean;
}

export interface WebsiteCustomDomainConfig {
  hostname: string;
  status: WebsiteDomainStatus;
  verificationToken?: string;
  verificationInstructions?: string;
  lastCheckedAtIso?: string;
}

export interface WebsitePermissionsConfig {
  allowManagersPublish: boolean;
  allowTechniciansEdit: boolean;
  allowTechniciansPublish: boolean;
}

export interface WebsiteContent {
  businessName: string;
  tagline: string;
  logoUrl?: string;
  colors: WebsiteBrandColors;
  heroHeading: string;
  heroDescription: string;
  heroImageUrl: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  aboutHeading: string;
  aboutBody: string;
  aboutImageUrl?: string;
  services: WebsiteServiceItem[];
  serviceLocations: string[];
  contactPhone: string;
  contactEmail: string;
  contactAddress: string;
  businessHours: WebsiteHourEntry[];
  testimonials: WebsiteTestimonialItem[];
  faqs: WebsiteFaqItem[];
  footerNote: string;
  seo: WebsiteSeoSettings;
  showEmergencyBanner?: boolean;
  emergencyBannerText?: string;
}

export interface ContractorWebsite {
  id: string;
  orgId: string;
  slug: string;
  templateId: WebsiteTemplateId;
  status: WebsiteStatus;
  draftContent: WebsiteContent;
  publishedVersion: number;
  publishedAtIso?: string;
  unpublishedAtIso?: string;
  customDomain: WebsiteCustomDomainConfig;
  permissions: WebsitePermissionsConfig;
  privacyNoticeText?: string;
  analyticsEnabled: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicWebsiteSnapshot {
  slug: string;
  templateId: WebsiteTemplateId;
  status: WebsiteStatus;
  content: WebsiteContent;
  publishedVersion: number;
  publishedAtIso?: string;
  privacyNoticeText?: string;
  analyticsEnabled: boolean;
}

export interface WebsiteLeadSubmission {
  id: string;
  orgId: string;
  siteId: string;
  slug: string;
  referenceCode: string;
  name: string;
  email: string;
  phone: string;
  serviceRequested: string;
  serviceAddress: string;
  preferredContactTime: string;
  problemDescription: string;
  source: 'Website';
  syncStatus: 'Pending Sync' | 'Synced' | 'Duplicate Skipped';
  syncedToLeadId?: string;
  submittedAtIso: string;
  createdAt?: unknown;
}

export type WebsiteAiContentType =
  | 'homepage_heading'
  | 'service_description'
  | 'about_us'
  | 'faqs'
  | 'seo_description'
  | 'service_area_page';

export type WebsiteAiDraftStatus = 'Pending Review' | 'Approved' | 'Rejected';

export interface WebsiteAiDraft {
  id: string;
  orgId: string;
  siteId: string;
  contentType: WebsiteAiContentType;
  targetField?: string;
  promptSummary: string;
  generatedTitle?: string;
  generatedText: string;
  generatedItems?: Array<{ heading: string; body: string }>;
  reviewNotice: string;
  status: WebsiteAiDraftStatus;
  model: string;
  createdBy: string;
  createdByName: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAtIso?: string;
  createdAtIso: string;
  createdAt?: unknown;
}

export type WebsiteAnalyticsEventType =
  | 'page_view'
  | 'service_view'
  | 'cta_click'
  | 'lead_submitted';

export interface WebsiteAnalyticsEvent {
  id: string;
  orgId: string;
  siteId: string;
  slug: string;
  eventType: WebsiteAnalyticsEventType;
  serviceId?: string;
  serviceName?: string;
  visitorHash?: string;
  referrerHost?: string;
  dayBucket: string; // YYYY-MM-DD
  createdAtIso: string;
  createdAt?: unknown;
}

export interface WebsiteAnalyticsSummary {
  rangeDays: number;
  retentionDays: number;
  measuredVisits: number;
  estimatedUniqueVisitors: number;
  leadSubmissions: number;
  conversionRatePercent: number | null;
  ctaClicks: number;
  topServices: Array<{ name: string; views: number }>;
  leadSources: Array<{ source: string; count: number }>;
  dailyTrends: Array<{ label: string; key: string; visits: number; leads: number }>;
  weeklyTrends: Array<{ label: string; key: string; visits: number; leads: number }>;
  monthlyTrends: Array<{ label: string; key: string; visits: number; leads: number }>;
  hasData: boolean;
  privacyNote: string;
}

export interface WebsiteAuditLog {
  id: string;
  orgId: string;
  siteId: string;
  actorId: string;
  actorName: string;
  actorRole: OrgRole;
  action:
    | 'website_created'
    | 'website_updated'
    | 'website_published'
    | 'website_unpublished'
    | 'domain_updated'
    | 'permissions_updated'
    | 'ai_draft_created'
    | 'ai_draft_approved'
    | 'ai_draft_rejected'
    | 'lead_synced';
  summary: string;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface WebsitePlanEntitlements {
  plan: Subscription['plan'];
  maxPublishedWebsites: number;
  allowedTemplates: WebsiteTemplateId[];
  monthlyAiDraftLimit: number;
  customDomainAllowed: boolean;
  analyticsRetentionDays: number;
}

// -----------------------------------------------------------------------------
// PHASE 8: MARKETING AUTOMATION & CUSTOMER RETENTION ENGINE
// -----------------------------------------------------------------------------

export type MarketingChannel = 'email' | 'sms' | 'whatsapp';

export type MarketingCampaignType =
  | 'announcement'
  | 'seasonal_reminder'
  | 'promotional_offer'
  | 'maintenance_reminder'
  | 'new_service'
  | 'appreciation'
  | 'lead_followup'
  | 're_engagement';

export type MarketingCampaignStatus =
  | 'Draft'
  | 'Scheduled'
  | 'Active'
  | 'Paused'
  | 'Completed'
  | 'Archived';

export type MarketingApprovalStatus = 'Draft' | 'Pending Review' | 'Approved' | 'Rejected';

export type MarketingDeliveryStatus =
  | 'Draft'
  | 'Not Sent'
  | 'Queued'
  | 'Attempted'
  | 'Accepted'
  | 'Delivered'
  | 'Bounced'
  | 'Opened'
  | 'Partial'
  | 'Failed'
  | 'Provider Not Configured'
  | 'Skipped (No Consent)'
  | 'Skipped (Suppressed)'
  | 'Skipped (Unsubscribed)';

export type MarketingConsentState = 'opted_in' | 'opted_out' | 'unknown';

export type MarketingSegmentRule =
  | 'all_customers'
  | 'new_leads'
  | 'existing_customers'
  | 'past_customers'
  | 'completed_jobs'
  | 'upcoming_appointments'
  | 'outstanding_invoices'
  | 'service_interest'
  | 'service_area';

export type MarketingWorkflowTrigger =
  | 'new_lead'
  | 'unanswered_estimate'
  | 'completed_job'
  | 'maintenance_due';

export type MarketingWorkflowAction =
  | 'create_reminder'
  | 'create_task'
  | 'generate_draft';

export interface MarketingCampaign {
  id: string;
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
  status: MarketingCampaignStatus;
  approvalStatus: MarketingApprovalStatus;
  deliveryStatus: MarketingDeliveryStatus;
  attributionTag?: string;
  aiGenerated?: boolean;
  approvedBy?: string;
  approvedByName?: string;
  approvedAtIso?: string;
  lastSentAtIso?: string;
  createdBy: string;
  updatedBy: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketingSegment {
  id: string;
  orgId: string;
  name: string;
  description: string;
  rule: MarketingSegmentRule;
  serviceKeyword?: string;
  areaKeyword?: string;
  inactiveDaysThreshold?: number;
  createdBy: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketingWorkflowConditions {
  minDaysSince: number;
  requireConsent: boolean;
  excludeSuppressed: boolean;
  serviceKeyword?: string;
  areaKeyword?: string;
}

export interface MarketingWorkflow {
  id: string;
  orgId: string;
  name: string;
  description: string;
  trigger: MarketingWorkflowTrigger;
  conditions: MarketingWorkflowConditions;
  delayDays: number;
  action: MarketingWorkflowAction;
  channel: MarketingChannel;
  requiresApproval: boolean;
  active: boolean;
  maxItemsPerRun: number;
  isTemplate?: boolean;
  lastRunAtIso?: string;
  lastRunSummary?: string;
  createdBy: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketingMessage {
  id: string;
  orgId: string;
  campaignId?: string;
  campaignName?: string;
  workflowId?: string;
  workflowName?: string;
  dedupKey: string;
  contactType: 'customer' | 'lead';
  contactId: string;
  recipientName: string;
  recipientEmail?: string;
  recipientPhone?: string;
  channel: MarketingChannel;
  messageKind: 'reminder' | 'task' | 'draft' | 'campaign_send';
  subject: string;
  body: string;
  approvalStatus: MarketingApprovalStatus;
  deliveryStatus: MarketingDeliveryStatus;
  provider: 'resend' | 'twilio' | 'whatsapp_business' | 'none';
  providerMessageId?: string;
  failureReason?: string;
  aiGenerated?: boolean;
  reviewNotice?: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAtIso?: string;
  attemptedAtIso?: string;
  deliveredAtIso?: string;
  openedAtIso?: string;
  repliedAtIso?: string;
  createdBy: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketingPreference {
  id: string;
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
  consentSource: string;
  jurisdictionNote?: string;
  unsubscribedAtIso?: string;
  updatedBy: string;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketingAuditLog {
  id: string;
  orgId: string;
  actorId: string;
  actorName: string;
  actorRole: OrgRole | 'public_unsubscribe';
  action:
    | 'campaign_created'
    | 'campaign_updated'
    | 'campaign_approved'
    | 'campaign_status_changed'
    | 'campaign_send_attempted'
    | 'segment_created'
    | 'segment_deleted'
    | 'workflow_created'
    | 'workflow_updated'
    | 'workflow_run'
    | 'message_approved'
    | 'message_rejected'
    | 'message_send_attempted'
    | 'ai_draft_created'
    | 'preference_updated'
    | 'contact_unsubscribed'
    | 'contact_suppressed';
  entityType: 'campaign' | 'segment' | 'workflow' | 'message' | 'preference';
  entityId: string;
  summary: string;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface MarketingChannelStatus {
  channel: MarketingChannel;
  label: string;
  provider: string;
  configured: boolean;
  note: string;
  requiresApprovedTemplate?: boolean;
}

export interface MarketingAnalyticsSummary {
  totalCampaigns: number;
  activeCampaigns: number;
  draftCampaigns: number;
  messagesAttempted: number;
  providerAccepted: number;
  providerConfirmedDelivered: number;
  bouncedCount: number;
  openedCount: number;
  repliedCount: number;
  failedCount: number;
  skippedComplianceCount: number;
  pendingApprovalDrafts: number;
  leadsAttributedToCampaigns: number;
  repeatCustomerEnquiries: number;
  totalContactsTracked: number;
  optedInEmailCount: number;
  suppressedOrUnsubscribedCount: number;
  unsubscribeRatePercent: number | null;
  campaignConversionRatePercent: number | null;
  campaignPerformance: Array<{
    campaignId: string;
    name: string;
    status: MarketingCampaignStatus;
    channel: MarketingChannel;
    attempted: number;
    accepted: number;
    delivered: number;
    bounced: number;
    failed: number;
    skipped: number;
    attributedLeads: number;
  }>;
  hasMeasuredSends: boolean;
  notes: string[];
}

export interface MarketingAudienceMember {
  contactType: 'customer' | 'lead';
  contactId: string;
  name: string;
  email: string;
  phone: string;
  areaLabel: string;
  serviceInterest: string;
  reason: string;
  emailConsent: MarketingConsentState;
  smsConsent: MarketingConsentState;
  whatsappConsent: MarketingConsentState;
  suppressed: boolean;
  eligibleForEmail: boolean;
  eligibleForSms: boolean;
  eligibleForWhatsapp: boolean;
}

export type MarketingAiContentType =
  | 'customer_followup'
  | 'seasonal_announcement'
  | 'maintenance_reminder'
  | 'campaign_description'
  | 'service_promotion'
  | 'customer_appreciation';

// -----------------------------------------------------------------------------
// PHASE 9: INVENTORY, SUPPLIER & PURCHASING MANAGEMENT
// -----------------------------------------------------------------------------

export type InventoryItemStatus = 'Active' | 'Low Stock' | 'Out of Stock' | 'Discontinued';

export type InventoryUnit =
  | 'each'
  | 'box'
  | 'ft'
  | 'm'
  | 'lb'
  | 'kg'
  | 'gal'
  | 'L'
  | 'roll'
  | 'kit'
  | 'hour';

export type StockMovementType =
  | 'receive'
  | 'issue'
  | 'reserve'
  | 'release'
  | 'adjust'
  | 'damaged'
  | 'return'
  | 'consume';

export type SupplierStatus = 'Active' | 'Inactive';

export type PurchaseOrderStatus =
  | 'Draft'
  | 'Pending Approval'
  | 'Approved'
  | 'Sent'
  | 'Partially Received'
  | 'Received'
  | 'Cancelled';

export type JobMaterialStatus =
  | 'Planned'
  | 'Reserved'
  | 'Issued'
  | 'Consumed'
  | 'Returned';

export type InventoryAiTaskType =
  | 'stock_summary'
  | 'low_stock_replenishment'
  | 'purchasing_patterns'
  | 'frequent_materials'
  | 'draft_purchase_order';

export interface InventoryCategory {
  id: string;
  orgId: string;
  name: string;
  description?: string;
  createdBy: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryItem {
  id: string;
  orgId: string;
  name: string;
  sku: string;
  barcode?: string;
  description?: string;
  category: string;
  unit: InventoryUnit | string;
  currentQty: number;
  reservedQty: number;
  availableQty: number;
  minThreshold: number;
  preferredSupplierId?: string;
  preferredSupplierName?: string;
  storageLocation?: string;
  unitCost: number;
  taxClass?: string;
  status: InventoryItemStatus;
  allowNegativeOverride?: boolean;
  createdBy: string;
  updatedBy: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SafeInventoryItemForTech {
  id: string;
  orgId: string;
  name: string;
  sku: string;
  category: string;
  unit: string;
  availableQty: number;
  storageLocation?: string;
  status: InventoryItemStatus;
}

export interface StockMovement {
  id: string;
  orgId: string;
  itemId: string;
  itemName: string;
  sku: string;
  movementType: StockMovementType;
  quantity: number;
  previousCurrentQty: number;
  newCurrentQty: number;
  previousReservedQty: number;
  newReservedQty: number;
  previousAvailableQty: number;
  newAvailableQty: number;
  reason: string;
  jobId?: string;
  jobNumber?: string;
  purchaseOrderId?: string;
  poNumber?: string;
  idempotencyKey: string;
  actorId: string;
  actorName: string;
  actorRole: OrgRole;
  occurredAtIso: string;
  createdAt?: unknown;
}

export interface Supplier {
  id: string;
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
  status: SupplierStatus;
  createdBy: string;
  updatedBy: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PurchaseOrderLineItem {
  id: string;
  itemId: string;
  itemName: string;
  sku: string;
  unit: string;
  orderedQty: number;
  receivedQty: number;
  unitCost: number;
  discountPercent: number;
  lineTotal: number;
}

export interface PurchaseOrderApprovalEntry {
  action: 'Submitted' | 'Approved' | 'Rejected' | 'Sent' | 'Cancelled' | 'Receipt Recorded' | 'AI Draft Created';
  actorId: string;
  actorName: string;
  actorRole: OrgRole;
  note?: string;
  atIso: string;
}

export interface PurchaseOrder {
  id: string;
  orgId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  items: PurchaseOrderLineItem[];
  subtotal: number;
  discountTotal: number;
  taxRate: number;
  taxLabel?: string;
  taxAmount: number;
  total: number;
  currency: SupportedCurrency | string;
  expectedDeliveryDate?: string;
  notes?: string;
  aiGenerated?: boolean;
  approvalHistory: PurchaseOrderApprovalEntry[];
  processedReceiptKeys: string[];
  createdBy: string;
  updatedBy: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JobMaterial {
  id: string;
  orgId: string;
  jobId: string;
  jobNumber: string;
  itemId: string;
  itemName: string;
  sku: string;
  unit: string;
  plannedQty: number;
  reservedQty: number;
  issuedQty: number;
  consumedQty: number;
  returnedQty: number;
  unitCostSnapshot?: number;
  status: JobMaterialStatus;
  assignedTechIds?: string[];
  notes?: string;
  updatedBy: string;
  updatedAtIso: string;
  createdBy: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryAuditLog {
  id: string;
  orgId: string;
  actorId: string;
  actorName: string;
  actorRole: OrgRole;
  action:
    | 'category_created'
    | 'item_created'
    | 'item_updated'
    | 'item_deleted'
    | 'stock_received'
    | 'stock_issued'
    | 'stock_reserved'
    | 'stock_released'
    | 'stock_adjusted'
    | 'stock_damaged'
    | 'stock_returned'
    | 'stock_consumed'
    | 'supplier_created'
    | 'supplier_updated'
    | 'po_created'
    | 'po_updated'
    | 'po_submitted'
    | 'po_approved'
    | 'po_rejected'
    | 'po_sent'
    | 'po_received'
    | 'po_cancelled'
    | 'job_material_added'
    | 'job_material_updated'
    | 'low_stock_alert'
    | 'ai_po_draft_created';
  entityType: 'category' | 'item' | 'movement' | 'supplier' | 'purchase_order' | 'job_material' | 'alert';
  entityId: string;
  summary: string;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface LowStockAlert {
  itemId: string;
  itemName: string;
  sku: string;
  category: string;
  unit: string;
  currentQty: number;
  reservedQty: number;
  availableQty: number;
  minThreshold: number;
  suggestedOrderQty: number;
  preferredSupplierId?: string;
  preferredSupplierName?: string;
  preferredSupplierEmail?: string;
  preferredSupplierPhone?: string;
  severity: 'out_of_stock' | 'low_stock';
}

export interface InventoryDashboardSummary {
  totalItems: number;
  activeItems: number;
  availableStockUnits: number;
  reservedStockUnits: number;
  lowStockCount: number;
  outOfStockCount: number;
  totalMovements: number;
  pendingPurchaseOrdersCount: number;
  estimatedStockValuation: number;
  damagedUnits: number;
  returnedUnits: number;
}

export interface InventoryReportsSummary {
  estimatedValuation: number;
  valuationNote: string;
  byCategory: Array<{ category: string; itemCount: number; availableUnits: number; valuation: number }>;
  supplierSpend: Array<{ supplierId: string; supplierName: string; poCount: number; totalSpend: number; receivedSpend: number }>;
  jobConsumption: Array<{ jobId: string; jobNumber: string; itemsCount: number; consumedUnits: number; estimatedCost: number }>;
  damagedReturned: {
    damagedUnits: number;
    returnedUnits: number;
    damagedMovements: number;
    returnedMovements: number;
  };
  lowStockItems: LowStockAlert[];
}

// -----------------------------------------------------------------------------
// PHASE 10: SUBSCRIPTION, BILLING, ENTITLEMENTS, METERING & SAAS ADMIN
// -----------------------------------------------------------------------------

export interface SubscriptionPlanConfig {
  id: string; // e.g. 'Starter', 'Growth', 'Enterprise'
  name: string;
  description: string;
  isDraftPricing: boolean;
  active: boolean;
  monthlyPrice: number;
  annualPrice: number;
  currency: SupportedCurrency | string;
  trialDurationDays: number;
  entitlements: SubscriptionEntitlements;
  sortOrder: number;
  updatedBy: string;
  updatedAtIso: string;
  updatedAt?: unknown;
}

export type EntitlementFeatureKey =
  | 'teamMembers'
  | 'customers'
  | 'activeJobs'
  | 'publishedWebsites'
  | 'aiRequests'
  | 'aiContentGenerations'
  | 'marketingCampaigns'
  | 'inventory'
  | 'analytics'
  | 'customerPortal'
  | 'customDomain';

export type UsageMetricKey =
  | 'aiRequests'
  | 'aiGeneratedContent'
  | 'publishedWebsites'
  | 'activeTeamMembers'
  | 'marketingOperations'
  | 'storageBytes';

export interface UsageCounter {
  id: string; // `${orgId}_${periodKey}`
  orgId: string;
  periodKey: string; // YYYY-MM
  aiRequests: number;
  aiGeneratedContent: number;
  publishedWebsites: number;
  activeTeamMembers: number;
  marketingOperations: number;
  storageBytes: number;
  updatedAtIso: string;
  updatedAt?: unknown;
}

export interface UsageEvent {
  id: string;
  orgId: string;
  periodKey: string;
  metric: UsageMetricKey;
  quantity: number;
  idempotencyKey: string; // 64-char SHA-256 hex
  source: string;
  actorId: string;
  occurredAtIso: string;
  createdAt?: unknown;
}

export type SubscriptionInvoiceStatus =
  | 'Draft'
  | 'Open'
  | 'Paid'
  | 'Failed'
  | 'Void'
  | 'Refunded';

export interface SubscriptionInvoice {
  id: string;
  orgId: string;
  invoiceReference: string;
  plan: SubscriptionPlanId;
  billingCycle: 'Monthly' | 'Annual';
  amount: number;
  currency: string;
  periodStartIso: string;
  periodEndIso: string;
  status: SubscriptionInvoiceStatus;
  provider: BillingProviderId;
  providerReference?: string;
  verifiedByWebhook: boolean;
  sandboxMode: boolean;
  paidAtIso?: string;
  refundedAtIso?: string;
  failureReason?: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BillingWebhookEvent {
  id: string; // SHA-256 hash of `${provider}:${eventId}`
  provider: BillingProviderId;
  eventId: string;
  eventType: string;
  orgId?: string;
  signatureVerified: boolean;
  processedStatus: 'processed' | 'ignored' | 'failed';
  summary: string;
  receivedAtIso: string;
  createdAt?: unknown;
}

export type SubscriptionAuditAction =
  | 'plan_created'
  | 'plan_updated'
  | 'subscription_created'
  | 'subscription_transitioned'
  | 'plan_changed'
  | 'entitlements_overridden'
  | 'checkout_session_created'
  | 'webhook_processed'
  | 'payment_verified'
  | 'payment_failed'
  | 'payment_refunded'
  | 'subscription_cancelled'
  | 'subscription_suspended'
  | 'subscription_reactivated'
  | 'trial_expired';

export interface SubscriptionAuditLog {
  id: string;
  orgId: string; // 'platform' for global plan changes
  actorId: string;
  actorName: string;
  actorRole: string;
  action: SubscriptionAuditAction;
  summary: string;
  previousState?: string;
  nextState?: string;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface BillingCheckoutSession {
  id: string;
  orgId: string;
  plan: SubscriptionPlanId;
  billingCycle: 'Monthly' | 'Annual';
  amount: number;
  currency: string;
  provider: BillingProviderId;
  sandboxMode: boolean;
  status: 'open' | 'completed' | 'expired' | 'cancelled';
  createdBy: string;
  expiresAtIso: string;
  createdAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformAdminRecord {
  uid: string;
  email: string;
  displayName: string;
  active: boolean;
  createdAtIso: string;
}

export interface OrgBillingOverviewResponse {
  orgId: string;
  subscription: Subscription;
  planConfig: SubscriptionPlanConfig;
  effectiveEntitlements: SubscriptionEntitlements;
  availablePlans: SubscriptionPlanConfig[];
  usage: UsageCounter;
  liveCounts: {
    activeTeamMembers: number;
    customersCount: number;
    activeJobsCount: number;
    publishedWebsitesCount: number;
    marketingCampaignsCount: number;
  };
  usageHistory: UsageCounter[];
  invoices: SubscriptionInvoice[];
  auditLogs: SubscriptionAuditLog[];
  providerStatus: {
    mode: 'sandbox';
    activeProvider: BillingProviderId;
    webhookSecretConfigured: boolean;
    stripeKeyConfigured: boolean;
    note: string;
  };
  warnings: string[];
}

export interface SaasAdminOverviewResponse {
  stats: {
    totalOrganizations: number;
    activeSubscriptions: number;
    trialSubscriptions: number;
    pastDueSubscriptions: number;
    suspendedSubscriptions: number;
    cancelledSubscriptions: number;
    expiredSubscriptions: number;
    orgsApproachingLimits: number;
    verifiedMrr: number | null;
    verifiedMrrCurrency: string;
    verifiedMrrNote: string;
    planDistribution: Array<{ plan: string; count: number }>;
  };
  plans: SubscriptionPlanConfig[];
  organizations: Array<{
    orgId: string;
    name: string;
    trade?: string;
    country: string;
    currency: string;
    plan: SubscriptionPlanId;
    status: SubscriptionStatus;
    billingCycle: 'Monthly' | 'Annual';
    sandboxMode: boolean;
    trialEndsAtIso?: string;
    currentPeriodEndIso?: string;
    cancelAtPeriodEnd?: boolean;
    approachingLimit: boolean;
    usagePercentMax: number;
    aiRequestsThisMonth: number;
    publishedWebsites: number;
    activeTeamMembers: number;
    entitlementOverrides?: Partial<SubscriptionEntitlements>;
  }>;
  recentAuditLogs: SubscriptionAuditLog[];
  recentWebhooks: BillingWebhookEvent[];
  privacyNotice: string;
}

// -----------------------------------------------------------------------------
// PHASE 11: ADVANCED ANALYTICS, BUSINESS INTELLIGENCE & FORECASTING
// -----------------------------------------------------------------------------

export type AnalyticsPeriod = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual' | 'custom';

export interface AnalyticsDateRange {
  period: AnalyticsPeriod;
  timeZone: string;
  startDate: string; // YYYY-MM-DD in org timeZone
  endDate: string; // YYYY-MM-DD in org timeZone
  label: string;
  dayCount: number;
}

export interface AnalyticsFilters {
  source?: string;
  category?: string;
  status?: string;
}

export interface ExecutiveKpis {
  totalCustomers: number;
  newLeads: number;
  leadConversionRate: number | null; // % or null if 0 leads in range
  jobsCompleted: number;
  jobsOverdue: number;
  estimateApprovalRate: number | null;
  invoicedRevenue: number | null; // null when redacted (Technician)
  outstandingReceivables: number | null;
  recordedPayments: number | null;
  marketingCampaignsActive: number | null;
  marketingWebsiteLeads: number | null;
  estimatedInventoryValuation: number | null;
  customerRetentionRate: number | null; // repeat customers / active customers with jobs
}

export interface RevenueTrendPoint {
  bucket: string;
  label: string;
  invoicedAmount: number;
  recordedPayments: number;
  invoiceCount: number;
  paymentCount: number;
}

export interface FinancialAnalytics {
  invoicedAmount: number; // issued non-draft, non-void
  recordedPayments: number; // actual payment ledger entries in period
  outstandingBalance: number; // current unpaid balance on non-void invoices
  overdueInvoicesCount: number;
  overdueBalance: number;
  draftInvoicesExcludedCount: number;
  voidedInvoicesExcludedCount: number;
  legacyPaymentsWithoutLedgerNote: string | null;
  netProfit: null; // Always null without verified expense/COGS data
  netProfitNote: string;
  trends: RevenueTrendPoint[];
  byServiceCategory: Array<{ category: string; invoicedAmount: number; invoiceCount: number }>;
  byCustomer: Array<{ customerId: string; customerName: string; invoicedAmount: number; recordedPayments: number; outstandingBalance: number; invoiceCount: number }>;
  byPeriod: RevenueTrendPoint[];
  overdueInvoices: Array<{
    invoiceId: string;
    invoiceNumber: string;
    customerName: string;
    dueDate: string;
    total: number;
    amountPaid: number;
    balanceDue: number;
    daysOverdue: number;
  }>;
}

export interface SalesCrmAnalytics {
  totalLeadsInPeriod: number;
  convertedLeads: number;
  lostLeads: number;
  leadConversionRate: number | null;
  averageResponseHours: number | null;
  responseTimeSampleSize: number;
  responseTimeNote: string;
  estimateApprovalRate: number | null;
  averageEstimateValue: number | null;
  estimatesIssuedCount: number;
  estimatesApprovedCount: number;
  leadSources: Array<{ source: string; leads: number; converted: number; lost: number; conversionRate: number | null }>;
  acquisitionSources: Array<{ source: string; customers: number }>;
  leadsByStatus: Array<{ status: string; count: number }>;
  customerRetention: {
    activeCustomersWithJobs: number;
    repeatCustomersCount: number;
    retentionRate: number | null;
    note: string;
  };
  availableSources: string[];
  availableCategories: string[];
  availableStatuses: string[];
}

export interface JobTechAnalytics {
  totalJobsInPeriod: number;
  jobsCompleted: number;
  jobsInProgress: number;
  jobsOverdue: number;
  jobsCancelled: number;
  cancellationRate: number | null;
  averageCompletionHours: number | null;
  completionSampleSize: number;
  scheduleAdherenceRate: number | null;
  adherenceSampleSize: number;
  scheduleAdherenceNote: string;
  technicianWorkload: Array<{
    techKey: string;
    techName: string;
    assignedJobs: number;
    completedJobs: number;
    inProgressJobs: number;
    overdueJobs: number;
    cancelledJobs: number;
    note: string;
  }>;
  workloadContextNote: string;
  materialConsumptionByJob: Array<{
    jobId: string;
    jobNumber: string;
    jobTitle: string;
    serviceCategory: string;
    consumedUnits: number;
    itemCount: number;
  }>;
  byStatus: Array<{ status: string; count: number }>;
}

export interface InventoryIntelligence {
  totalItems: number;
  lowStockCount: number;
  outOfStockCount: number;
  estimatedStockValuation: number; // currentQty * unitCost (NOT profit)
  actualReceivedPoSpend: number; // verified received PO value
  valuationNote: string;
  frequentlyUsedMaterials: Array<{
    itemId: string;
    itemName: string;
    sku: string;
    category: string;
    consumedQty: number;
    issuedQty: number;
    unit: string;
  }>;
  stockMovementsSummary: Array<{ type: string; count: number; totalUnits: number }>;
  replenishmentFrequency: {
    purchaseOrdersInPeriod: number;
    receivedOrdersInPeriod: number;
    totalUnitsReceived: number;
    averageUnitsPerPo: number | null;
  };
  lowStockItems: Array<{
    itemId: string;
    itemName: string;
    sku: string;
    availableQty: number;
    minThreshold: number;
    status: string;
  }>;
  supplierPurchasing: Array<{
    supplierId: string;
    supplierName: string;
    poCount: number;
    orderedTotal: number;
    receivedTotal: number;
  }>;
  consumptionByServiceCategory: Array<{
    category: string;
    consumedUnits: number;
    itemCount: number;
  }>;
}

export interface MarketingBiAnalytics {
  totalCampaigns: number;
  activeCampaigns: number;
  websiteGeneratedLeads: number;
  leadConversionBySource: Array<{ source: string; leads: number; converted: number; conversionRate: number | null }>;
  reEngagementContactsCount: number;
  unsubscribeRate: number | null;
  unsubscribedCount: number;
  totalPreferencesTracked: number;
  deliveryBreakdown: {
    attempted: number;
    accepted: number;
    delivered: number;
    bounced: number;
    failed: number;
    skippedNoConsent: number;
    skippedSuppressed: number;
    skippedUnsubscribed: number;
  };
  deliveryTruthNote: string;
  campaigns: Array<{
    id: string;
    name: string;
    channel: string;
    status: string;
    deliveryStatus: string;
    createdAtIso: string;
  }>;
}

export interface ForecastSeriesResult {
  available: boolean;
  isEstimate: true;
  label: string;
  unit: string;
  historicalPeriodLabel: string;
  dataPointsUsed: number;
  projectedValue: number | null;
  lowScenario?: number | null;
  highScenario?: number | null;
  assumptions: string[];
  disclaimer: string;
  items?: Array<{ label: string; value: number; note: string }>;
}

export interface AnalyticsForecasts {
  leadVolume: ForecastSeriesResult;
  workload: ForecastSeriesResult;
  inventoryReplenishment: ForecastSeriesResult;
  cashFlowScenarios: ForecastSeriesResult;
}

export interface AnalyticsOverviewResponse {
  orgId: string;
  currency: string;
  role: OrgRole;
  isRedactedForTechnician: boolean;
  dateRange: AnalyticsDateRange;
  filters: AnalyticsFilters;
  kpis: ExecutiveKpis;
  financial: FinancialAnalytics | null;
  salesCrm: SalesCrmAnalytics | null;
  jobsAndTeam: JobTechAnalytics;
  inventory: InventoryIntelligence | null;
  marketing: MarketingBiAnalytics | null;
  forecasts: AnalyticsForecasts | null;
  dataSources: string[];
  completenessNotes: string[];
  cached: boolean;
  generatedAtIso: string;
}

export interface AnalyticsReportConfig {
  id: string;
  orgId: string;
  name: string;
  description?: string;
  period: AnalyticsPeriod;
  customStartDate?: string;
  customEndDate?: string;
  section: 'overview' | 'financial' | 'sales' | 'jobs' | 'inventory' | 'marketing' | 'forecasts';
  filters: AnalyticsFilters;
  createdBy: string;
  createdByName: string;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface AnalyticsReportReminder {
  id: string;
  orgId: string;
  title: string;
  configId?: string;
  frequency: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual';
  nextRunDate: string; // YYYY-MM-DD
  recipientNote: string;
  status: 'Active' | 'Paused';
  deliveryNote: string;
  createdBy: string;
  createdByName: string;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface AnalyticsAuditLog {
  id: string;
  orgId: string;
  actorId: string;
  actorName: string;
  actorRole: OrgRole;
  action: 'export_csv' | 'export_pdf' | 'config_saved' | 'config_deleted' | 'reminder_created' | 'ai_query';
  summary: string;
  periodLabel?: string;
  recordCount?: number;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface AnalyticsAiQueryResponse {
  answer: string;
  reportingPeriod: string;
  dataCategories: string[];
  facts: string[];
  recommendations: string[];
  missingDataNotes: string[];
  model: string;
  generatedAtIso: string;
}

// -----------------------------------------------------------------------------
// PHASE 12: MOBILE TECHNICIAN EXPERIENCE & FIELD SERVICE OPERATIONS
// -----------------------------------------------------------------------------

export type ChecklistSectionKey =
  | 'before_work'
  | 'safety_inspection'
  | 'work_completed'
  | 'materials_used'
  | 'customer_handover';

export interface JobChecklistItem {
  id: string;
  section: ChecklistSectionKey;
  label: string;
  required: boolean;
  completed: boolean;
  completedBy?: string;
  completedByName?: string;
  completedAtIso?: string;
  note?: string;
}

export interface JobChecklist {
  id: string;
  orgId: string;
  jobId: string;
  jobNumber: string;
  title: string;
  version: number;
  items: JobChecklistItem[];
  updatedBy: string;
  updatedByName: string;
  createdAtIso: string;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type JobProgressUpdateKind = 'progress' | 'completion_summary' | 'note' | 'status_change';

export interface JobProgressUpdate {
  id: string;
  orgId: string;
  jobId: string;
  jobNumber: string;
  kind: JobProgressUpdateKind;
  body: string;
  statusSnapshot?: JobStatus;
  authorId: string;
  authorName: string;
  authorRole: OrgRole;
  clientRequestId?: string;
  syncedFromOffline?: boolean;
  createdAtIso: string;
  createdAt?: unknown;
}

export type JobAttachmentKind = 'progress_photo' | 'completion_photo' | 'document';

export interface JobAttachment {
  id: string;
  orgId: string;
  jobId: string;
  jobNumber: string;
  kind: JobAttachmentKind;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  retentionUntilIso: string;
  uploadedBy: string;
  uploadedByName: string;
  caption?: string;
  uploadedAtIso: string;
  createdAt?: unknown;
}

export type MaterialRequestStatus = 'Pending' | 'Approved' | 'Fulfilled' | 'Rejected';
export type MaterialRequestUrgency = 'Normal' | 'Urgent';

export interface MaterialRequest {
  id: string;
  orgId: string;
  jobId: string;
  jobNumber: string;
  itemId?: string;
  itemName: string;
  sku?: string;
  requestedQty: number;
  unit: string;
  urgency: MaterialRequestUrgency;
  notes?: string;
  status: MaterialRequestStatus;
  requestedBy: string;
  requestedByName: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAtIso?: string;
  reviewNote?: string;
  createdAtIso: string;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type JobAcknowledgementStatus = 'Pending' | 'Acknowledged' | 'Declined';

export interface JobAcknowledgementSummary {
  id: string;
  orgId: string;
  jobId: string;
  jobNumber: string;
  customerId: string;
  customerName: string;
  serviceSummary: string;
  status: JobAcknowledgementStatus;
  hasVerificationPin: boolean;
  expiresAtIso: string;
  verifiedName?: string;
  customerComment?: string;
  acknowledgedAtIso?: string;
  notPaymentDisclaimer: string;
  createdBy: string;
  createdAtIso: string;
}

export type TechnicianNotificationType =
  | 'job_assigned'
  | 'schedule_changed'
  | 'job_cancelled'
  | 'customer_message'
  | 'material_request'
  | 'job_update';

export interface TechnicianNotification {
  id: string;
  orgId: string;
  recipientUid: string;
  type: TechnicianNotificationType;
  title: string;
  body: string; // Privacy-safe summary (no PII / addresses / financial data)
  jobId?: string;
  jobNumber?: string;
  read: boolean;
  createdAtIso: string;
  createdAt?: unknown;
}

export interface TechnicianNotificationPrefs {
  id: string; // `${orgId}_${userId}`
  orgId: string;
  userId: string;
  jobAssigned: boolean;
  scheduleChanged: boolean;
  jobCancelled: boolean;
  customerMessage: boolean;
  materialRequest: boolean;
  jobUpdate: boolean;
  hideSensitivePreview: boolean;
  updatedAtIso: string;
}

export interface TechnicianPermittedCustomer {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
}

export interface TechnicianJobSummary extends Job {
  permittedCustomer?: TechnicianPermittedCustomer | null;
  checklistDoneCount: number;
  checklistTotalCount: number;
  attachmentsCount: number;
  pendingMaterialRequestsCount: number;
  acknowledgementStatus?: JobAcknowledgementStatus | null;
}

export interface TechnicianDashboardResponse {
  orgId: string;
  orgName: string;
  timeZone: string;
  role: OrgRole;
  userId: string;
  displayName: string;
  todayDate: string;
  summary: {
    todayJobsCount: number;
    upcomingAppointmentsCount: number;
    inProgressCount: number;
    completedCount: number;
    pendingUpdatesCount: number;
    assignedMaterialsCount: number;
    unreadNotificationsCount: number;
  };
  jobs: TechnicianJobSummary[];
  appointments: Appointment[];
  materials: Array<Omit<JobMaterial, 'unitCostSnapshot'> & { unitCostSnapshot?: number }>;
  catalogItems: Array<{
    id: string;
    name: string;
    sku: string;
    unit: string;
    availableQty: number;
    status: string;
  }>;
  materialRequests: MaterialRequest[];
  notifications: TechnicianNotification[];
  notificationPrefs: TechnicianNotificationPrefs;
  syncedAtIso: string;
}

export interface TechnicianJobDetailResponse {
  job: TechnicianJobSummary;
  checklists: JobChecklist[];
  updates: JobProgressUpdate[];
  attachments: JobAttachment[];
  materials: Array<Omit<JobMaterial, 'unitCostSnapshot'> & { unitCostSnapshot?: number }>;
  catalogItems: Array<{
    id: string;
    name: string;
    sku: string;
    unit: string;
    availableQty: number;
    status: string;
  }>;
  materialRequests: MaterialRequest[];
  acknowledgement: JobAcknowledgementSummary | null;
  syncedAtIso: string;
}

export type OfflineQueueOpType = 'progress_update' | 'checklist_toggle' | 'job_status';

export interface OfflineSyncOperation {
  clientRequestId: string;
  type: OfflineQueueOpType;
  jobId: string;
  jobNumber: string;
  createdAtIso: string;
  payload: Record<string, unknown>;
  status: 'queued' | 'syncing' | 'conflict' | 'rejected';
  lastError?: string;
}

export interface OfflineSyncItemResult {
  clientRequestId: string;
  status: 'synced' | 'duplicate' | 'conflict' | 'rejected';
  message: string;
  serverData?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// PHASE 13 — Production Readiness & Runtime Monitoring
// ---------------------------------------------------------------------------

export interface ProductionReadinessOverview {
  generatedAtIso: string;
  firebase: {
    projectId: string;
    firestoreDatabaseId: string;
    localRuleCollections: number;
    blueprintEntities: number;
    openRuleDetected: boolean;
    remoteRulesDeployStatus: string;
    emulatorStatus: string;
  };
  attachmentStorage: {
    activeBackend: 'firestore_private' | 'gcs_private';
    configuredBucket: string | null;
    maxUploadBytes: number;
    signedUrlTtlSeconds: number;
    publicAccessAllowed: false;
    migrationReady: boolean;
    firestoreAttachmentCount: number;
    firestoreAttachmentTotalBytes: number;
  };
  integrations: Array<{
    id: string;
    name: string;
    status: 'not_configured' | 'sandbox' | 'configured_unverified' | 'live_verified';
    mode: string;
    envVarsPresent: string[];
    envVarsMissing: string[];
    notes: string;
  }>;
  telemetry: {
    startedAtIso: string;
    totalRequests: number;
    total4xx: number;
    total5xx: number;
    latencyP50Ms: number;
    latencyP95Ms: number;
    authFailures: number;
    webhookFailures: number;
    webhookDuplicates: number;
    databaseErrors: number;
    backgroundTaskFailures: number;
    usageLimitAlerts: number;
    recentEvents: Array<{
      timestampIso: string;
      category: string;
      route: string;
      statusCode?: number;
      message: string;
    }>;
  };
  webhookSummary: {
    recentPersistedEventsCount: number;
    failuresThisSession: number;
    duplicatesThisSession: number;
  };
  pendingDeploymentTasks: Array<{
    id: string;
    title: string;
    status: string;
    severity: 'blocker' | 'recommended';
    detail: string;
  }>;
  outstandingSecurityItems: Array<{
    severity: string;
    title: string;
    detail: string;
  }>;
  pilotReadiness: string;
}

// ---------------------------------------------------------------------------
// PHASE 14 — Controlled Pilot, Guided Onboarding & Operational Validation
// ---------------------------------------------------------------------------

export type PilotOnboardingStatus = 'Not Started' | 'In Progress' | 'Completed' | 'On Hold';
export type PilotEvaluationStatus = 'Pending' | 'Active Pilot' | 'Under Review' | 'Graduated' | 'Exited';

export interface PilotEnrollment {
  id: string;
  orgId: string;
  orgName: string;
  trade: string;
  contactName: string;
  contactEmail: string;
  pilotStartDate: string;
  reviewDate: string;
  onboardingStatus: PilotOnboardingStatus;
  evaluationStatus: PilotEvaluationStatus;
  onboardingCompletionPct: number;
  notes?: string;
  createdBy: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export type OnboardingStepKey =
  | 'business_profile'
  | 'service_categories'
  | 'service_locations'
  | 'working_hours'
  | 'team_members'
  | 'technician_setup'
  | 'customer_import'
  | 'service_catalog'
  | 'tax_configuration'
  | 'notification_preferences'
  | 'website_checklist';

export interface OnboardingStepState {
  key: OnboardingStepKey;
  title: string;
  description: string;
  completed: boolean;
  completedAtIso?: string;
  completedBy?: string;
  requiresConsent?: boolean;
  consentGranted?: boolean;
  notes?: string;
}

export interface OnboardingProgress {
  id: string; // orgId
  orgId: string;
  steps: OnboardingStepState[];
  completionPct: number;
  customerImportConsentGranted: boolean;
  customerImportConsentAtIso?: string;
  updatedBy: string;
  updatedAtIso: string;
}

export type PilotFeedbackCategory =
  | 'general_feedback'
  | 'feature_request'
  | 'usability_issue'
  | 'bug_report'
  | 'integration_issue';

export type PilotFeedbackPriority = 'Low' | 'Medium' | 'High' | 'Critical';
export type PilotFeedbackStatus = 'Open' | 'Acknowledged' | 'In Progress' | 'Resolved' | 'Closed';

export interface PilotFeedback {
  id: string;
  orgId: string;
  orgName: string;
  category: PilotFeedbackCategory;
  priority: PilotFeedbackPriority;
  status: PilotFeedbackStatus;
  title: string;
  description: string;
  submittedBy: string;
  submittedByName: string;
  submittedByRole: OrgRole;
  adminResponse?: string;
  respondedBy?: string;
  respondedAtIso?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PricingExperimentTier {
  id: string;
  name: string;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  maxUsers: number;
  maxJobsPerMonth: number;
  maxStorageMb: number;
  includesAiAssistant: boolean;
  includesWebsiteBuilder: boolean;
  includesInventory: boolean;
  includesMobileFieldApp: boolean;
  notes?: string;
}

export interface PricingExperiment {
  id: string;
  orgId: string;
  name: string;
  hypothesis: string;
  experimentalOnly: true; // Live billing never activated from experiments
  status: 'Draft' | 'Reviewing' | 'Archived';
  tiers: PricingExperimentTier[];
  createdBy: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface PilotAuditLog {
  id: string;
  orgId: string;
  actorId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAtIso: string;
}

export interface PilotAnalyticsSummary {
  orgId: string;
  isDemoExcluded: true;
  measuredAtIso: string;
  measuredMetrics: {
    activeOrganizations: number;
    activeUsers: number;
    leadsCreated: number;
    estimatesGenerated: number;
    jobsCompleted: number;
    technicianAdoptionCount: number;
    customerPortalAccountsCount: number;
    inventoryItemsCount: number;
    repeatCustomersCount: number;
    invoicedTotal: number;
    recordedPaymentsTotal: number;
    outstandingBalance: number;
  };
  opinionMetrics: {
    totalFeedbackItems: number;
    openIssuesCount: number;
    resolvedIssuesCount: number;
    averageResolutionHours: number | null;
    byCategory: Record<PilotFeedbackCategory, number>;
  };
}

export interface PilotOverviewResponse {
  orgId: string;
  orgName: string;
  role: OrgRole;
  isPlatformAdmin: boolean;
  pilotStatusBanner: string;
  enrollment: PilotEnrollment | null;
  allEnrollments: PilotEnrollment[]; // Populated only for platform admins
  onboarding: OnboardingProgress;
  feedback: PilotFeedback[];
  pricingExperiments: PricingExperiment[];
  auditLogs: PilotAuditLog[];
  analytics: PilotAnalyticsSummary;
  integrationHealth: Array<{
    id: string;
    name: string;
    status: 'not_configured' | 'sandbox' | 'configured_unverified' | 'live_verified';
    notes: string;
  }>;
  failedBackgroundTasksCount: number;
  generatedAtIso: string;
}


