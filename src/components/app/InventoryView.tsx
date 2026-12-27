import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Download,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Truck,
  XCircle,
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
import { formatCurrency, formatTimestamp, makeSafeId } from '../../lib/format';
import {
  canApprovePurchaseOrder,
  canDeleteInventory,
  canManageInventory,
  DEFAULT_INVENTORY_CATEGORIES,
  INVENTORY_UNITS,
  roundMoney,
} from '../../lib/inventoryEngine';
import { generatePurchaseOrderPdf } from '../../lib/poPdfGenerator';
import {
  actOnJobMaterialOnServer,
  approvePurchaseOrderOnServer,
  createInventoryCategoryOnServer,
  createInventoryItemOnServer,
  createPurchaseOrderOnServer,
  createSupplierOnServer,
  deleteInventoryItemOnServer,
  fetchInventoryOverview,
  recordStockMovementOnServer,
  receivePurchaseOrderOnServer,
  runInventoryAiAssistOnServer,
  updateInventoryItemOnServer,
  updatePurchaseOrderOnServer,
  updateSupplierOnServer,
  type InventoryOverviewResponse,
} from '../../services/firestoreService';
import type {
  InventoryAiTaskType,
  InventoryItem,
  Job,
  JobMaterial,
  LowStockAlert,
  Organization,
  OrgRole,
  PurchaseOrder,
  StockMovementType,
  Supplier,
  SupplierStatus,
} from '../../types/domain';
import { ConfirmDialog, EmptyState, Modal, StatusText } from '../BrandUI';

type InventoryTab =
  | 'dashboard'
  | 'items'
  | 'movements'
  | 'suppliers'
  | 'purchase_orders'
  | 'alerts'
  | 'reports'
  | 'ai';

const MOVEMENT_TYPES: Array<{ id: StockMovementType; label: string }> = [
  { id: 'receive', label: 'Receive Stock' },
  { id: 'issue', label: 'Issue Stock' },
  { id: 'reserve', label: 'Reserve Stock' },
  { id: 'release', label: 'Release Reserved' },
  { id: 'adjust', label: 'Adjust Stock' },
  { id: 'damaged', label: 'Record Damaged' },
  { id: 'return', label: 'Return Materials' },
  { id: 'consume', label: 'Consume Stock' },
];

const ITEMS_PER_PAGE = 15;

