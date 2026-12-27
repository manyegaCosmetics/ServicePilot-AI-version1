import { jsPDF } from 'jspdf';
import type { Estimate, Invoice, LineItem, Organization } from '../types/domain';
import { calculateBalanceDue, calculateDocumentTotals } from './finance';

function fmtMoney(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function drawBrandMark(doc: jsPDF, x: number, y: number, size: number) {
  // ServicePilot geometric wing mark (navy badge with electric/bright blue strokes)
  doc.setFillColor(8, 127, 232); // #087FE8
  doc.roundedRect(x, y, size, size, 2.2, 2.2, 'F');
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.75);
  doc.line(x + size * 0.22, y + size * 0.72, x + size * 0.5, y + size * 0.22);
  doc.line(x + size * 0.5, y + size * 0.22, x + size * 0.78, y + size * 0.72);
  doc.setDrawColor(53, 182, 255); // #35B6FF
  doc.line(x + size * 0.34, y + size * 0.56, x + size * 0.66, y + size * 0.56);
}

function ensurePageSpace(doc: jsPDF, y: number, needed: number): number {
  if (y + needed > 272) {
    doc.addPage();
    return 18;
  }
  return y;
}

function wrapTextLines(doc: jsPDF, text: string, maxWidth: number): string[] {
  return doc.splitTextToSize(text, maxWidth) as string[];
}

