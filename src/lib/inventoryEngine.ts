import type {
  InventoryDashboardSummary,
  InventoryItem,
  InventoryItemStatus,
  InventoryReportsSummary,
  InventoryUnit,
  JobMaterial,
  LowStockAlert,
  OrgRole,
  PurchaseOrder,
  PurchaseOrderLineItem,
  PurchaseOrderStatus,
  SafeInventoryItemForTech,
  StockMovement,
  StockMovementType,
  Supplier,
} from '../types/domain';

export const INVENTORY_UNITS: Array<{ id: InventoryUnit; label: string }> = [
  { id: 'each', label: 'Each (ea)' },
  { id: 'box', label: 'Box' },
  { id: 'ft', label: 'Feet (ft)' },
  { id: 'm', label: 'Meters (m)' },
  { id: 'lb', label: 'Pounds (lb)' },
  { id: 'kg', label: 'Kilograms (kg)' },
  { id: 'gal', label: 'Gallons (gal)' },
  { id: 'L', label: 'Liters (L)' },
  { id: 'roll', label: 'Roll' },
  { id: 'kit', label: 'Kit' },
  { id: 'hour', label: 'Hour' },
];

export const DEFAULT_INVENTORY_CATEGORIES = [
  'HVAC Parts',
  'Refrigerants & Fluids',
  'Electrical',
  'Plumbing',
  'Roofing & Fasteners',
  'Cleaning Supplies',
  'Safety & PPE',
  'Tools & Consumables',
];

export const VALID_PO_TRANSITIONS: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
  Draft: ['Pending Approval', 'Cancelled'],
  'Pending Approval': ['Approved', 'Draft', 'Cancelled'],
  Approved: ['Sent', 'Partially Received', 'Received', 'Cancelled'],
  Sent: ['Partially Received', 'Received', 'Cancelled'],
  'Partially Received': ['Partially Received', 'Received'],
  Received: [],
  Cancelled: [],
};

// Decimal-safe rounding helpers (avoid float drift like 0.1 + 0.2 = 0.30000000000000004)
export function roundQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1000) / 1000;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function sanitizeInventoryText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

// RBAC helpers matching Phase 9 matrix
export function canManageInventory(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator' || role === 'Manager';
}

export function canAdjustStock(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator' || role === 'Manager';
}

export function canDeleteInventory(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator';
}

export function canManageSuppliers(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator' || role === 'Manager';
}

export function canCreatePurchaseOrder(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator' || role === 'Manager';
}

export function canApprovePurchaseOrder(role: OrgRole): boolean {
  return role === 'Owner' || role === 'Administrator';
}

export function canTechPerformMovement(role: OrgRole, movementType: StockMovementType): boolean {
  if (canManageInventory(role)) return true;
  if (role === 'Technician') {
    return movementType === 'consume' || movementType === 'return';
  }
  return false;
}

export function deriveItemStatus(
  currentQty: number,
  reservedQty: number,
  minThreshold: number,
  existingStatus?: InventoryItemStatus
): InventoryItemStatus {
  if (existingStatus === 'Discontinued') return 'Discontinued';
  const avail = roundQty(currentQty - reservedQty);
  if (avail <= 0) return 'Out of Stock';
  if (minThreshold > 0 && avail <= minThreshold) return 'Low Stock';
  return 'Active';
}

export function stripSupplierFinancialsForTech(item: InventoryItem): SafeInventoryItemForTech {
  return {
    id: item.id,
    orgId: item.orgId,
    name: item.name,
    sku: item.sku,
    category: item.category,
    unit: item.unit,
    availableQty: roundQty(item.availableQty),
    storageLocation: item.storageLocation,
    status: item.status,
  };
}

export function stripJobMaterialCostForTech(mat: JobMaterial): JobMaterial {
  const { unitCostSnapshot: _omitted, ...safe } = mat;
  return safe;
}

export interface StockTransitionResult {
  ok: true;
  previousCurrentQty: number;
  newCurrentQty: number;
  previousReservedQty: number;
  newReservedQty: number;
  previousAvailableQty: number;
  newAvailableQty: number;
  newStatus: InventoryItemStatus;
  crossedBelowThreshold: boolean;
}

export type StockTransitionOutcome = StockTransitionResult | { ok: false; error: string };

/**
 * Pure, server-authoritative stock calculation.
 * Enforces non-negative available stock unless item.allowNegativeOverride is explicitly enabled.
 */
