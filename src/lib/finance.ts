import type { InvoiceStatus, LineItem, LineItemKind } from '../types/domain';

export const ESTIMATE_STATUSES = [
  'Draft',
  'Sent',
  'Viewed',
  'Approved',
  'Rejected',
  'Expired',
  'Converted',
] as const;

export const INVOICE_STATUSES = [
  'Draft',
  'Sent',
  'Partially Paid',
  'Paid',
  'Overdue',
  'Void',
] as const;

export const LINE_ITEM_KINDS: LineItemKind[] = [
  'Labour',
  'Material',
  'Equipment',
  'Service',
];

export const PAYMENT_METHODS = [
  'Check',
  'Bank Transfer / ACH',
  'Cash',
  'Card (External Terminal)',
  'Other',
] as const;

/** Normalize legacy 'Labor' spelling to 'Labour' while preserving all 4 Phase 4 item types. */
export function normalizeLineItemKind(raw?: string): LineItemKind {
  if (raw === 'Material') return 'Material';
  if (raw === 'Equipment') return 'Equipment';
  if (raw === 'Service') return 'Service';
  return 'Labour';
}

/**
 * Parse a decimal money string or number into exact integer cents (round half-up).
 * Never relies on chained floating-point multiplication like `x * 100`.
 */
export function toCents(value: number | string | undefined | null): number {
  if (value === undefined || value === null || value === '') return 0;
  const raw = typeof value === 'number' ? value.toFixed(6) : String(value).trim();
  if (!raw) return 0;
  const negative = raw.startsWith('-');
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const [wholePart = '0', fracPart = ''] = cleaned.split('.');
  const padded = `${fracPart}000`;
  const centsDigits = Number(wholePart) * 100 + Number(padded.slice(0, 2));
  const roundDigit = Number(padded[2] || '0');
  const total = centsDigits + (roundDigit >= 5 ? 1 : 0);
  if (!Number.isFinite(total)) return 0;
  return negative ? -total : total;
}

/** Convert integer cents back to exact 2-decimal number for storage/display. */
export function fromCents(cents: number): number {
  const safe = Math.round(Number.isFinite(cents) ? cents : 0);
  return Number((safe / 100).toFixed(2));
}

/** Parse a quantity up to 4 decimal places into integer ten-thousandths. */
export function toQuantityScaled(value: number | string | undefined | null): number {
  if (value === undefined || value === null || value === '') return 0;
  const raw = typeof value === 'number' ? value.toFixed(6) : String(value).trim();
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const [wholePart = '0', fracPart = ''] = cleaned.split('.');
  const padded = `${fracPart}00000`;
  const scaled = Number(wholePart) * 10000 + Number(padded.slice(0, 4));
  const roundDigit = Number(padded[4] || '0');
  const total = scaled + (roundDigit >= 5 ? 1 : 0);
  return Number.isFinite(total) && total >= 0 ? total : 0;
}

/** Convert tax rate percentage (0–100) into integer basis points (0–10000). */
export function toBasisPoints(ratePercent: number | string | undefined | null): number {
  if (ratePercent === undefined || ratePercent === null || ratePercent === '') return 0;
  const raw = typeof ratePercent === 'number' ? ratePercent.toFixed(4) : String(ratePercent).trim();
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return 0;
  const [wholePart = '0', fracPart = ''] = cleaned.split('.');
  const padded = `${fracPart}000`;
  const bps = Number(wholePart) * 100 + Number(padded.slice(0, 2));
  const roundDigit = Number(padded[2] || '0');
  const total = bps + (roundDigit >= 5 ? 1 : 0);
  if (!Number.isFinite(total)) return 0;
  return Math.max(0, Math.min(10000, total));
}

/**
 * Decimal-safe multiplication: (quantityScaled / 10000) * unitPriceCents rounded half-up to integer cents.
 */
function multiplyQtyAndCents(quantityScaled: number, unitPriceCents: number): number {
  const big = BigInt(Math.max(0, quantityScaled)) * BigInt(Math.max(0, unitPriceCents));
  const rounded = (big + 5000n) / 10000n;
  return Number(rounded);
}

/**
 * Decimal-safe percentage: (amountCents * basisPoints) / 10000 rounded half-up to integer cents.
 */
export function applyBasisPointsCents(amountCents: number, basisPoints: number): number {
  const big = BigInt(Math.max(0, amountCents)) * BigInt(Math.max(0, Math.min(10000, basisPoints)));
  const rounded = (big + 5000n) / 10000n;
  return Number(rounded);
}

export interface ComputedLineItem extends LineItem {
  grossCents: number;
  discountCents: number;
  lineTotalCents: number;
  taxable: boolean;
  lineTotal: number;
}

