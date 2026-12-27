import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  History,
  Lock,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Webhook,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { extractFriendlyError } from '../../lib/firebase';
import {
  fetchSaasAdminOverview,
  saveAdminPlanConfigOnServer,
  updateAdminSubscriptionOnServer,
} from '../../services/firestoreService';
import type {
  SaasAdminOverviewResponse,
  SubscriptionEntitlements,
  SubscriptionPlanConfig,
  SubscriptionPlanId,
  SubscriptionStatus,
} from '../../types/domain';
import { Modal, type ToastItem } from '../BrandUI';

type AdminTab = 'organizations' | 'plans' | 'webhooks' | 'audit';

function fmtDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function statusClasses(status: SubscriptionStatus): string {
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

export function SaasAdminView({
  getIdToken,
  onToast,
}: {
  getIdToken: () => Promise<string | null>;
  onToast: (tone: ToastItem['tone'], message: string) => void;
}) {
  const [tab, setTab] = useState<AdminTab>('organizations');
  const [data, setData] = useState<SaasAdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Org edit modal
  const [editingOrg, setEditingOrg] = useState<SaasAdminOverviewResponse['organizations'][number] | null>(null);
  const [editPlan, setEditPlan] = useState<SubscriptionPlanId>('Starter');
  const [editStatus, setEditStatus] = useState<SubscriptionStatus>('Trial');
  const [editCycle, setEditCycle] = useState<'Monthly' | 'Annual'>('Monthly');
  const [editReason, setEditReason] = useState('');
  const [overrideAi, setOverrideAi] = useState('');
  const [overrideTeam, setOverrideTeam] = useState('');
  const [overrideSites, setOverrideSites] = useState('');
  const [savingOrg, setSavingOrg] = useState(false);

  // Plan editor drafts
  const [planDrafts, setPlanDrafts] = useState<Record<string, SubscriptionPlanConfig>>({});
  const [savingPlanId, setSavingPlanId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Please sign in again.');
      const res = await fetchSaasAdminOverview(token);
      setData(res);
      const map: Record<string, SubscriptionPlanConfig> = {};
      for (const p of res.plans) {
        map[p.id] = {
          ...p,
          entitlements: { ...p.entitlements },
        };
      }
      setPlanDrafts(map);
    } catch (err) {
      setError(extractFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    void load();
  }, [load]);

  function openOrgEditor(row: SaasAdminOverviewResponse['organizations'][number]) {
    setEditingOrg(row);
    setEditPlan(row.plan);
    setEditStatus(row.status);
    setEditCycle(row.billingCycle);
    setEditReason('');
    setOverrideAi(row.entitlementOverrides?.monthlyAiRequests !== undefined ? String(row.entitlementOverrides.monthlyAiRequests) : '');
    setOverrideTeam(row.entitlementOverrides?.maxTeamMembers !== undefined ? String(row.entitlementOverrides.maxTeamMembers) : '');
    setOverrideSites(row.entitlementOverrides?.maxPublishedWebsites !== undefined ? String(row.entitlementOverrides.maxPublishedWebsites) : '');
  }

  async function handleSaveOrgSub(e: React.FormEvent) {
    e.preventDefault();
    if (!editingOrg) return;
    setSavingOrg(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const overrides: Partial<SubscriptionEntitlements> = {};
      if (overrideAi.trim() !== '') overrides.monthlyAiRequests = Math.max(0, Number(overrideAi) || 0);
      if (overrideTeam.trim() !== '') overrides.maxTeamMembers = Math.max(1, Number(overrideTeam) || 1);
      if (overrideSites.trim() !== '') overrides.maxPublishedWebsites = Math.max(0, Number(overrideSites) || 0);
      await updateAdminSubscriptionOnServer(token, editingOrg.orgId, {
        plan: editPlan,
        status: editStatus,
        billingCycle: editCycle,
        reason: editReason.trim() || 'Platform admin update',
        entitlementOverrides: Object.keys(overrides).length > 0 ? overrides : null,
      });
      setEditingOrg(null);
      onToast('success', `Updated subscription for ${editingOrg.name}.`);
      await load();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleQuickStatus(
    row: SaasAdminOverviewResponse['organizations'][number],
    nextStatus: SubscriptionStatus
  ) {
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await updateAdminSubscriptionOnServer(token, row.orgId, {
        status: nextStatus,
        reason: nextStatus === 'Suspended' ? 'Suspended by platform admin' : 'Reactivated by platform admin',
      });
      onToast('success', `${row.name} marked ${nextStatus}.`);
      await load();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    }
  }

  async function handleSavePlanConfig(planId: SubscriptionPlanId) {
    const draft = planDrafts[planId];
    if (!draft) return;
    setSavingPlanId(planId);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await saveAdminPlanConfigOnServer(token, planId, {
        name: draft.name,
        description: draft.description,
        active: draft.active,
        monthlyPrice: Math.max(0, Number(draft.monthlyPrice) || 0),
        annualPrice: Math.max(0, Number(draft.annualPrice) || 0),
        currency: draft.currency || 'USD',
        trialDurationDays: Math.max(0, Number(draft.trialDurationDays) || 0),
        entitlements: draft.entitlements,
      });
      onToast('success', `Saved draft plan configuration for ${draft.name}.`);
      await load();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSavingPlanId(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 max-w-2xl space-y-2">
        <div className="flex items-center gap-2 text-red-700 font-semibold text-sm">
          <AlertTriangle className="w-4 h-4" />
          <span>SaaS Administration Access Required</span>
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

  const { stats, organizations, recentAuditLogs, recentWebhooks, privacyNotice } = data;
  const filteredOrgs = organizations.filter((o) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      o.name.toLowerCase().includes(q) ||
      o.orgId.toLowerCase().includes(q) ||
      o.plan.toLowerCase().includes(q) ||
      o.status.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#087FE8]" />
            SaaS Administration
          </h1>
          <p className="text-sm text-slate-600">
            Platform subscription governance, draft plan entitlements, webhook verification, and audit logs
          </p>
        </div>
        <button
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Least-Privilege Privacy Notice */}
      <div className="bg-[#09172D] text-slate-100 rounded-xl p-4 flex items-start gap-3">
        <Lock className="w-4 h-4 text-[#35B6FF] shrink-0 mt-0.5" />
        <p className="text-xs leading-relaxed">
          <span className="font-semibold text-white">Tenant Privacy Boundary: </span>
          {privacyNotice}
        </p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Registered Organizations</p>
          <p className="text-2xl font-bold text-[#09172D] tabular-nums mt-1">{stats.totalOrganizations}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Active / Trial</p>
          <p className="text-2xl font-bold text-[#09172D] tabular-nums mt-1">
            {stats.activeSubscriptions} <span className="text-sm font-medium text-slate-400">/ {stats.trialSubscriptions}</span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Past Due / Suspended / Cancelled</p>
          <p className="text-2xl font-bold text-[#09172D] tabular-nums mt-1">
            {stats.pastDueSubscriptions} <span className="text-sm font-medium text-slate-400">/ {stats.suspendedSubscriptions} / {stats.cancelledSubscriptions + stats.expiredSubscriptions}</span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Verified MRR</p>
          <p className="text-2xl font-bold text-[#09172D] tabular-nums mt-1">
            {stats.verifiedMrr === null
              ? 'Unavailable'
              : new Intl.NumberFormat('en-US', {
                  style: 'currency',
                  currency: stats.verifiedMrrCurrency || 'USD',
                  maximumFractionDigits: 0,
                }).format(stats.verifiedMrr)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">{stats.verifiedMrrNote}</p>
        </div>
      </div>

      {/* Plan Distribution Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 lg:grid-cols-3 gap-5 items-center">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#09172D]">
            <BarChart3 className="w-4 h-4 text-[#087FE8]" />
            <span>Plan Distribution</span>
          </div>
          <p className="text-xs text-slate-500">
            Count of organizations per plan tier based strictly on persisted subscription records.
          </p>
          <p className="text-xs text-amber-700 font-medium">
            Approaching limits (≥80%): {stats.orgsApproachingLimits} org{stats.orgsApproachingLimits === 1 ? '' : 's'}
          </p>
        </div>
        <div className="lg:col-span-2 h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stats.planDistribution}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="plan" tick={{ fontSize: 12, fill: '#475569' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
              <Tooltip />
              <Bar dataKey="count" fill="#087FE8" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {(
          [
            { id: 'organizations', label: 'Organizations', icon: ShieldCheck },
            { id: 'plans', label: 'Plans & Entitlements', icon: SlidersHorizontal },
            { id: 'webhooks', label: 'Webhooks', icon: Webhook },
            { id: 'audit', label: 'Audit Logs', icon: History },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                active
                  ? 'bg-[#09172D] text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'organizations' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search organizations, plans, or status..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {filteredOrgs.length} of {organizations.length} organizations
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F4F7FB] text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">Plan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Usage %</th>
                  <th className="px-4 py-3 text-right">AI Req</th>
                  <th className="px-4 py-3 text-right">Sites</th>
                  <th className="px-4 py-3 text-right">Team</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrgs.map((row) => (
                  <tr key={row.orgId} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#09172D]">{row.name}</p>
                      <p className="text-[11px] text-slate-400 font-mono">{row.orgId} · {row.country}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-medium">
                      {row.plan} ({row.billingCycle})
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex px-2 py-0.5 rounded text-[11px] font-semibold border ${statusClasses(row.status)}`}>
                        {row.status}
                      </span>
                    </td>
                    <td className={`px-4 py-3 text-right tabular-nums font-medium ${row.approachingLimit ? 'text-amber-700' : 'text-slate-600'}`}>
                      {row.usagePercentMax}%
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">{row.aiRequestsThisMonth}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">{row.publishedWebsites}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600">{row.activeTeamMembers}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openOrgEditor(row)}
                          className="px-2.5 py-1 text-[11px] font-semibold text-[#087FE8] hover:bg-blue-50 rounded cursor-pointer"
                        >
                          Manage
                        </button>
                        {row.status === 'Suspended' ? (
                          <button
                            type="button"
                            onClick={() => void handleQuickStatus(row, 'Active')}
                            className="px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                          >
                            Reactivate
                          </button>
                        ) : row.status !== 'Expired' && row.status !== 'Cancelled' ? (
                          <button
                            type="button"
                            onClick={() => void handleQuickStatus(row, 'Suspended')}
                            className="px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 rounded cursor-pointer"
                          >
                            Suspend
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'plans' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {(['Starter', 'Growth', 'Enterprise'] as SubscriptionPlanId[]).map((pid) => {
            const p = planDrafts[pid];
            if (!p) return null;
            const updateField = (patch: Partial<SubscriptionPlanConfig>) =>
              setPlanDrafts((prev) => ({ ...prev, [pid]: { ...prev[pid], ...patch } }));
            const updateEnt = (patch: Partial<SubscriptionEntitlements>) =>
              setPlanDrafts((prev) => ({
                ...prev,
                [pid]: { ...prev[pid], entitlements: { ...prev[pid].entitlements, ...patch } },
              }));

            return (
              <div key={pid} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-[#09172D]">{p.name}</h3>
                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                    Draft Entitlements
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <label className="space-y-1">
                    <span className="text-slate-600">Monthly Price</span>
                    <input
                      type="number"
                      min="0"
                      value={p.monthlyPrice}
                      onChange={(e) => updateField({ monthlyPrice: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600">Annual Price</span>
                    <input
                      type="number"
                      min="0"
                      value={p.annualPrice}
                      onChange={(e) => updateField({ annualPrice: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600">Trial Days</span>
                    <input
                      type="number"
                      min="0"
                      value={p.trialDurationDays}
                      onChange={(e) => updateField({ trialDurationDays: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600">Max Team</span>
                    <input
                      type="number"
                      min="1"
                      value={p.entitlements.maxTeamMembers}
                      onChange={(e) => updateEnt({ maxTeamMembers: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600">Max Customers</span>
                    <input
                      type="number"
                      min="1"
                      value={p.entitlements.maxCustomers}
                      onChange={(e) => updateEnt({ maxCustomers: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600">Max Active Jobs</span>
                    <input
                      type="number"
                      min="1"
                      value={p.entitlements.maxActiveJobs}
                      onChange={(e) => updateEnt({ maxActiveJobs: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600">Max Websites</span>
                    <input
                      type="number"
                      min="0"
                      value={p.entitlements.maxPublishedWebsites}
                      onChange={(e) => updateEnt({ maxPublishedWebsites: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600">AI Req / mo</span>
                    <input
                      type="number"
                      min="0"
                      value={p.entitlements.monthlyAiRequests}
                      onChange={(e) => updateEnt({ monthlyAiRequests: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </label>
                  <label className="space-y-1 col-span-2">
                    <span className="text-slate-600">Marketing Campaigns / mo</span>
                    <input
                      type="number"
                      min="0"
                      value={p.entitlements.monthlyMarketingCampaigns}
                      onChange={(e) => updateEnt({ monthlyMarketingCampaigns: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-xs text-slate-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={p.entitlements.inventoryEnabled}
                      onChange={(e) => updateEnt({ inventoryEnabled: e.target.checked })}
                    />
                    <span>Inventory</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={p.entitlements.analyticsEnabled}
                      onChange={(e) => updateEnt({ analyticsEnabled: e.target.checked })}
                    />
                    <span>Analytics</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={p.entitlements.customerPortalEnabled}
                      onChange={(e) => updateEnt({ customerPortalEnabled: e.target.checked })}
                    />
                    <span>Portal</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={p.entitlements.customDomainEnabled}
                      onChange={(e) => updateEnt({ customDomainEnabled: e.target.checked })}
                    />
                    <span>Custom Domain</span>
                  </label>
                </div>

                <button
                  type="button"
                  disabled={savingPlanId !== null}
                  onClick={() => void handleSavePlanConfig(pid)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer mt-2"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingPlanId === pid ? 'Saving...' : 'Save Plan Config'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'webhooks' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {recentWebhooks.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">
              No verified billing webhook events have been persisted yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F4F7FB] text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Provider</th>
                    <th className="px-4 py-3">Event Type</th>
                    <th className="px-4 py-3">Event ID</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Signature</th>
                    <th className="px-4 py-3">Received</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentWebhooks.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-4 py-3 capitalize font-medium text-[#09172D]">{ev.provider}</td>
                      <td className="px-4 py-3 font-mono text-slate-700">{ev.eventType}</td>
                      <td className="px-4 py-3 font-mono text-slate-500">{ev.eventId}</td>
                      <td className="px-4 py-3 text-slate-700">{ev.processedStatus}</td>
                      <td className="px-4 py-3 text-emerald-700 font-medium">
                        {ev.signatureVerified ? 'Verified' : 'Invalid'}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{fmtDate(ev.receivedAtIso)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {recentAuditLogs.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">No subscription audit logs recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentAuditLogs.map((log) => (
                <li key={log.id} className="px-5 py-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div>
                    <p className="font-semibold text-[#09172D]">{log.summary}</p>
                    <p className="text-[11px] text-slate-500">
                      Org: <span className="font-mono">{log.orgId}</span> · Actor: {log.actorName} ({log.actorRole}) · {log.action.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">{fmtDate(log.createdAtIso)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Manage Organization Subscription Modal */}
      <Modal
        open={editingOrg !== null}
        title={editingOrg ? `Manage ${editingOrg.name}` : 'Manage subscription'}
        subtitle="All platform administrator overrides are recorded in the immutable subscription audit log."
        onClose={() => {
          if (!savingOrg) setEditingOrg(null);
        }}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveOrgSub} className="space-y-4">
          <div className="grid grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Plan</span>
              <select
                value={editPlan}
                onChange={(e) => setEditPlan(e.target.value as SubscriptionPlanId)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Starter">Starter</option>
                <option value="Growth">Growth</option>
                <option value="Enterprise">Enterprise</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Status</span>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as SubscriptionStatus)}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {(['Trial', 'Active', 'Past Due', 'Suspended', 'Cancelled', 'Expired'] as SubscriptionStatus[]).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-600 font-medium">Cycle</span>
              <select
                value={editCycle}
                onChange={(e) => setEditCycle(e.target.value as 'Monthly' | 'Annual')}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Monthly">Monthly</option>
                <option value="Annual">Annual</option>
              </select>
            </label>
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-3">
            <p className="text-xs font-semibold text-[#09172D]">Optional Entitlement Overrides (leave blank for plan default)</p>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600">AI Req / mo</span>
                <input
                  type="number"
                  min="0"
                  value={overrideAi}
                  onChange={(e) => setOverrideAi(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Max Team</span>
                <input
                  type="number"
                  min="1"
                  value={overrideTeam}
                  onChange={(e) => setOverrideTeam(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Max Sites</span>
                <input
                  type="number"
                  min="0"
                  value={overrideSites}
                  onChange={(e) => setOverrideSites(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                />
              </label>
            </div>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="text-slate-600 font-medium">Audit Reason</span>
            <input
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="Explain why this subscription or entitlement is being updated"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={savingOrg}
              onClick={() => setEditingOrg(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingOrg}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer"
            >
              {savingOrg ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