export function applyStockMovement(params: {
  item: Pick<
    InventoryItem,
    'currentQty' | 'reservedQty' | 'minThreshold' | 'status' | 'allowNegativeOverride'
  >;
  movementType: StockMovementType;
  quantity: number;
  adjustmentDirection?: 'add' | 'subtract';
  fromReserved?: boolean;
}): StockTransitionOutcome {
  const { item, movementType, adjustmentDirection = 'add', fromReserved = false } = params;
  const qty = roundQty(params.quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    return { ok: false, error: 'Movement quantity must be greater than zero.' };
  }

  const prevCurrent = roundQty(item.currentQty);
  const prevReserved = roundQty(item.reservedQty);
  const prevAvailable = roundQty(prevCurrent - prevReserved);

  let nextCurrent = prevCurrent;
  let nextReserved = prevReserved;

  switch (movementType) {
    case 'receive':
    case 'return':
      nextCurrent = roundQty(prevCurrent + qty);
      break;
    case 'reserve':
      nextReserved = roundQty(prevReserved + qty);
      if (!item.allowNegativeOverride && roundQty(nextCurrent - nextReserved) < 0) {
        return {
          ok: false,
          error: `Insufficient available stock to reserve ${qty}. Available: ${prevAvailable}.`,
        };
      }
      break;
    case 'release':
      if (qty > prevReserved) {
        return {
          ok: false,
          error: `Cannot release ${qty}; only ${prevReserved} currently reserved.`,
        };
      }
      nextReserved = roundQty(prevReserved - qty);
      break;
    case 'issue':
    case 'consume':
      if (fromReserved) {
        const releaseQty = Math.min(prevReserved, qty);
        nextReserved = roundQty(prevReserved - releaseQty);
      }
      nextCurrent = roundQty(prevCurrent - qty);
      if (!item.allowNegativeOverride && (nextCurrent < 0 || roundQty(nextCurrent - nextReserved) < 0)) {
        return {
          ok: false,
          error: `Insufficient available stock for ${movementType} of ${qty}. Current: ${prevCurrent}, Reserved: ${prevReserved}, Available: ${prevAvailable}.`,
        };
      }
      break;
    case 'damaged':
      nextCurrent = roundQty(prevCurrent - qty);
      if (!item.allowNegativeOverride && (nextCurrent < 0 || roundQty(nextCurrent - nextReserved) < 0)) {
        return {
          ok: false,
          error: `Cannot record ${qty} damaged; available stock is ${prevAvailable}.`,
        };
      }
      break;
    case 'adjust':
      nextCurrent =
        adjustmentDirection === 'subtract'
          ? roundQty(prevCurrent - qty)
          : roundQty(prevCurrent + qty);
      if (!item.allowNegativeOverride && (nextCurrent < 0 || roundQty(nextCurrent - nextReserved) < 0)) {
        return {
          ok: false,
          error: `Adjustment would result in negative available stock (${roundQty(nextCurrent - nextReserved)}).`,
        };
      }
      break;
    default:
      return { ok: false, error: `Unsupported stock movement type: ${String(movementType)}` };
  }

  const nextAvailable = roundQty(nextCurrent - nextReserved);
  const newStatus = deriveItemStatus(nextCurrent, nextReserved, item.minThreshold, item.status);
  const crossedBelowThreshold =
    item.minThreshold > 0 &&
    prevAvailable > item.minThreshold &&
    nextAvailable <= item.minThreshold;

  return {
    ok: true,
    previousCurrentQty: prevCurrent,
    newCurrentQty: nextCurrent,
    previousReservedQty: prevReserved,
    newReservedQty: nextReserved,
    previousAvailableQty: prevAvailable,
    newAvailableQty: nextAvailable,
    newStatus,
    crossedBelowThreshold,
  };
}

/**
 * Computes decimal-safe Purchase Order line totals, subtotal, discount, tax, and grand total.
 */
