import { jsPDF } from 'jspdf';
import type { Organization, SubscriptionInvoice } from '../types/domain';

function fmtMoney(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

/**
 * Generates a downloadable PDF receipt/invoice for a SaaS subscription invoice.
 * Clearly labeled as ServicePilot AI SaaS Billing (separate from contractor customer invoices).
 */
export function generateSubscriptionInvoicePdf(
  inv: SubscriptionInvoice,
  org: Pick<Organization, 'name' | 'email' | 'address' | 'city' | 'state' | 'country'>
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // Navy & blue header bar
  doc.setFillColor(9, 23, 45);
  doc.rect(0, 0, 210, 38, 'F');
  doc.setFillColor(8, 127, 232);
  doc.rect(0, 38, 210, 2.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('ServicePilot AI — SaaS Billing', 14, 15.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(199, 214, 235);
  doc.text(
    inv.sandboxMode
      ? 'SANDBOX / TEST MODE RECORD — NO LIVE CHARGE PROCESSED'
      : 'VERIFIED SUBSCRIPTION INVOICE',
    14,
    22
  );
  doc.text('Separate from contractor customer invoices', 14, 27);

  doc.setTextColor(53, 182, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('SUBSCRIPTION INVOICE', 196, 13.5, { align: 'right' });
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(inv.invoiceReference, 196, 21.5, { align: 'right' });
  doc.setFontSize(8.5);
  doc.text(`STATUS: ${inv.status.toUpperCase()}`, 196, 28.5, { align: 'right' });

  let y = 52;
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('BILLED ORGANIZATION', 14, y);
  doc.text('SUBSCRIPTION DETAILS', 118, y);

  y += 6;
  doc.setTextColor(9, 23, 45);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(org.name || inv.orgId, 14, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Plan: ${inv.plan} (${inv.billingCycle})`, 118, y);

  y += 5;
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (org.email) {
    doc.text(org.email, 14, y);
  }
  doc.text(`Period: ${inv.periodStartIso.slice(0, 10)} to ${inv.periodEndIso.slice(0, 10)}`, 118, y);

  y += 5;
  const addr = [org.address, [org.city, org.state].filter(Boolean).join(', '), org.country]
    .filter(Boolean)
    .join(' · ');
  if (addr) doc.text(addr.slice(0, 75), 14, y);
  doc.text(`Provider: ${inv.provider}${inv.providerReference ? ` (${inv.providerReference})` : ''}`, 118, y);

  y += 14;
  doc.setFillColor(244, 247, 251);
  doc.rect(14, y - 5, 182, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text('DESCRIPTION', 18, y);
  doc.text('VERIFICATION', 120, y);
  doc.text('AMOUNT', 192, y, { align: 'right' });

  y += 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(9, 23, 45);
  doc.text(`ServicePilot AI ${inv.plan} Plan — ${inv.billingCycle} Cycle`, 18, y);
  doc.text(inv.verifiedByWebhook ? 'Webhook Verified' : 'Unverified / Sandbox', 120, y);
  doc.setFont('helvetica', 'bold');
  doc.text(fmtMoney(inv.amount, inv.currency), 192, y, { align: 'right' });

  y += 12;
  doc.setDrawColor(226, 232, 240);
  doc.line(14, y, 196, y);

  y += 10;
  doc.setFontSize(11);
  doc.text('Total:', 140, y);
  doc.text(fmtMoney(inv.amount, inv.currency), 192, y, { align: 'right' });

  if (inv.failureReason) {
    y += 12;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(185, 28, 28);
    doc.text(`Failure Reason: ${inv.failureReason}`, 14, y);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'This document is a SaaS platform subscription record and does not represent a contractor customer invoice.',
    14,
    280
  );

  doc.save(`${inv.invoiceReference}.pdf`);
}