export function InventoryView({
  org,
  role,
  jobs,
  getIdToken,
  onToast,
  onActivityCreated,
}: {
  org: Organization;
  role: OrgRole;
  jobs: Job[];
  getIdToken: () => Promise<string | null>;
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onActivityCreated?: () => Promise<void>;
}) {
  const isManager = canManageInventory(role);
  const isAdmin = canDeleteInventory(role);
  const canApprovePo = canApprovePurchaseOrder(role);
  const tz = org.timeZone || 'America/Chicago';

  const [tab, setTab] = useState<InventoryTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<InventoryOverviewResponse | null>(null);

  // Items filtering & pagination
  const [itemSearch, setItemSearch] = useState('');
  const [itemCategoryFilter, setItemCategoryFilter] = useState('All');
  const [itemStatusFilter, setItemStatusFilter] = useState('All');
  const [itemPage, setItemPage] = useState(1);

  // Item modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [itemForm, setItemForm] = useState({
    name: '',
    sku: '',
    barcode: '',
    description: '',
    category: DEFAULT_INVENTORY_CATEGORIES[0],
    unit: 'each',
    currentQty: '0',
    minThreshold: '5',
    preferredSupplierId: '',
    storageLocation: '',
    unitCost: '0',
    taxClass: 'Taxable',
    status: 'Active' as InventoryItem['status'],
    allowNegativeOverride: false,
  });
  const [savingItem, setSavingItem] = useState(false);
  const [deleteItemTarget, setDeleteItemTarget] = useState<InventoryItem | null>(null);

  // Category modal
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  // Stock Movement modal
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [moveForm, setMoveForm] = useState({
    itemId: '',
    movementType: 'receive' as StockMovementType,
    quantity: '1',
    adjustmentDirection: 'add' as 'add' | 'subtract',
    reason: '',
    jobId: '',
  });
  const [moveRequestId, setMoveRequestId] = useState('');
  const [savingMove, setSavingMove] = useState(false);

  // Supplier modal
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [supplierForm, setSupplierForm] = useState({
    name: '',
    contactPerson: '',
    email: '',
    phone: '',
    address: '',
    website: '',
    category: '',
    productsSupplied: '',
    paymentTerms: 'Net 30',
    notes: '',
    status: 'Active' as SupplierStatus,
  });
  const [savingSupplier, setSavingSupplier] = useState(false);

  // PO Creation modal
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poTaxRate, setPoTaxRate] = useState(String(org.defaultTaxRate || 0));
  const [poTaxLabel, setPoTaxLabel] = useState(org.taxLabel || 'Tax');
  const [poDeliveryDate, setPoDeliveryDate] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poSubmitNow, setPoSubmitNow] = useState(false);
  const [poLines, setPoLines] = useState<Array<{ itemId: string; orderedQty: string; unitCost: string; discountPercent: string }>>([]);
  const [savingPo, setSavingPo] = useState(false);

  // PO History modal
  const [historyPo, setHistoryPo] = useState<PurchaseOrder | null>(null);

  // PO Approval decision modal
  const [approveTarget, setApproveTarget] = useState<{ po: PurchaseOrder; decision: 'Approved' | 'Rejected' } | null>(null);
  const [approveNote, setApproveNote] = useState('');
  const [savingApprove, setSavingApprove] = useState(false);

  // PO Receive modal
  const [receivePo, setReceivePo] = useState<PurchaseOrder | null>(null);
  const [receiveKey, setReceiveKey] = useState('');
  const [receiveQtys, setReceiveQtys] = useState<Record<string, string>>({});
  const [savingReceive, setSavingReceive] = useState(false);

  // Technician job material modal
  const [techActionTarget, setTechActionTarget] = useState<{ material: JobMaterial; action: 'consume' | 'return' } | null>(null);
  const [techQty, setTechQty] = useState('1');
  const [techReason, setTechReason] = useState('');
  const [savingTech, setSavingTech] = useState(false);

  // AI Assistant state
  const [aiTask, setAiTask] = useState<InventoryAiTaskType>('stock_summary');
  const [aiNotes, setAiNotes] = useState('');
  const [aiCreateDraftPo, setAiCreateDraftPo] = useState(false);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiOutput, setAiOutput] = useState<{
    title: string;
    summary: string;
    facts: string[];
    recommendations: string[];
    suggestedPoItems: Array<{ itemId: string; quantity: number; reason: string }>;
    reviewNotice: string;
    createdDraftPo: PurchaseOrder | null;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired. Please sign in again.');
      const res = await fetchInventoryOverview(token, org.id);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load inventory data.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken, org.id]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const categories = useMemo(() => {
    const names = new Set<string>(DEFAULT_INVENTORY_CATEGORIES);
    for (const c of data?.categories || []) names.add(c.name);
    for (const i of data?.items || []) if (i.category) names.add(i.category);
    return Array.from(names).sort();
  }, [data?.categories, data?.items]);

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return (data?.items || []).filter((item) => {
      if (itemCategoryFilter !== 'All' && item.category !== itemCategoryFilter) return false;
      if (itemStatusFilter !== 'All' && item.status !== itemStatusFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.sku} ${item.barcode || ''} ${item.storageLocation || ''} ${item.preferredSupplierName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data?.items, itemSearch, itemCategoryFilter, itemStatusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / ITEMS_PER_PAGE));
  const pagedItems = filteredItems.slice((itemPage - 1) * ITEMS_PER_PAGE, itemPage * ITEMS_PER_PAGE);

  // Technicians get a strictly redacted assigned-job-materials view only
  if (!isManager) {
    const materials = data?.jobMaterials || [];
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#09172D]">Assigned Job Materials</h1>
            <p className="text-sm text-slate-600">
              Record material usage or return unused parts for your assigned jobs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {materials.length === 0 ? (
            <EmptyState
              title="No job materials assigned"
              description="Materials added to your assigned jobs will appear here so you can log usage and returns."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F4F7FB] border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="py-3 px-4 font-medium">Job</th>
                    <th className="py-3 px-4 font-medium">Item</th>
                    <th className="py-3 px-4 font-medium text-right">Planned</th>
                    <th className="py-3 px-4 font-medium text-right">Issued</th>
                    <th className="py-3 px-4 font-medium text-right">Consumed</th>
                    <th className="py-3 px-4 font-medium text-right">Returned</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {materials.map((m) => (
                    <tr key={m.id}>
                      <td className="py-3 px-4 font-medium text-[#09172D] tabular-nums">{m.jobNumber}</td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#09172D]">{m.itemName}</p>
                        <p className="text-xs text-slate-500">{m.sku} · {m.unit}</p>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">{m.plannedQty}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{m.issuedQty}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-medium">{m.consumedQty}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{m.returnedQty}</td>
                      <td className="py-3 px-4"><StatusText status={m.status} /></td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setTechQty(String(Math.max(1, m.issuedQty || 1)));
                            setTechReason('');
                            setTechActionTarget({ material: m, action: 'consume' });
                          }}
                          className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          Consume
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTechQty(String(Math.max(1, m.issuedQty || 1)));
                            setTechReason('');
                            setTechActionTarget({ material: m, action: 'return' });
                          }}
                          className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                        >
                          Return
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <Modal
          open={Boolean(techActionTarget)}
          title={
            techActionTarget
              ? `${techActionTarget.action === 'consume' ? 'Record Consumed' : 'Return Unused'} — ${techActionTarget.material.itemName}`
              : ''
          }
          onClose={() => !savingTech && setTechActionTarget(null)}
          maxWidth="max-w-sm"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!techActionTarget) return;
              const qty = Number(techQty);
              if (!Number.isFinite(qty) || qty <= 0) {
                onToast('error', 'Quantity must be greater than zero.');
                return;
              }
              setSavingTech(true);
              try {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication session expired.');
                await actOnJobMaterialOnServer(token, techActionTarget.material.id, {
                  action: techActionTarget.action,
                  quantity: qty,
                  reason: techReason.trim() || `${techActionTarget.action} on ${techActionTarget.material.jobNumber}`,
                });
                onToast('success', 'Material update recorded.');
                setTechActionTarget(null);
                await loadOverview();
              } catch (err) {
                onToast('error', err instanceof Error ? err.message : 'Unable to record material update.');
              } finally {
                setSavingTech(false);
              }
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Quantity *</label>
              <input
                type="number"
                min="0.001"
                step="any"
                required
                value={techQty}
                onChange={(e) => setTechQty(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Note</label>
              <input
                type="text"
                value={techReason}
                onChange={(e) => setTechReason(e.target.value)}
                placeholder="Optional note"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setTechActionTarget(null)} className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={savingTech} className="px-4 py-2 text-xs font-semibold text-white bg-[#09172D] rounded-lg cursor-pointer disabled:opacity-50">
                {savingTech ? 'Saving...' : 'Confirm'}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  function openNewItem() {
    setEditingItem(null);
    setItemForm({
      name: '',
      sku: '',
      barcode: '',
      description: '',
      category: categories[0] || DEFAULT_INVENTORY_CATEGORIES[0],
      unit: 'each',
      currentQty: '0',
      minThreshold: '5',
      preferredSupplierId: '',
      storageLocation: '',
      unitCost: '0',
      taxClass: 'Taxable',
      status: 'Active',
      allowNegativeOverride: false,
    });
    setItemModalOpen(true);
  }

  function openEditItem(item: InventoryItem) {
    setEditingItem(item);
    setItemForm({
      name: item.name,
      sku: item.sku,
      barcode: item.barcode || '',
      description: item.description || '',
      category: item.category,
      unit: item.unit,
      currentQty: String(item.currentQty),
      minThreshold: String(item.minThreshold),
      preferredSupplierId: item.preferredSupplierId || '',
      storageLocation: item.storageLocation || '',
      unitCost: String(item.unitCost),
      taxClass: item.taxClass || 'Taxable',
      status: item.status,
      allowNegativeOverride: Boolean(item.allowNegativeOverride),
    });
    setItemModalOpen(true);
  }

  function openMoveModal(preselectedItemId?: string) {
    setMoveForm({
      itemId: preselectedItemId || data?.items[0]?.id || '',
      movementType: 'receive',
      quantity: '1',
      adjustmentDirection: 'add',
      reason: '',
      jobId: '',
    });
    setMoveRequestId(makeSafeId('mv'));
    setMoveModalOpen(true);
  }

  function openNewSupplier() {
    setEditingSupplier(null);
    setSupplierForm({
      name: '',
      contactPerson: '',
      email: '',
      phone: '',
      address: '',
      website: '',
      category: '',
      productsSupplied: '',
      paymentTerms: 'Net 30',
      notes: '',
      status: 'Active',
    });
    setSupplierModalOpen(true);
  }

  function openEditSupplier(s: Supplier) {
    setEditingSupplier(s);
    setSupplierForm({
      name: s.name,
      contactPerson: s.contactPerson || '',
      email: s.email || '',
      phone: s.phone || '',
      address: s.address || '',
      website: s.website || '',
      category: s.category || '',
      productsSupplied: s.productsSupplied || '',
      paymentTerms: s.paymentTerms || 'Net 30',
      notes: s.notes || '',
      status: s.status,
    });
    setSupplierModalOpen(true);
  }

  function openNewPo(prefillAlert?: LowStockAlert) {
    const activeSuppliers = (data?.suppliers || []).filter((s) => s.status === 'Active');
    const preItem = prefillAlert ? (data?.items || []).find((i) => i.id === prefillAlert.itemId) : data?.items[0];
    setPoSupplierId(prefillAlert?.preferredSupplierId || activeSuppliers[0]?.id || '');
    setPoTaxRate(String(org.defaultTaxRate || 0));
    setPoTaxLabel(org.taxLabel || 'Tax');
    setPoDeliveryDate('');
    setPoNotes(prefillAlert ? `Manual replenishment draft for low-stock item ${prefillAlert.sku}` : '');
    setPoSubmitNow(false);
    setPoLines(
      preItem
        ? [
            {
              itemId: preItem.id,
              orderedQty: String(prefillAlert ? Math.max(1, prefillAlert.suggestedOrderQty) : 1),
              unitCost: String(preItem.unitCost || 0),
              discountPercent: '0',
            },
          ]
        : []
    );
    setPoModalOpen(true);
  }

  function openReceiveModal(po: PurchaseOrder) {
    setReceivePo(po);
    setReceiveKey(makeSafeId('rcpt'));
    const next: Record<string, string> = {};
    for (const line of po.items) {
      const remaining = Math.max(0, line.orderedQty - line.receivedQty);
      next[line.itemId] = remaining > 0 ? String(remaining) : '0';
    }
    setReceiveQtys(next);
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    setSavingItem(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      if (editingItem) {
        await updateInventoryItemOnServer(token, editingItem.id, {
          name: itemForm.name.trim(),
          sku: itemForm.sku.trim(),
          barcode: itemForm.barcode.trim(),
          description: itemForm.description.trim(),
          category: itemForm.category,
          unit: itemForm.unit,
          minThreshold: Number(itemForm.minThreshold) || 0,
          preferredSupplierId: itemForm.preferredSupplierId,
          storageLocation: itemForm.storageLocation.trim(),
          unitCost: Number(itemForm.unitCost) || 0,
          taxClass: itemForm.taxClass.trim(),
          status: itemForm.status,
          ...(isAdmin ? { allowNegativeOverride: itemForm.allowNegativeOverride } : {}),
        });
        onToast('success', `Updated item "${itemForm.name}".`);
      } else {
        await createInventoryItemOnServer(token, {
          orgId: org.id,
          name: itemForm.name.trim(),
          sku: itemForm.sku.trim(),
          barcode: itemForm.barcode.trim() || undefined,
          description: itemForm.description.trim() || undefined,
          category: itemForm.category,
          unit: itemForm.unit,
          currentQty: Number(itemForm.currentQty) || 0,
          minThreshold: Number(itemForm.minThreshold) || 0,
          preferredSupplierId: itemForm.preferredSupplierId || undefined,
          storageLocation: itemForm.storageLocation.trim() || undefined,
          unitCost: Number(itemForm.unitCost) || 0,
          taxClass: itemForm.taxClass.trim() || undefined,
          allowNegativeOverride: isAdmin ? itemForm.allowNegativeOverride : false,
        });
        onToast('success', `Created inventory item "${itemForm.name}".`);
      }
      setItemModalOpen(false);
      await loadOverview();
      if (onActivityCreated) await onActivityCreated();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save item.');
    } finally {
      setSavingItem(false);
    }
  }

  async function handleDeleteItem() {
    if (!deleteItemTarget) return;
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await deleteInventoryItemOnServer(token, deleteItemTarget.id);
      onToast('info', `Deleted "${deleteItemTarget.name}".`);
      setDeleteItemTarget(null);
      await loadOverview();
      if (onActivityCreated) await onActivityCreated();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to delete item.');
    }
  }

  async function handleSaveCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!catName.trim()) return;
    setSavingCat(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await createInventoryCategoryOnServer(token, {
        orgId: org.id,
        name: catName.trim(),
        description: catDesc.trim() || undefined,
      });
      onToast('success', `Added category "${catName.trim()}".`);
      setCatName('');
      setCatDesc('');
      setCategoryModalOpen(false);
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to create category.');
    } finally {
      setSavingCat(false);
    }
  }

  async function handleRecordMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!moveForm.itemId) return;
    const qty = Number(moveForm.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      onToast('error', 'Quantity must be greater than zero.');
      return;
    }
    if (!moveForm.reason.trim()) {
      onToast('error', 'A movement reason is required for the audit log.');
      return;
    }
    setSavingMove(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const linkedJob = jobs.find((j) => j.id === moveForm.jobId);
      const res = await recordStockMovementOnServer(token, {
        itemId: moveForm.itemId,
        movementType: moveForm.movementType,
        quantity: qty,
        reason: moveForm.reason.trim(),
        ...(moveForm.movementType === 'adjust' ? { adjustmentDirection: moveForm.adjustmentDirection } : {}),
        ...(linkedJob ? { jobId: linkedJob.id, jobNumber: linkedJob.jobNumber } : {}),
        requestId: moveRequestId || makeSafeId('mv'),
      });
      onToast(
        res.lowStockTriggered ? 'info' : 'success',
        res.lowStockTriggered
          ? `Movement recorded. Low-stock alert triggered for ${res.item.sku}.`
          : `Stock movement recorded for ${res.item.sku}.`
      );
      setMoveModalOpen(false);
      await loadOverview();
      if (onActivityCreated) await onActivityCreated();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to record stock movement.');
    } finally {
      setSavingMove(false);
    }
  }

  async function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault();
    setSavingSupplier(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      if (editingSupplier) {
        await updateSupplierOnServer(token, editingSupplier.id, supplierForm);
        onToast('success', `Updated supplier "${supplierForm.name}".`);
      } else {
        await createSupplierOnServer(token, { orgId: org.id, ...supplierForm });
        onToast('success', `Added supplier "${supplierForm.name}".`);
      }
      setSupplierModalOpen(false);
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save supplier.');
    } finally {
      setSavingSupplier(false);
    }
  }

  async function handleCreatePo(e: React.FormEvent) {
    e.preventDefault();
    if (!poSupplierId) {
      onToast('error', 'Select a supplier.');
      return;
    }
    const validLines = poLines
      .map((l) => ({
        itemId: l.itemId,
        orderedQty: Number(l.orderedQty),
        unitCost: Number(l.unitCost),
        discountPercent: Number(l.discountPercent) || 0,
      }))
      .filter((l) => l.itemId && l.orderedQty > 0);
    if (validLines.length === 0) {
      onToast('error', 'Add at least one valid line item.');
      return;
    }
    setSavingPo(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await createPurchaseOrderOnServer(token, {
        orgId: org.id,
        supplierId: poSupplierId,
        items: validLines,
        taxRate: Number(poTaxRate) || 0,
        taxLabel: poTaxLabel.trim() || 'Tax',
        expectedDeliveryDate: poDeliveryDate || undefined,
        notes: poNotes.trim() || undefined,
        submitForApproval: poSubmitNow,
      });
      onToast('success', `Created ${res.purchaseOrder.poNumber} (${res.purchaseOrder.status}).`);
      setPoModalOpen(false);
      setTab('purchase_orders');
      await loadOverview();
      if (onActivityCreated) await onActivityCreated();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to create purchase order.');
    } finally {
      setSavingPo(false);
    }
  }

  async function handlePoStatus(po: PurchaseOrder, status: PurchaseOrder['status']) {
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await updatePurchaseOrderOnServer(token, po.id, { status });
      onToast('success', `${po.poNumber} moved to ${status}.`);
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update purchase order.');
    }
  }

  async function handleApprovePo(e: React.FormEvent) {
    e.preventDefault();
    if (!approveTarget) return;
    setSavingApprove(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await approvePurchaseOrderOnServer(token, approveTarget.po.id, approveTarget.decision, approveNote.trim() || undefined);
      onToast('success', `${approveTarget.po.poNumber} ${approveTarget.decision.toLowerCase()}.`);
      setApproveTarget(null);
      setApproveNote('');
      await loadOverview();
      if (onActivityCreated) await onActivityCreated();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to record approval decision.');
    } finally {
      setSavingApprove(false);
    }
  }

  async function handleReceivePo(e: React.FormEvent) {
    e.preventDefault();
    if (!receivePo) return;
    const receivedItems = Object.entries(receiveQtys)
      .map(([itemId, val]) => ({ itemId, quantity: Number(val) }))
      .filter((entry) => Number.isFinite(entry.quantity) && entry.quantity > 0);
    if (receivedItems.length === 0) {
      onToast('error', 'Enter a positive received quantity for at least one item.');
      return;
    }
    setSavingReceive(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await receivePurchaseOrderOnServer(token, receivePo.id, {
        receiptKey: receiveKey.trim() || makeSafeId('rcpt'),
        items: receivedItems,
      });
      onToast('success', `Recorded receipt for ${res.purchaseOrder.poNumber} (${res.purchaseOrder.status}).`);
      setReceivePo(null);
      await loadOverview();
      if (onActivityCreated) await onActivityCreated();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to record shipment receipt.');
    } finally {
      setSavingReceive(false);
    }
  }

  async function handleRunAi(e: React.FormEvent) {
    e.preventDefault();
    setAiRunning(true);
    setAiOutput(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await runInventoryAiAssistOnServer(token, {
        orgId: org.id,
        taskType: aiTask,
        notes: aiNotes.trim() || undefined,
        createDraftPo: aiTask === 'draft_purchase_order' && aiCreateDraftPo,
      });
      setAiOutput({ ...res.result, createdDraftPo: res.createdDraftPo });
      if (res.createdDraftPo) {
        onToast('success', `Created Draft PO ${res.createdDraftPo.poNumber} for human review.`);
        await loadOverview();
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'AI assistant request failed.');
    } finally {
      setAiRunning(false);
    }
  }

  const dash = data?.dashboard;
  const reports = data?.reports;
  const alerts = data?.lowStockAlerts || [];
  const purchaseOrders = data?.purchaseOrders || [];
  const suppliers = data?.suppliers || [];
  const movements = data?.movements || [];

  const TABS: Array<{ id: InventoryTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: Boxes },
    { id: 'items', label: 'Items', icon: Package },
    { id: 'movements', label: 'Stock Movements', icon: ArrowLeftRight },
    { id: 'suppliers', label: 'Suppliers', icon: Truck },
    { id: 'purchase_orders', label: 'Purchase Orders', icon: ClipboardList },
    { id: 'alerts', label: `Alerts${alerts.length > 0 ? ` (${alerts.length})` : ''}`, icon: AlertTriangle },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'ai', label: 'AI Assistant', icon: Sparkles },
  ];

  const poPreviewTotal = roundMoney(
    poLines.reduce((sum, l) => {
      const gross = (Number(l.orderedQty) || 0) * (Number(l.unitCost) || 0);
      const disc = gross * (Math.min(100, Math.max(0, Number(l.discountPercent) || 0)) / 100);
      return sum + (gross - disc);
    }, 0) * (1 + (Number(poTaxRate) || 0) / 100)
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">Inventory & Purchasing</h1>
          <p className="text-sm text-slate-600">
            Track stock quantities, suppliers, purchase orders, job materials, and replenishment alerts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#087FE8]' : ''}`} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => openMoveModal()}
            disabled={!data?.items.length}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" /> Move Stock
          </button>
          <button
            type="button"
            onClick={openNewItem}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Item
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex overflow-x-auto gap-1 border-b border-slate-200 pb-px">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#087FE8] text-[#087FE8]'
                  : 'border-transparent text-slate-600 hover:text-[#09172D]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* TAB 1: DASHBOARD */}
          {tab === 'dashboard' && dash && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Total Inventory Items', value: dash.totalItems, sub: `${dash.activeItems} active` },
                  { label: 'Available Stock Units', value: dash.availableStockUnits, sub: `${dash.reservedStockUnits} reserved for jobs` },
                  { label: 'Low-Stock Items', value: dash.lowStockCount, sub: `${dash.outOfStockCount} out of stock`, warn: dash.lowStockCount > 0 },
                  { label: 'Pending Purchase Orders', value: dash.pendingPurchaseOrdersCount, sub: `${dash.totalMovements} stock movements` },
                ].map((k) => (
                  <div key={k.label} className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs font-medium text-slate-500">{k.label}</p>
                    <p className={`text-2xl font-bold tabular-nums mt-1 ${k.warn ? 'text-amber-700' : 'text-[#09172D]'}`}>
                      {k.value}
                    </p>
                    <p className="text-xs text-slate-500 mt-1 tabular-nums">{k.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-[#09172D]">Recent Stock Activity</h2>
                    <button
                      type="button"
                      onClick={() => setTab('movements')}
                      className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
                    >
                      View all movements
                    </button>
                  </div>
                  {movements.length === 0 ? (
                    <p className="text-sm text-slate-500">No stock movements recorded yet.</p>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {movements.slice(0, 8).map((mv) => (
                        <li key={mv.id} className="py-2.5 flex items-start justify-between gap-4 text-sm">
                          <div>
                            <p className="text-[#09172D] font-medium">
                              {mv.itemName} <span className="text-xs text-slate-500 font-normal">({mv.sku})</span>
                            </p>
                            <p className="text-xs text-slate-500">
                              {mv.movementType} · {mv.quantity} units · {mv.reason} · {mv.actorName}
                            </p>
                          </div>
                          <span className="text-xs text-slate-500 tabular-nums shrink-0">
                            {formatTimestamp(mv.occurredAtIso, org.dateFormat, tz)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                    <p className="text-xs font-medium text-slate-500">Estimated Stock Valuation</p>
                    <p className="text-2xl font-bold text-[#09172D] tabular-nums">
                      {formatCurrency(dash.estimatedStockValuation, org.currency)}
                    </p>
                    <p className="text-xs text-slate-500">
                      Operational estimate based on current quantity × unit cost. Not accounting profit.
                    </p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[#09172D]">Low-Stock Attention</h3>
                      <button
                        type="button"
                        onClick={() => setTab('alerts')}
                        className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
                      >
                        Review ({alerts.length})
                      </button>
                    </div>
                    {alerts.length === 0 ? (
                      <p className="text-xs text-slate-500">All tracked items are above minimum thresholds.</p>
                    ) : (
                      <ul className="space-y-2">
                        {alerts.slice(0, 5).map((a) => (
                          <li key={a.itemId} className="text-xs flex items-center justify-between gap-2">
                            <span className="text-[#09172D] truncate font-medium">{a.itemName}</span>
                            <span className={`tabular-nums shrink-0 font-semibold ${a.severity === 'out_of_stock' ? 'text-red-700' : 'text-amber-700'}`}>
                              {a.availableQty} / {a.minThreshold}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ITEMS */}
          {tab === 'items' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={itemSearch}
                      onChange={(e) => {
                        setItemSearch(e.target.value);
                        setItemPage(1);
                      }}
                      placeholder="Search name, SKU, barcode..."
                      className="pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg w-60"
                    />
                  </div>
                  <select
                    value={itemCategoryFilter}
                    onChange={(e) => {
                      setItemCategoryFilter(e.target.value);
                      setItemPage(1);
                    }}
                    className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="All">All Categories</option>
                    {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select
                    value={itemStatusFilter}
                    onChange={(e) => {
                      setItemStatusFilter(e.target.value);
                      setItemPage(1);
                    }}
                    className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Active">Active</option>
                    <option value="Low Stock">Low Stock</option>
                    <option value="Out of Stock">Out of Stock</option>
                    <option value="Discontinued">Discontinued</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setCategoryModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Category
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {pagedItems.length === 0 ? (
                  <EmptyState
                    title="No inventory items found"
                    description="Add your first part or adjust your search filters to view stock."
                    actionLabel="Add Inventory Item"
                    onAction={openNewItem}
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-[#F4F7FB] border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-3 px-4 font-medium">Item / SKU</th>
                          <th className="py-3 px-3 font-medium">Category</th>
                          <th className="py-3 px-3 font-medium text-right">Current</th>
                          <th className="py-3 px-3 font-medium text-right">Reserved</th>
                          <th className="py-3 px-3 font-medium text-right">Available</th>
                          <th className="py-3 px-3 font-medium text-right">Min</th>
                          <th className="py-3 px-3 font-medium text-right">Unit Cost</th>
                          <th className="py-3 px-3 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedItems.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <p className="font-medium text-[#09172D]">{item.name}</p>
                              <p className="text-xs text-slate-500 tabular-nums">
                                {item.sku}{item.storageLocation ? ` · ${item.storageLocation}` : ''}
                                {item.preferredSupplierName ? ` · ${item.preferredSupplierName}` : ''}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600">{item.category}</td>
                            <td className="py-3 px-3 text-right tabular-nums text-slate-700">{item.currentQty}</td>
                            <td className="py-3 px-3 text-right tabular-nums text-slate-500">{item.reservedQty}</td>
                            <td className="py-3 px-3 text-right tabular-nums font-semibold text-[#09172D]">
                              {item.availableQty} <span className="text-[11px] font-normal text-slate-500">{item.unit}</span>
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums text-slate-500">{item.minThreshold}</td>
                            <td className="py-3 px-3 text-right tabular-nums text-slate-700">
                              {formatCurrency(item.unitCost, org.currency)}
                            </td>
                            <td className="py-3 px-3"><StatusText status={item.status} /></td>
                            <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                              <button
                                type="button"
                                onClick={() => openMoveModal(item.id)}
                                className="p-1.5 text-slate-500 hover:text-[#087FE8] rounded cursor-pointer"
                                title="Record stock movement"
                              >
                                <ArrowLeftRight className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditItem(item)}
                                className="p-1.5 text-slate-500 hover:text-[#09172D] rounded cursor-pointer"
                                title="Edit item metadata"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteItemTarget(item)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                                  title="Delete item"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {filteredItems.length > ITEMS_PER_PAGE && (
                  <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                    <span className="tabular-nums">
                      Page {itemPage} of {totalPages} · {filteredItems.length} items
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={itemPage <= 1}
                        onClick={() => setItemPage((p) => p - 1)}
                        className="px-3 py-1 border border-slate-200 rounded disabled:opacity-40 cursor-pointer"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={itemPage >= totalPages}
                        onClick={() => setItemPage((p) => p + 1)}
                        className="px-3 py-1 border border-slate-200 rounded disabled:opacity-40 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: STOCK MOVEMENTS */}
          {tab === 'movements' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500">
                  Immutable server-verified stock ledger. All quantities are updated atomically with concurrency checks.
                </p>
                <button
                  type="button"
                  onClick={() => openMoveModal()}
                  disabled={!data?.items.length}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#09172D] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" /> Record Movement
                </button>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {movements.length === 0 ? (
                  <EmptyState
                    title="No stock movements recorded"
                    description="Receive, reserve, issue, adjust, or return stock to build your audit trail."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-[#F4F7FB] border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-3 px-4 font-medium">When</th>
                          <th className="py-3 px-3 font-medium">Item</th>
                          <th className="py-3 px-3 font-medium">Type</th>
                          <th className="py-3 px-3 font-medium text-right">Qty</th>
                          <th className="py-3 px-3 font-medium text-right">Avail. Before → After</th>
                          <th className="py-3 px-3 font-medium">Reason / Ref</th>
                          <th className="py-3 px-4 font-medium">User</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {movements.map((mv) => (
                          <tr key={mv.id}>
                            <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                              {formatTimestamp(mv.occurredAtIso, org.dateFormat, tz)}
                            </td>
                            <td className="py-3 px-3">
                              <p className="font-medium text-[#09172D]">{mv.itemName}</p>
                              <p className="text-xs text-slate-500">{mv.sku}</p>
                            </td>
                            <td className="py-3 px-3 text-xs font-medium capitalize text-[#09172D]">{mv.movementType}</td>
                            <td className="py-3 px-3 text-right tabular-nums font-medium">{mv.quantity}</td>
                            <td className="py-3 px-3 text-right tabular-nums text-xs text-slate-600">
                              {mv.previousAvailableQty} → <span className="text-[#09172D] font-semibold">{mv.newAvailableQty}</span>
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600">
                              <p>{mv.reason}</p>
                              {(mv.jobNumber || mv.poNumber) && (
                                <p className="text-[11px] text-[#087FE8] tabular-nums">
                                  {[mv.jobNumber, mv.poNumber].filter(Boolean).join(' · ')}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600">{mv.actorName}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: SUPPLIERS */}
          {tab === 'suppliers' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500">
                  Manage vendor contacts, payment terms, and supplied product lines. Restricted from Technician accounts.
                </p>
                <button
                  type="button"
                  onClick={openNewSupplier}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Supplier
                </button>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {suppliers.length === 0 ? (
                  <EmptyState
                    title="No suppliers yet"
                    description="Add suppliers to link preferred vendors to inventory items and generate purchase orders."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-[#F4F7FB] border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-3 px-4 font-medium">Supplier</th>
                          <th className="py-3 px-3 font-medium">Contact</th>
                          <th className="py-3 px-3 font-medium">Category / Products</th>
                          <th className="py-3 px-3 font-medium">Terms</th>
                          <th className="py-3 px-3 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium text-right">Edit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {suppliers.map((s) => (
                          <tr key={s.id}>
                            <td className="py-3 px-4">
                              <p className="font-medium text-[#09172D]">{s.name}</p>
                              {s.website && <p className="text-xs text-[#087FE8] truncate max-w-[200px]">{s.website}</p>}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600">
                              <p className="text-[#09172D]">{s.contactPerson || '—'}</p>
                              <p>{[s.email, s.phone].filter(Boolean).join(' · ') || 'No contact info'}</p>
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600">
                              <p>{s.category || '—'}</p>
                              {s.productsSupplied && <p className="text-slate-500 truncate max-w-[220px]">{s.productsSupplied}</p>}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600">{s.paymentTerms || '—'}</td>
                            <td className="py-3 px-3"><StatusText status={s.status} /></td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => openEditSupplier(s)}
                                className="p-1.5 text-slate-500 hover:text-[#09172D] rounded cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: PURCHASE ORDERS */}
          {tab === 'purchase_orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">
                  Owner/Administrator approval is required before purchase orders are sent or received.
                </p>
                <button
                  type="button"
                  onClick={() => openNewPo()}
                  disabled={!suppliers.length || !data?.items.length}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" /> New Purchase Order
                </button>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {purchaseOrders.length === 0 ? (
                  <EmptyState
                    title="No purchase orders yet"
                    description="Create a draft purchase order to replenish parts from your suppliers."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-[#F4F7FB] border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-3 px-4 font-medium">PO #</th>
                          <th className="py-3 px-3 font-medium">Supplier</th>
                          <th className="py-3 px-3 font-medium">Items</th>
                          <th className="py-3 px-3 font-medium text-right">Total</th>
                          <th className="py-3 px-3 font-medium">Status</th>
                          <th className="py-3 px-4 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {purchaseOrders.map((po) => {
                          const totalOrdered = po.items.reduce((s, l) => s + l.orderedQty, 0);
                          const totalReceived = po.items.reduce((s, l) => s + l.receivedQty, 0);
                          return (
                            <tr key={po.id}>
                              <td className="py-3 px-4">
                                <button
                                  type="button"
                                  onClick={() => setHistoryPo(po)}
                                  className="font-semibold text-[#087FE8] hover:underline tabular-nums cursor-pointer"
                                >
                                  {po.poNumber}
                                </button>
                                <p className="text-[11px] text-slate-500">
                                  {po.expectedDeliveryDate ? `ETA ${po.expectedDeliveryDate}` : 'No ETA'}
                                  {po.aiGenerated ? ' · AI Draft' : ''}
                                </p>
                              </td>
                              <td className="py-3 px-3 text-slate-700">{po.supplierName}</td>
                              <td className="py-3 px-3 text-xs text-slate-600 tabular-nums">
                                {po.items.length} line{po.items.length === 1 ? '' : 's'} · {totalReceived}/{totalOrdered} recv.
                              </td>
                              <td className="py-3 px-3 text-right tabular-nums font-semibold text-[#09172D]">
                                {formatCurrency(po.total, po.currency || org.currency)}
                              </td>
                              <td className="py-3 px-3"><StatusText status={po.status} /></td>
                              <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                                {po.status === 'Draft' && (
                                  <button
                                    type="button"
                                    onClick={() => void handlePoStatus(po, 'Pending Approval')}
                                    className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
                                  >
                                    Submit
                                  </button>
                                )}
                                {po.status === 'Pending Approval' && canApprovePo && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setApproveTarget({ po, decision: 'Approved' })}
                                      className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setApproveTarget({ po, decision: 'Rejected' })}
                                      className="inline-flex items-center gap-0.5 text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                                    >
                                      <XCircle className="w-3.5 h-3.5" /> Reject
                                    </button>
                                  </>
                                )}
                                {po.status === 'Approved' && (
                                  <button
                                    type="button"
                                    onClick={() => void handlePoStatus(po, 'Sent')}
                                    className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
                                  >
                                    Mark Sent
                                  </button>
                                )}
                                {(po.status === 'Approved' || po.status === 'Sent' || po.status === 'Partially Received') && (
                                  <button
                                    type="button"
                                    onClick={() => openReceiveModal(po)}
                                    className="text-xs font-semibold text-[#09172D] hover:underline cursor-pointer"
                                  >
                                    Receive
                                  </button>
                                )}
                                {(po.status === 'Draft' || po.status === 'Pending Approval') && (
                                  <button
                                    type="button"
                                    onClick={() => void handlePoStatus(po, 'Cancelled')}
                                    className="text-xs text-slate-500 hover:text-red-600 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    generatePurchaseOrderPdf(
                                      po,
                                      org,
                                      suppliers.find((s) => s.id === po.supplierId) || null
                                    )
                                  }
                                  className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-[#09172D] cursor-pointer"
                                  title="Download PO PDF"
                                >
                                  <Download className="w-3.5 h-3.5" /> PDF
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: LOW-STOCK ALERTS */}
          {tab === 'alerts' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                Replenishment suggestions are advisory only. ServicePilot AI never automatically creates or sends purchase orders.
              </div>
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {alerts.length === 0 ? (
                  <EmptyState
                    title="No low-stock alerts"
                    description="Every active inventory item is currently above its configured minimum threshold."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-[#F4F7FB] border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-3 px-4 font-medium">Severity</th>
                          <th className="py-3 px-3 font-medium">Item</th>
                          <th className="py-3 px-3 font-medium text-right">Available / Min</th>
                          <th className="py-3 px-3 font-medium text-right">Suggested Qty</th>
                          <th className="py-3 px-3 font-medium">Preferred Supplier</th>
                          <th className="py-3 px-4 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {alerts.map((a) => (
                          <tr key={a.itemId}>
                            <td className="py-3 px-4">
                              <span className={`text-xs font-semibold ${a.severity === 'out_of_stock' ? 'text-red-700' : 'text-amber-700'}`}>
                                {a.severity === 'out_of_stock' ? 'Out of Stock' : 'Low Stock'}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <p className="font-medium text-[#09172D]">{a.itemName}</p>
                              <p className="text-xs text-slate-500">{a.sku} · {a.category}</p>
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums">
                              <span className="font-semibold text-[#09172D]">{a.availableQty}</span> / {a.minThreshold} {a.unit}
                            </td>
                            <td className="py-3 px-3 text-right tabular-nums font-medium text-[#087FE8]">
                              +{a.suggestedOrderQty} {a.unit}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-600">
                              <p className="text-[#09172D]">{a.preferredSupplierName || 'Unassigned'}</p>
                              <p>{[a.preferredSupplierEmail, a.preferredSupplierPhone].filter(Boolean).join(' · ')}</p>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => openNewPo(a)}
                                disabled={!suppliers.length}
                                className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer disabled:opacity-40"
                              >
                                Draft PO Manually
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 7: REPORTS */}
          {tab === 'reports' && reports && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#09172D]">
                <span className="font-semibold">Valuation Disclosure:</span> {reports.valuationNote}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#09172D]">Estimated Valuation by Category</h2>
                    <span className="text-xs font-bold tabular-nums text-[#087FE8]">
                      {formatCurrency(reports.estimatedValuation, org.currency)}
                    </span>
                  </div>
                  {reports.byCategory.length === 0 ? (
                    <p className="text-xs text-slate-500">No inventory data available.</p>
                  ) : (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={reports.byCategory}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip formatter={(val: unknown) => formatCurrency(Number(val) || 0, org.currency)} />
                          <Bar dataKey="valuation" fill="#087FE8" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-[#09172D]">Supplier Purchasing Spend</h2>
                  {reports.supplierSpend.length === 0 ? (
                    <p className="text-xs text-slate-500">No approved or received purchase orders yet.</p>
                  ) : (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={reports.supplierSpend}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="supplierName" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip formatter={(val: unknown) => formatCurrency(Number(val) || 0, org.currency)} />
                          <Bar dataKey="totalSpend" fill="#09172D" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-[#09172D]">Damaged & Returned Materials</h2>
                  <div className="grid grid-cols-2 gap-4 pt-1">
                    <div className="p-4 rounded-lg bg-[#F4F7FB]">
                      <p className="text-xs text-slate-500">Damaged Units</p>
                      <p className="text-xl font-bold tabular-nums text-red-700 mt-1">{reports.damagedReturned.damagedUnits}</p>
                      <p className="text-[11px] text-slate-500">{reports.damagedReturned.damagedMovements} movement(s)</p>
                    </div>
                    <div className="p-4 rounded-lg bg-[#F4F7FB]">
                      <p className="text-xs text-slate-500">Returned Units</p>
                      <p className="text-xl font-bold tabular-nums text-[#09172D] mt-1">{reports.damagedReturned.returnedUnits}</p>
                      <p className="text-[11px] text-slate-500">{reports.damagedReturned.returnedMovements} movement(s)</p>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-[#09172D]">Job Material Consumption</h2>
                  {reports.jobConsumption.length === 0 ? (
                    <p className="text-xs text-slate-500">No job material consumption recorded yet.</p>
                  ) : (
                    <table className="w-full text-xs text-left">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 font-medium">Job</th>
                          <th className="py-2 font-medium text-right">Lines</th>
                          <th className="py-2 font-medium text-right">Consumed Units</th>
                          <th className="py-2 font-medium text-right">Est. Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {reports.jobConsumption.map((row) => (
                          <tr key={row.jobId}>
                            <td className="py-2 font-medium text-[#09172D] tabular-nums">{row.jobNumber}</td>
                            <td className="py-2 text-right tabular-nums">{row.itemsCount}</td>
                            <td className="py-2 text-right tabular-nums">{row.consumedUnits}</td>
                            <td className="py-2 text-right tabular-nums">{formatCurrency(row.estimatedCost, org.currency)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 8: AI INVENTORY ASSISTANT */}
          {tab === 'ai' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form onSubmit={(e) => void handleRunAi(e)} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-[#09172D]">AI Inventory Assistant</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Advisory analysis grounded strictly in your organization&apos;s inventory records. AI cannot approve POs or send orders.
                  </p>
                </div>

                {!data?.aiConfigured && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                    Server Gemini API key is not configured. Add <span className="font-mono">GEMINI_API_KEY</span> to enable AI analysis.
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Task</label>
                  <select
                    value={aiTask}
                    onChange={(e) => setAiTask(e.target.value as InventoryAiTaskType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="stock_summary">Summarize Current Stock</option>
                    <option value="low_stock_replenishment">Low-Stock & Replenishment Plan</option>
                    <option value="purchasing_patterns">Summarize Purchasing Patterns</option>
                    <option value="frequent_materials">Identify Frequently Used Materials</option>
                    <option value="draft_purchase_order">Draft Purchase Order (Human Review)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Additional Context</label>
                  <textarea
                    rows={3}
                    value={aiNotes}
                    onChange={(e) => setAiNotes(e.target.value)}
                    placeholder="e.g., Upcoming peak AC season, prioritize capacitors and refrigerant..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                {aiTask === 'draft_purchase_order' && (
                  <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={aiCreateDraftPo}
                      onChange={(e) => setAiCreateDraftPo(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <span>Save suggestion as a <strong>Draft</strong> Purchase Order for Owner/Admin review (never approved or sent automatically)</span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={aiRunning || !data?.aiConfigured}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#09172D] hover:bg-[#102746] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  {aiRunning ? 'Analyzing...' : 'Run Analysis'}
                </button>
              </form>

              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                {!aiOutput ? (
                  <EmptyState
                    title="Ready to analyze inventory"
                    description="Choose an analysis task to generate stock summaries, replenishment recommendations, or a draft PO for human approval."
                  />
                ) : (
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-lg font-bold text-[#09172D]">{aiOutput.title}</h3>
                      <p className="text-sm text-slate-700 mt-1 whitespace-pre-wrap">{aiOutput.summary}</p>
                    </div>
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                      {aiOutput.reviewNotice}
                    </div>
                    {aiOutput.createdDraftPo && (
                      <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs text-emerald-900">
                        <span>Created Draft PO <strong>{aiOutput.createdDraftPo.poNumber}</strong> for human review.</span>
                        <button
                          type="button"
                          onClick={() => setTab('purchase_orders')}
                          className="font-semibold text-[#087FE8] hover:underline cursor-pointer"
                        >
                          Open Purchase Orders
                        </button>
                      </div>
                    )}
                    {aiOutput.facts.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Verified Facts</h4>
                        <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
                          {aiOutput.facts.map((f, i) => <li key={i}>{f}</li>)}
                        </ul>
                      </div>
                    )}
                    {aiOutput.recommendations.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">Recommendations</h4>
                        <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700">
                          {aiOutput.recommendations.map((r, i) => <li key={i}>{r}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ITEM MODAL */}
      <Modal
        open={itemModalOpen}
        title={editingItem ? `Edit ${editingItem.name}` : 'Add Inventory Item'}
        subtitle={editingItem ? 'Quantities can only change via Stock Movements or PO Receipts.' : 'Server initializes available stock atomically.'}
        onClose={() => !savingItem && setItemModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={(e) => void handleSaveItem(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Item Name *</label>
              <input required value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SKU *</label>
              <input required value={itemForm.sku} onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Barcode</label>
              <input value={itemForm.barcode} onChange={(e) => setItemForm({ ...itemForm, barcode: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category *</label>
              <select value={itemForm.category} onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
              <select value={itemForm.unit} onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {INVENTORY_UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit Cost ({org.currency})</label>
              <input type="number" min="0" step="0.01" value={itemForm.unitCost} onChange={(e) => setItemForm({ ...itemForm, unitCost: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
            </div>
            {!editingItem && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Opening Quantity</label>
                <input type="number" min="0" step="any" value={itemForm.currentQty} onChange={(e) => setItemForm({ ...itemForm, currentQty: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Min Stock Threshold</label>
              <input type="number" min="0" step="any" value={itemForm.minThreshold} onChange={(e) => setItemForm({ ...itemForm, minThreshold: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Preferred Supplier</label>
              <select value={itemForm.preferredSupplierId} onChange={(e) => setItemForm({ ...itemForm, preferredSupplierId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="">None</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Storage Location</label>
              <input value={itemForm.storageLocation} onChange={(e) => setItemForm({ ...itemForm, storageLocation: e.target.value })} placeholder="Warehouse A · Bin 12" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tax Classification</label>
              <input value={itemForm.taxClass} onChange={(e) => setItemForm({ ...itemForm, taxClass: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            {editingItem && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select value={itemForm.status} onChange={(e) => setItemForm({ ...itemForm, status: e.target.value as InventoryItem['status'] })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                  <option value="Active">Active</option>
                  <option value="Low Stock">Low Stock</option>
                  <option value="Out of Stock">Out of Stock</option>
                  <option value="Discontinued">Discontinued</option>
                </select>
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea rows={2} value={itemForm.description} onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          {isAdmin && (
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={itemForm.allowNegativeOverride} onChange={(e) => setItemForm({ ...itemForm, allowNegativeOverride: e.target.checked })} className="rounded border-slate-300" />
              Allow negative available stock override (Admin policy)
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setItemModalOpen(false)} className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" disabled={savingItem} className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg cursor-pointer disabled:opacity-50">
              {savingItem ? 'Saving...' : editingItem ? 'Save Changes' : 'Create Item'}
            </button>
          </div>
        </form>
      </Modal>

      {/* CATEGORY MODAL */}
      <Modal open={categoryModalOpen} title="Add Inventory Category" onClose={() => !savingCat && setCategoryModalOpen(false)} maxWidth="max-w-sm">
        <form onSubmit={(e) => void handleSaveCategory(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Category Name *</label>
            <input required value={catName} onChange={(e) => setCatName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <input value={catDesc} onChange={(e) => setCatDesc(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCategoryModalOpen(false)} className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" disabled={savingCat} className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg cursor-pointer disabled:opacity-50">
              {savingCat ? 'Adding...' : 'Add Category'}
            </button>
          </div>
        </form>
      </Modal>

      {/* STOCK MOVEMENT MODAL */}
      <Modal open={moveModalOpen} title="Record Stock Movement" subtitle="Server-authoritative with idempotent duplicate protection" onClose={() => !savingMove && setMoveModalOpen(false)} maxWidth="max-w-md">
        <form onSubmit={(e) => void handleRecordMovement(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Item *</label>
            <select required value={moveForm.itemId} onChange={(e) => setMoveForm({ ...moveForm, itemId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              {(data?.items || []).map((i) => (
                <option key={i.id} value={i.id}>{i.name} ({i.sku}) — {i.availableQty} {i.unit} avail.</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Movement Type *</label>
              <select value={moveForm.movementType} onChange={(e) => setMoveForm({ ...moveForm, movementType: e.target.value as StockMovementType })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {MOVEMENT_TYPES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Quantity *</label>
              <input type="number" min="0.001" step="any" required value={moveForm.quantity} onChange={(e) => setMoveForm({ ...moveForm, quantity: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
            </div>
          </div>
          {moveForm.movementType === 'adjust' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Adjustment Direction</label>
              <select value={moveForm.adjustmentDirection} onChange={(e) => setMoveForm({ ...moveForm, adjustmentDirection: e.target.value as 'add' | 'subtract' })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="add">Increase Stock (+)</option>
                <option value="subtract">Decrease Stock (-)</option>
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Linked Job (Optional)</label>
            <select value={moveForm.jobId} onChange={(e) => setMoveForm({ ...moveForm, jobId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">None</option>
              {jobs.map((j) => <option key={j.id} value={j.id}>{j.jobNumber} — {j.title}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reason *</label>
            <input required value={moveForm.reason} onChange={(e) => setMoveForm({ ...moveForm, reason: e.target.value })} placeholder="Required for immutable audit log" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMoveModalOpen(false)} className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" disabled={savingMove} className="px-4 py-2 text-xs font-semibold text-white bg-[#09172D] rounded-lg cursor-pointer disabled:opacity-50">
              {savingMove ? 'Recording...' : 'Record Movement'}
            </button>
          </div>
        </form>
      </Modal>

      {/* SUPPLIER MODAL */}
      <Modal open={supplierModalOpen} title={editingSupplier ? `Edit ${editingSupplier.name}` : 'Add Supplier'} onClose={() => !savingSupplier && setSupplierModalOpen(false)} maxWidth="max-w-xl">
        <form onSubmit={(e) => void handleSaveSupplier(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Supplier Name *</label>
              <input required value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Person</label>
              <input value={supplierForm.contactPerson} onChange={(e) => setSupplierForm({ ...supplierForm, contactPerson: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input type="email" value={supplierForm.email} onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input value={supplierForm.phone} onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Website</label>
              <input value={supplierForm.website} onChange={(e) => setSupplierForm({ ...supplierForm, website: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <input value={supplierForm.category} onChange={(e) => setSupplierForm({ ...supplierForm, category: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Terms</label>
              <input value={supplierForm.paymentTerms} onChange={(e) => setSupplierForm({ ...supplierForm, paymentTerms: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select value={supplierForm.status} onChange={(e) => setSupplierForm({ ...supplierForm, status: e.target.value as SupplierStatus })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
            <input value={supplierForm.address} onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Products Supplied</label>
            <input value={supplierForm.productsSupplied} onChange={(e) => setSupplierForm({ ...supplierForm, productsSupplied: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <textarea rows={2} value={supplierForm.notes} onChange={(e) => setSupplierForm({ ...supplierForm, notes: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSupplierModalOpen(false)} className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" disabled={savingSupplier} className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg cursor-pointer disabled:opacity-50">
              {savingSupplier ? 'Saving...' : 'Save Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      {/* NEW PURCHASE ORDER MODAL */}
      <Modal open={poModalOpen} title="New Purchase Order" subtitle="All POs require Owner/Administrator approval before sending or receiving." onClose={() => !savingPo && setPoModalOpen(false)} maxWidth="max-w-2xl">
        <form onSubmit={(e) => void handleCreatePo(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Supplier *</label>
              <select required value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="">Select supplier...</option>
                {suppliers.filter((s) => s.status === 'Active').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expected Delivery</label>
              <input type="date" value={poDeliveryDate} onChange={(e) => setPoDeliveryDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">Line Items</label>
              <button
                type="button"
                onClick={() => {
                  const first = data?.items[0];
                  if (first) setPoLines([...poLines, { itemId: first.id, orderedQty: '1', unitCost: String(first.unitCost || 0), discountPercent: '0' }]);
                }}
                className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
              >
                + Add Line
              </button>
            </div>
            {poLines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={line.itemId}
                  onChange={(e) => {
                    const item = data?.items.find((i) => i.id === e.target.value);
                    const next = [...poLines];
                    next[idx] = { ...line, itemId: e.target.value, unitCost: item ? String(item.unitCost) : line.unitCost };
                    setPoLines(next);
                  }}
                  className="col-span-5 px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {(data?.items || []).map((i) => <option key={i.id} value={i.id}>{i.name} ({i.sku})</option>)}
                </select>
                <input type="number" min="0.001" step="any" placeholder="Qty" value={line.orderedQty} onChange={(e) => { const next = [...poLines]; next[idx] = { ...line, orderedQty: e.target.value }; setPoLines(next); }} className="col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                <input type="number" min="0" step="0.01" placeholder="Cost" value={line.unitCost} onChange={(e) => { const next = [...poLines]; next[idx] = { ...line, unitCost: e.target.value }; setPoLines(next); }} className="col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                <input type="number" min="0" max="100" step="0.1" placeholder="Disc%" value={line.discountPercent} onChange={(e) => { const next = [...poLines]; next[idx] = { ...line, discountPercent: e.target.value }; setPoLines(next); }} className="col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums" />
                <button type="button" onClick={() => setPoLines(poLines.filter((_, i) => i !== idx))} className="col-span-1 text-slate-400 hover:text-red-600 cursor-pointer flex justify-center">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tax Label</label>
              <input value={poTaxLabel} onChange={(e) => setPoTaxLabel(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tax Rate (%)</label>
              <input type="number" min="0" step="0.01" value={poTaxRate} onChange={(e) => setPoTaxRate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums" />
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Estimated Total</p>
              <p className="text-lg font-bold tabular-nums text-[#09172D]">{formatCurrency(poPreviewTotal, org.currency)}</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <textarea rows={2} value={poNotes} onChange={(e) => setPoNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={poSubmitNow} onChange={(e) => setPoSubmitNow(e.target.checked)} className="rounded border-slate-300" />
            Submit for Owner/Administrator approval immediately
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPoModalOpen(false)} className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" disabled={savingPo} className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg cursor-pointer disabled:opacity-50">
              {savingPo ? 'Creating...' : 'Create PO'}
            </button>
          </div>
        </form>
      </Modal>

      {/* PO HISTORY MODAL */}
      <Modal open={Boolean(historyPo)} title={historyPo ? `${historyPo.poNumber} — Details & Approval History` : ''} onClose={() => setHistoryPo(null)} maxWidth="max-w-lg">
        {historyPo && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">{historyPo.supplierName}</span>
              <StatusText status={historyPo.status} />
            </div>
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-1.5 font-medium">Item</th>
                  <th className="py-1.5 font-medium text-right">Recv / Ord</th>
                  <th className="py-1.5 font-medium text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historyPo.items.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2">{l.itemName} ({l.sku})</td>
                    <td className="py-2 text-right tabular-nums">{l.receivedQty} / {l.orderedQty}</td>
                    <td className="py-2 text-right tabular-nums">{formatCurrency(l.lineTotal, historyPo.currency || org.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div>
              <h4 className="text-xs font-semibold text-slate-700 mb-2">Approval History</h4>
              <ul className="divide-y divide-slate-100 text-xs">
                {(historyPo.approvalHistory || []).map((h, i) => (
                  <li key={i} className="py-2 flex justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[#09172D]">{h.action}</span> · {h.actorName} ({h.actorRole})
                      {h.note && <p className="text-slate-500">{h.note}</p>}
                    </div>
                    <span className="text-slate-500 tabular-nums shrink-0">{formatTimestamp(h.atIso, org.dateFormat, tz)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>

      {/* PO APPROVE/REJECT MODAL */}
      <Modal open={Boolean(approveTarget)} title={approveTarget ? `${approveTarget.decision === 'Approved' ? 'Approve' : 'Reject'} ${approveTarget.po.poNumber}` : ''} onClose={() => !savingApprove && setApproveTarget(null)} maxWidth="max-w-sm">
        <form onSubmit={(e) => void handleApprovePo(e)} className="space-y-4">
          <p className="text-xs text-slate-600">
            This decision is permanently recorded in the purchase order&apos;s approval history and inventory audit log.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Note</label>
            <textarea rows={2} value={approveNote} onChange={(e) => setApproveNote(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setApproveTarget(null)} className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" disabled={savingApprove} className={`px-4 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer disabled:opacity-50 ${approveTarget?.decision === 'Approved' ? 'bg-emerald-700' : 'bg-red-700'}`}>
              {savingApprove ? 'Saving...' : `Confirm ${approveTarget?.decision || ''}`}
            </button>
          </div>
        </form>
      </Modal>

      {/* PO RECEIVE MODAL */}
      <Modal open={Boolean(receivePo)} title={receivePo ? `Receive Shipment — ${receivePo.poNumber}` : ''} subtitle="Deduplicated atomically using a unique receipt reference key." onClose={() => !savingReceive && setReceivePo(null)} maxWidth="max-w-lg">
        {receivePo && (
          <form onSubmit={(e) => void handleReceivePo(e)} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Receipt Reference Key (prevents duplicate stock posting) *</label>
              <input required value={receiveKey} onChange={(e) => setReceiveKey(e.target.value)} className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
            </div>
            <div className="space-y-2">
              {receivePo.items.map((line) => {
                const remaining = Math.max(0, line.orderedQty - line.receivedQty);
                return (
                  <div key={line.id} className="flex items-center justify-between gap-3 text-sm border-b border-slate-100 pb-2">
                    <div>
                      <p className="font-medium text-[#09172D]">{line.itemName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">{line.receivedQty} / {line.orderedQty} received · {remaining} remaining</p>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={remaining}
                      step="any"
                      disabled={remaining <= 0}
                      value={receiveQtys[line.itemId] ?? '0'}
                      onChange={(e) => setReceiveQtys({ ...receiveQtys, [line.itemId]: e.target.value })}
                      className="w-24 px-2 py-1.5 text-sm border border-slate-300 rounded-lg text-right tabular-nums disabled:bg-slate-100"
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setReceivePo(null)} className="px-4 py-2 text-xs text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer">Cancel</button>
              <button type="submit" disabled={savingReceive} className="px-4 py-2 text-xs font-semibold text-white bg-[#09172D] rounded-lg cursor-pointer disabled:opacity-50">
                {savingReceive ? 'Posting Receipt...' : 'Receive Into Stock'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteItemTarget)}
        title="Delete inventory item?"
        message={`Remove "${deleteItemTarget?.name || ''}" (${deleteItemTarget?.sku || ''}) from active inventory? Historical stock movements remain immutable in the audit trail.`}
        confirmLabel="Delete Item"
        destructive
        onConfirm={() => void handleDeleteItem()}
        onCancel={() => setDeleteItemTarget(null)}
      />
    </div>
  );
}