export function calculatePurchaseOrderTotals(
  rawItems: Array<{
    id?: string;
    itemId: string;
    itemName: string;
    sku: string;
    unit: string;
    orderedQty: number;
    receivedQty?: number;
    unitCost: number;
    discountPercent?: number;
  }>,
  taxRate = 0
): {
  items: PurchaseOrderLineItem[];
  subtotal: number;
  discountTotal: number;
  taxAmount: number;
  total: number;
} {
  let subtotal = 0;
  let discountTotal = 0;

  const items: PurchaseOrderLineItem[] = rawItems.map((row, idx) => {
    const orderedQty = Math.max(0.001, roundQty(Number(row.orderedQty) || 0));
    const receivedQty = Math.max(0, roundQty(Number(row.receivedQty) || 0));
    const unitCost = Math.max(0, roundMoney(Number(row.unitCost) || 0));
    const discountPercent = Math.min(100, Math.max(0, roundMoney(Number(row.discountPercent) || 0)));

    const gross = roundMoney(orderedQty * unitCost);
    const discount = roundMoney(gross * (discountPercent / 100));
    const lineTotal = roundMoney(gross - discount);

    subtotal = roundMoney(subtotal + gross);
    discountTotal = roundMoney(discountTotal + discount);

    return {
      id: row.id || `poli_${idx + 1}`,
      itemId: row.itemId,
      itemName: row.itemName,
      sku: row.sku,
      unit: row.unit,
      orderedQty,
      receivedQty,
      unitCost,
      discountPercent,
      lineTotal,
    };
  });

  const taxableBase = Math.max(0, roundMoney(subtotal - discountTotal));
  const safeTaxRate = Math.min(100, Math.max(0, Number(taxRate) || 0));
  const taxAmount = roundMoney(taxableBase * (safeTaxRate / 100));
  const total = roundMoney(taxableBase + taxAmount);

  return { items, subtotal, discountTotal, taxAmount, total };
}

export function canTransitionPoStatus(from: PurchaseOrderStatus, to: PurchaseOrderStatus): boolean {
  return VALID_PO_TRANSITIONS[from]?.includes(to) ?? false;
}

export function computeLowStockAlerts(
  orgId: string,
  items: InventoryItem[],
  suppliers: Supplier[]
): LowStockAlert[] {
  const supplierMap = new Map(suppliers.filter((s) => s.orgId === orgId).map((s) => [s.id, s]));
  const alerts: LowStockAlert[] = [];

  for (const item of items) {
    if (item.orgId !== orgId || item.status === 'Discontinued') continue;
    const avail = roundQty(item.currentQty - item.reservedQty);
    if (avail > 0 && (item.minThreshold <= 0 || avail > item.minThreshold)) continue;

    const targetQty = Math.max(item.minThreshold * 2, item.minThreshold + 1, 1);
    const suggestedOrderQty = Math.max(1, Math.ceil(targetQty - Math.max(0, avail)));
    const sup = item.preferredSupplierId ? supplierMap.get(item.preferredSupplierId) : undefined;

    alerts.push({
      itemId: item.id,
      itemName: item.name,
      sku: item.sku,
      category: item.category,
      unit: item.unit,
      currentQty: roundQty(item.currentQty),
      reservedQty: roundQty(item.reservedQty),
      availableQty: avail,
      minThreshold: roundQty(item.minThreshold),
      suggestedOrderQty,
      preferredSupplierId: item.preferredSupplierId || sup?.id,
      preferredSupplierName: sup?.name || item.preferredSupplierName,
      preferredSupplierEmail: sup?.email,
      preferredSupplierPhone: sup?.phone,
      severity: avail <= 0 ? 'out_of_stock' : 'low_stock',
    });
  }

  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'out_of_stock' ? -1 : 1;
    return a.availableQty - b.availableQty;
  });
}

export function computeInventoryDashboard(params: {
  orgId: string;
  items: InventoryItem[];
  movements: StockMovement[];
  purchaseOrders: PurchaseOrder[];
}): InventoryDashboardSummary {
  const orgItems = params.items.filter((i) => i.orgId === params.orgId);
  const orgMovements = params.movements.filter((m) => m.orgId === params.orgId);
  const orgPos = params.purchaseOrders.filter((p) => p.orgId === params.orgId);

  let availableStockUnits = 0;
  let reservedStockUnits = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let estimatedStockValuation = 0;

  for (const item of orgItems) {
    if (item.status === 'Discontinued') continue;
    const avail = roundQty(item.currentQty - item.reservedQty);
    availableStockUnits = roundQty(availableStockUnits + Math.max(0, avail));
    reservedStockUnits = roundQty(reservedStockUnits + item.reservedQty);
    estimatedStockValuation = roundMoney(estimatedStockValuation + Math.max(0, item.currentQty) * item.unitCost);
    if (avail <= 0) outOfStockCount += 1;
    else if (item.minThreshold > 0 && avail <= item.minThreshold) lowStockCount += 1;
  }

  const pendingPurchaseOrdersCount = orgPos.filter((p) =>
    ['Draft', 'Pending Approval', 'Approved', 'Sent', 'Partially Received'].includes(p.status)
  ).length;

  const damagedUnits = roundQty(
    orgMovements.filter((m) => m.movementType === 'damaged').reduce((acc, m) => acc + m.quantity, 0)
  );
  const returnedUnits = roundQty(
    orgMovements.filter((m) => m.movementType === 'return').reduce((acc, m) => acc + m.quantity, 0)
  );

  return {
    totalItems: orgItems.length,
    activeItems: orgItems.filter((i) => i.status !== 'Discontinued').length,
    availableStockUnits,
    reservedStockUnits,
    lowStockCount,
    outOfStockCount,
    totalMovements: orgMovements.length,
    pendingPurchaseOrdersCount,
    estimatedStockValuation,
    damagedUnits,
    returnedUnits,
  };
}

