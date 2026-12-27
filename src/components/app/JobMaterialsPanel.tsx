import React, { useCallback, useEffect, useState } from 'react';
import { Package, Plus, RefreshCw } from 'lucide-react';
import { formatCurrency } from '../../lib/format';
import { canManageInventory, roundMoney, roundQty } from '../../lib/inventoryEngine';
import {
  actOnJobMaterialOnServer,
  addJobMaterialOnServer,
  fetchJobMaterialsOnServer,
} from '../../services/firestoreService';
import type { InventoryItem, JobMaterial, OrgRole } from '../../types/domain';
import { Modal, StatusText } from '../BrandUI';

type MaterialAction = 'reserve' | 'release' | 'issue' | 'consume' | 'return';

const ACTION_LABELS: Record<MaterialAction, string> = {
  reserve: 'Reserve',
  release: 'Release',
  issue: 'Issue to Tech',
  consume: 'Consume',
  return: 'Return Unused',
};

export function JobMaterialsPanel({
  orgId,
  currency,
  jobId,
  jobNumber,
  role,
  getIdToken,
  onToast,
}: {
  orgId: string;
  currency: string;
  jobId: string;
  jobNumber: string;
  role: OrgRole;
  getIdToken?: () => Promise<string | null>;
  onToast?: (tone: 'success' | 'error' | 'info', message: string) => void;
}) {
  const isManager = canManageInventory(role);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [materials, setMaterials] = useState<JobMaterial[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);

  // Add material modal
  const [addOpen, setAddOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState('');
  const [plannedQty, setPlannedQty] = useState('1');
  const [reserveNow, setReserveNow] = useState(true);
  const [addNotes, setAddNotes] = useState('');
  const [savingAdd, setSavingAdd] = useState(false);

  // Action modal
  const [actionTarget, setActionTarget] = useState<{ material: JobMaterial; action: MaterialAction } | null>(null);
  const [actionQty, setActionQty] = useState('1');
  const [actionReason, setActionReason] = useState('');
  const [savingAction, setSavingAction] = useState(false);

  const load = useCallback(async () => {
    if (!getIdToken || !orgId || !jobId) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await fetchJobMaterialsOnServer(token, orgId, jobId);
      setMaterials(res.materials || []);
      setItems(res.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load job materials.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken, orgId, jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedItem = items.find((i) => i.id === selectedItemId) || null;

  async function handleAddMaterial(e: React.FormEvent) {
    e.preventDefault();
    if (!getIdToken || !selectedItemId) return;
    const qty = Number(plannedQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      onToast?.('error', 'Planned quantity must be greater than zero.');
      return;
    }
    setSavingAdd(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await addJobMaterialOnServer(token, {
        orgId,
        jobId,
        itemId: selectedItemId,
        plannedQty: qty,
        reserveNow,
        notes: addNotes.trim() || undefined,
      });
      onToast?.('success', `Added material to ${jobNumber}.`);
      setAddOpen(false);
      setSelectedItemId('');
      setPlannedQty('1');
      setAddNotes('');
      await load();
    } catch (err) {
      onToast?.('error', err instanceof Error ? err.message : 'Failed to add material.');
    } finally {
      setSavingAdd(false);
    }
  }

  async function handleRunAction(e: React.FormEvent) {
    e.preventDefault();
    if (!getIdToken || !actionTarget) return;
    const qty = Number(actionQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      onToast?.('error', 'Quantity must be greater than zero.');
      return;
    }
    setSavingAction(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await actOnJobMaterialOnServer(token, actionTarget.material.id, {
        action: actionTarget.action,
        quantity: qty,
        reason: actionReason.trim() || `${ACTION_LABELS[actionTarget.action]} for ${jobNumber}`,
      });
      onToast?.('success', `${ACTION_LABELS[actionTarget.action]} recorded on ${jobNumber}.`);
      setActionTarget(null);
      setActionReason('');
      await load();
    } catch (err) {
      onToast?.('error', err instanceof Error ? err.message : 'Failed to update job material.');
    } finally {
      setSavingAction(false);
    }
  }

  function openAction(material: JobMaterial, action: MaterialAction) {
    let defaultQty = 1;
    if (action === 'reserve') defaultQty = Math.max(0.001, roundQty(material.plannedQty - material.reservedQty - material.issuedQty - material.consumedQty));
    if (action === 'release') defaultQty = Math.max(0.001, roundQty(material.reservedQty));
    if (action === 'issue') defaultQty = Math.max(0.001, roundQty(material.reservedQty || material.plannedQty));
    if (action === 'consume') defaultQty = Math.max(0.001, roundQty(material.issuedQty || material.reservedQty || 1));
    if (action === 'return') defaultQty = Math.max(0.001, roundQty(material.issuedQty || 1));
    setActionQty(String(defaultQty));
    setActionReason('');
    setActionTarget({ material, action });
  }

  const totalEstimatedCost = isManager
    ? roundMoney(
        materials.reduce(
          (sum, m) => sum + roundMoney((m.unitCostSnapshot || 0) * Math.max(m.consumedQty, m.plannedQty)),
          0
        )
      )
    : 0;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Package className="w-4 h-4 text-[#087FE8]" />
          <h2 className="text-base font-semibold text-[#09172D]">Job Materials</h2>
          <span className="text-xs text-slate-500 tabular-nums">· {materials.length} line{materials.length === 1 ? '' : 's'}</span>
          {isManager && materials.length > 0 && (
            <span className="text-xs text-slate-500 tabular-nums">
              · Est. Cost {formatCurrency(totalEstimatedCost, currency)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading || !getIdToken}
            className="p-1.5 rounded-lg text-slate-500 hover:text-[#09172D] hover:bg-slate-100 cursor-pointer disabled:opacity-50"
            title="Refresh job materials"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#087FE8]' : ''}`} />
          </button>
          {isManager && getIdToken && (
            <button
              type="button"
              onClick={() => {
                setSelectedItemId(items[0]?.id || '');
                setPlannedQty('1');
                setReserveNow(true);
                setAddNotes('');
                setAddOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Material
            </button>
          )}
        </div>
      </div>

      {isManager && (
        <p className="text-xs text-slate-500">
          Unit cost snapshots are captured when materials are added. Future inventory price changes never alter existing estimates or issued invoices.
        </p>
      )}

      {!getIdToken && (
        <p className="text-sm text-slate-500">Sign in to manage job materials.</p>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
      )}

      {getIdToken && !error && materials.length === 0 && !loading && (
        <p className="text-sm text-slate-500">
          {isManager
            ? 'No materials attached to this job yet. Add required parts to reserve available stock.'
            : 'No materials assigned to this job yet.'}
        </p>
      )}

      {materials.length > 0 && (
        <div className="overflow-x-auto -mx-2 px-2">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-3 font-medium">Item</th>
                <th className="py-2 px-2 font-medium text-right">Planned</th>
                <th className="py-2 px-2 font-medium text-right">Reserved</th>
                <th className="py-2 px-2 font-medium text-right">Issued</th>
                <th className="py-2 px-2 font-medium text-right">Consumed</th>
                <th className="py-2 px-2 font-medium text-right">Returned</th>
                {isManager && <th className="py-2 px-2 font-medium text-right">Unit Cost</th>}
                <th className="py-2 px-2 font-medium">Status</th>
                <th className="py-2 pl-2 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {materials.map((m) => {
                const liveItem = items.find((i) => i.id === m.itemId);
                return (
                  <tr key={m.id} className="align-top">
                    <td className="py-3 pr-3">
                      <p className="font-medium text-[#09172D]">{m.itemName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {m.sku} · {m.unit}
                        {isManager && liveItem ? ` · ${liveItem.availableQty} avail.` : ''}
                      </p>
                      {m.notes && <p className="text-xs text-slate-500 mt-0.5">{m.notes}</p>}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">{m.plannedQty}</td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">{m.reservedQty}</td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-700">{m.issuedQty}</td>
                    <td className="py-3 px-2 text-right tabular-nums text-[#09172D] font-medium">{m.consumedQty}</td>
                    <td className="py-3 px-2 text-right tabular-nums text-slate-600">{m.returnedQty}</td>
                    {isManager && (
                      <td className="py-3 px-2 text-right tabular-nums text-slate-700">
                        {formatCurrency(m.unitCostSnapshot || 0, currency)}
                      </td>
                    )}
                    <td className="py-3 px-2">
                      <StatusText status={m.status} />
                    </td>
                    <td className="py-3 pl-2 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {isManager && (
                          <>
                            <button
                              type="button"
                              onClick={() => openAction(m, 'reserve')}
                              className="px-2 py-1 text-[11px] font-medium text-[#087FE8] hover:bg-blue-50 rounded cursor-pointer"
                            >
                              Reserve
                            </button>
                            {m.reservedQty > 0 && (
                              <button
                                type="button"
                                onClick={() => openAction(m, 'release')}
                                className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                              >
                                Release
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openAction(m, 'issue')}
                              className="px-2 py-1 text-[11px] font-medium text-[#09172D] hover:bg-slate-100 rounded cursor-pointer"
                            >
                              Issue
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openAction(m, 'consume')}
                          className="px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                        >
                          Consume
                        </button>
                        <button
                          type="button"
                          onClick={() => openAction(m, 'return')}
                          className="px-2 py-1 text-[11px] font-medium text-amber-700 hover:bg-amber-50 rounded cursor-pointer"
                        >
                          Return
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Material Modal */}
      <Modal
        open={addOpen}
        title="Add material to job"
        subtitle={`Allocate parts from inventory for ${jobNumber}`}
        onClose={() => !savingAdd && setAddOpen(false)}
        maxWidth="max-w-md"
      >
        <form onSubmit={(e) => void handleAddMaterial(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Inventory Item *</label>
            <select
              required
              value={selectedItemId}
              onChange={(e) => setSelectedItemId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Select an item...</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.sku}) — {item.availableQty} {item.unit} avail.
                </option>
              ))}
            </select>
            {selectedItem && (
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                Available: {selectedItem.availableQty} {selectedItem.unit} · Reserved: {selectedItem.reservedQty} · Unit cost: {formatCurrency(selectedItem.unitCost, currency)}
              </p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Planned Quantity *</label>
            <input
              type="number"
              min="0.001"
              step="any"
              required
              value={plannedQty}
              onChange={(e) => setPlannedQty(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={reserveNow}
              onChange={(e) => setReserveNow(e.target.checked)}
              className="rounded border-slate-300"
            />
            Reserve available stock immediately
          </label>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={addNotes}
              onChange={(e) => setAddNotes(e.target.value)}
              placeholder="Optional installation note"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingAdd || items.length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {savingAdd ? 'Adding...' : 'Add Material'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Material Action Modal */}
      <Modal
        open={Boolean(actionTarget)}
        title={actionTarget ? `${ACTION_LABELS[actionTarget.action]} — ${actionTarget.material.itemName}` : ''}
        subtitle={actionTarget ? `${actionTarget.material.sku} · ${jobNumber}` : ''}
        onClose={() => !savingAction && setActionTarget(null)}
        maxWidth="max-w-sm"
      >
        <form onSubmit={(e) => void handleRunAction(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Quantity ({actionTarget?.material.unit || 'units'}) *
            </label>
            <input
              type="number"
              min="0.001"
              step="any"
              required
              value={actionQty}
              onChange={(e) => setActionQty(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reason / Note</label>
            <input
              type="text"
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Recorded in stock movement audit trail"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActionTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingAction}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#09172D] hover:bg-[#102746] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {savingAction ? 'Recording...' : 'Confirm'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
