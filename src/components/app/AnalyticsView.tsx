import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Bookmark,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  LineChart,
  Megaphone,
  Package,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
  Wrench,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency } from '../../lib/format';
import { extractFriendlyError } from '../../lib/firebase';
import { generateAnalyticsPdfReport } from '../../lib/analyticsPdfGenerator';
import {
  createAnalyticsReminderOnServer,
  deleteAnalyticsConfigOnServer,
  deleteAnalyticsReminderOnServer,
  exportAnalyticsOnServer,
  fetchAnalyticsConfigs,
  fetchAnalyticsOverview,
  queryAnalyticsAiOnServer,
  saveAnalyticsConfigOnServer,
} from '../../services/firestoreService';
import type {
  AnalyticsAiQueryResponse,
  AnalyticsAuditLog,
  AnalyticsFilters,
  AnalyticsOverviewResponse,
  AnalyticsPeriod,
  AnalyticsReportConfig,
  AnalyticsReportReminder,
  Organization,
  OrgRole,
} from '../../types/domain';
import type { ToastItem } from '../BrandUI';

type TabId =
  | 'overview'
  | 'financial'
  | 'sales'
  | 'jobs'
  | 'inventory'
  | 'marketing'
  | 'forecasts'
  | 'ai'
  | 'saved';

type ExportDataset =
  | 'financial_trends'
  | 'financial_customers'
  | 'sales_sources'
  | 'jobs_workload'
  | 'inventory_intelligence'
  | 'marketing';

const PERIOD_OPTIONS: Array<{ value: AnalyticsPeriod; label: string }> = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'annual', label: 'Annual' },
  { value: 'custom', label: 'Custom Range' },
];

const AI_QUICK_PROMPTS = [
  'Summarize my financial performance for this period vs payments collected.',
  'Which lead sources are converting best and where are we losing leads?',
  'Are there overdue jobs or schedule adherence risks I should review?',
  'Which inventory materials are being consumed fastest or running low?',
  'How are our marketing campaigns performing based on confirmed deliveries?',
  'What data is currently missing before we can measure true profitability?',
];

