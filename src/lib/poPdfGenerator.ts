import { jsPDF } from 'jspdf';
import type { Organization, PurchaseOrder, Supplier } from '../types/domain';

function fmtMoney(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function generatePurchaseOrderPdf(
  po: PurchaseOrder,
  org: Organization,
  supplier?: Supplier | null
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });

  // Navy header bar matching ServicePilot brand
  doc.setFillColor(9, 23, 45);
  doc.rect(0, 0, 210, 38, 'F');
  doc.setFillColor(8, 127, 232);
  doc.rect(0, 38, 210, 2.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(org.name || 'ServicePilot Contractor', 14, 15.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(199, 214, 235);
  const addr = [
    org.address,
    [org.city, org.state, org.postalCode].filter(Boolean).join(', '),
    org.country,
  ]
    .filter(Boolean)
    .join(' · ');
  if (addr) doc.text(addr.slice(0, 90), 14, 21.5);
  const contact = [org.phone, org.email].filter(Boolean).join('  |  ');
  if (contact) doc.text(contact.slice(0, 90), 14, 26.8);

  doc.setTextColor(53, 182, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('PURCHASE ORDER', 196, 13.5, { align: 'right' });
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13.5);
  doc.text(po.poNumber, 196, 21.5, { align: 'right' });
  doc.setFontSize(8.5);
  doc.text(`STATUS: ${po.status.toUpperCase()}`, 196, 28.5, { align: 'right' });

  // Supplier & PO Metadata
  let y = 50;
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('SUPPLIER', 14, y);
  doc.text('ORDER DETAILS', 120, y);

  y += 5;
  doc.setTextColor(9, 23, 45);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(supplier?.name || po.supplierName, 14, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);

  const supLines = [
    supplier?.contactPerson ? `Attn: ${supplier.contactPerson}` : '',
    supplier?.email || '',
    supplier?.phone || '',
    supplier?.address || '',
    supplier?.paymentTerms ? `Terms: ${supplier.paymentTerms}` : '',
  ].filter(Boolean);
  supLines.forEach((line, i) => doc.text(line.slice(0, 58), 14, y + 5 + i * 4.5));

  const metaLines = [
    `Order Date: ${po.createdAtIso.slice(0, 10)}`,
    po.expectedDeliveryDate ? `Expected Delivery: ${po.expectedDeliveryDate}` : 'Expected Delivery: TBD',
    `Currency: ${po.currency || org.currency || 'USD'}`,
  ];
  metaLines.forEach((line, i) => doc.text(line, 120, y + i * 4.8));

  // Line items table
  y += Math.max(28, supLines.length * 4.8 + 10);
  doc.setFillColor(16, 39, 70);
  doc.rect(14, y, 182, 8.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('ITEM / SKU', 17, y + 5.7);
  doc.text('ORD', 108, y + 5.7, { align: 'right' });
  doc.text('REC', 124, y + 5.7, { align: 'right' });
  doc.text('UNIT COST', 150, y + 5.7, { align: 'right' });
  doc.text('DISC %', 168, y + 5.7, { align: 'right' });
  doc.text('TOTAL', 193, y + 5.7, { align: 'right' });
  y += 8.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  for (const li of po.items) {
    if (y > 258) {
      doc.addPage();
      y = 18;
    }
    doc.setTextColor(15, 23, 42);
    doc.text(`${li.itemName} (${li.sku})`.slice(0, 52), 17, y + 5.5);
    doc.text(`${li.orderedQty} ${li.unit}`, 108, y + 5.5, { align: 'right' });
    doc.text(`${li.receivedQty}`, 124, y + 5.5, { align: 'right' });
    doc.text(fmtMoney(li.unitCost, po.currency), 150, y + 5.5, { align: 'right' });
    doc.text(`${li.discountPercent}%`, 168, y + 5.5, { align: 'right' });
    doc.text(fmtMoney(li.lineTotal, po.currency), 193, y + 5.5, { align: 'right' });
    doc.setDrawColor(226, 232, 240);
    doc.line(14, y + 8, 196, y + 8);
    y += 8.5;
  }

  // Totals
  y += 6;
  if (y > 250) {
    doc.addPage();
    y = 20;
  }
  const addTotalRow = (label: string, val: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9.5 : 8.5);
    doc.setTextColor(bold ? 9 : 71, bold ? 23 : 85, bold ? 45 : 105);
    doc.text(label, 148, y, { align: 'right' });
    doc.text(val, 193, y, { align: 'right' });
    y += bold ? 7 : 5.5;
  };
  addTotalRow('Subtotal', fmtMoney(po.subtotal, po.currency));
  if (po.discountTotal > 0) {
    addTotalRow('Discount', `-${fmtMoney(po.discountTotal, po.currency)}`);
  }
  if (po.taxRate > 0 || po.taxAmount > 0) {
    addTotalRow(`${po.taxLabel || 'Tax'} (${po.taxRate}%)`, fmtMoney(po.taxAmount, po.currency));
  }
  addTotalRow('TOTAL', fmtMoney(po.total, po.currency), true);

  if (po.notes) {
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(9, 23, 45);
    doc.text('Notes / Delivery Instructions', 14, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    const noteLines = doc.splitTextToSize(po.notes, 180) as string[];
    doc.text(noteLines, 14, y);
  }

  doc.setFontSize(7.2);
  doc.setTextColor(148, 163, 184);
  doc.text('Generated by ServicePilot AI · Verify supplier terms & tax rates before dispatch.', 14, 287);

  doc.save(`${po.poNumber}.pdf`);
}
