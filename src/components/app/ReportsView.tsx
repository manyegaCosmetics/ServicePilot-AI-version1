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
import { Download } from 'lucide-react';
import {
  calculateBalanceDue,
  fromCents,
  isInvoiceOverdue,
  toCents,
} from '../../lib/finance';
import { downloadCsv, formatCurrency } from '../../lib/format';
import { todayInTimeZone } from '../../lib/scheduling';
import type { Estimate, Invoice, Job, Lead, Organization } from '../../types/domain';

export function ReportsView({
  org,
  leads,
  jobs,
  estimates,
  invoices,
}: {
  org: Organization;
  leads: Lead[];
  jobs: Job[];
  estimates: Estimate[];
  invoices: Invoice[];
}) {
  const todayTz = todayInTimeZone(org.timeZone || 'America/Chicago');

  const jobData = useMemo(
    () =>
      ['New', 'Scheduled', 'Dispatched', 'In Progress', 'On Hold', 'Completed', 'Cancelled'].map(
        (status) => ({
          status,
          count: jobs.filter((j) => j.status === status).length,
        })
      ),
    [jobs]
  );

  const leadData = useMemo(
    () =>
      ['New', 'Contacted', 'Qualified', 'Estimate Sent', 'Converted', 'Lost'].map((status) => ({
        status,
        count: leads.filter((l) => l.status === status).length,
      })),
    [leads]
  );

  const estimateData = useMemo(
    () =>
      (['Draft', 'Sent', 'Viewed', 'Approved', 'Rejected', 'Expired', 'Converted'] as const).map(
        (status) => ({
          status,
          count: estimates.filter((e) =>
            status === 'Rejected'
              ? e.status === 'Rejected' || e.status === 'Declined'
              : e.status === status
          ).length,
        })
      ),
    [estimates]
  );

  const invoiceData = useMemo(
    () =>
      (['Draft', 'Sent', 'Partially Paid', 'Paid', 'Overdue', 'Void'] as const).map((status) => ({
        status,
        count: invoices.filter((i) => {
          const eff = isInvoiceOverdue(i, todayTz) ? 'Overdue' : i.status;
          return eff === status;
        }).length,
      })),
    [invoices, todayTz]
  );

  const activeInvoices = invoices.filter((i) => i.status !== 'Void');
  const voidedCount = invoices.length - activeInvoices.length;
  const billed = fromCents(activeInvoices.reduce((s, i) => s + toCents(i.total), 0));
  const collected = fromCents(activeInvoices.reduce((s, i) => s + toCents(i.amountPaid), 0));
  const outstanding = fromCents(
    activeInvoices.reduce((s, i) => s + toCents(calculateBalanceDue(i.total, i.amountPaid)), 0)
  );
  const overdueCount = activeInvoices.filter((i) => isInvoiceOverdue(i, todayTz)).length;

  const awaitingApproval = estimates.filter((e) => e.status === 'Sent' || e.status === 'Viewed').length;
  const nonDraftEst = estimates.filter((e) => e.status !== 'Draft');
  const wonEst = estimates.filter((e) => e.status === 'Approved' || e.status === 'Converted').length;
  const conversionRate = nonDraftEst.length > 0 ? Math.round((wonEst / nonDraftEst.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">Reports</h1>
          <p className="text-sm text-slate-600">
            Decimal-safe financial and operational metrics from your organization&apos;s Cloud Firestore records
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() =>
              downloadCsv(
                'servicepilot-estimates.csv',
                estimates.map((e) => ({
                  EstimateNumber: e.estimateNumber,
                  Customer: e.customerName,
                  Title: e.serviceTitle,
                  Subtotal: e.subtotal,
                  DiscountTotal: e.discountTotal ?? 0,
                  TaxableAmount: e.taxableAmount ?? e.subtotal,
                  Tax: e.taxAmount,
                  Total: e.total,
                  Status: e.status,
                  ValidUntil: e.validUntil || '',
                  RespondedBy: e.respondedByName || '',
                }))
              )
            }
            disabled={estimates.length === 0}
            className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-300 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Estimates CSV
          </button>
          <button
            onClick={() =>
              downloadCsv(
                'servicepilot-jobs.csv',
                jobs.map((j) => ({
                  JobNumber: j.jobNumber,
                  Title: j.title,
                  Customer: j.customerName,
                  Priority: j.priority,
                  Status: j.status,
                  ScheduledDate: j.scheduledDate || '',
                  Technician: j.assignedTechName || '',
                }))
              )
            }
            disabled={jobs.length === 0}
            className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-300 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Jobs CSV
          </button>
          <button
            onClick={() =>
              downloadCsv(
                'servicepilot-invoices.csv',
                invoices.map((i) => ({
                  InvoiceNumber: i.invoiceNumber,
                  Customer: i.customerName,
                  Subtotal: i.subtotal,
                  DiscountTotal: i.discountTotal ?? 0,
                  Tax: i.taxAmount,
                  Total: i.total,
                  RecordedPaid: i.amountPaid,
                  BalanceDue: i.status === 'Void' ? 0 : calculateBalanceDue(i.total, i.amountPaid),
                  Status: isInvoiceOverdue(i, todayTz) ? 'Overdue' : i.status,
                  DueDate: i.dueDate || '',
                  VoidReason: i.voidReason || '',
                }))
              )
            }
            disabled={invoices.length === 0}
            className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-300 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Invoices CSV
          </button>
        </div>
      </div>

      {/* Estimates KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Total Estimates</p>
          <p className="text-2xl font-bold text-[#09172D] mt-1 tabular-nums">{estimates.length}</p>
          <p className="text-xs text-slate-500 mt-1">
            {estimates.filter((e) => e.status === 'Draft').length} drafts ·{' '}
            {estimates.filter((e) => e.status === 'Converted').length} converted
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Awaiting Customer Approval</p>
          <p className="text-2xl font-bold text-[#087FE8] mt-1 tabular-nums">{awaitingApproval}</p>
          <p className="text-xs text-slate-500 mt-1">Sent &amp; Viewed estimates</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Estimate Conversion Rate</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{conversionRate}%</p>
          <p className="text-xs text-slate-500 mt-1">
            {wonEst} approved/converted of {nonDraftEst.length} issued
          </p>
        </div>
      </div>

      {/* Invoicing & Payments KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Total Invoiced (excl. Void)</p>
          <p className="text-2xl font-bold text-[#09172D] mt-1 tabular-nums">
            {formatCurrency(billed, org.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {activeInvoices.length} active · {voidedCount} voided
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Recorded Payments (Manual)</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {formatCurrency(collected, org.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Actual recorded ledger entries</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Outstanding Balances</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {formatCurrency(outstanding, org.currency)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Unpaid balance excluding Void</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Overdue Invoices</p>
          <p className={`text-2xl font-bold mt-1 tabular-nums ${overdueCount > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
            {overdueCount}
          </p>
          <p className="text-xs text-slate-500 mt-1">As of {todayTz} ({org.timeZone})</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-[#09172D] mb-4">Estimates by Status</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={estimateData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#087FE8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-[#09172D] mb-4">Invoices by Status</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={invoiceData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#09172D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-[#09172D] mb-4">Jobs by Status</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={jobData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#102746" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-[#09172D] mb-4">Leads by Pipeline Stage</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leadData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#35B6FF" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
