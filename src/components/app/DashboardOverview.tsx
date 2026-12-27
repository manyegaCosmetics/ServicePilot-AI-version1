import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { ArrowRight, Database, Sparkles } from 'lucide-react';
import { calculateBalanceDue, fromCents, isInvoiceOverdue, toCents } from '../../lib/finance';
import { formatCurrency, formatDateString, formatTimestamp } from '../../lib/format';
import {
  formatDateTimeInTimeZone,
  isJobOverdue,
  todayInTimeZone,
} from '../../lib/scheduling';
import type {
  Activity,
  AppSection,
  Appointment,
  Customer,
  Estimate,
  Invoice,
  Job,
  Lead,
  Membership,
  Organization,
} from '../../types/domain';
import { StatusText } from '../BrandUI';

export function DashboardOverview({
  org,
  customers,
  leads,
  jobs,
  appointments,
  estimates,
  invoices,
  activities,
  members,
  canLoadDemo,
  demoLoading,
  onLoadDemo,
  onNavigate,
}: {
  org: Organization;
  customers: Customer[];
  leads: Lead[];
  jobs: Job[];
  appointments: Appointment[];
  estimates: Estimate[];
  invoices: Invoice[];
  activities: Activity[];
  members: Membership[];
  canLoadDemo: boolean;
  demoLoading: boolean;
  onLoadDemo: () => void;
  onNavigate: (s: AppSection) => void;
}) {
  const tz = org.timeZone || 'America/Chicago';
  const todayTz = todayInTimeZone(tz);

  const jobsScheduledToday = jobs.filter(
    (j) => j.scheduledDate === todayTz && j.status !== 'Cancelled'
  ).length;
  const jobsInProgressCount = jobs.filter((j) =>
    ['In Progress', 'Dispatched'].includes(j.status)
  ).length;
  const overdueJobsCount = jobs.filter((j) => isJobOverdue(j, tz)).length;
  const completedJobsCount = jobs.filter((j) => j.status === 'Completed').length;

  const activeJobsCount = jobs.filter((j) =>
    ['New', 'Pending', 'Scheduled', 'Dispatched', 'In Progress', 'On Hold'].includes(j.status)
  ).length;
  const awaitingApprovalCount = estimates.filter((e) =>
    ['Sent', 'Viewed'].includes(e.status)
  ).length;
  const nonDraftEstimates = estimates.filter((e) => e.status !== 'Draft');
  const wonEstimatesCount = estimates.filter((e) =>
    ['Approved', 'Converted'].includes(e.status)
  ).length;
  const estimateConversionRate =
    nonDraftEstimates.length > 0
      ? Math.round((wonEstimatesCount / nonDraftEstimates.length) * 100)
      : 0;

  const upcomingAppts = appointments
    .filter((a) => ['Scheduled', 'Confirmed', 'En Route'].includes(a.status))
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));

  const activeInvoices = invoices.filter((i) => i.status !== 'Void');
  const totalInvoicedAmount = fromCents(
    activeInvoices.reduce((sum, i) => sum + toCents(i.total), 0)
  );
  const totalRecordedPayments = fromCents(
    activeInvoices.reduce((sum, i) => sum + toCents(i.amountPaid), 0)
  );
  const outstandingAmount = fromCents(
    activeInvoices.reduce(
      (sum, i) => sum + toCents(calculateBalanceDue(i.total, i.amountPaid)),
      0
    )
  );
  const outstandingCount = activeInvoices.filter(
    (i) => toCents(calculateBalanceDue(i.total, i.amountPaid)) > 0
  ).length;
  const overdueInvoicesCount = activeInvoices.filter((i) => isInvoiceOverdue(i, todayTz)).length;
  const hasDemo =
    customers.some((c) => c.isDemo) ||
    jobs.some((j) => j.isDemo) ||
    invoices.some((i) => i.isDemo);

  const workloadRows = useMemo(() => {
    const activeJobs = jobs.filter(
      (j) => !['Completed', 'Cancelled'].includes(j.status)
    );
    return members
      .filter((m) => m.status !== 'Suspended')
      .map((m) => {
        const assigned = activeJobs.filter(
          (j) =>
            (j.assignedTechIds || []).includes(m.userId) ||
            (m.displayName && (j.assignedTechName || '').toLowerCase().includes(m.displayName.toLowerCase()))
        );
        return {
          id: m.userId,
          name: m.displayName,
          role: m.role,
          count: assigned.length,
          todayCount: assigned.filter((j) => j.scheduledDate === todayTz).length,
          inProgress: assigned.filter((j) => ['In Progress', 'Dispatched'].includes(j.status)).length,
        };
      })
      .sort((a, b) => b.count - a.count);
  }, [jobs, members, todayTz]);

  const weeklyChartData = useMemo(() => {
    const [y, m, d] = todayTz.split('-').map(Number);
    const days = Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(Date.UTC(y, m - 1, d + (i - 2)));
      const iso = dt.toISOString().slice(0, 10);
      const label = formatDateString(iso, org.dateFormat).slice(0, 5);
      const jobCount = jobs.filter((j) => j.scheduledDate === iso && j.status !== 'Cancelled').length;
      const apptCount = appointments.filter((a) => a.date === iso && a.status !== 'Cancelled').length;
      return { day: label, Jobs: jobCount, Appointments: apptCount };
    });
    return days;
  }, [jobs, appointments, org.dateFormat, todayTz]);

  const isEmpty =
    customers.length === 0 &&
    leads.length === 0 &&
    jobs.length === 0 &&
    estimates.length === 0 &&
    invoices.length === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">
            {org.name}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {org.city ? `${org.city}, ` : ''}
            {org.state}, {org.country} · {org.timeZone} · {org.currency}
            {hasDemo ? ' · Includes clearly labelled demonstration data' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => onNavigate('ai')}
            className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-200 hover:border-[#087FE8] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#087FE8]" />
            Ask AI Assistant
          </button>
          <button
            onClick={() => onNavigate('jobs')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            Manage Jobs
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {isEmpty && canLoadDemo && !org.demoDataLoaded && (
        <div className="bg-[#09172D] text-white rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <Database className="w-5 h-5 text-[#35B6FF] mt-0.5 shrink-0" />
            <div>
              <h3 className="text-base font-semibold">Start with clearly labelled demonstration data</h3>
              <p className="text-sm text-slate-300 mt-1 max-w-2xl">
                Populate sample Texas HVAC customers, leads, jobs, an appointment, an estimate, and an invoice (all fictional, marked as demo records) so you can explore every workflow immediately.
              </p>
            </div>
          </div>
          <button
            onClick={onLoadDemo}
            disabled={demoLoading}
            className="px-4 py-2.5 text-sm font-semibold text-[#09172D] bg-[#35B6FF] hover:bg-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {demoLoading ? 'Loading sample records...' : 'Load Texas Demo Data'}
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          {
            label: 'Total Customers',
            value: String(customers.length),
            sub: `${customers.filter((c) => c.status === 'Active').length} active accounts`,
            target: 'customers' as AppSection,
          },
          {
            label: 'Active Jobs',
            value: String(activeJobsCount),
            sub: `${completedJobsCount} completed`,
            target: 'jobs' as AppSection,
          },
          {
            label: 'Awaiting Approval',
            value: String(awaitingApprovalCount),
            sub: `${estimates.length} total · ${estimateConversionRate}% won`,
            target: 'estimates' as AppSection,
          },
          {
            label: 'Upcoming Appointments',
            value: String(upcomingAppts.length),
            sub: upcomingAppts[0]
              ? `Next: ${formatDateString(upcomingAppts[0].date, org.dateFormat)}`
              : 'No visits queued',
            target: 'appointments' as AppSection,
          },
          {
            label: 'Outstanding Balance',
            value: formatCurrency(outstandingAmount, org.currency),
            sub: `${outstandingCount} open · ${overdueInvoicesCount} overdue`,
            target: 'invoices' as AppSection,
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            onClick={() => onNavigate(kpi.target)}
            className="text-left bg-white border border-slate-200 hover:border-[#087FE8]/60 rounded-xl p-5 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
            <p className="text-2xl font-bold text-[#09172D] mt-2 tabular-nums truncate">
              {kpi.value}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">{kpi.sub}</p>
          </button>
        ))}
      </div>

      {/* Phase 4 Financial Snapshot */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Invoiced (excl. Void)',
            value: formatCurrency(totalInvoicedAmount, org.currency),
            tone: 'text-[#09172D]',
            note: `${activeInvoices.length} active`,
            target: 'invoices' as AppSection,
          },
          {
            label: 'Recorded Payments (Manual)',
            value: formatCurrency(totalRecordedPayments, org.currency),
            tone: 'text-emerald-700',
            note: 'Ledger entries',
            target: 'invoices' as AppSection,
          },
          {
            label: 'Estimate Conversion Rate',
            value: `${estimateConversionRate}%`,
            tone: 'text-[#087FE8]',
            note: `${wonEstimatesCount} of ${nonDraftEstimates.length} sent`,
            target: 'estimates' as AppSection,
          },
          {
            label: 'Overdue Invoices',
            value: String(overdueInvoicesCount),
            tone: overdueInvoicesCount > 0 ? 'text-red-700' : 'text-emerald-700',
            note: overdueInvoicesCount > 0 ? 'Follow up required' : 'All current',
            target: 'invoices' as AppSection,
          },
        ].map((stat) => (
          <button
            key={stat.label}
            onClick={() => onNavigate(stat.target)}
            className="text-left bg-white border border-slate-200 hover:border-[#087FE8]/60 rounded-xl px-5 py-4 transition-colors cursor-pointer"
          >
            <p className="text-xs text-slate-500">{stat.label}</p>
            <div className="flex items-baseline justify-between mt-1 gap-2">
              <span className={`text-xl font-bold tabular-nums truncate ${stat.tone}`}>{stat.value}</span>
              <span className="text-[11px] text-slate-400 whitespace-nowrap">{stat.note}</span>
            </div>
          </button>
        ))}
      </div>

      {/* Phase 3 Dispatch Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Scheduled Today', value: jobsScheduledToday, tone: 'text-[#087FE8]', note: tz },
          { label: 'In Progress / Dispatched', value: jobsInProgressCount, tone: 'text-[#09172D]', note: 'Active field work' },
          { label: 'Overdue Jobs', value: overdueJobsCount, tone: overdueJobsCount > 0 ? 'text-red-700' : 'text-emerald-700', note: overdueJobsCount > 0 ? 'Needs rescheduling' : 'On track' },
          { label: 'Completed Jobs', value: completedJobsCount, tone: 'text-emerald-700', note: 'All time in org' },
        ].map((stat) => (
          <button
            key={stat.label}
            onClick={() => onNavigate('jobs')}
            className="text-left bg-white border border-slate-200 hover:border-[#087FE8]/60 rounded-xl px-5 py-4 transition-colors cursor-pointer"
          >
            <p className="text-xs text-slate-500">{stat.label}</p>
            <div className="flex items-baseline justify-between mt-1">
              <span className={`text-xl font-bold tabular-nums ${stat.tone}`}>{stat.value}</span>
              <span className="text-[11px] text-slate-400 truncate ml-2">{stat.note}</span>
            </div>
          </button>
        ))}
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-semibold text-[#09172D]">Weekly Business Activity</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Scheduled jobs and appointments across the current 7-day window
              </p>
            </div>
            <button
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
            >
              View Reports
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyChartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #CBD5E1',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="Jobs" fill="#09172D" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Appointments" fill="#087FE8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-[#09172D]">Recent Activity</h2>
            <span className="text-xs text-slate-500">{activities.length} logged</span>
          </div>
          {activities.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              Actions across customers, leads, jobs, estimates, and invoices appear here automatically.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 overflow-y-auto max-h-64">
              {activities.slice(0, 12).map((act) => (
                <li key={act.id} className="py-3 text-sm">
                  <p className="text-[#09172D] leading-snug">{act.message}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {act.actorName} · {formatTimestamp(act.createdAt, org.dateFormat, org.timeZone)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Upcoming appointments & Open Leads snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-[#09172D]">Upcoming Appointments</h2>
            <button
              onClick={() => onNavigate('appointments')}
              className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
            >
              Open Calendar
            </button>
          </div>
          {upcomingAppts.length === 0 ? (
            <p className="text-sm text-slate-500 py-6">No upcoming appointments scheduled yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {upcomingAppts.slice(0, 5).map((a) => (
                <div key={a.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[#09172D] truncate">{a.title}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {a.customerName} ·{' '}
                      {a.startAtUtc
                        ? formatDateTimeInTimeZone(a.startAtUtc, org.dateFormat, tz)
                        : `${formatDateString(a.date, org.dateFormat)} at ${a.startTime}`}
                    </p>
                  </div>
                  <StatusText status={a.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#09172D]">Lead Conversion Pipeline</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {leads.length > 0
                  ? `${Math.round((leads.filter((l) => l.status === 'Converted').length / leads.length) * 100)}% converted (${leads.filter((l) => l.status === 'Converted').length} of ${leads.length})`
                  : 'No leads recorded yet'}
              </p>
            </div>
            <button
              onClick={() => onNavigate('leads')}
              className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
            >
              Open Pipeline
            </button>
          </div>
          {leads.length === 0 ? (
            <p className="text-sm text-slate-500 py-6">
              Add your first lead to track enquiries through New, Contacted, Qualified, Estimate Sent, and Converted stages.
            </p>
          ) : (
            <div className="space-y-3">
              {(['New', 'Contacted', 'Qualified', 'Estimate Sent', 'Converted', 'Lost'] as const).map((stage) => {
                const count = leads.filter((l) => l.status === stage).length;
                const pct = leads.length > 0 ? Math.round((count / leads.length) * 100) : 0;
                return (
                  <div key={stage} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <StatusText status={stage} />
                      <span className="tabular-nums text-slate-600 font-medium">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-[#F4F7FB] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          stage === 'Converted'
                            ? 'bg-emerald-600'
                            : stage === 'Lost'
                              ? 'bg-slate-400'
                              : 'bg-[#087FE8]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Technician Workload Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#09172D]">Technician Workload</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Active non-completed jobs currently assigned per team member
            </p>
          </div>
          <button
            onClick={() => onNavigate('team')}
            className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
          >
            Manage Team
          </button>
        </div>
        {workloadRows.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">Add team members in Team &amp; Technicians to track workload.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs font-semibold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-4">Team Member</th>
                  <th className="py-2 px-4">Role</th>
                  <th className="py-2 px-4 text-right">Today</th>
                  <th className="py-2 px-4 text-right">In Progress</th>
                  <th className="py-2 pl-4 text-right">Total Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workloadRows.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-4 font-medium text-[#09172D]">{row.name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-500">{row.role}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-xs text-[#087FE8] font-semibold">
                      {row.todayCount}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-xs text-slate-700">
                      {row.inProgress}
                    </td>
                    <td className="py-2.5 pl-4 text-right tabular-nums text-xs font-bold text-[#09172D]">
                      {row.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
