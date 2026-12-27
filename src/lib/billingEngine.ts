import type {
  BillingProviderId,
  EntitlementFeatureKey,
  Organization,
  Subscription,
  SubscriptionEntitlements,
  SubscriptionInvoice,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
  SubscriptionStatus,
  UsageCounter,
} from '../types/domain';

/**
 * Configurable draft subscription plans (NOT validated commercial pricing).
 * Platform administrators can modify prices, trials, and entitlements at runtime.
 */
export const DEFAULT_SUBSCRIPTION_PLANS: Record<SubscriptionPlanId, SubscriptionPlanConfig> = {
  Starter: {
    id: 'Starter',
    name: 'Starter',
    description: 'Draft starter tier for solo contractors and small service crews.',
    isDraftPricing: true,
    active: true,
    monthlyPrice: 49,
    annualPrice: 470,
    currency: 'USD',
    trialDurationDays: 14,
    sortOrder: 1,
    entitlements: {
      maxTeamMembers: 5,
      maxCustomers: 250,
      maxActiveJobs: 50,
      maxPublishedWebsites: 1,
      monthlyAiRequests: 100,
      monthlyAiContentGenerations: 25,
      monthlyMarketingCampaigns: 5,
      monthlyStorageMb: 500,
      inventoryEnabled: true,
      analyticsEnabled: true,
      customerPortalEnabled: true,
      customDomainEnabled: false,
      gracePeriodDays: 7,
    },
    updatedBy: 'system_defaults',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  Growth: {
    id: 'Growth',
    name: 'Growth',
    description: 'Draft growth tier for expanding multi-truck service teams.',
    isDraftPricing: true,
    active: true,
    monthlyPrice: 129,
    annualPrice: 1238,
    currency: 'USD',
    trialDurationDays: 14,
    sortOrder: 2,
    entitlements: {
      maxTeamMembers: 20,
      maxCustomers: 2500,
      maxActiveJobs: 400,
      maxPublishedWebsites: 3,
      monthlyAiRequests: 750,
      monthlyAiContentGenerations: 200,
      monthlyMarketingCampaigns: 30,
      monthlyStorageMb: 5120,
      inventoryEnabled: true,
      analyticsEnabled: true,
      customerPortalEnabled: true,
      customDomainEnabled: true,
      gracePeriodDays: 10,
    },
    updatedBy: 'system_defaults',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
  Enterprise: {
    id: 'Enterprise',
    name: 'Enterprise',
    description: 'Draft enterprise tier for multi-location commercial operations.',
    isDraftPricing: true,
    active: true,
    monthlyPrice: 299,
    annualPrice: 2870,
    currency: 'USD',
    trialDurationDays: 30,
    sortOrder: 3,
    entitlements: {
      maxTeamMembers: 250,
      maxCustomers: 50000,
      maxActiveJobs: 10000,
      maxPublishedWebsites: 15,
      monthlyAiRequests: 5000,
      monthlyAiContentGenerations: 1500,
      monthlyMarketingCampaigns: 250,
      monthlyStorageMb: 51200,
      inventoryEnabled: true,
      analyticsEnabled: true,
      customerPortalEnabled: true,
      customDomainEnabled: true,
      gracePeriodDays: 14,
    },
    updatedBy: 'system_defaults',
    updatedAtIso: '2026-01-01T00:00:00.000Z',
  },
};

export const VALID_SUBSCRIPTION_TRANSITIONS: Record<SubscriptionStatus, SubscriptionStatus[]> = {
  Trial: ['Active', 'Past Due', 'Cancelled', 'Expired', 'Suspended'],
  Active: ['Past Due', 'Cancelled', 'Suspended', 'Expired'],
  'Past Due': ['Active', 'Suspended', 'Cancelled', 'Expired'],
  Suspended: ['Active', 'Cancelled', 'Expired'],
  Cancelled: ['Active', 'Trial', 'Expired'],
  Expired: ['Active', 'Trial'],
};

export function sanitizeBillingText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

export function roundBillingMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function getCurrentPeriodKey(now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getPlanConfig(
  planId: string | undefined | null,
  planConfigs?: SubscriptionPlanConfig[]
): SubscriptionPlanConfig {
  const normalized: SubscriptionPlanId =
    planId === 'Growth' || planId === 'Enterprise' ? planId : 'Starter';
  const custom = planConfigs?.find((p) => p.id === normalized);
  if (custom) {
    return {
      ...DEFAULT_SUBSCRIPTION_PLANS[normalized],
      ...custom,
      entitlements: {
        ...DEFAULT_SUBSCRIPTION_PLANS[normalized].entitlements,
        ...(custom.entitlements || {}),
      },
    };
  }
  return DEFAULT_SUBSCRIPTION_PLANS[normalized];
}

export function resolveEffectiveEntitlements(
  subscription: Partial<Subscription> | null | undefined,
  planConfigs?: SubscriptionPlanConfig[]
): SubscriptionEntitlements {
  const plan = getPlanConfig(subscription?.plan, planConfigs);
  const overrides = subscription?.entitlementOverrides || {};
  return {
    maxTeamMembers: Math.max(1, Number(overrides.maxTeamMembers ?? plan.entitlements.maxTeamMembers)),
    maxCustomers: Math.max(1, Number(overrides.maxCustomers ?? plan.entitlements.maxCustomers)),
    maxActiveJobs: Math.max(1, Number(overrides.maxActiveJobs ?? plan.entitlements.maxActiveJobs)),
    maxPublishedWebsites: Math.max(0, Number(overrides.maxPublishedWebsites ?? plan.entitlements.maxPublishedWebsites)),
    monthlyAiRequests: Math.max(0, Number(overrides.monthlyAiRequests ?? plan.entitlements.monthlyAiRequests)),
    monthlyAiContentGenerations: Math.max(
      0,
      Number(overrides.monthlyAiContentGenerations ?? plan.entitlements.monthlyAiContentGenerations)
    ),
    monthlyMarketingCampaigns: Math.max(
      0,
      Number(overrides.monthlyMarketingCampaigns ?? plan.entitlements.monthlyMarketingCampaigns)
    ),
    monthlyStorageMb: Math.max(10, Number(overrides.monthlyStorageMb ?? plan.entitlements.monthlyStorageMb)),
    inventoryEnabled: overrides.inventoryEnabled ?? plan.entitlements.inventoryEnabled,
    analyticsEnabled: overrides.analyticsEnabled ?? plan.entitlements.analyticsEnabled,
    customerPortalEnabled: overrides.customerPortalEnabled ?? plan.entitlements.customerPortalEnabled,
    customDomainEnabled: overrides.customDomainEnabled ?? plan.entitlements.customDomainEnabled,
    gracePeriodDays: Math.max(0, Number(overrides.gracePeriodDays ?? plan.entitlements.gracePeriodDays)),
  };
}

export function canTransitionSubscriptionStatus(
  from: SubscriptionStatus,
  to: SubscriptionStatus
): boolean {
  if (from === to) return true;
  return VALID_SUBSCRIPTION_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isTrialExpired(subscription: Partial<Subscription> | null | undefined, nowMs = Date.now()): boolean {
  if (!subscription || subscription.status !== 'Trial' || !subscription.trialEndsAtIso) return false;
  const parsed = Date.parse(subscription.trialEndsAtIso);
  return Number.isFinite(parsed) && parsed <= nowMs;
}

export function isWithinGracePeriod(
  subscription: Partial<Subscription> | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!subscription || subscription.status !== 'Past Due' || !subscription.gracePeriodEndsAtIso) return false;
  const parsed = Date.parse(subscription.gracePeriodEndsAtIso);
  return Number.isFinite(parsed) && parsed > nowMs;
}

export function getSuggestedUpgradePlan(current: SubscriptionPlanId): SubscriptionPlanId | null {
  if (current === 'Starter') return 'Growth';
  if (current === 'Growth') return 'Enterprise';
  return null;
}

export interface EntitlementCheckResult {
  allowed: boolean;
  feature: EntitlementFeatureKey;
  currentUsage: number;
  limit: number | null;
  reason?: string;
  upgradePlan?: SubscriptionPlanId | null;
  preserveDataNotice: string;
}

/**
 * Central entitlement evaluator used by server routes before executing restricted operations.
 * Read/export access to existing customer records is NEVER blocked by subscription status.
 */
export function evaluateEntitlement(params: {
  subscription: Partial<Subscription> | null | undefined;
  planConfigs?: SubscriptionPlanConfig[];
  feature: EntitlementFeatureKey;
  currentUsage?: number;
  incrementBy?: number;
  nowMs?: number;
}): EntitlementCheckResult {
  const {
    subscription,
    planConfigs,
    feature,
    currentUsage = 0,
    incrementBy = 1,
    nowMs = Date.now(),
  } = params;

  const planId: SubscriptionPlanId =
    subscription?.plan === 'Growth' || subscription?.plan === 'Enterprise'
      ? subscription.plan
      : 'Starter';
  const status: SubscriptionStatus = subscription?.status || 'Trial';
  const entitlements = resolveEffectiveEntitlements(subscription, planConfigs);
  const upgradePlan = getSuggestedUpgradePlan(planId);
  const preserveDataNotice = 'All existing organization and customer records remain safely preserved and readable.';

  // Suspended or Expired subscriptions block new metered/write actions while keeping records intact
  if (status === 'Suspended' || status === 'Expired' || isTrialExpired(subscription, nowMs)) {
    return {
      allowed: false,
      feature,
      currentUsage,
      limit: null,
      reason:
        status === 'Suspended'
          ? 'Subscription is currently suspended. New restricted actions are paused until reactivated.'
          : status === 'Expired'
            ? 'Subscription has expired. Please renew your plan to resume this action.'
            : 'Trial period has ended. Choose a plan to continue creating new usage.',
      upgradePlan: upgradePlan || planId,
      preserveDataNotice,
    };
  }

  // Past Due remains usable only while inside configured grace period
  if (status === 'Past Due' && subscription?.gracePeriodEndsAtIso && !isWithinGracePeriod(subscription, nowMs)) {
    return {
      allowed: false,
      feature,
      currentUsage,
      limit: null,
      reason: 'Subscription is past due and the grace period has ended. Please update billing to continue.',
      upgradePlan: planId,
      preserveDataNotice,
    };
  }

  // Feature flags
  if (feature === 'inventory' && !entitlements.inventoryEnabled) {
    return {
      allowed: false,
      feature,
      currentUsage: 0,
      limit: null,
      reason: `Inventory functionality is not enabled on the ${planId} plan.`,
      upgradePlan,
      preserveDataNotice,
    };
  }
  if (feature === 'analytics' && !entitlements.analyticsEnabled) {
    return {
      allowed: false,
      feature,
      currentUsage: 0,
      limit: null,
      reason: `Advanced analytics is not enabled on the ${planId} plan.`,
      upgradePlan,
      preserveDataNotice,
    };
  }
  if (feature === 'customerPortal' && !entitlements.customerPortalEnabled) {
    return {
      allowed: false,
      feature,
      currentUsage: 0,
      limit: null,
      reason: `Customer Portal access is not enabled on the ${planId} plan.`,
      upgradePlan,
      preserveDataNotice,
    };
  }
  if (feature === 'customDomain' && !entitlements.customDomainEnabled) {
    return {
      allowed: false,
      feature,
      currentUsage: 0,
      limit: null,
      reason: `Custom domains are not enabled on the ${planId} plan.`,
      upgradePlan,
      preserveDataNotice,
    };
  }

  // Quantitative quotas
  const limitMap: Partial<Record<EntitlementFeatureKey, number>> = {
    teamMembers: entitlements.maxTeamMembers,
    customers: entitlements.maxCustomers,
    activeJobs: entitlements.maxActiveJobs,
    publishedWebsites: entitlements.maxPublishedWebsites,
    aiRequests: entitlements.monthlyAiRequests,
    aiContentGenerations: entitlements.monthlyAiContentGenerations,
    marketingCampaigns: entitlements.monthlyMarketingCampaigns,
  };

  const limit = limitMap[feature];
  if (typeof limit === 'number' && currentUsage + incrementBy > limit) {
    const labelMap: Record<EntitlementFeatureKey, string> = {
      teamMembers: 'team members',
      customers: 'customers',
      activeJobs: 'active jobs',
      publishedWebsites: 'published websites',
      aiRequests: 'monthly AI requests',
      aiContentGenerations: 'monthly AI content generations',
      marketingCampaigns: 'monthly marketing campaigns',
      inventory: 'inventory',
      analytics: 'analytics',
      customerPortal: 'customer portal',
      customDomain: 'custom domain',
    };
    return {
      allowed: false,
      feature,
      currentUsage,
      limit,
      reason: `Your ${planId} plan limit of ${limit} ${labelMap[feature]} has been reached (current: ${currentUsage}).`,
      upgradePlan,
      preserveDataNotice,
    };
  }

  return {
    allowed: true,
    feature,
    currentUsage,
    limit: typeof limit === 'number' ? limit : null,
    preserveDataNotice,
  };
}

export function computeUsagePercent(used: number, limit: number): number {
  if (!Number.isFinite(limit) || limit <= 0) return 0;
  return Math.min(100, Math.round((Math.max(0, used) / limit) * 100));
}

export function isApproachingUsageLimit(
  usage: { aiRequests: number; publishedWebsites: number; activeTeamMembers: number; marketingOperations: number },
  entitlements: SubscriptionEntitlements,
  thresholdPercent = 80
): { approaching: boolean; maxPercent: number } {
  const percents = [
    computeUsagePercent(usage.aiRequests, entitlements.monthlyAiRequests),
    computeUsagePercent(usage.publishedWebsites, entitlements.maxPublishedWebsites),
    computeUsagePercent(usage.activeTeamMembers, entitlements.maxTeamMembers),
    computeUsagePercent(usage.marketingOperations, entitlements.monthlyMarketingCampaigns),
  ];
  const maxPercent = Math.max(0, ...percents);
  return { approaching: maxPercent >= thresholdPercent, maxPercent };
}

/**
 * Computes Monthly Recurring Revenue ONLY from verified, paid, non-sandbox subscription invoices.
 * Returns null when no verified live payment records exist (never fabricates revenue!).
 */
export function computeVerifiedMrr(
  invoices: SubscriptionInvoice[],
  targetCurrency = 'USD'
): { verifiedMrr: number | null; verifiedMrrCurrency: string; verifiedMrrNote: string } {
  const verifiedPaid = invoices.filter(
    (inv) =>
      inv.status === 'Paid' &&
      inv.verifiedByWebhook === true &&
      inv.sandboxMode === false &&
      inv.currency === targetCurrency
  );

  if (verifiedPaid.length === 0) {
    return {
      verifiedMrr: null,
      verifiedMrrCurrency: targetCurrency,
      verifiedMrrNote:
        'Unavailable — no verified live payment records exist yet. Sandbox/preview subscriptions are excluded from MRR.',
    };
  }

  const mrr = verifiedPaid.reduce((sum, inv) => {
    const monthlyEquiv = inv.billingCycle === 'Annual' ? inv.amount / 12 : inv.amount;
    return roundBillingMoney(sum + monthlyEquiv);
  }, 0);

  return {
    verifiedMrr: mrr,
    verifiedMrrCurrency: targetCurrency,
    verifiedMrrNote: `Calculated solely from ${verifiedPaid.length} webhook-verified paid live subscription invoice(s).`,
  };
}

export function getPlanChargeAmount(
  planConfig: SubscriptionPlanConfig,
  billingCycle: 'Monthly' | 'Annual'
): number {
  return roundBillingMoney(
    billingCycle === 'Annual' ? planConfig.annualPrice : planConfig.monthlyPrice
  );
}

export function emptyUsageCounter(orgId: string, periodKey = getCurrentPeriodKey()): UsageCounter {
  return {
    id: `${orgId}_${periodKey}`,
    orgId,
    periodKey,
    aiRequests: 0,
    aiGeneratedContent: 0,
    publishedWebsites: 0,
    activeTeamMembers: 0,
    marketingOperations: 0,
    storageBytes: 0,
    updatedAtIso: new Date().toISOString(),
  };
}

/**
 * Payment Provider Abstraction Interface (Sandbox-first; live charges disabled in Phase 10).
 */
export interface CheckoutSessionRequest {
  orgId: string;
  orgName: string;
  plan: SubscriptionPlanId;
  billingCycle: 'Monthly' | 'Annual';
  amount: number;
  currency: string;
  sessionId: string;
  expiresAtIso: string;
}

export interface CheckoutSessionResult {
  provider: BillingProviderId;
  providerSessionId: string;
  sandboxMode: true;
  checkoutUrl?: string;
  note: string;
}

export interface BillingProviderAdapter {
  readonly id: BillingProviderId;
  readonly sandboxMode: true;
  createCheckoutSession(req: CheckoutSessionRequest): Promise<CheckoutSessionResult>;
}

export const sandboxBillingAdapter: BillingProviderAdapter = {
  id: 'sandbox',
  sandboxMode: true,
  async createCheckoutSession(req) {
    return {
      provider: 'sandbox',
      providerSessionId: `sbx_cs_${req.sessionId}`,
      sandboxMode: true,
      note: 'Sandbox checkout session created. No live card charge occurs. Trigger a signed webhook event to simulate payment confirmation.',
    };
  },
};

export function sanitizeOrgForPlatformAdmin(org: Organization) {
  return {
    orgId: org.id,
    name: org.name,
    trade: org.trade,
    country: org.country,
    currency: org.currency,
  };
}