export function calculateLineItem(item: LineItem): ComputedLineItem {
  const qtyScaled = toQuantityScaled(item.quantity);
  const unitCents = Math.max(0, toCents(item.unitPrice));
  const grossCents = multiplyQtyAndCents(qtyScaled, unitCents);

  const discountType = item.discountType === 'percent' ? 'percent' : 'amount';
  let discountCents = 0;
  if (discountType === 'percent') {
    const pctBps = toBasisPoints(item.discount ?? 0);
    discountCents = applyBasisPointsCents(grossCents, pctBps);
  } else {
    discountCents = Math.max(0, toCents(item.discount ?? 0));
  }
  discountCents = Math.min(grossCents, discountCents);

  const lineTotalCents = Math.max(0, grossCents - discountCents);
  const taxable = item.taxable !== false;

  return {
    ...item,
    kind: normalizeLineItemKind(item.kind),
    quantity: Number((qtyScaled / 10000).toFixed(4)),
    unitPrice: fromCents(unitCents),
    discount:
      discountType === 'percent'
        ? Math.max(0, Math.min(100, Number(item.discount ?? 0) || 0))
        : fromCents(discountCents),
    discountType,
    taxable,
    grossCents,
    discountCents,
    lineTotalCents,
    lineTotal: fromCents(lineTotalCents),
  };
}

export interface DocumentTotals {
  lineItems: ComputedLineItem[];
  subtotalCents: number;
  discountTotalCents: number;
  taxableAmountCents: number;
  taxAmountCents: number;
  totalCents: number;
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
}

export function calculateDocumentTotals(
  rawItems: LineItem[],
  taxRatePercent: number | string | undefined | null
): DocumentTotals {
  const computed = rawItems.map(calculateLineItem);
  const subtotalCents = computed.reduce((s, li) => s + li.grossCents, 0);
  const discountTotalCents = computed.reduce((s, li) => s + li.discountCents, 0);
  const taxableAmountCents = computed.reduce(
    (s, li) => (li.taxable ? s + li.lineTotalCents : s),
    0
  );
  const taxBps = toBasisPoints(taxRatePercent);
  const taxAmountCents = applyBasisPointsCents(taxableAmountCents, taxBps);
  const netBeforeTaxCents = Math.max(0, subtotalCents - discountTotalCents);
  const totalCents = netBeforeTaxCents + taxAmountCents;

  return {
    lineItems: computed,
    subtotalCents,
    discountTotalCents,
    taxableAmountCents,
    taxAmountCents,
    totalCents,
    subtotal: fromCents(subtotalCents),
    discountTotal: fromCents(discountTotalCents),
    taxableAmount: fromCents(taxableAmountCents),
    taxRate: Number((taxBps / 100).toFixed(2)),
    taxAmount: fromCents(taxAmountCents),
    total: fromCents(totalCents),
  };
}

export function calculateBalanceDue(
  totalAmount: number | string | undefined | null,
  paidAmount: number | string | undefined | null
): number {
  const balCents = Math.max(0, toCents(totalAmount) - toCents(paidAmount));
  return fromCents(balCents);
}

export function sumPayments(payments?: Array<{ amount: number }>): number {
  if (!payments || payments.length === 0) return 0;
  const totalCents = payments.reduce((sum, p) => sum + Math.max(0, toCents(p.amount)), 0);
  return fromCents(totalCents);
}

export function deriveInvoiceStatus(params: {
  currentStatus: InvoiceStatus;
  total: number;
  amountPaid: number;
  dueDate?: string;
  todayIsoDate?: string;
}): InvoiceStatus {
  if (params.currentStatus === 'Void') return 'Void';
  const totalCents = toCents(params.total);
  const paidCents = toCents(params.amountPaid);

  if (totalCents > 0 && paidCents >= totalCents) return 'Paid';
  if (paidCents > 0 && paidCents < totalCents) {
    if (params.dueDate && params.todayIsoDate && params.dueDate < params.todayIsoDate) {
      return 'Overdue';
    }
    return 'Partially Paid';
  }
  if (params.currentStatus === 'Draft') return 'Draft';
  if (params.dueDate && params.todayIsoDate && params.dueDate < params.todayIsoDate) {
    return 'Overdue';
  }
  return 'Sent';
}

export function isInvoiceOverdue(
  inv: { status: string; dueDate?: string; total: number; amountPaid?: number },
  todayIsoDate: string
): boolean {
  if (inv.status === 'Paid' || inv.status === 'Void' || inv.status === 'Draft') return false;
  const balanceCents = toCents(inv.total) - toCents(inv.amountPaid ?? 0);
  if (balanceCents <= 0) return false;
  return Boolean(inv.dueDate && inv.dueDate < todayIsoDate);
}

export function sanitizeLineItemsForStorage(items: ComputedLineItem[]): LineItem[] {
  return items.map((li) => ({
    id: li.id,
    kind: li.kind,
    description: li.description.trim().slice(0, 300),
    quantity: li.quantity,
    unitPrice: li.unitPrice,
    discount: li.discount ?? 0,
    discountType: li.discountType ?? 'amount',
    taxable: li.taxable,
    lineTotal: li.lineTotal,
  }));
}
