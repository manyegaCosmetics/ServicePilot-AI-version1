import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CreditCard,
  Download,
  History,
  Info,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { extractFriendlyError } from '../../lib/firebase';
import { computeUsagePercent } from '../../lib/billingEngine';
import { generateSubscriptionInvoicePdf } from '../../lib/subscriptionInvoicePdf';
import {
  cancelSubscriptionOnServer,
  changeSubscriptionPlanOnServer,
  createSandboxCheckoutSessionOnServer,
  fetchOrgBillingOverview,
} from '../../services/firestoreService';
import type {
  OrgBillingOverviewResponse,
  Organization,
  OrgRole,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
  SubscriptionStatus,
} from '../../types/domain';
import { Modal, type ToastItem } from '../BrandUI';

function fmtMoney(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function fmtDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function statusBadgeClasses(status: SubscriptionStatus): string {
  switch (status) {
    case 'Active':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Trial':
      return 'bg-blue-50 text-[#087FE8] border-blue-200';
    case 'Past Due':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'Suspended':
    case 'Expired':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'Cancelled':
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

function UsageMeterCard({
  label,
  used,
  limit,
  note,
}: {
  label: string;
  used: number;
  limit: number;
  note?: string;
}) {
  const pct = computeUsagePercent(used, limit);
  const approaching = limit > 0 && pct >= 80;
  const over = limit > 0 && used >= limit;
  const barColor = over ? 'bg-red-500' : approaching ? 'bg-amber-500' : 'bg-[#087FE8]';

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-600">{label}</p>
          {note && <p className="text-[11px] text-slate-400 mt-0.5">{note}</p>}
        </div>
        <span className="text-xs font-semibold text-[#09172D] tabular-nums shrink-0">
          {used.toLocaleString()} / {limit.toLocaleString()}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[11px]">
        <span className={`tabular-nums ${over ? 'text-red-600 font-semibold' : approaching ? 'text-amber-700 font-medium' : 'text-slate-500'}`}>
          {pct}% used
        </span>
        {over ? (
          <span className="text-red-600 font-medium">Limit reached</span>
        ) : approaching ? (
          <span className="text-amber-700 font-medium">Approaching limit</span>
        ) : (
          <span className="text-slate-400">{Math.max(0, limit - used).toLocaleString()} remaining</span>
        )}
      </div>
    </div>
  );
}

export function BillingView({
  org,
  role,
  getIdToken,
  onToast,
  onSubscriptionChanged,
}: {
  org: Organization;
  role: OrgRole;
  getIdToken: () => Promise<string | null>;
  onToast: (tone: ToastItem['tone'], message: string) => void;
  onSubscriptionChanged?: () => Promise<void> | void;
}) {
  const canManage = role === 'Owner' || role === 'Administrator';
  const [data, setData] = useState<OrgBillingOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cycle, setCycle] = useState<'Monthly' | 'Annual'>('Monthly');
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [checkoutBanner, setCheckoutBanner] = useState<{
    sessionId: string;
    plan: SubscriptionPlanId;
    billingCycle: 'Monthly' | 'Annual';
    amount: number;
    currency: string;
    notice: string;
  } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelImmediate, setCancelImmediate] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Please sign in to view billing information.');
      const res = await fetchOrgBillingOverview(token, org.id);
      setData(res);
      setCycle(res.subscription.billingCycle === 'Annual' ? 'Annual' : 'Monthly');
    } catch (err) {
      setError(extractFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [getIdToken, org.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleChangePlan(plan: SubscriptionPlanId) {
    if (!canManage) return;
    setBusyPlan(`switch:${plan}`);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await changeSubscriptionPlanOnServer(token, {
        orgId: org.id,
        plan,
        billingCycle: cycle,
      });
      onToast('success', res.note || `Plan preference updated to ${plan} (${cycle}).`);
      await load();
      await onSubscriptionChanged?.();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setBusyPlan(null);
    }
  }

  async function handleSandboxCheckout(plan: SubscriptionPlanId) {
    if (!canManage) return;
    setBusyPlan(`checkout:${plan}`);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await createSandboxCheckoutSessionOnServer(token, {
        orgId: org.id,
        plan,
        billingCycle: cycle,
      });
      setCheckoutBanner({
        sessionId: res.session.id,
        plan: res.session.plan,
        billingCycle: res.session.billingCycle,
        amount: res.session.amount,
        currency: res.session.currency,
        notice: res.notice,
      });
      onToast('info', 'Sandbox checkout session created. No live charge was made.');
      await load();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setBusyPlan(null);
    }
  }

  async function handleCancelSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    setCancelling(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await cancelSubscriptionOnServer(token, {
        orgId: org.id,
        immediate: cancelImmediate,
        reason: cancelReason.trim(),
      });
      setCancelOpen(false);
      setCancelReason('');
      setCancelImmediate(false);
      onToast('info', res.dataRetentionNotice || 'Subscription cancelled. Your business data remains preserved.');
      await load();
      await onSubscriptionChanged?.();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setCancelling(false);
    }
  }

  if (!canManage) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#087FE8] shrink-0 mt-0.5" />
          <div>
            <h1 className="text-lg font-bold text-[#09172D]">Billing &amp; Subscription</h1>
            <p className="text-sm text-slate-600 mt-1">
              Subscription plans, usage limits, and SaaS billing history are restricted to Organization Owners and Administrators.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 space-y-3 max-w-2xl">
        <div className="flex items-center gap-2 text-red-700 font-semibold text-sm">
          <AlertTriangle className="w-4 h-4" />
          <span>Unable to load billing overview</span>
        </div>
        <p className="text-xs text-red-700">{error}</p>
        <button
          onClick={() => void load()}
          className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { subscription, planConfig, effectiveEntitlements, availablePlans, usage, liveCounts, invoices, auditLogs, usageHistory, providerStatus, warnings } = data;
  const subStatus = (subscription.status || 'Trial') as SubscriptionStatus;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">Billing &amp; Usage</h1>
          <p className="text-sm text-slate-600">
            Subscription plan, monthly entitlements, usage metering, and SaaS billing invoices for {org.name}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {subStatus !== 'Cancelled' && subStatus !== 'Expired' && (
            <button
              onClick={() => setCancelOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
            >
              <XCircle className="w-3.5 h-3.5" />
              Cancel Subscription
            </button>
          )}
        </div>
      </div>

      {/* Sandbox / Test Mode Notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
        <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs text-amber-900 space-y-1">
          <p className="font-semibold">
            Sandbox / Test Mode Active — No Live Charges Are Processed
          </p>
          <p className="text-amber-800">
            {providerStatus.note} Card details are never collected or stored by ServicePilot AI. Plan prices shown below are configurable draft entitlements and not validated commercial pricing.
          </p>
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-1">
          {warnings.map((w, i) => (
            <p key={i} className="text-xs text-red-800 flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      {checkoutBanner && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#09172D] space-y-1">
            <p className="font-semibold">
              Sandbox Checkout Session Created ({checkoutBanner.plan} · {checkoutBanner.billingCycle})
            </p>
            <p className="text-slate-600">
              Reference: <span className="font-mono">{checkoutBanner.sessionId}</span> · Authoritative quote:{' '}
              <span className="font-semibold tabular-nums">
                {fmtMoney(checkoutBanner.amount, checkoutBanner.currency)}
              </span>
            </p>
            <p className="text-slate-600">{checkoutBanner.notice}</p>
          </div>
          <button
            onClick={() => setCheckoutBanner(null)}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer self-start"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Current Subscription Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 md:grid-cols-4 gap-5">
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500">Current Plan</p>
          <p className="text-xl font-bold text-[#09172D]">{planConfig.name}</p>
          <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border ${statusBadgeClasses(subStatus)}`}>
            {subStatus}
          </span>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500">Billing Cycle</p>
          <p className="text-base font-semibold text-[#09172D]">{subscription.billingCycle}</p>
          <p className="text-xs text-slate-500">
            Provider: <span className="capitalize">{subscription.provider || 'sandbox'}</span> ({subscription.billingMode || 'Sandbox'})
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500">
            {subStatus === 'Trial' ? 'Trial Expiration' : 'Current Period End'}
          </p>
          <p className="text-base font-semibold text-[#09172D] tabular-nums">
            {subStatus === 'Trial'
              ? fmtDate(subscription.trialEndsAtIso)
              : fmtDate(subscription.currentPeriodEndIso)}
          </p>
          {subscription.cancelAtPeriodEnd && (
            <p className="text-xs text-amber-700 font-medium">Scheduled to cancel at period end</p>
          )}
        </div>
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500">Included Modules</p>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {effectiveEntitlements.inventoryEnabled && (
              <span className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Inventory</span>
            )}
            {effectiveEntitlements.analyticsEnabled && (
              <span className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Analytics</span>
            )}
            {effectiveEntitlements.customerPortalEnabled && (
              <span className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Portal</span>
            )}
            {effectiveEntitlements.customDomainEnabled && (
              <span className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Custom Domain</span>
            )}
          </div>
        </div>
      </div>

      {/* Usage Meters */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#09172D]">
            Usage &amp; Entitlements <span className="text-xs font-normal text-slate-500">({usage.periodKey})</span>
          </h2>
          <p className="text-xs text-slate-500">Failed requests are never counted as consumption</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <UsageMeterCard
            label="AI Requests (Monthly)"
            used={usage.aiRequests || 0}
            limit={effectiveEntitlements.monthlyAiRequests}
            note="Server-metered successful operations"
          />
          <UsageMeterCard
            label="Active Team Members"
            used={liveCounts.activeTeamMembers}
            limit={effectiveEntitlements.maxTeamMembers}
          />
          <UsageMeterCard
            label="Customers"
            used={liveCounts.customersCount}
            limit={effectiveEntitlements.maxCustomers}
          />
          <UsageMeterCard
            label="Active Jobs"
            used={liveCounts.activeJobsCount}
            limit={effectiveEntitlements.maxActiveJobs}
          />
          <UsageMeterCard
            label="Published Websites"
            used={liveCounts.publishedWebsitesCount}
            limit={effectiveEntitlements.maxPublishedWebsites}
          />
          <UsageMeterCard
            label="Marketing Campaigns"
            used={liveCounts.marketingCampaignsCount}
            limit={effectiveEntitlements.monthlyMarketingCampaigns}
          />
        </div>
      </div>

      {/* Draft Plan Comparison */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#09172D]">Available Plans</h2>
            <p className="text-xs text-slate-500">
              Configurable draft entitlements — not validated commercial pricing
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 self-start">
            {(['Monthly', 'Annual'] as const).map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setCycle(opt)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  cycle === opt ? 'bg-[#09172D] text-white' : 'text-slate-600 hover:text-[#09172D]'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {availablePlans.map((p: SubscriptionPlanConfig) => {
            const isCurrent = subscription.plan === p.id;
            const price = cycle === 'Annual' ? p.annualPrice : p.monthlyPrice;
            const perLabel = cycle === 'Annual' ? '/ yr' : '/ mo';
            const planId = p.id as SubscriptionPlanId;
            return (
              <div
                key={p.id}
                className={`bg-white rounded-xl p-5 flex flex-col justify-between border ${
                  isCurrent ? 'border-[#087FE8] ring-1 ring-[#087FE8]/20' : 'border-slate-200'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[#09172D]">{p.name}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">{p.description}</p>
                    </div>
                    {isCurrent && (
                      <span className="text-[11px] font-semibold text-[#087FE8] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded shrink-0">
                        Current
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-bold text-[#09172D] tabular-nums">
                      {fmtMoney(price, p.currency || 'USD')}
                    </span>
                    <span className="text-xs text-slate-500">{perLabel}</span>
                    {p.isDraftPricing && (
                      <span className="ml-2 text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                        Draft
                      </span>
                    )}
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-600">
                    {[
                      `Up to ${p.entitlements.maxTeamMembers} team members`,
                      `Up to ${p.entitlements.maxCustomers.toLocaleString()} customers`,
                      `Up to ${p.entitlements.maxActiveJobs.toLocaleString()} active jobs`,
                      `${p.entitlements.maxPublishedWebsites} published website${p.entitlements.maxPublishedWebsites === 1 ? '' : 's'}`,
                      `${p.entitlements.monthlyAiRequests.toLocaleString()} AI requests / month`,
                      `${p.entitlements.monthlyMarketingCampaigns} marketing campaigns / month`,
                      p.entitlements.inventoryEnabled ? 'Inventory & purchasing included' : 'Inventory not included',
                      p.entitlements.customDomainEnabled ? 'Custom website domain included' : 'Standard subdomain only',
                    ].map((line, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-[#087FE8] shrink-0 mt-0.5" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-5 space-y-2">
                  <button
                    type="button"
                    disabled={busyPlan !== null}
                    onClick={() => void handleSandboxCheckout(planId)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    {busyPlan === `checkout:${planId}` ? 'Creating session...' : 'Start Sandbox Checkout'}
                  </button>
                  <button
                    type="button"
                    disabled={busyPlan !== null || (isCurrent && subscription.billingCycle === cycle)}
                    onClick={() => void handleChangePlan(planId)}
                    className="w-full px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:border-[#087FE8] rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    {busyPlan === `switch:${planId}`
                      ? 'Updating...'
                      : isCurrent && subscription.billingCycle === cycle
                      ? 'Active Preference'
                      : 'Switch Plan Preference'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SaaS Billing History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#09172D]">SaaS Billing Invoices</h2>
            <p className="text-xs text-slate-500">
              Platform subscription billing records — strictly separate from your contractor customer invoices
            </p>
          </div>
        </div>
        {invoices.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No SaaS subscription invoices have been generated yet. Completed sandbox webhook payments will appear here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F4F7FB] text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-[#09172D] font-medium">{inv.invoiceReference}</td>
                    <td className="px-4 py-3 text-slate-700">{inv.plan} ({inv.billingCycle})</td>
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {inv.periodStartIso.slice(0, 10)} → {inv.periodEndIso.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#09172D] tabular-nums">
                      {fmtMoney(inv.amount, inv.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {inv.sandboxMode ? 'Sandbox' : inv.verifiedByWebhook ? 'Verified' : 'Unverified'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => generateSubscriptionInvoicePdf(inv, org)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#087FE8] hover:bg-blue-50 rounded cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Usage History & Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-[#09172D]">Monthly Usage History</h3>
          </div>
          {usageHistory.length === 0 ? (
            <p className="p-5 text-xs text-slate-500">No historical metering periods yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4F7FB] text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5">Period</th>
                    <th className="px-4 py-2.5 text-right">AI Requests</th>
                    <th className="px-4 py-2.5 text-right">AI Content</th>
                    <th className="px-4 py-2.5 text-right">Marketing Ops</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {usageHistory.map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-2.5 font-mono text-[#09172D]">{h.periodKey}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">{h.aiRequests || 0}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">{h.aiGeneratedContent || 0}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">{h.marketingOperations || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
            <History className="w-4 h-4 text-[#087FE8]" />
            <h3 className="text-sm font-semibold text-[#09172D]">Subscription Audit Trail</h3>
          </div>
          {auditLogs.length === 0 ? (
            <p className="p-5 text-xs text-slate-500">No subscription audit events recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {auditLogs.map((log) => (
                <li key={log.id} className="px-4 py-3 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#09172D]">{log.summary}</span>
                    <span className="text-[11px] text-slate-400 shrink-0">{fmtDate(log.createdAtIso)}</span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    {log.actorName} ({log.actorRole}) · {log.action.replace(/_/g, ' ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Safe Cancellation Modal */}
      <Modal
        open={cancelOpen}
        title="Cancel subscription"
        subtitle="Your customer, job, estimate, invoice, and website records will remain safely preserved."
        onClose={() => {
          if (!cancelling) setCancelOpen(false);
        }}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCancelSubmit} className="space-y-4">
          <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-[#09172D]">
            Cancelling or expiring a subscription never deletes your business data. You can reactivate later to resume restricted actions.
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reason (optional)</label>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Seasonal pause, switching tools, or other feedback..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={cancelImmediate}
              onChange={(e) => setCancelImmediate(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Cancel immediately instead of at the end of the current period</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={cancelling}
              onClick={() => setCancelOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
            >
              Keep Subscription
            </button>
            <button
              type="submit"
              disabled={cancelling}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-60 cursor-pointer"
            >
              {cancelling ? 'Cancelling...' : 'Confirm Cancellation'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
