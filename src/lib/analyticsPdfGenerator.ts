import { jsPDF } from 'jspdf';
import type { AnalyticsOverviewResponse, Organization } from '../types/domain';

function fmtMoney(val: number | null | undefined, currency = 'USD'): string {
  if (val === null || val === undefined) return 'Unavailable';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(val);
  } catch {
    return `${currency} ${val.toFixed(2)}`;
  }
}

/**
 * Generates an executive Analytics & BI PDF report clearly separating actuals vs estimates
 * and issued invoices vs recorded payments.
 */
export function generateAnalyticsPdfReport(
  data: AnalyticsOverviewResponse,
  org: Pick<Organization, 'name' | 'currency' | 'timeZone'>
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const currency = data.currency || org.currency || 'USD';

  doc.setFillColor(9, 23, 45);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setFillColor(8, 127, 232);
  doc.rect(0, 34, 210, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('ServicePilot AI — Business Intelligence Report', 14, 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`${org.name} · Period: ${data.dateRange.label} (${data.dateRange.timeZone})`, 14, 22);
  doc.text(`Generated: ${data.generatedAtIso.slice(0, 19).replace('T', ' ')} UTC`, 14, 28);

  let y = 46;
  const line = (label: string, value: string, note?: string) => {
    if (y > 272) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(label, 14, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(9, 23, 45);
    doc.text(value, 196, y, { align: 'right' });
    y += 5.5;
    if (note) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(note.slice(0, 115), 14, y);
      y += 4.5;
    }
  };

  const section = (title: string) => {
    if (y > 258) {
      doc.addPage();
      y = 20;
    }
    y += 4;
    doc.setFillColor(244, 247, 251);
    doc.rect(14, y - 4.5, 182, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(9, 23, 45);
    doc.text(title, 17, y + 0.5);
    y += 9;
  };

  section('Executive Summary (Verified Records)');
  line('Total Customers', String(data.kpis.totalCustomers));
  line('New Leads in Period', String(data.kpis.newLeads));
  line('Lead Conversion Rate', data.kpis.leadConversionRate === null ? 'Unavailable' : `${data.kpis.leadConversionRate}%`);
  line('Jobs Completed / Overdue', `${data.kpis.jobsCompleted} / ${data.kpis.jobsOverdue}`);
  line('Estimate Approval Rate', data.kpis.estimateApprovalRate === null ? 'Unavailable' : `${data.kpis.estimateApprovalRate}%`);

  if (data.financial) {
    section('Financial Performance (Actuals vs Receivables)');
    line('Issued Invoices (excl. Draft/Void)', fmtMoney(data.financial.invoicedAmount, currency), 'Issued invoices are NOT cash collected.');
    line('Recorded Payments (Ledger)', fmtMoney(data.financial.recordedPayments, currency), 'Sum of dated recorded payment entries in this period.');
    line('Outstanding Receivables', fmtMoney(data.financial.outstandingBalance, currency));
    line('Overdue Invoices', `${data.financial.overdueInvoicesCount} (${fmtMoney(data.financial.overdueBalance, currency)})`);
    line('Net Profit', 'Unavailable', 'Expense and COGS records are not tracked in this workspace.');
  }

  if (data.inventory) {
    section('Inventory Intelligence');
    line('Estimated Stock Valuation', fmtMoney(data.inventory.estimatedStockValuation, currency), 'currentQty × unitCost — NOT accounting profit.');
    line('Actual Received PO Spend', fmtMoney(data.inventory.actualReceivedPoSpend, currency));
    line('Low-Stock / Out-of-Stock Items', `${data.inventory.lowStockCount} / ${data.inventory.outOfStockCount}`);
  }

  if (data.marketing) {
    section('Marketing Analytics');
    line('Active/Scheduled Campaigns', String(data.marketing.activeCampaigns));
    line('Website-Generated Leads', String(data.marketing.websiteGeneratedLeads));
    line('Provider-Confirmed Delivered', String(data.marketing.deliveryBreakdown.delivered), 'Attempted/queued messages are NOT counted as delivered.');
    line('Unsubscribe / Suppression Rate', data.marketing.unsubscribeRate === null ? 'Unavailable' : `${data.marketing.unsubscribeRate}%`);
  }

  if (data.forecasts) {
    section('Forecast Scenarios (Estimates Only — Not Guaranteed)');
    line(
      '30-Day Lead Volume Estimate',
      data.forecasts.leadVolume.available && data.forecasts.leadVolume.projectedValue !== null
        ? `${data.forecasts.leadVolume.projectedValue} leads (${data.forecasts.leadVolume.lowScenario}–${data.forecasts.leadVolume.highScenario})`
        : 'Insufficient history'
    );
    line(
      '30-Day Job Workload Estimate',
      data.forecasts.workload.available && data.forecasts.workload.projectedValue !== null
        ? `${data.forecasts.workload.projectedValue} jobs (${data.forecasts.workload.lowScenario}–${data.forecasts.workload.highScenario})`
        : 'Insufficient history'
    );
    line(
      '30-Day Cash-Flow Baseline Scenario',
      data.forecasts.cashFlowScenarios.available && data.forecasts.cashFlowScenarios.projectedValue !== null
        ? fmtMoney(data.forecasts.cashFlowScenarios.projectedValue, currency)
        : 'Insufficient history',
      data.forecasts.cashFlowScenarios.disclaimer
    );
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Confidential organization report. Verify accounting records independently before filing.', 14, 286);

  doc.save(`servicepilot-analytics-${data.dateRange.startDate}-to-${data.dateRange.endDate}.pdf`);
}