function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${val.toFixed(1)}%`;
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AnalyticsView({
  org,
  role,
  getIdToken,
  onToast,
}: {
  org: Organization;
  role: OrgRole;
  getIdToken: () => Promise<string | null>;
  onToast: (tone: ToastItem['tone'], message: string) => void;
}) {
  const isTech = role === 'Technician';
  const canExport = role === 'Owner' || role === 'Administrator' || role === 'Manager';

  const [tab, setTab] = useState<TabId>(isTech ? 'jobs' : 'overview');
  const [period, setPeriod] = useState<AnalyticsPeriod>('monthly');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [filters, setFilters] = useState<AnalyticsFilters>({});
  const [showForecasts, setShowForecasts] = useState(false);

  const [data, setData] = useState<AnalyticsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // Saved reports, reminders, audit logs
  const [configs, setConfigs] = useState<AnalyticsReportConfig[]>([]);
  const [reminders, setReminders] = useState<AnalyticsReportReminder[]>([]);
  const [auditLogs, setAuditLogs] = useState<AnalyticsAuditLog[]>([]);
  const [configsLoading, setConfigsLoading] = useState(false);
  const [cfgName, setCfgName] = useState('');
  const [cfgDesc, setCfgDesc] = useState('');
  const [remTitle, setRemTitle] = useState('');
  const [remFreq, setRemFreq] = useState<AnalyticsReportReminder['frequency']>('monthly');
  const [remDate, setRemDate] = useState('');
  const [remNote, setRemNote] = useState('');

  // AI BI Assistant
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<AnalyticsAiQueryResponse | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadAnalytics = useCallback(
    async (opts?: { refresh?: boolean; overridePeriod?: AnalyticsPeriod; overrideStart?: string; overrideEnd?: string; overrideFilters?: AnalyticsFilters }) => {
      const targetPeriod = opts?.overridePeriod ?? period;
      const targetStart = opts?.overrideStart ?? customStart;
      const targetEnd = opts?.overrideEnd ?? customEnd;
      const targetFilters = opts?.overrideFilters ?? filters;

      if (targetPeriod === 'custom' && (!targetStart || !targetEnd)) {
        setError('Please choose both a start date and an end date for a custom range.');
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const token = await getIdToken();
        if (!token) throw new Error('Your session expired. Please sign in again.');
        const res = await fetchAnalyticsOverview(token, org.id, {
          period: targetPeriod,
          startDate: targetPeriod === 'custom' ? targetStart : undefined,
          endDate: targetPeriod === 'custom' ? targetEnd : undefined,
          filters: targetFilters,
          refresh: opts?.refresh,
        });
        setData(res);
      } catch (err) {
        setError(extractFriendlyError(err));
      } finally {
        setLoading(false);
      }
    },
    [org.id, period, customStart, customEnd, filters, getIdToken]
  );

  const loadSavedData = useCallback(async () => {
    if (!canExport) return;
    setConfigsLoading(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetchAnalyticsConfigs(token, org.id);
      setConfigs(res.configs || []);
      setReminders(res.reminders || []);
      setAuditLogs(res.auditLogs || []);
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setConfigsLoading(false);
    }
  }, [org.id, canExport, getIdToken, onToast]);

  useEffect(() => {
    if (period === 'custom' && (!customStart || !customEnd)) return;
    void loadAnalytics();
  }, [period, filters.source, filters.category, filters.status, org.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (tab === 'saved' && canExport) {
      void loadSavedData();
    }
  }, [tab, canExport, loadSavedData]);

  useEffect(() => {
    if (data?.isRedactedForTechnician && tab !== 'jobs') {
      setTab('jobs');
    }
  }, [data?.isRedactedForTechnician, tab]);

  const currency = data?.currency || org.currency || 'USD';
  const money = (val: number | null | undefined) => {
    if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
    return formatCurrency(val, currency);
  };

  const tabs = useMemo<Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }>>(() => {
    if (isTech || data?.isRedactedForTechnician) {
      return [{ id: 'jobs', label: 'Jobs & Team', icon: Wrench }];
    }
    return [
      { id: 'overview', label: 'Overview', icon: TrendingUp },
      { id: 'financial', label: 'Financial', icon: BarChart3 },
      { id: 'sales', label: 'Sales & CRM', icon: Users },
      { id: 'jobs', label: 'Jobs & Team', icon: Wrench },
      { id: 'inventory', label: 'Inventory', icon: Package },
      { id: 'marketing', label: 'Marketing', icon: Megaphone },
      { id: 'forecasts', label: 'Forecasts', icon: LineChart },
      { id: 'ai', label: 'AI Insights', icon: Sparkles },
      ...(canExport ? [{ id: 'saved' as TabId, label: 'Saved Reports', icon: Bookmark }] : []),
    ];
  }, [isTech, data?.isRedactedForTechnician, canExport]);

  const activeExportDataset = (): ExportDataset => {
    if (tab === 'sales') return 'sales_sources';
    if (tab === 'jobs') return 'jobs_workload';
    if (tab === 'inventory') return 'inventory_intelligence';
    if (tab === 'marketing') return 'marketing';
    return 'financial_trends';
  };

  const handleExportCsv = async (dataset?: ExportDataset) => {
    if (!canExport || !data) return;
    setExporting(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired. Please sign in again.');
      const res = await exportAnalyticsOnServer(token, {
        orgId: org.id,
        format: 'csv',
        dataset: dataset ?? activeExportDataset(),
        period,
        startDate: period === 'custom' ? customStart : undefined,
        endDate: period === 'custom' ? customEnd : undefined,
        source: filters.source,
        category: filters.category,
        status: filters.status,
      });
      downloadBlob(res.csv, res.filename, 'text/csv;charset=utf-8;');
      onToast('success', `Exported ${res.recordCount} rows to ${res.filename} (audit logged).`);
      if (tab === 'saved') void loadSavedData();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    if (!canExport || !data) return;
    setExporting(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired. Please sign in again.');
      const res = await exportAnalyticsOnServer(token, {
        orgId: org.id,
        format: 'pdf',
        dataset: activeExportDataset(),
        period,
        startDate: period === 'custom' ? customStart : undefined,
        endDate: period === 'custom' ? customEnd : undefined,
        source: filters.source,
        category: filters.category,
        status: filters.status,
      });
      generateAnalyticsPdfReport(data, org);
      onToast('success', `Downloaded ${res.filename} (audit logged).`);
      if (tab === 'saved') void loadSavedData();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setExporting(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfgName.trim()) return;
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      const saveSection: AnalyticsReportConfig['section'] =
        tab === 'saved' || tab === 'ai' ? 'overview' : tab;
      await saveAnalyticsConfigOnServer(token, {
        orgId: org.id,
        name: cfgName.trim(),
        description: cfgDesc.trim() || undefined,
        period,
        customStartDate: period === 'custom' ? customStart : undefined,
        customEndDate: period === 'custom' ? customEnd : undefined,
        section: saveSection,
        filters,
      });
      setCfgName('');
      setCfgDesc('');
      onToast('success', 'Report configuration saved.');
      await loadSavedData();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    }
  };

  const handleDeleteConfig = async (id: string) => {
    try {
      const token = await getIdToken();
      if (!token) return;
      await deleteAnalyticsConfigOnServer(token, id);
      onToast('info', 'Saved configuration deleted.');
      await loadSavedData();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    }
  };

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remDate) return;
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired.');
      await createAnalyticsReminderOnServer(token, {
        orgId: org.id,
        title: remTitle.trim(),
        frequency: remFreq,
        nextRunDate: remDate,
        recipientNote: remNote.trim() || undefined,
      });
      setRemTitle('');
      setRemDate('');
      setRemNote('');
      onToast('success', 'In-app report reminder scheduled.');
      await loadSavedData();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    }
  };

  const handleDeleteReminder = async (id: string) => {
    try {
      const token = await getIdToken();
      if (!token) return;
      await deleteAnalyticsReminderOnServer(token, id);
      onToast('info', 'Reminder deleted.');
      await loadSavedData();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    }
  };

  const handleRunAiQuery = async (promptText?: string) => {
    const q = (promptText ?? aiQuestion).trim();
    if (q.length < 3) {
      setAiError('Please enter a question of at least 3 characters.');
      return;
    }
    setAiQuestion(q);
    setAiLoading(true);
    setAiError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Session expired. Please sign in again.');
      const res = await queryAnalyticsAiOnServer(token, {
        orgId: org.id,
        question: q,
        period,
        startDate: period === 'custom' ? customStart : undefined,
        endDate: period === 'custom' ? customEnd : undefined,
      });
      setAiResult(res);
    } catch (err) {
      setAiError(extractFriendlyError(err));
    } finally {
      setAiLoading(false);
    }
  };

  const applyConfig = (cfg: AnalyticsReportConfig) => {
    setPeriod(cfg.period);
    if (cfg.customStartDate) setCustomStart(cfg.customStartDate);
    if (cfg.customEndDate) setCustomEnd(cfg.customEndDate);
    setFilters(cfg.filters || {});
    setTab(cfg.section);
    void loadAnalytics({
      overridePeriod: cfg.period,
      overrideStart: cfg.customStartDate,
      overrideEnd: cfg.customEndDate,
      overrideFilters: cfg.filters || {},
    });
    onToast('info', `Loaded configuration "${cfg.name}".`);
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#09172D] text-white">
                <TrendingUp className="h-4.5 w-4.5" />
              </span>
              <div>
                <h1 className="text-xl font-bold text-[#09172D] tracking-tight">
                  Analytics & Business Intelligence
                </h1>
                <p className="text-xs text-slate-500">
                  {data?.dateRange
                    ? `${data.dateRange.label} · ${data.dateRange.timeZone}${data.cached ? ' · Cached (60s)' : ''}`
                    : `Organization-scoped metrics · ${org.timeZone || 'America/Chicago'}`}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#F4F7FB] border border-slate-200 rounded-xl px-2.5 py-1.5">
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as AnalyticsPeriod)}
                aria-label="Reporting period"
                className="bg-transparent text-xs font-medium text-[#09172D] focus:outline-none"
              >
                {PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {period === 'custom' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-slate-700"
                />
                <button
                  type="button"
                  onClick={() => void loadAnalytics()}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-[#087FE8] text-white hover:bg-[#0669c2] transition"
                >
                  Apply
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => void loadAnalytics({ refresh: true })}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            {canExport && (
              <>
                <button
                  type="button"
                  onClick={() => void handleExportCsv()}
                  disabled={exporting || !data}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-[#09172D] hover:bg-slate-50 disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  disabled={exporting || !data}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#09172D] text-xs font-medium text-white hover:bg-[#102546] disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  PDF Report
                </button>
              </>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto pb-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                  active
                    ? 'bg-[#087FE8] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-[#F4F7FB] hover:text-[#09172D]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Technician Redaction Notice */}
      {(isTech || data?.isRedactedForTechnician) && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
          <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed">
            <p className="font-semibold">Technician View — Sensitive Data Redacted</p>
            <p className="mt-0.5">
              Financial figures, CRM pipeline details, inventory valuations, marketing analytics,
              and exports are restricted to Managers, Administrators, and Owners. Showing your
              assigned operational job metrics only.
            </p>
          </div>
        </div>
      )}

      {/* Error State */}
      {error && (
        <div className="flex items-center gap-2.5 p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-24 rounded-2xl bg-slate-100 animate-pulse" />
          ))}
        </div>
      )}

      {/* Data Sections */}
      {data && (
        <>
          {/* OVERVIEW */}
          {tab === 'overview' && !data.isRedactedForTechnician && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard label="Total Customers" value={String(data.kpis.totalCustomers)} note="Active organization records" />
                <KpiCard label="New Leads" value={String(data.kpis.newLeads)} note="Created in selected period" />
                <KpiCard label="Lead Conversion Rate" value={formatPct(data.kpis.leadConversionRate)} note="Converted / period leads" />
                <KpiCard label="Estimate Approval Rate" value={formatPct(data.kpis.estimateApprovalRate)} note="Approved / issued estimates" />
                <KpiCard label="Jobs Completed" value={String(data.kpis.jobsCompleted)} note="Completed in period" />
                <KpiCard label="Jobs Overdue" value={String(data.kpis.jobsOverdue)} note="Open past scheduled date" tone={data.kpis.jobsOverdue > 0 ? 'warn' : 'default'} />
                <KpiCard label="Invoiced Revenue (Issued)" value={money(data.kpis.invoicedRevenue)} note="Issued non-draft invoices — NOT cash" />
                <KpiCard label="Recorded Payments" value={money(data.kpis.recordedPayments)} note="Verified ledger payments in period" tone="good" />
                <KpiCard label="Outstanding Receivables" value={money(data.kpis.outstandingReceivables)} note="Unpaid balance on open invoices" />
                <KpiCard label="Active Campaigns" value={data.kpis.marketingCampaignsActive === null ? 'N/A' : String(data.kpis.marketingCampaignsActive)} note="Marketing module" />
                <KpiCard label="Website Leads" value={data.kpis.marketingWebsiteLeads === null ? 'N/A' : String(data.kpis.marketingWebsiteLeads)} note="Captured in period" />
                <KpiCard label="Inventory Valuation (Est.)" value={money(data.kpis.estimatedInventoryValuation)} note="Qty × unit cost — NOT profit" />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-sm font-bold text-[#09172D]">
                        Issued Invoices vs Recorded Payments
                      </h2>
                      <p className="text-xs text-slate-500">
                        Invoices represent billed amounts; payments represent cash recorded in the ledger.
                      </p>
                    </div>
                  </div>
                  {data.financial && data.financial.trends.length > 0 ? (
                    <div className="h-72">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.financial.trends}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                          <Tooltip formatter={(v) => money(Number(v))} />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Bar dataKey="invoicedAmount" name="Issued Invoices" fill="#09172D" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="recordedPayments" name="Recorded Payments" fill="#087FE8" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <EmptyBlock message="No invoiced or payment activity found in this period." />
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <h2 className="text-sm font-bold text-[#09172D]">Data Integrity & Completeness</h2>
                  <div className="p-3 rounded-xl bg-[#F4F7FB] border border-slate-200">
                    <p className="text-xs font-semibold text-[#09172D]">Customer Retention</p>
                    <p className="text-xl font-bold tabular-nums text-[#087FE8] mt-1">
                      {formatPct(data.kpis.customerRetentionRate)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {data.salesCrm?.customerRetention.note || 'Share of active customers with repeat jobs.'}
                    </p>
                  </div>
                  <div className="space-y-2">
                    {data.completenessNotes.length === 0 ? (
                      <p className="text-xs text-slate-500">All available org records included.</p>
                    ) : (
                      data.completenessNotes.map((note, idx) => (
                        <div key={idx} className="flex items-start gap-2 text-xs text-slate-600">
                          <Info className="h-3.5 w-3.5 text-[#087FE8] shrink-0 mt-0.5" />
                          <span>{note}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* FINANCIAL */}
          {tab === 'financial' && data.financial && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <KpiCard label="Issued Invoices" value={money(data.financial.invoicedAmount)} note={`Excludes ${data.financial.draftInvoicesExcludedCount} draft, ${data.financial.voidedInvoicesExcludedCount} void`} />
                <KpiCard label="Recorded Payments" value={money(data.financial.recordedPayments)} note="Dated ledger entries" tone="good" />
                <KpiCard label="Outstanding Balance" value={money(data.financial.outstandingBalance)} note="Open unpaid invoices" />
                <KpiCard label="Overdue Balance" value={money(data.financial.overdueBalance)} note={`${data.financial.overdueInvoicesCount} overdue invoices`} tone={data.financial.overdueInvoicesCount > 0 ? 'warn' : 'default'} />
                <KpiCard label="Net Profit" value="Unavailable" note="Verified COGS/expenses not tracked" tone="muted" />
              </div>

              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-start gap-2">
                <Info className="h-4 w-4 text-[#087FE8] shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Accounting Disclosure: </span>
                  {data.financial.netProfitNote}
                  {data.financial.legacyPaymentsWithoutLedgerNote && (
                    <span className="block mt-1">{data.financial.legacyPaymentsWithoutLedgerNote}</span>
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-bold text-[#09172D]">Revenue & Cash Collection Trend</h2>
                  {canExport && (
                    <button
                      type="button"
                      onClick={() => void handleExportCsv('financial_customers')}
                      className="text-xs font-medium text-[#087FE8] hover:underline"
                    >
                      Export Customer Revenue CSV
                    </button>
                  )}
                </div>
                {data.financial.trends.length > 0 ? (
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.financial.trends}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                        <Tooltip formatter={(v) => money(Number(v))} />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="invoicedAmount" name="Invoiced (Issued)" fill="#09172D" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="recordedPayments" name="Recorded Payments" fill="#087FE8" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <EmptyBlock message="No financial trend data recorded in this date range." />
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-[#09172D] mb-3">Revenue by Service Category</h3>
                  {data.financial.byServiceCategory.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-slate-500 border-b border-slate-100">
                            <th className="py-2 font-medium">Category</th>
                            <th className="py-2 font-medium text-right">Invoices</th>
                            <th className="py-2 font-medium text-right">Issued Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.financial.byServiceCategory.map((row) => (
                            <tr key={row.category}>
                              <td className="py-2 font-medium text-[#09172D]">{row.category}</td>
                              <td className="py-2 text-right tabular-nums text-slate-600">{row.invoiceCount}</td>
                              <td className="py-2 text-right tabular-nums font-semibold">{money(row.invoicedAmount)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <EmptyBlock message="No categorized invoices in this period." />
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-[#09172D] mb-3">Revenue by Customer</h3>
                  {data.financial.byCustomer.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-slate-500 border-b border-slate-100">
                            <th className="py-2 font-medium">Customer</th>
                            <th className="py-2 font-medium text-right">Issued</th>
                            <th className="py-2 font-medium text-right">Paid</th>
                            <th className="py-2 font-medium text-right">Balance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.financial.byCustomer.slice(0, 12).map((row) => (
                            <tr key={row.customerId}>
                              <td className="py-2 font-medium text-[#09172D] truncate max-w-[160px]">{row.customerName}</td>
                              <td className="py-2 text-right tabular-nums">{money(row.invoicedAmount)}</td>
                              <td className="py-2 text-right tabular-nums text-emerald-700">{money(row.recordedPayments)}</td>
                              <td className="py-2 text-right tabular-nums text-slate-600">{money(row.outstandingBalance)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <EmptyBlock message="No customer invoice activity in this period." />
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="text-sm font-bold text-[#09172D] mb-3">Overdue Invoices</h3>
                {data.financial.overdueInvoices.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-slate-500 border-b border-slate-100">
                          <th className="py-2 font-medium">Invoice #</th>
                          <th className="py-2 font-medium">Customer</th>
                          <th className="py-2 font-medium">Due Date</th>
                          <th className="py-2 font-medium text-right">Days Overdue</th>
                          <th className="py-2 font-medium text-right">Total</th>
                          <th className="py-2 font-medium text-right">Balance Due</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.financial.overdueInvoices.map((inv) => (
                          <tr key={inv.invoiceId}>
                            <td className="py-2 font-mono text-[#09172D]">{inv.invoiceNumber}</td>
                            <td className="py-2 text-slate-700">{inv.customerName}</td>
                            <td className="py-2 text-slate-600">{inv.dueDate}</td>
                            <td className="py-2 text-right tabular-nums text-amber-700 font-semibold">{inv.daysOverdue}d</td>
                            <td className="py-2 text-right tabular-nums">{money(inv.total)}</td>
                            <td className="py-2 text-right tabular-nums font-bold text-red-700">{money(inv.balanceDue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyBlock message="No overdue invoices found." />
                )}
              </div>
            </div>
          )}

          {/* SALES & CRM */}
          {tab === 'sales' && data.salesCrm && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-[#09172D]">Filters:</span>
                <select
                  value={filters.source || ''}
                  onChange={(e) => setFilters((f) => ({ ...f, source: e.target.value || undefined }))}
                  className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-[#F4F7FB]"
                >
                  <option value="">All Sources</option>
                  {data.salesCrm.availableSources.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <select
                  value={filters.category || ''}
                  onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value || undefined }))}
                  className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-[#F4F7FB]"
                >
                  <option value="">All Categories</option>
                  {data.salesCrm.availableCategories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <select
                  value={filters.status || ''}
                  onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value || undefined }))}
                  className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-[#F4F7FB]"
                >
                  <option value="">All Statuses</option>
                  {data.salesCrm.availableStatuses.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                {(filters.source || filters.category || filters.status) && (
                  <button
                    type="button"
                    onClick={() => setFilters({})}
                    className="text-xs text-[#087FE8] hover:underline"
                  >
                    Clear filters
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard label="Leads in Period" value={String(data.salesCrm.totalLeadsInPeriod)} note={`${data.salesCrm.convertedLeads} converted · ${data.salesCrm.lostLeads} lost`} />
                <KpiCard label="Lead Conversion Rate" value={formatPct(data.salesCrm.leadConversionRate)} note="Converted / total period leads" />
                <KpiCard label="Avg Response Time" value={data.salesCrm.averageResponseHours === null ? 'N/A' : `${data.salesCrm.averageResponseHours.toFixed(1)}h`} note={`n=${data.salesCrm.responseTimeSampleSize} · ${data.salesCrm.responseTimeNote}`} />
                <KpiCard label="Estimate Approval Rate" value={formatPct(data.salesCrm.estimateApprovalRate)} note={`${data.salesCrm.estimatesApprovedCount} of ${data.salesCrm.estimatesIssuedCount} issued`} />
                <KpiCard label="Avg Estimate Value" value={money(data.salesCrm.averageEstimateValue)} note="Issued estimates in period" />
                <KpiCard label="Customer Retention" value={formatPct(data.salesCrm.customerRetention.retentionRate)} note={`${data.salesCrm.customerRetention.repeatCustomersCount} repeat / ${data.salesCrm.customerRetention.activeCustomersWithJobs} active`} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-[#09172D] mb-3">Lead Sources Performance</h3>
                  {data.salesCrm.leadSources.length > 0 ? (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.salesCrm.leadSources}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="source" tick={{ fontSize: 11, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 12 }} />
                          <Bar dataKey="leads" name="Total Leads" fill="#09172D" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="converted" name="Converted" fill="#087FE8" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <EmptyBlock message="No lead source records for this period." />
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-[#09172D] mb-3">Lead Source Breakdown</h3>
                  {data.salesCrm.leadSources.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-slate-500 border-b border-slate-100">
                            <th className="py-2 font-medium">Source</th>
                            <th className="py-2 font-medium text-right">Leads</th>
                            <th className="py-2 font-medium text-right">Converted</th>
                            <th className="py-2 font-medium text-right">Lost</th>
                            <th className="py-2 font-medium text-right">Rate</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.salesCrm.leadSources.map((s) => (
                            <tr key={s.source}>
                              <td className="py-2 font-medium text-[#09172D]">{s.source}</td>
                              <td className="py-2 text-right tabular-nums">{s.leads}</td>
                              <td className="py-2 text-right tabular-nums text-emerald-700">{s.converted}</td>
                              <td className="py-2 text-right tabular-nums text-slate-500">{s.lost}</td>
                              <td className="py-2 text-right tabular-nums font-semibold">{formatPct(s.conversionRate)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <EmptyBlock message="No leads match your filters." />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* JOBS & TEAM */}
          {tab === 'jobs' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <KpiCard label="Total Jobs" value={String(data.jobsAndTeam.totalJobsInPeriod)} note="In selected range" />
                <KpiCard label="Completed" value={String(data.jobsAndTeam.jobsCompleted)} note="Finished jobs" tone="good" />
                <KpiCard label="In Progress" value={String(data.jobsAndTeam.jobsInProgress)} note="Active workload" />
                <KpiCard label="Overdue" value={String(data.jobsAndTeam.jobsOverdue)} note="Past due date" tone={data.jobsAndTeam.jobsOverdue > 0 ? 'warn' : 'default'} />
                <KpiCard label="Cancellation Rate" value={formatPct(data.jobsAndTeam.cancellationRate)} note={`${data.jobsAndTeam.jobsCancelled} cancelled`} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <p className="text-xs text-slate-500">Average Completion Duration</p>
                  <p className="text-2xl font-bold tabular-nums text-[#09172D] mt-1">
                    {data.jobsAndTeam.averageCompletionHours === null
                      ? 'Unavailable'
                      : `${data.jobsAndTeam.averageCompletionHours.toFixed(1)} hrs`}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Based on {data.jobsAndTeam.completionSampleSize} completed job{data.jobsAndTeam.completionSampleSize === 1 ? '' : 's'} with start/end timestamps.
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <p className="text-xs text-slate-500">Schedule Adherence Rate</p>
                  <p className="text-2xl font-bold tabular-nums text-[#087FE8] mt-1">
                    {formatPct(data.jobsAndTeam.scheduleAdherenceRate)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {data.jobsAndTeam.scheduleAdherenceNote}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#09172D]">Technician Workload Distribution</h3>
                    <p className="text-xs text-slate-500">{data.jobsAndTeam.workloadContextNote}</p>
                  </div>
                </div>
                {data.jobsAndTeam.technicianWorkload.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-slate-500 border-b border-slate-100">
                          <th className="py-2 font-medium">Technician</th>
                          <th className="py-2 font-medium text-right">Assigned</th>
                          <th className="py-2 font-medium text-right">Completed</th>
                          <th className="py-2 font-medium text-right">In Progress</th>
                          <th className="py-2 font-medium text-right">Overdue</th>
                          <th className="py-2 font-medium text-right">Cancelled</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.jobsAndTeam.technicianWorkload.map((w) => (
                          <tr key={w.techKey}>
                            <td className="py-2 font-medium text-[#09172D]">{w.techName}</td>
                            <td className="py-2 text-right tabular-nums">{w.assignedJobs}</td>
                            <td className="py-2 text-right tabular-nums text-emerald-700">{w.completedJobs}</td>
                            <td className="py-2 text-right tabular-nums">{w.inProgressJobs}</td>
                            <td className="py-2 text-right tabular-nums text-amber-700">{w.overdueJobs}</td>
                            <td className="py-2 text-right tabular-nums text-slate-500">{w.cancelledJobs}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyBlock message="No job assignments found in this period." />
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="text-sm font-bold text-[#09172D] mb-3">Material Consumption by Job</h3>
                {data.jobsAndTeam.materialConsumptionByJob.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-slate-500 border-b border-slate-100">
                          <th className="py-2 font-medium">Job #</th>
                          <th className="py-2 font-medium">Title</th>
                          <th className="py-2 font-medium">Category</th>
                          <th className="py-2 font-medium text-right">Line Items</th>
                          <th className="py-2 font-medium text-right">Units Consumed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.jobsAndTeam.materialConsumptionByJob.map((m) => (
                          <tr key={m.jobId}>
                            <td className="py-2 font-mono text-[#09172D]">{m.jobNumber}</td>
                            <td className="py-2 text-slate-700">{m.jobTitle}</td>
                            <td className="py-2 text-slate-600">{m.serviceCategory}</td>
                            <td className="py-2 text-right tabular-nums">{m.itemCount}</td>
                            <td className="py-2 text-right tabular-nums font-semibold">{m.consumedUnits}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyBlock message="No job material consumption recorded for this period." />
                )}
              </div>
            </div>
          )}

          {/* INVENTORY */}
          {tab === 'inventory' && data.inventory && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <KpiCard label="Total Items" value={String(data.inventory.totalItems)} note="Active catalog SKUs" />
                <KpiCard label="Low Stock" value={String(data.inventory.lowStockCount)} note="At/below threshold" tone={data.inventory.lowStockCount > 0 ? 'warn' : 'default'} />
                <KpiCard label="Out of Stock" value={String(data.inventory.outOfStockCount)} note="Needs immediate restock" tone={data.inventory.outOfStockCount > 0 ? 'warn' : 'default'} />
                <KpiCard label="Est. Stock Valuation" value={money(data.inventory.estimatedStockValuation)} note="NOT profit — qty × unit cost" />
                <KpiCard label="Received PO Spend" value={money(data.inventory.actualReceivedPoSpend)} note={`${data.inventory.replenishmentFrequency.receivedOrdersInPeriod} POs received`} tone="good" />
              </div>

              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-start gap-2">
                <Info className="h-4 w-4 text-[#087FE8] shrink-0 mt-0.5" />
                <span>{data.inventory.valuationNote}</span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-[#09172D] mb-3">Frequently Used Materials</h3>
                  {data.inventory.frequentlyUsedMaterials.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-slate-500 border-b border-slate-100">
                            <th className="py-2 font-medium">Item</th>
                            <th className="py-2 font-medium">SKU</th>
                            <th className="py-2 font-medium text-right">Consumed</th>
                            <th className="py-2 font-medium text-right">Issued</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.inventory.frequentlyUsedMaterials.map((m) => (
                            <tr key={m.itemId}>
                              <td className="py-2 font-medium text-[#09172D]">{m.itemName}</td>
                              <td className="py-2 font-mono text-slate-500">{m.sku}</td>
                              <td className="py-2 text-right tabular-nums font-semibold">{m.consumedQty} {m.unit}</td>
                              <td className="py-2 text-right tabular-nums text-slate-600">{m.issuedQty}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <EmptyBlock message="No material usage recorded in this period." />
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-[#09172D] mb-3">Supplier Purchasing</h3>
                  {data.inventory.supplierPurchasing.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-slate-500 border-b border-slate-100">
                            <th className="py-2 font-medium">Supplier</th>
                            <th className="py-2 font-medium text-right">POs</th>
                            <th className="py-2 font-medium text-right">Ordered</th>
                            <th className="py-2 font-medium text-right">Received</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.inventory.supplierPurchasing.map((s) => (
                            <tr key={s.supplierId}>
                              <td className="py-2 font-medium text-[#09172D]">{s.supplierName}</td>
                              <td className="py-2 text-right tabular-nums">{s.poCount}</td>
                              <td className="py-2 text-right tabular-nums">{money(s.orderedTotal)}</td>
                              <td className="py-2 text-right tabular-nums font-semibold text-emerald-700">{money(s.receivedTotal)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <EmptyBlock message="No supplier purchase orders in this period." />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-[#09172D] mb-3">Stock Movements Summary</h3>
                  {data.inventory.stockMovementsSummary.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-slate-500 border-b border-slate-100">
                            <th className="py-2 font-medium">Movement Type</th>
                            <th className="py-2 font-medium text-right">Events</th>
                            <th className="py-2 font-medium text-right">Total Units</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.inventory.stockMovementsSummary.map((mv) => (
                            <tr key={mv.type}>
                              <td className="py-2 font-medium text-[#09172D]">{mv.type}</td>
                              <td className="py-2 text-right tabular-nums">{mv.count}</td>
                              <td className="py-2 text-right tabular-nums font-semibold">{mv.totalUnits}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <EmptyBlock message="No stock movements logged in this period." />
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-[#09172D] mb-3">Low-Stock Watchlist</h3>
                  {data.inventory.lowStockItems.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-slate-500 border-b border-slate-100">
                            <th className="py-2 font-medium">Item</th>
                            <th className="py-2 font-medium text-right">Available</th>
                            <th className="py-2 font-medium text-right">Min</th>
                            <th className="py-2 font-medium text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.inventory.lowStockItems.map((it) => (
                            <tr key={it.itemId}>
                              <td className="py-2 font-medium text-[#09172D]">{it.itemName}</td>
                              <td className="py-2 text-right tabular-nums font-semibold text-amber-700">{it.availableQty}</td>
                              <td className="py-2 text-right tabular-nums text-slate-500">{it.minThreshold}</td>
                              <td className="py-2 text-right text-slate-600">{it.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <EmptyBlock message="All active inventory items are above minimum thresholds." />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* MARKETING */}
          {tab === 'marketing' && data.marketing && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <KpiCard label="Total Campaigns" value={String(data.marketing.totalCampaigns)} note="All org campaigns" />
                <KpiCard label="Active Campaigns" value={String(data.marketing.activeCampaigns)} note="Currently active" />
                <KpiCard label="Website Leads" value={String(data.marketing.websiteGeneratedLeads)} note="Captured in period" />
                <KpiCard label="Re-engaged Contacts" value={String(data.marketing.reEngagementContactsCount)} note="Returning enquiries" />
                <KpiCard label="Unsubscribe Rate" value={formatPct(data.marketing.unsubscribeRate)} note={`${data.marketing.unsubscribedCount} of ${data.marketing.totalPreferencesTracked} tracked`} />
              </div>

              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-start gap-2">
                <Info className="h-4 w-4 text-[#087FE8] shrink-0 mt-0.5" />
                <span>
                  <span className="font-semibold">Delivery Verification Policy: </span>
                  {data.marketing.deliveryTruthNote}
                </span>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="text-sm font-bold text-[#09172D] mb-4">
                  Message Delivery Funnel (Attempted vs Accepted vs Confirmed Delivered)
                </h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={[
                        { stage: 'Attempted', count: data.marketing.deliveryBreakdown.attempted },
                        { stage: 'Accepted', count: data.marketing.deliveryBreakdown.accepted },
                        { stage: 'Confirmed Delivered', count: data.marketing.deliveryBreakdown.delivered },
                        { stage: 'Bounced', count: data.marketing.deliveryBreakdown.bounced },
                        { stage: 'Failed', count: data.marketing.deliveryBreakdown.failed },
                      ]}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" name="Messages" fill="#087FE8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[11px] text-slate-500 mt-2">
                  Skipped before send: {data.marketing.deliveryBreakdown.skippedNoConsent} no consent ·{' '}
                  {data.marketing.deliveryBreakdown.skippedSuppressed} suppressed ·{' '}
                  {data.marketing.deliveryBreakdown.skippedUnsubscribed} unsubscribed.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="text-sm font-bold text-[#09172D] mb-3">Campaigns</h3>
                {data.marketing.campaigns.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-slate-500 border-b border-slate-100">
                          <th className="py-2 font-medium">Campaign</th>
                          <th className="py-2 font-medium">Channel</th>
                          <th className="py-2 font-medium">Status</th>
                          <th className="py-2 font-medium">Delivery Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.marketing.campaigns.map((c) => (
                          <tr key={c.id}>
                            <td className="py-2 font-medium text-[#09172D]">{c.name}</td>
                            <td className="py-2 text-slate-600">{c.channel}</td>
                            <td className="py-2 text-slate-600">{c.status}</td>
                            <td className="py-2 text-slate-600">{c.deliveryStatus}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyBlock message="No marketing campaigns created yet." />
                )}
              </div>
            </div>
          )}

          {/* FORECASTS (Optional Opt-In) */}
          {tab === 'forecasts' && data.forecasts && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h2 className="text-sm font-bold text-[#09172D]">
                    Optional Scenario Forecasting (Estimates Only)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Simple run-rate projections derived strictly from your historical records. Not guaranteed outcomes.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#09172D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showForecasts}
                    onChange={(e) => setShowForecasts(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#087FE8]"
                  />
                  Enable Scenario Estimates
                </label>
              </div>

              {!showForecasts ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center">
                  <LineChart className="h-8 w-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-[#09172D]">Forecasting is off by default</p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                    Toggle "Enable Scenario Estimates" above to view clearly labeled historical run-rate
                    estimates for leads, workload, inventory replenishment, and cash-flow scenarios.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {[
                    data.forecasts.leadVolume,
                    data.forecasts.workload,
                    data.forecasts.inventoryReplenishment,
                    data.forecasts.cashFlowScenarios,
                  ].map((fc) => (
                    <div key={fc.label} className="bg-white border border-amber-200 rounded-2xl p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-[#09172D]">{fc.label}</h3>
                          <p className="text-[11px] text-slate-500">
                            Based on {fc.historicalPeriodLabel} ({fc.dataPointsUsed} data point{fc.dataPointsUsed === 1 ? '' : 's'})
                          </p>
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                          Estimate Only
                        </span>
                      </div>

                      {fc.available ? (
                        <>
                          <div className="flex items-baseline gap-2">
                            <span className="text-2xl font-bold tabular-nums text-[#09172D]">
                              {fc.unit === 'currency'
                                ? money(fc.projectedValue)
                                : `${fc.projectedValue ?? 0} ${fc.unit}`}
                            </span>
                            {fc.lowScenario !== undefined && fc.highScenario !== undefined && fc.lowScenario !== null && fc.highScenario !== null && (
                              <span className="text-xs text-slate-500 tabular-nums">
                                (Range:{' '}
                                {fc.unit === 'currency'
                                  ? `${money(fc.lowScenario)} – ${money(fc.highScenario)}`
                                  : `${fc.lowScenario} – ${fc.highScenario}`}
                                )
                              </span>
                            )}
                          </div>
                          {fc.items && fc.items.length > 0 && (
                            <ul className="text-xs text-slate-700 space-y-1 bg-[#F4F7FB] rounded-xl p-3">
                              {fc.items.map((it, i) => (
                                <li key={i} className="flex items-center justify-between">
                                  <span className="font-medium">{it.label}</span>
                                  <span className="tabular-nums text-slate-600">{it.value} · {it.note}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </>
                      ) : (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                          Unavailable — insufficient historical data in this reporting period.
                        </div>
                      )}

                      <div className="text-[11px] text-slate-500 space-y-1 pt-2 border-t border-slate-100">
                        <p className="font-semibold text-slate-700">Assumptions:</p>
                        <ul className="list-disc pl-4 space-y-0.5">
                          {fc.assumptions.map((a, i) => (
                            <li key={i}>{a}</li>
                          ))}
                        </ul>
                        <p className="italic pt-1 text-amber-800">{fc.disclaimer}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* AI BUSINESS INTELLIGENCE ASSISTANT */}
          {tab === 'ai' && !data.isRedactedForTechnician && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-[#087FE8]" />
                  <div>
                    <h2 className="text-sm font-bold text-[#09172D]">AI Business Intelligence Analyst</h2>
                    <p className="text-xs text-slate-500">
                      Grounded strictly in your authorized metrics for {data.dateRange.label}. Separates confirmed facts from recommendations and discloses missing data.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {AI_QUICK_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleRunAiQuery(p)}
                      className="text-left text-[11px] px-3 py-1.5 rounded-lg bg-[#F4F7FB] border border-slate-200 text-slate-700 hover:border-[#087FE8] hover:text-[#09172D] transition disabled:opacity-50"
                    >
                      {p}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleRunAiQuery();
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    value={aiQuestion}
                    onChange={(e) => setAiQuestion(e.target.value)}
                    placeholder="Ask a question about this reporting period..."
                    className="flex-1 text-sm px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#087FE8]/30 focus:border-[#087FE8]"
                  />
                  <button
                    type="submit"
                    disabled={aiLoading}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#087FE8] text-white text-sm font-semibold hover:bg-[#0669c2] disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {aiLoading ? 'Analyzing...' : 'Ask Analyst'}
                  </button>
                </form>

                {aiError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                    {aiError}
                  </div>
                )}
              </div>

              {aiResult && (
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <p className="text-xs font-semibold text-[#087FE8]">
                        Reporting Period: {aiResult.reportingPeriod}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Cited categories: {aiResult.dataCategories.join(', ') || 'None specified'}
                      </p>
                    </div>
                  </div>

                  <p className="text-sm text-[#09172D] leading-relaxed">{aiResult.answer}</p>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200">
                      <h4 className="text-xs font-bold text-emerald-900 mb-2">Confirmed Facts</h4>
                      <ul className="space-y-1.5 text-xs text-emerald-900 list-disc pl-4">
                        {aiResult.facts.length > 0 ? (
                          aiResult.facts.map((f, i) => <li key={i}>{f}</li>)
                        ) : (
                          <li>No specific verified facts returned.</li>
                        )}
                      </ul>
                    </div>

                    <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200">
                      <h4 className="text-xs font-bold text-blue-900 mb-2">Recommendations</h4>
                      <ul className="space-y-1.5 text-xs text-blue-900 list-disc pl-4">
                        {aiResult.recommendations.length > 0 ? (
                          aiResult.recommendations.map((r, i) => <li key={i}>{r}</li>)
                        ) : (
                          <li>No recommendations generated.</li>
                        )}
                      </ul>
                    </div>

                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                      <h4 className="text-xs font-bold text-amber-900 mb-2">Missing / Incomplete Data</h4>
                      <ul className="space-y-1.5 text-xs text-amber-900 list-disc pl-4">
                        {aiResult.missingDataNotes.length > 0 ? (
                          aiResult.missingDataNotes.map((m, i) => <li key={i}>{m}</li>)
                        ) : (
                          <li>No additional gaps reported.</li>
                        )}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SAVED REPORTS, REMINDERS & AUDIT LOGS */}
          {tab === 'saved' && canExport && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form onSubmit={handleSaveConfig} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Bookmark className="h-4 w-4 text-[#087FE8]" />
                    <h3 className="text-sm font-bold text-[#09172D]">Save Current Configuration</h3>
                  </div>
                  <p className="text-xs text-slate-500">
                    Saves period ({period}) and current filters for one-click reload.
                  </p>
                  <input
                    type="text"
                    required
                    value={cfgName}
                    onChange={(e) => setCfgName(e.target.value)}
                    placeholder="e.g. Monthly Executive Review"
                    className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                  />
                  <input
                    type="text"
                    value={cfgDesc}
                    onChange={(e) => setCfgDesc(e.target.value)}
                    placeholder="Optional description"
                    className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#087FE8] text-white text-xs font-semibold hover:bg-[#0669c2]"
                  >
                    Save Configuration
                  </button>
                </form>

                <form onSubmit={handleCreateReminder} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-[#087FE8]" />
                    <h3 className="text-sm font-bold text-[#09172D]">Schedule Report Reminder</h3>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Stored as an in-app review reminder. Automated outbound email digests require a configured server cron/email provider.
                  </p>
                  <input
                    type="text"
                    required
                    value={remTitle}
                    onChange={(e) => setRemTitle(e.target.value)}
                    placeholder="e.g. Close-of-Month Receivables Review"
                    className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={remFreq}
                      onChange={(e) => setRemFreq(e.target.value as AnalyticsReportReminder['frequency'])}
                      className="text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white"
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly</option>
                      <option value="monthly">Monthly</option>
                      <option value="quarterly">Quarterly</option>
                      <option value="annual">Annual</option>
                    </select>
                    <input
                      type="date"
                      required
                      value={remDate}
                      onChange={(e) => setRemDate(e.target.value)}
                      className="text-xs border border-slate-200 rounded-lg px-3 py-2"
                    />
                  </div>
                  <input
                    type="text"
                    value={remNote}
                    onChange={(e) => setRemNote(e.target.value)}
                    placeholder="Recipient or team note (optional)"
                    className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-[#09172D] text-white text-xs font-semibold hover:bg-[#102546]"
                  >
                    Create Reminder
                  </button>
                </form>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-[#09172D] mb-3">Saved Configurations</h3>
                  {configsLoading ? (
                    <p className="text-xs text-slate-500">Loading...</p>
                  ) : configs.length === 0 ? (
                    <EmptyBlock message="No saved report configurations yet." />
                  ) : (
                    <div className="space-y-2">
                      {configs.map((cfg) => (
                        <div key={cfg.id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#F4F7FB] border border-slate-200">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#09172D] truncate">{cfg.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {cfg.period} · {cfg.section} · by {cfg.createdByName}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => applyConfig(cfg)}
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-[#087FE8] hover:bg-blue-50"
                            >
                              Load
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteConfig(cfg.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                              aria-label="Delete configuration"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-[#09172D] mb-3">Active Reminders</h3>
                  {reminders.length === 0 ? (
                    <EmptyBlock message="No report reminders scheduled." />
                  ) : (
                    <div className="space-y-2">
                      {reminders.map((rem) => (
                        <div key={rem.id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#F4F7FB] border border-slate-200">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#09172D] truncate">{rem.title}</p>
                            <p className="text-[11px] text-slate-500">
                              {rem.frequency} · next {rem.nextRunDate}{rem.recipientNote ? ` · ${rem.recipientNote}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteReminder(rem.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                            aria-label="Delete reminder"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <div className="flex items-center gap-2 mb-3">
                  <FileText className="h-4 w-4 text-slate-500" />
                  <h3 className="text-sm font-bold text-[#09172D]">Analytics Export & Configuration Audit Log</h3>
                </div>
                {auditLogs.length === 0 ? (
                  <EmptyBlock message="No export, config, or AI audit logs recorded yet." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-slate-500 border-b border-slate-100">
                          <th className="py-2 font-medium">When</th>
                          <th className="py-2 font-medium">Actor</th>
                          <th className="py-2 font-medium">Action</th>
                          <th className="py-2 font-medium">Summary</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {auditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2 text-slate-500 whitespace-nowrap">
                              {log.createdAtIso ? log.createdAtIso.slice(0, 16).replace('T', ' ') : ''}
                            </td>
                            <td className="py-2 text-[#09172D] font-medium whitespace-nowrap">
                              {log.actorName} ({log.actorRole})
                            </td>
                            <td className="py-2 font-mono text-[11px] text-[#087FE8]">{log.action}</td>
                            <td className="py-2 text-slate-700">{log.summary}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  note,
  tone = 'default',
}: {
  label: string;
  value: string;
  note: string;
  tone?: 'default' | 'good' | 'warn' | 'muted';
}) {
  const valueClass =
    tone === 'good'
      ? 'text-emerald-700'
      : tone === 'warn'
        ? 'text-amber-700'
        : tone === 'muted'
          ? 'text-slate-500'
          : 'text-[#09172D]';

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
      <p className="text-[11px] font-medium text-slate-500 truncate">{label}</p>
      <p className={`text-xl font-bold tabular-nums mt-1 ${valueClass}`}>{value}</p>
      <p className="text-[11px] text-slate-400 mt-1 truncate">{note}</p>
    </div>
  );
}

function EmptyBlock({ message }: { message: string }) {
  return (
    <div className="py-8 text-center text-xs text-slate-500 bg-[#F4F7FB] rounded-xl border border-dashed border-slate-200">
      {message}
    </div>
  );
}