export function computeInventoryReports(params: {
  orgId: string;
  items: InventoryItem[];
  movements: StockMovement[];
  purchaseOrders: PurchaseOrder[];
  suppliers: Supplier[];
  jobMaterials: JobMaterial[];
}): InventoryReportsSummary {
  const { orgId } = params;
  const orgItems = params.items.filter((i) => i.orgId === orgId);
  const orgMovements = params.movements.filter((m) => m.orgId === orgId);
  const orgPos = params.purchaseOrders.filter((p) => p.orgId === orgId);
  const orgJobMats = params.jobMaterials.filter((m) => m.orgId === orgId);

  const catMap = new Map<string, { category: string; itemCount: number; availableUnits: number; valuation: number }>();
  let estimatedValuation = 0;

  for (const item of orgItems) {
    if (item.status === 'Discontinued') continue;
    const val = roundMoney(Math.max(0, item.currentQty) * item.unitCost);
    estimatedValuation = roundMoney(estimatedValuation + val);
    const key = item.category || 'Uncategorized';
    const curr = catMap.get(key) || { category: key, itemCount: 0, availableUnits: 0, valuation: 0 };
    curr.itemCount += 1;
    curr.availableUnits = roundQty(curr.availableUnits + Math.max(0, item.availableQty));
    curr.valuation = roundMoney(curr.valuation + val);
    catMap.set(key, curr);
  }

  const supSpendMap = new Map<
    string,
    { supplierId: string; supplierName: string; poCount: number; totalSpend: number; receivedSpend: number }
  >();
  for (const po of orgPos) {
    if (po.status === 'Cancelled') continue;
    const curr = supSpendMap.get(po.supplierId) || {
      supplierId: po.supplierId,
      supplierName: po.supplierName,
      poCount: 0,
      totalSpend: 0,
      receivedSpend: 0,
    };
    curr.poCount += 1;
    curr.totalSpend = roundMoney(curr.totalSpend + po.total);
    if (po.status === 'Received' || po.status === 'Partially Received') {
      const recVal = po.items.reduce(
        (acc, li) => acc + li.receivedQty * li.unitCost * (1 - li.discountPercent / 100),
        0
      );
      curr.receivedSpend = roundMoney(curr.receivedSpend + recVal);
    }
    supSpendMap.set(po.supplierId, curr);
  }

  const jobMap = new Map<
    string,
    { jobId: string; jobNumber: string; itemsCount: number; consumedUnits: number; estimatedCost: number }
  >();
  for (const jm of orgJobMats) {
    const curr = jobMap.get(jm.jobId) || {
      jobId: jm.jobId,
      jobNumber: jm.jobNumber || jm.jobId,
      itemsCount: 0,
      consumedUnits: 0,
      estimatedCost: 0,
    };
    curr.itemsCount += 1;
    curr.consumedUnits = roundQty(curr.consumedUnits + jm.consumedQty);
    curr.estimatedCost = roundMoney(curr.estimatedCost + jm.consumedQty * (jm.unitCostSnapshot || 0));
    jobMap.set(jm.jobId, curr);
  }

  const damagedMovements = orgMovements.filter((m) => m.movementType === 'damaged');
  const returnedMovements = orgMovements.filter((m) => m.movementType === 'return');

  return {
    estimatedValuation,
    valuationNote:
      'Estimated inventory valuation equals current on-hand quantity multiplied by each item\'s recorded unit cost. It is an operational estimate and not actual accounting profit or audited COGS.',
    byCategory: Array.from(catMap.values()).sort((a, b) => b.valuation - a.valuation),
    supplierSpend: Array.from(supSpendMap.values()).sort((a, b) => b.totalSpend - a.totalSpend),
    jobConsumption: Array.from(jobMap.values()).sort((a, b) => b.consumedUnits - a.consumedUnits),
    damagedReturned: {
      damagedUnits: roundQty(damagedMovements.reduce((a, m) => a + m.quantity, 0)),
      returnedUnits: roundQty(returnedMovements.reduce((a, m) => a + m.quantity, 0)),
      damagedMovements: damagedMovements.length,
      returnedMovements: returnedMovements.length,
    },
    lowStockItems: computeLowStockAlerts(orgId, orgItems, params.suppliers),
  };
}