function renderDocumentHeader(
  doc: jsPDF,
  org: Organization | null,
  docType: 'ESTIMATE' | 'INVOICE',
  docNumber: string,
  status: string
): number {
  // Top Navy Header Bar (#09172D)
  doc.setFillColor(9, 23, 45);
  doc.rect(0, 0, 210, 38, 'F');
  // Bright blue accent strip (#087FE8)
  doc.setFillColor(8, 127, 232);
  doc.rect(0, 38, 210, 2.2, 'F');

  drawBrandMark(doc, 14, 9, 13);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(org?.name || 'ServicePilot Contractor', 31, 15.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(199, 214, 235);
  const orgAddressParts = [
    org?.address,
    [org?.city, org?.state, org?.postalCode].filter(Boolean).join(', '),
    org?.country,
  ].filter(Boolean);
  if (orgAddressParts.length > 0) {
    doc.text(orgAddressParts.join(' · ').slice(0, 88), 31, 21.5);
  }
  const contactLine = [org?.phone, org?.email].filter(Boolean).join('  |  ');
  if (contactLine) {
    doc.text(contactLine.slice(0, 88), 31, 26.8);
  }
  if (org?.trade) {
    doc.text(`${org.trade} Contractor Services`, 31, 32);
  }

  // Right-side document title
  doc.setTextColor(53, 182, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(docType, 196, 13.5, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13.5);
  doc.text(docNumber, 196, 21.5, { align: 'right' });

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  const statusColor =
    status === 'Paid' || status === 'Approved' || status === 'Converted'
      ? [74, 222, 128]
      : status === 'Void' || status === 'Rejected' || status === 'Overdue'
        ? [248, 113, 113]
        : [147, 197, 253];
  doc.setTextColor(statusColor[0], statusColor[1], statusColor[2]);
  doc.text(`STATUS: ${status.toUpperCase()}`, 196, 28.5, { align: 'right' });

  return 49;
}

function renderLineItemsTable(
  doc: jsPDF,
  startY: number,
  rawItems: LineItem[],
  taxRate: number,
  currency: string
): { y: number; totals: ReturnType<typeof calculateDocumentTotals> } {
  const totals = calculateDocumentTotals(rawItems, taxRate);
  let y = startY;

  // Table header
  doc.setFillColor(16, 39, 70); // #102746
  doc.rect(14, y, 182, 8.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text('DESCRIPTION', 17, y + 5.7);
  doc.text('TYPE', 98, y + 5.7);
  doc.text('QTY', 120, y + 5.7, { align: 'right' });
  doc.text('UNIT', 142, y + 5.7, { align: 'right' });
  doc.text('DISCOUNT', 162, y + 5.7, { align: 'right' });
  doc.text('TAX', 171, y + 5.7, { align: 'center' });
  doc.text('LINE TOTAL', 193, y + 5.7, { align: 'right' });
  y += 8.5;

  totals.lineItems.forEach((item, idx) => {
    const descLines = wrapTextLines(doc, item.description || '—', 77);
    const rowH = Math.max(8, descLines.length * 4.2 + 3.8);
    y = ensurePageSpace(doc, y, rowH + 6);

    if (idx % 2 === 1) {
      doc.setFillColor(244, 247, 251); // #F4F7FB
      doc.rect(14, y, 182, rowH, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(14, y + rowH, 196, y + rowH);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(descLines, 17, y + 5);

    doc.setTextColor(71, 85, 105);
    doc.setFontSize(7.8);
    doc.text(item.kind, 98, y + 5);
    doc.text(String(item.quantity), 120, y + 5, { align: 'right' });
    doc.text(fmtMoney(item.unitPrice, currency), 142, y + 5, { align: 'right' });

    const discText =
      item.discountCents > 0
        ? item.discountType === 'percent'
          ? `${item.discount}%`
          : `-${fmtMoney(item.discountCents / 100, currency)}`
        : '—';
    doc.text(discText, 162, y + 5, { align: 'right' });
    doc.text(item.taxable ? 'Yes' : 'No', 171, y + 5, { align: 'center' });

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.text(fmtMoney(item.lineTotal, currency), 193, y + 5, { align: 'right' });

    y += rowH;
  });

  return { y, totals };
}

function renderFooters(doc: jsPDF, disclaimer: string) {
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(14, 281, 196, 281);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(disclaimer, 14, 286);
    doc.text(`Page ${p} of ${pageCount}`, 196, 286, { align: 'right' });
  }
}

export function generateEstimatePdfDoc(org: Organization | null, estimate: Estimate): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const currency = estimate.currency || org?.currency || 'USD';
  let y = renderDocumentHeader(doc, org, 'ESTIMATE', estimate.estimateNumber, estimate.status);

  // Meta boxes: Customer / Service Address & Dates
  doc.setFillColor(244, 247, 251);
  doc.roundedRect(14, y, 112, 29, 2, 2, 'F');
  doc.roundedRect(130, y, 66, 29, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(8, 127, 232);
  doc.text('PREPARED FOR', 18, y + 5.5);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(estimate.customerName || 'Customer', 18, y + 11.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  let cy = y + 16;
  if (estimate.customerEmail) {
    doc.text(estimate.customerEmail.slice(0, 62), 18, cy);
    cy += 4.3;
  }
  if (estimate.customerAddress) {
    const addrLines = wrapTextLines(doc, `Service Address: ${estimate.customerAddress}`, 104);
    doc.text(addrLines.slice(0, 2), 18, cy);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(8, 127, 232);
  doc.text('ESTIMATE DETAILS', 134, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text(`Issue Date:`, 134, y + 11.5);
  doc.text(estimate.issueDate || '—', 192, y + 11.5, { align: 'right' });
  doc.text(`Valid Until:`, 134, y + 16.5);
  doc.text(estimate.validUntil || '—', 192, y + 16.5, { align: 'right' });
  doc.text(`Currency:`, 134, y + 21.5);
  doc.text(currency, 192, y + 21.5, { align: 'right' });
  if (estimate.linkedJobId) {
    doc.text(`Job Linked:`, 134, y + 26.2);
    doc.text('Yes', 192, y + 26.2, { align: 'right' });
  }

  y += 35;

  // Service title & scope
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(9, 23, 45);
  doc.text(estimate.serviceTitle || 'Service Estimate', 14, y);
  y += 5;
  if (estimate.serviceDescription) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const descLines = wrapTextLines(doc, estimate.serviceDescription, 182);
    doc.text(descLines, 14, y);
    y += descLines.length * 4 + 3;
  }

  // Line items
  const tableRes = renderLineItemsTable(doc, y, estimate.lineItems || [], estimate.taxRate, currency);
  y = tableRes.y + 6;
  const { totals } = tableRes;

  y = ensurePageSpace(doc, y, 42);
  // Totals block (right aligned)
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(118, y, 78, 36, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(118, y, 78, 36, 2, 2, 'S');

  let ty = y + 6.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal', 122, ty);
  doc.text(fmtMoney(totals.subtotal, currency), 192, ty, { align: 'right' });
  ty += 5.5;
  doc.text('Discounts', 122, ty);
  doc.text(totals.discountTotal > 0 ? `-${fmtMoney(totals.discountTotal, currency)}` : fmtMoney(0, currency), 192, ty, { align: 'right' });
  ty += 5.5;
  doc.text('Taxable Amount', 122, ty);
  doc.text(fmtMoney(totals.taxableAmount, currency), 192, ty, { align: 'right' });
  ty += 5.5;
  doc.text(`${estimate.taxLabel || org?.taxLabel || 'Tax'} (${totals.taxRate}%)`, 122, ty);
  doc.text(fmtMoney(totals.taxAmount, currency), 192, ty, { align: 'right' });
  ty += 3;
  doc.setDrawColor(16, 39, 70);
  doc.setLineWidth(0.4);
  doc.line(122, ty, 192, ty);
  ty += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(9, 23, 45);
  doc.text('Grand Total', 122, ty);
  doc.text(fmtMoney(totals.total, currency), 192, ty, { align: 'right' });

  // Approval/Response block if recorded
  if (estimate.respondedByName || estimate.customerComment) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(8, 127, 232);
    doc.text('CUSTOMER RESPONSE', 14, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    if (estimate.respondedByName) {
      doc.text(`Responded by: ${estimate.respondedByName}`, 14, y + 11.5);
    }
    const ts = estimate.approvedAtIso || estimate.rejectedAtIso;
    if (ts) doc.text(`Recorded: ${ts.slice(0, 16).replace('T', ' ')} UTC`, 14, y + 16);
    if (estimate.customerComment) {
      const cLines = wrapTextLines(doc, `Comment: ${estimate.customerComment}`, 98);
      doc.text(cLines.slice(0, 4), 14, y + 21);
    }
  }

  y += 43;

  // Terms, Notes, Approval instructions
  const sections: Array<[string, string | undefined]> = [
    ['TERMS & CONDITIONS', estimate.terms || org?.defaultTerms],
    ['NOTES', estimate.notes],
    ['APPROVAL INSTRUCTIONS', estimate.approvalInstructions],
  ];
  for (const [heading, content] of sections) {
    if (!content) continue;
    const lines = wrapTextLines(doc, content, 182);
    y = ensurePageSpace(doc, y, lines.length * 4 + 12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(8, 127, 232);
    doc.text(heading, 14, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(lines, 14, y);
    y += lines.length * 3.9 + 5;
  }

  renderFooters(
    doc,
    'Tax rates are configured by the business and should be reviewed for the applicable jurisdiction.'
  );
  return doc;
}

export function generateInvoicePdfDoc(org: Organization | null, invoice: Invoice): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const currency = invoice.currency || org?.currency || 'USD';
  let y = renderDocumentHeader(doc, org, 'INVOICE', invoice.invoiceNumber, invoice.status);

  if (invoice.status === 'Void') {
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(239, 68, 68);
    doc.roundedRect(14, y, 182, 11, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(185, 28, 28);
    doc.text(`VOIDED INVOICE${invoice.voidReason ? ` — Reason: ${invoice.voidReason}` : ''}`.slice(0, 110), 18, y + 6.9);
    y += 16;
  }

  // Meta boxes
  doc.setFillColor(244, 247, 251);
  doc.roundedRect(14, y, 112, 29, 2, 2, 'F');
  doc.roundedRect(130, y, 66, 29, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(8, 127, 232);
  doc.text('BILL TO', 18, y + 5.5);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text(invoice.customerName || 'Customer', 18, y + 11.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  let cy = y + 16;
  if (invoice.customerEmail) {
    doc.text(invoice.customerEmail.slice(0, 62), 18, cy);
    cy += 4.3;
  }
  if (invoice.customerAddress) {
    const addrLines = wrapTextLines(doc, `Service Address: ${invoice.customerAddress}`, 104);
    doc.text(addrLines.slice(0, 2), 18, cy);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(8, 127, 232);
  doc.text('INVOICE DETAILS', 134, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text('Issue Date:', 134, y + 11.5);
  doc.text(invoice.issueDate || '—', 192, y + 11.5, { align: 'right' });
  doc.text('Due Date:', 134, y + 16.5);
  doc.text(invoice.dueDate || '—', 192, y + 16.5, { align: 'right' });
  doc.text('Currency:', 134, y + 21.5);
  doc.text(currency, 192, y + 21.5, { align: 'right' });
  if (invoice.jobReference) {
    doc.text('Job Ref:', 134, y + 26.2);
    doc.text(invoice.jobReference.slice(0, 26), 192, y + 26.2, { align: 'right' });
  }

  y += 35;

  const tableRes = renderLineItemsTable(doc, y, invoice.lineItems || [], invoice.taxRate, currency);
  y = tableRes.y + 6;
  const { totals } = tableRes;
  const balanceDue = invoice.status === 'Void' ? 0 : calculateBalanceDue(totals.total, invoice.amountPaid);

  y = ensurePageSpace(doc, y, 50);

  // Totals & Balance summary
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(116, y, 80, 46, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(116, y, 80, 46, 2, 2, 'S');

  let ty = y + 6.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(71, 85, 105);
  doc.text('Subtotal', 120, ty);
  doc.text(fmtMoney(totals.subtotal, currency), 192, ty, { align: 'right' });
  ty += 5.2;
  doc.text('Discounts', 120, ty);
  doc.text(totals.discountTotal > 0 ? `-${fmtMoney(totals.discountTotal, currency)}` : fmtMoney(0, currency), 192, ty, { align: 'right' });
  ty += 5.2;
  doc.text('Taxable Amount', 120, ty);
  doc.text(fmtMoney(totals.taxableAmount, currency), 192, ty, { align: 'right' });
  ty += 5.2;
  doc.text(`${invoice.taxLabel || org?.taxLabel || 'Tax'} (${totals.taxRate}%)`, 120, ty);
  doc.text(fmtMoney(totals.taxAmount, currency), 192, ty, { align: 'right' });
  ty += 3;
  doc.setDrawColor(203, 213, 225);
  doc.line(120, ty, 192, ty);
  ty += 5.4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Grand Total', 120, ty);
  doc.text(fmtMoney(totals.total, currency), 192, ty, { align: 'right' });
  ty += 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(21, 128, 61);
  doc.text('Recorded Payments', 120, ty);
  doc.text(`-${fmtMoney(invoice.amountPaid || 0, currency)}`, 192, ty, { align: 'right' });
  ty += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(9, 23, 45);
  doc.text('Balance Due', 120, ty);
  doc.text(fmtMoney(balanceDue, currency), 192, ty, { align: 'right' });

  // Recorded payments list on left side
  if (invoice.payments && invoice.payments.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(8, 127, 232);
    doc.text('RECORDED PAYMENTS (MANUAL LEDGER)', 14, y + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    let py = y + 11.5;
    invoice.payments.slice(0, 7).forEach((p) => {
      doc.text(`${p.date} · ${p.method}${p.reference ? ` #${p.reference}` : ''}`, 14, py);
      doc.text(fmtMoney(p.amount, currency), 108, py, { align: 'right' });
      py += 4.6;
    });
  }

  y += 53;

  const sections: Array<[string, string | undefined]> = [
    ['TERMS & CONDITIONS', invoice.terms || org?.defaultTerms],
    ['NOTES', invoice.notes],
  ];
  for (const [heading, content] of sections) {
    if (!content) continue;
    const lines = wrapTextLines(doc, content, 182);
    y = ensurePageSpace(doc, y, lines.length * 4 + 12);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(8, 127, 232);
    doc.text(heading, 14, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(lines, 14, y);
    y += lines.length * 3.9 + 5;
  }

  renderFooters(
    doc,
    'Payments listed are manually recorded ledger entries. Review tax configuration for your jurisdiction.'
  );
  return doc;
}

export function downloadEstimatePdf(org: Organization | null, estimate: Estimate) {
  const doc = generateEstimatePdfDoc(org, estimate);
  doc.save(`${estimate.estimateNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}

export function downloadInvoicePdf(org: Organization | null, invoice: Invoice) {
  const doc = generateInvoicePdfDoc(org, invoice);
  doc.save(`${invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
}
