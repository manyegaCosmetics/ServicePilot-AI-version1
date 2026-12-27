import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CreditCard,
  Download,
  ExternalLink,
  Lock,
  Mail,
  Pencil,
  Plus,
  Printer,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import {
  calculateBalanceDue,
  calculateDocumentTotals,
  INVOICE_STATUSES,
  isInvoiceOverdue,
  LINE_ITEM_KINDS,
  normalizeLineItemKind,
  PAYMENT_METHODS,
  sanitizeLineItemsForStorage,
} from '../../lib/finance';
import { formatCurrency, formatDateString, makeSafeId, offsetDateIso, todayIso } from '../../lib/format';
import { downloadInvoicePdf } from '../../lib/pdfGenerator';
import { todayInTimeZone } from '../../lib/scheduling';
import type { EmailSendResult } from '../../services/firestoreService';
import type {
  Customer,
  DiscountType,
  Estimate,
  Invoice,
  InvoiceStatus,
  Job,
  LineItem,
  LineItemKind,
  Organization,
} from '../../types/domain';
import { ConfirmDialog, EmptyState, Modal, ServicePilotMark, StatusText } from '../BrandUI';

function createBlankLineItem(kind: LineItemKind = 'Labour'): LineItem {
  return {
    id: makeSafeId('li'),
    kind,
    description: '',
    quantity: 1,
    unitPrice: 0,
    discount: 0,
    discountType: 'amount',
    taxable: true,
  };
}

type CreateSourceMode = 'standalone' | 'job' | 'estimate';

export function InvoicesView({
  org,
  invoices,
  customers,
  jobs,
  estimates,
  canEdit,
  isAdmin,
  onCreateStandalone,
  onCreateFromJob,
  onCreateFromEstimate,
  onUpdateDraft,
  onIssue,
  onRecordPayment,
  onVoid,
  onSendEmail,
  onDeleteDraft,
}: {
  org: Organization;
  invoices: Invoice[];
  customers: Customer[];
  jobs: Job[];
  estimates: Estimate[];
  canEdit: boolean;
  isAdmin: boolean;
  onCreateStandalone: (payload: Record<string, unknown>) => Promise<void>;
  onCreateFromJob: (jobId: string, payload: Record<string, unknown>) => Promise<void>;
  onCreateFromEstimate: (estimateId: string, payload: Record<string, unknown>) => Promise<void>;
  onUpdateDraft: (invoiceId: string, payload: Record<string, unknown>) => Promise<void>;
  onIssue: (invoice: Invoice) => Promise<void>;
  onRecordPayment: (
    invoice: Invoice,
    payload: { amount: number; date: string; method: string; reference?: string; note?: string }
  ) => Promise<void>;
  onVoid: (invoice: Invoice, reason: string) => Promise<void>;
  onSendEmail: (invoice: Invoice, payload: { to?: string }) => Promise<EmailSendResult>;
  onDeleteDraft: (invoice: Invoice) => Promise<void>;
}) {
  const tz = org.timeZone || 'America/Chicago';
  const todayTz = todayInTimeZone(tz);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | InvoiceStatus>('All');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [sourceMode, setSourceMode] = useState<CreateSourceMode>('standalone');
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Payment modal
  const [paymentInv, setPaymentInv] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayIso());
  const [payMethod, setPayMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [paySaving, setPaySaving] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  // Void modal
  const [voidInv, setVoidInv] = useState<Invoice | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidSaving, setVoidSaving] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);

  // Email modal
  const [emailInv, setEmailInv] = useState<Invoice | null>(null);
  const [emailTo, setEmailTo] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  const [emailResult, setEmailResult] = useState<EmailSendResult | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  // Delete draft confirmation
  const [pendingDelete, setPendingDelete] = useState<Invoice | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Form fields
  const [selectedJobId, setSelectedJobId] = useState('');
  const [selectedEstimateId, setSelectedEstimateId] = useState('');
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [duplicateReason, setDuplicateReason] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [lineItems, setLineItems] = useState<LineItem[]>([createBlankLineItem('Labour')]);
  const [taxRate, setTaxRate] = useState(String(org.defaultTaxRate ?? 0));
  const [taxLabel, setTaxLabel] = useState(org.taxLabel || 'Configurable Tax');
  const [issueDate, setIssueDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(offsetDateIso(14));
  const [terms, setTerms] = useState(org.defaultTerms || 'Payment due within 14 days.');
  const [notes, setNotes] = useState('');

  const preview = useMemo(
    () => (previewId ? invoices.find((i) => i.id === previewId) || null : null),
    [invoices, previewId]
  );

  const liveTotals = useMemo(
    () => calculateDocumentTotals(lineItems, taxRate),
    [lineItems, taxRate]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      const effectiveStatus: InvoiceStatus = isInvoiceOverdue(inv, todayTz) ? 'Overdue' : inv.status;
      if (statusFilter !== 'All' && effectiveStatus !== statusFilter && inv.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.jobReference || '').toLowerCase().includes(q) ||
        (inv.customerEmail || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, search, statusFilter, todayTz]);

  const completedJobs = useMemo(
    () => jobs.filter((j) => j.status === 'Completed' || j.status === 'In Progress'),
    [jobs]
  );

  const eligibleEstimates = useMemo(
    () => estimates.filter((e) => e.status === 'Approved' || e.status === 'Converted'),
    [estimates]
  );

  const existingJobInvoices = useMemo(
    () =>
      selectedJobId
        ? invoices.filter((i) => i.jobId === selectedJobId && i.status !== 'Void')
        : [],
    [invoices, selectedJobId]
  );

  function openCreate() {
    const first = customers[0];
    setEditing(null);
    setSourceMode('standalone');
    setSelectedJobId('');
    setSelectedEstimateId('');
    setAllowDuplicate(false);
    setDuplicateReason('');
    setCustomerId(first?.id || '');
    setCustomerName(first?.name || '');
    setCustomerEmail(first?.email || '');
    setCustomerAddress(
      first ? [first.address, first.city, first.state, first.postalCode].filter(Boolean).join(', ') : ''
    );
    setLineItems([createBlankLineItem('Labour')]);
    setTaxRate(String(org.defaultTaxRate ?? 0));
    setTaxLabel(org.taxLabel || 'Configurable Tax');
    setIssueDate(todayIso());
    setDueDate(offsetDateIso(14));
    setTerms(org.defaultTerms || 'Payment due within 14 days.');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  }

  function openEditDraft(inv: Invoice) {
    setEditing(inv);
    setSourceMode('standalone');
    setCustomerId(inv.customerId);
    setCustomerName(inv.customerName);
    setCustomerEmail(inv.customerEmail || '');
    setCustomerAddress(inv.customerAddress || '');
    setLineItems(
      inv.lineItems.length > 0
        ? inv.lineItems.map((li) => ({
            ...li,
            kind: normalizeLineItemKind(li.kind),
            discount: li.discount ?? 0,
            discountType: li.discountType ?? 'amount',
            taxable: li.taxable !== false,
          }))
        : [createBlankLineItem('Labour')]
    );
    setTaxRate(String(inv.taxRate));
    setTaxLabel(inv.taxLabel || org.taxLabel || 'Configurable Tax');
    setIssueDate(inv.issueDate || todayIso());
    setDueDate(inv.dueDate || offsetDateIso(14));
    setTerms(inv.terms || '');
    setNotes(inv.notes || '');
    setFormError(null);
    setModalOpen(true);
  }

  function applyJobSelection(jobId: string) {
    setSelectedJobId(jobId);
    setAllowDuplicate(false);
    setDuplicateReason('');
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return;
    const cust = customers.find((c) => c.id === job.customerId);
    const linkedEst = job.estimateId ? estimates.find((e) => e.id === job.estimateId) : undefined;
    setCustomerId(job.customerId);
    setCustomerName(job.customerName);
    setCustomerEmail(linkedEst?.customerEmail || cust?.email || '');
    setCustomerAddress(job.location || linkedEst?.customerAddress || cust?.address || '');
    if (linkedEst?.lineItems?.length) {
      setLineItems(
        linkedEst.lineItems.map((li) => ({
          ...li,
          kind: normalizeLineItemKind(li.kind),
          discount: li.discount ?? 0,
          discountType: li.discountType ?? 'amount',
          taxable: li.taxable !== false,
        }))
      );
      setTaxRate(String(linkedEst.taxRate));
      setTaxLabel(linkedEst.taxLabel || org.taxLabel || 'Configurable Tax');
    } else {
      setLineItems([
        {
          id: makeSafeId('li'),
          kind: 'Service',
          description: `${job.jobNumber}: ${job.title}`,
          quantity: 1,
          unitPrice: 0,
          discount: 0,
          discountType: 'amount',
          taxable: true,
        },
      ]);
    }
  }

  function applyEstimateSelection(estId: string) {
    setSelectedEstimateId(estId);
    const est = estimates.find((e) => e.id === estId);
    if (!est) return;
    setCustomerId(est.customerId);
    setCustomerName(est.customerName);
    setCustomerEmail(est.customerEmail || '');
    setCustomerAddress(est.customerAddress || '');
    setLineItems(
      est.lineItems.map((li) => ({
        ...li,
        kind: normalizeLineItemKind(li.kind),
        discount: li.discount ?? 0,
        discountType: li.discountType ?? 'amount',
        taxable: li.taxable !== false,
      }))
    );
    setTaxRate(String(est.taxRate));
    setTaxLabel(est.taxLabel || org.taxLabel || 'Configurable Tax');
    setTerms(est.terms || org.defaultTerms || 'Payment due within 14 days.');
    setNotes(est.notes || '');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const cleanItems = liveTotals.lineItems.filter((li) => li.description.trim().length > 0);
    if (cleanItems.length === 0) {
      setFormError('Add at least one line item with a description.');
      return;
    }

    if (!editing && sourceMode === 'job' && !selectedJobId) {
      setFormError('Select a job to invoice.');
      return;
    }
    if (!editing && sourceMode === 'estimate' && !selectedEstimateId) {
      setFormError('Select an approved or converted estimate.');
      return;
    }
    if (
      !editing &&
      sourceMode === 'job' &&
      existingJobInvoices.length > 0 &&
      (!isAdmin || !allowDuplicate || duplicateReason.trim().length < 3)
    ) {
      setFormError(
        isAdmin
          ? 'This job already has a non-void invoice. Check the override confirmation and provide a reason to proceed.'
          : 'This job already has a non-void invoice. Only an Owner or Administrator can override duplicate billing.'
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        orgId: org.id,
        customerId: customerId || 'unlinked',
        customerName: customerName.trim() || 'Customer',
        customerEmail: customerEmail.trim(),
        customerAddress: customerAddress.trim(),
        lineItems: sanitizeLineItemsForStorage(cleanItems),
        taxRate: liveTotals.taxRate,
        taxLabel: taxLabel.trim() || 'Configurable Tax',
        issueDate,
        dueDate,
        terms: terms.trim(),
        notes: notes.trim(),
        currency: org.currency,
      };
      if (editing) {
        await onUpdateDraft(editing.id, payload);
      } else if (sourceMode === 'job') {
        await onCreateFromJob(selectedJobId, {
          ...payload,
          allowDuplicate: existingJobInvoices.length > 0 ? allowDuplicate : undefined,
          duplicateReason: existingJobInvoices.length > 0 ? duplicateReason.trim() : undefined,
        });
      } else if (sourceMode === 'estimate') {
        await onCreateFromEstimate(selectedEstimateId, payload);
      } else {
        await onCreateStandalone(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save invoice.');
    } finally {
      setSaving(false);
    }
  }

  function openPaymentModal(inv: Invoice) {
    const bal = calculateBalanceDue(inv.total, inv.amountPaid);
    setPaymentInv(inv);
    setPayAmount(bal.toFixed(2));
    setPayDate(todayIso());
    setPayMethod(PAYMENT_METHODS[0]);
    setPayRef('');
    setPayNote('');
    setPayError(null);
  }

  async function handlePaymentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!paymentInv) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setPayError('Enter a payment amount greater than zero.');
      return;
    }
    setPaySaving(true);
    setPayError(null);
    try {
      await onRecordPayment(paymentInv, {
        amount: amt,
        date: payDate,
        method: payMethod,
        reference: payRef.trim() || undefined,
        note: payNote.trim() || undefined,
      });
      setPaymentInv(null);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setPaySaving(false);
    }
  }

  async function handleVoidSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!voidInv) return;
    if (voidReason.trim().length < 3) {
      setVoidError('Please provide a reason for voiding this invoice (min 3 characters).');
      return;
    }
    setVoidSaving(true);
    setVoidError(null);
    try {
      await onVoid(voidInv, voidReason.trim());
      setVoidInv(null);
      setVoidReason('');
    } catch (err) {
      setVoidError(err instanceof Error ? err.message : 'Unable to void invoice.');
    } finally {
      setVoidSaving(false);
    }
  }

  async function handleSendEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!emailInv) return;
    setEmailSending(true);
    setEmailError(null);
    setEmailResult(null);
    try {
      const res = await onSendEmail(emailInv, { to: emailTo.trim() });
      setEmailResult(res);
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Unable to send email.');
    } finally {
      setEmailSending(false);
    }
  }

  function renderModals() {
    return (
      <>
        <Modal
          open={modalOpen}
          title={editing ? `Edit Draft ${editing.invoiceNumber}` : 'Create Invoice'}
          subtitle="Sequential per-organization numbering and decimal-safe server recalculation. No live payment processing is connected."
          maxWidth="max-w-4xl"
          onClose={() => setModalOpen(false)}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {formError}
              </div>
            )}

            {!editing && (
              <div className="space-y-3 bg-[#F4F7FB] border border-slate-200 rounded-lg p-3.5">
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['standalone', 'Standalone Invoice'],
                      ['job', 'From Job'],
                      ['estimate', 'From Approved Estimate'],
                    ] as Array<[CreateSourceMode, string]>
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setSourceMode(mode);
                        setFormError(null);
                      }}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                        sourceMode === mode
                          ? 'bg-[#09172D] text-white border-[#09172D]'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-[#087FE8]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {sourceMode === 'job' && (
                  <div className="space-y-2">
                    <select
                      value={selectedJobId}
                      onChange={(e) => applyJobSelection(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Select completed or active job...</option>
                      {completedJobs.map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.jobNumber} — {j.title} ({j.status})
                        </option>
                      ))}
                    </select>
                    {existingJobInvoices.length > 0 && (
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                          <span>
                            This job already has{' '}
                            <strong>
                              {existingJobInvoices.map((i) => i.invoiceNumber).join(', ')}
                            </strong>
                            .{' '}
                            {isAdmin
                              ? 'To issue a supplemental invoice, check the override box and record a reason.'
                              : 'Only an Owner or Administrator can override duplicate job billing.'}
                          </span>
                        </div>
                        {isAdmin && (
                          <div className="space-y-2 pl-6">
                            <label className="inline-flex items-center gap-2 font-medium">
                              <input
                                type="checkbox"
                                checked={allowDuplicate}
                                onChange={(e) => setAllowDuplicate(e.target.checked)}
                              />
                              Override duplicate invoice protection
                            </label>
                            {allowDuplicate && (
                              <input
                                value={duplicateReason}
                                onChange={(e) => setDuplicateReason(e.target.value)}
                                placeholder="Reason for supplemental/duplicate invoice (required)"
                                className="w-full px-2.5 py-1.5 text-xs border border-amber-300 rounded bg-white"
                              />
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {sourceMode === 'estimate' && (
                  <select
                    value={selectedEstimateId}
                    onChange={(e) => applyEstimateSelection(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Select approved or converted estimate...</option>
                    {eligibleEstimates.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.estimateNumber} — {e.customerName} ({formatCurrency(e.total, e.currency || org.currency)})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Customer</label>
                <select
                  value={customerId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCustomerId(id);
                    const found = customers.find((c) => c.id === id);
                    if (found) {
                      setCustomerName(found.name);
                      setCustomerEmail(found.email || '');
                      setCustomerAddress(
                        [found.address, found.city, found.state, found.postalCode]
                          .filter(Boolean)
                          .join(', ')
                      );
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select customer...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Customer Name *</label>
                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Customer Email</label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Billing / Service Address</label>
                <input
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#09172D]">
                  Line Items (Labour, Material, Equipment, Service)
                </label>
                <button
                  type="button"
                  onClick={() => setLineItems((prev) => [...prev, createBlankLineItem('Material')])}
                  className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
                >
                  + Add Line Item
                </button>
              </div>
              {lineItems.map((li, idx) => {
                const computed = liveTotals.lineItems[idx];
                return (
                  <div
                    key={li.id}
                    className="grid grid-cols-12 gap-2 items-center bg-[#F4F7FB]/60 md:bg-transparent p-2 md:p-0 rounded-lg"
                  >
                    <select
                      value={normalizeLineItemKind(li.kind)}
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, kind: e.target.value as LineItemKind } : item
                          )
                        )
                      }
                      className="col-span-4 md:col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {LINE_ITEM_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                    <input
                      value={li.description}
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, description: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Description"
                      className="col-span-8 md:col-span-3 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={li.quantity}
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, quantity: Number(e.target.value) } : item
                          )
                        )
                      }
                      className="col-span-3 md:col-span-1 px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums text-right bg-white"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={li.unitPrice}
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, unitPrice: Number(e.target.value) } : item
                          )
                        )
                      }
                      className="col-span-4 md:col-span-2 px-2 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums text-right bg-white"
                    />
                    <div className="col-span-5 md:col-span-2 flex">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={li.discount ?? 0}
                        onChange={(e) =>
                          setLineItems((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, discount: Number(e.target.value) } : item
                            )
                          )
                        }
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-l-lg tabular-nums text-right bg-white"
                      />
                      <select
                        value={li.discountType || 'amount'}
                        onChange={(e) =>
                          setLineItems((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, discountType: e.target.value as DiscountType }
                                : item
                            )
                          )
                        }
                        className="px-1.5 py-1.5 text-xs border border-l-0 border-slate-300 rounded-r-lg bg-slate-50"
                      >
                        <option value="amount">$</option>
                        <option value="percent">%</option>
                      </select>
                    </div>
                    <div className="col-span-3 md:col-span-1 flex items-center justify-center">
                      <input
                        type="checkbox"
                        checked={li.taxable !== false}
                        onChange={(e) =>
                          setLineItems((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, taxable: e.target.checked } : item
                            )
                          )
                        }
                        title="Taxable"
                      />
                    </div>
                    <div className="col-span-9 md:col-span-1 flex items-center justify-end gap-1">
                      <span className="text-[11px] font-semibold text-[#09172D] tabular-nums">
                        {formatCurrency(computed?.lineTotal ?? 0, org.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setLineItems((prev) =>
                            prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev
                          )
                        }
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tax Label</label>
                <input
                  value={taxLabel}
                  onChange={(e) => setTaxLabel(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tax Rate (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Issue Date</label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="bg-[#F4F7FB] rounded-lg p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Subtotal</p>
                <p className="font-semibold tabular-nums mt-0.5">{formatCurrency(liveTotals.subtotal, org.currency)}</p>
              </div>
              <div>
                <p className="text-slate-500">Discounts</p>
                <p className="font-semibold tabular-nums mt-0.5">
                  {liveTotals.discountTotal > 0 ? `-${formatCurrency(liveTotals.discountTotal, org.currency)}` : formatCurrency(0, org.currency)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Taxable</p>
                <p className="font-semibold tabular-nums mt-0.5">{formatCurrency(liveTotals.taxableAmount, org.currency)}</p>
              </div>
              <div>
                <p className="text-slate-500">{taxLabel || 'Tax'} ({liveTotals.taxRate}%)</p>
                <p className="font-semibold tabular-nums mt-0.5">{formatCurrency(liveTotals.taxAmount, org.currency)}</p>
              </div>
              <div>
                <p className="text-slate-500">Grand Total</p>
                <p className="font-bold text-sm text-[#09172D] tabular-nums mt-0.5">{formatCurrency(liveTotals.total, org.currency)}</p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Tax rates are configurable and should be reviewed for your applicable jurisdiction. Invoices are created as Drafts and locked once issued.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Terms</label>
                <textarea
                  rows={2}
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : editing ? 'Save Draft Changes' : 'Create Draft Invoice'}
              </button>
            </div>
          </form>
        </Modal>

        {/* Record Manual Payment Modal */}
        <Modal
          open={Boolean(paymentInv)}
          title={`Record Payment — ${paymentInv?.invoiceNumber || ''}`}
          subtitle="Manual ledger entry only. No live card charge or bank transfer is executed."
          maxWidth="max-w-md"
          onClose={() => setPaymentInv(null)}
        >
          <form onSubmit={handlePaymentSubmit} className="space-y-4">
            {payError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {payError}
              </div>
            )}
            {paymentInv && (
              <div className="bg-[#F4F7FB] rounded-lg p-3 text-xs flex justify-between">
                <span>Remaining Balance Due</span>
                <strong className="tabular-nums text-[#09172D]">
                  {formatCurrency(
                    calculateBalanceDue(paymentInv.total, paymentInv.amountPaid),
                    paymentInv.currency || org.currency
                  )}
                </strong>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Amount *</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Payment Date *</label>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method *</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reference / Check #</label>
              <input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Optional receipt or check number"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Note</label>
              <textarea
                rows={2}
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaymentInv(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={paySaving}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {paySaving ? 'Recording...' : 'Record Manual Payment'}
              </button>
            </div>
          </form>
        </Modal>

        {/* Void Invoice Modal */}
        <Modal
          open={Boolean(voidInv)}
          title={`Void Invoice — ${voidInv?.invoiceNumber || ''}`}
          subtitle="Voiding preserves the invoice number and audit trail permanently instead of deleting the record."
          maxWidth="max-w-md"
          onClose={() => setVoidInv(null)}
        >
          <form onSubmit={handleVoidSubmit} className="space-y-4">
            {voidError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {voidError}
              </div>
            )}
            <p className="text-xs text-slate-600 leading-relaxed">
              This action is permanent. Voided invoices are excluded from active revenue and outstanding balance metrics.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reason for Voiding *</label>
              <textarea
                rows={3}
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="e.g., Duplicate billing error — replaced by INV-2026-1004"
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVoidInv(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={voidSaving}
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {voidSaving ? 'Voiding...' : 'Confirm Void'}
              </button>
            </div>
          </form>
        </Modal>

        {/* Send Email Modal */}
        <Modal
          open={Boolean(emailInv)}
          title={`Send ${emailInv?.invoiceNumber || ''} via Email`}
          subtitle="Uses configured server-side email integration (Resend). No delivery is fabricated if unconfigured."
          maxWidth="max-w-lg"
          onClose={() => setEmailInv(null)}
        >
          <form onSubmit={handleSendEmailSubmit} className="space-y-4">
            {emailError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {emailError}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Recipient Email *</label>
              <input
                type="email"
                value={emailTo}
                onChange={(e) => setEmailTo(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            {emailResult && (
              <div
                className={`p-3.5 rounded-lg border text-xs space-y-2 ${
                  emailResult.sent
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {emailResult.sent ? (
                  <p>
                    Email sent via <strong>{emailResult.provider}</strong>
                    {emailResult.messageId ? ` (ID: ${emailResult.messageId})` : ''}.
                  </p>
                ) : (
                  <>
                    <p className="font-semibold">Email provider not configured on this server.</p>
                    <p>{emailResult.error}</p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {emailResult.mailtoUrl && (
                        <a
                          href={emailResult.mailtoUrl}
                          className="px-3 py-1.5 bg-white border border-amber-300 rounded-lg font-semibold inline-flex items-center gap-1 hover:bg-amber-100"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open Email Client
                        </a>
                      )}
                      {emailInv && (
                        <button
                          type="button"
                          onClick={() => downloadInvoicePdf(org, emailInv)}
                          className="px-3 py-1.5 bg-white border border-amber-300 rounded-lg font-semibold inline-flex items-center gap-1 hover:bg-amber-100 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download PDF
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEmailInv(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={emailSending}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {emailSending ? 'Sending...' : 'Send Invoice'}
              </button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          open={Boolean(pendingDelete)}
          title="Delete draft invoice?"
          message={`Permanently delete unissued draft "${pendingDelete?.invoiceNumber || ''}"? Issued invoices cannot be deleted and must be voided instead.`}
          confirmLabel="Delete Draft"
          destructive
          loading={deleting}
          onCancel={() => setPendingDelete(null)}
          onConfirm={async () => {
            if (!pendingDelete) return;
            setDeleting(true);
            try {
              await onDeleteDraft(pendingDelete);
              if (previewId === pendingDelete.id) setPreviewId(null);
              setPendingDelete(null);
            } finally {
              setDeleting(false);
            }
          }}
        />
      </>
    );
  }

  // Preview / Detail View
  if (preview) {
    const currency = preview.currency || org.currency;
    const totals = calculateDocumentTotals(preview.lineItems || [], preview.taxRate);
    const overdue = isInvoiceOverdue(preview, todayTz);
    const balanceDue = preview.status === 'Void' ? 0 : calculateBalanceDue(totals.total, preview.amountPaid);
    const canRecordPayment =
      canEdit && preview.status !== 'Void' && preview.status !== 'Paid' && balanceDue > 0;

    return (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <button
            onClick={() => setPreviewId(null)}
            className="text-sm font-medium text-[#087FE8] hover:underline self-start cursor-pointer"
          >
            Back to Invoices
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            {canEdit && preview.status === 'Draft' && (
              <>
                <button
                  onClick={() => openEditDraft(preview)}
                  className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-300 hover:border-[#087FE8] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Draft
                </button>
                <button
                  disabled={busyId === preview.id}
                  onClick={async () => {
                    setBusyId(preview.id);
                    try {
                      await onIssue(preview);
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#09172D] hover:bg-[#102746] rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  Issue & Lock
                </button>
              </>
            )}
            {canRecordPayment && (
              <button
                onClick={() => openPaymentModal(preview)}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                Record Payment
              </button>
            )}
            {canEdit && preview.status !== 'Void' && (
              <button
                onClick={() => {
                  setEmailInv(preview);
                  setEmailTo(preview.customerEmail || '');
                  setEmailResult(null);
                  setEmailError(null);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-300 hover:border-[#087FE8] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5 text-[#087FE8]" />
                Send Email
              </button>
            )}
            {isAdmin && preview.status !== 'Void' && preview.status !== 'Draft' && (
              <button
                onClick={() => {
                  setVoidInv(preview);
                  setVoidReason('');
                  setVoidError(null);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
                Void
              </button>
            )}
            <button
              onClick={() => downloadInvoicePdf(org, preview)}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>

        {preview.status === 'Void' && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-800 flex items-start gap-2">
            <Ban className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">VOIDED INVOICE</p>
              <p>
                Reason: {preview.voidReason || 'Not specified'}
                {preview.voidedAtIso ? ` · ${preview.voidedAtIso.slice(0, 16).replace('T', ' ')} UTC` : ''}
              </p>
            </div>
          </div>
        )}

        {preview.status !== 'Draft' && preview.status !== 'Void' && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600 flex items-center gap-2 no-print">
            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>
              Issued invoice totals, line items, tax, and invoice number are permanently locked for accounting integrity. Only manual payments can be recorded or an Administrator can Void with a reason.
            </span>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-10 max-w-4xl mx-auto print-sheet">
          <div className="flex flex-col sm:flex-row justify-between gap-6 pb-6 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2.5">
                <ServicePilotMark className="w-7 h-7" />
                <span className="text-xl font-bold text-[#09172D]">{org.name}</span>
              </div>
              <p className="text-xs text-slate-600 mt-2">
                {[org.address, org.city, org.state, org.postalCode, org.country].filter(Boolean).join(', ')}
              </p>
              {org.email && <p className="text-xs text-slate-600">{org.email}</p>}
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-semibold text-[#087FE8]">INVOICE</p>
              <p className="text-2xl font-bold font-mono text-[#09172D] mt-0.5">{preview.invoiceNumber}</p>
              <p className="text-xs text-slate-500 mt-1">
                Status: <StatusText status={overdue ? 'Overdue' : preview.status} />
              </p>
              {preview.issueDate && (
                <p className="text-xs text-slate-500 mt-0.5">
                  Issued: {formatDateString(preview.issueDate, org.dateFormat)}
                </p>
              )}
              <p className="text-xs text-slate-500 mt-0.5">
                Due: {formatDateString(preview.dueDate, org.dateFormat)}
              </p>
            </div>
          </div>

          <div className="py-6 grid grid-cols-1 sm:grid-cols-2 gap-6 border-b border-slate-200">
            <div>
              <p className="text-xs font-semibold text-slate-500 mb-1">Bill To</p>
              <p className="text-sm font-semibold text-[#09172D]">{preview.customerName}</p>
              {preview.customerAddress && <p className="text-xs text-slate-600 mt-0.5">{preview.customerAddress}</p>}
              {preview.customerEmail && <p className="text-xs text-slate-600">{preview.customerEmail}</p>}
            </div>
            <div className="sm:text-right text-xs">
              {preview.jobReference && (
                <>
                  <p className="font-semibold text-slate-500 mb-0.5">Job Reference</p>
                  <p className="text-sm font-mono font-semibold text-[#09172D]">{preview.jobReference}</p>
                </>
              )}
              {preview.duplicateOverrideReason && (
                <p className="text-amber-700 mt-2">
                  Supplemental billing note: {preview.duplicateOverrideReason}
                </p>
              )}
              <p className="text-slate-500 mt-2">
                {preview.paymentMethodNote || 'Manual ledger tracking — no live charge processed'}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm mt-6">
              <thead className="border-b border-slate-200 text-xs font-semibold text-slate-600 text-left">
                <tr>
                  <th className="py-2.5 pr-3">Type</th>
                  <th className="py-2.5 pr-3">Description</th>
                  <th className="py-2.5 px-2 text-right">Qty</th>
                  <th className="py-2.5 px-2 text-right">Unit Price</th>
                  <th className="py-2.5 px-2 text-right">Discount</th>
                  <th className="py-2.5 px-2 text-center">Taxable</th>
                  <th className="py-2.5 pl-2 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {totals.lineItems.map((li) => (
                  <tr key={li.id}>
                    <td className="py-3 pr-3 text-xs text-slate-500">{li.kind}</td>
                    <td className="py-3 pr-3 text-sm text-[#09172D]">{li.description}</td>
                    <td className="py-3 px-2 text-right tabular-nums">{li.quantity}</td>
                    <td className="py-3 px-2 text-right tabular-nums">{formatCurrency(li.unitPrice, currency)}</td>
                    <td className="py-3 px-2 text-right tabular-nums text-xs text-slate-600">
                      {li.discountCents > 0
                        ? li.discountType === 'percent'
                          ? `${li.discount}%`
                          : `-${formatCurrency(li.discountCents / 100, currency)}`
                        : '—'}
                    </td>
                    <td className="py-3 px-2 text-center text-xs text-slate-600">{li.taxable ? 'Yes' : 'No'}</td>
                    <td className="py-3 pl-2 text-right font-medium tabular-nums">
                      {formatCurrency(li.lineTotal, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row justify-between gap-6 items-start">
            <div className="w-full sm:flex-1 space-y-3">
              <p className="text-xs font-semibold text-[#09172D]">
                Payment History (Manual Ledger)
              </p>
              {!preview.payments || preview.payments.length === 0 ? (
                <p className="text-xs text-slate-500">No payments recorded yet.</p>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F4F7FB] text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Method</th>
                        <th className="px-3 py-2">Ref / Note</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {preview.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="px-3 py-2 tabular-nums">{formatDateString(p.date, org.dateFormat)}</td>
                          <td className="px-3 py-2">{p.method}</td>
                          <td className="px-3 py-2 text-slate-600">
                            {[p.reference, p.note].filter(Boolean).join(' · ') || '—'}
                            <span className="block text-[10px] text-slate-400">by {p.recordedByName}</span>
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-emerald-700 tabular-nums">
                            {formatCurrency(p.amount, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="w-full sm:max-w-xs space-y-2 text-sm border-t border-slate-200 pt-4">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatCurrency(totals.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Discounts</span>
                <span className="tabular-nums">
                  {totals.discountTotal > 0 ? `-${formatCurrency(totals.discountTotal, currency)}` : formatCurrency(0, currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Taxable Amount</span>
                <span className="tabular-nums">{formatCurrency(totals.taxableAmount, currency)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{preview.taxLabel || org.taxLabel || 'Tax'} ({totals.taxRate}%)</span>
                <span className="tabular-nums">{formatCurrency(totals.taxAmount, currency)}</span>
              </div>
              <div className="flex justify-between font-semibold text-[#09172D] pt-2 border-t border-slate-200">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatCurrency(totals.total, currency)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Recorded Payments</span>
                <span className="tabular-nums">-{formatCurrency(preview.amountPaid || 0, currency)}</span>
              </div>
              <div className="flex justify-between font-bold text-[#09172D] text-base pt-2 border-t border-slate-200">
                <span>Balance Due</span>
                <span className="tabular-nums">{formatCurrency(balanceDue, currency)}</span>
              </div>
            </div>
          </div>

          {(preview.terms || preview.notes) && (
            <div className="mt-8 pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-slate-600">
              {preview.terms && (
                <div>
                  <p className="font-semibold text-[#09172D] mb-1">Terms & Conditions</p>
                  <p className="whitespace-pre-line">{preview.terms}</p>
                </div>
              )}
              {preview.notes && (
                <div>
                  <p className="font-semibold text-[#09172D] mb-1">Notes</p>
                  <p className="whitespace-pre-line">{preview.notes}</p>
                </div>
              )}
            </div>
          )}

          <p className="mt-6 text-[11px] text-slate-400">
            Payments shown above are manually recorded ledger entries. Review tax configuration for your applicable jurisdiction.
          </p>
        </div>

        {renderModals()}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">Invoices</h1>
          <p className="text-sm text-slate-600">
            Immutable issued invoices, manual payment ledger, void workflow, and PDF downloads
          </p>
        </div>
        {canEdit && (
          <button
            onClick={openCreate}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-1.5 self-start whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Invoice
          </button>
        )}
      </div>

      {/* Search & Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by invoice number, customer, job reference, or email..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#087FE8]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | InvoiceStatus)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="All">All statuses</option>
          {INVOICE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={invoices.length === 0 ? 'No invoices yet' : 'No matching invoices'}
          description={
            invoices.length === 0
              ? 'Create standalone invoices, or generate them from completed jobs and approved estimates. Payment entries are tracked manually with no live charges.'
              : 'Try adjusting your search query or status filter.'
          }
          actionLabel={canEdit && invoices.length === 0 ? 'Create First Invoice' : undefined}
          onAction={canEdit && invoices.length === 0 ? openCreate : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F4F7FB] text-xs font-semibold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Invoice</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3 hidden sm:table-cell">Due Date</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right hidden md:table-cell">Paid</th>
                <th className="px-4 py-3 text-right hidden lg:table-cell">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((inv) => {
                const overdue = isInvoiceOverdue(inv, todayTz);
                const balance = inv.status === 'Void' ? 0 : calculateBalanceDue(inv.total, inv.amountPaid);
                return (
                  <tr key={inv.id} className="hover:bg-[#F4F7FB]/60">
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setPreviewId(inv.id)}
                        className="text-left cursor-pointer group"
                      >
                        <p className="font-mono text-xs font-semibold text-[#087FE8] group-hover:underline">
                          {inv.invoiceNumber}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {inv.jobReference || 'Standalone'}
                          {inv.isDemo && <span className="ml-1.5 text-slate-400">· Demo</span>}
                        </p>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{inv.customerName}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 tabular-nums hidden sm:table-cell">
                      {formatDateString(inv.dueDate, org.dateFormat)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-semibold text-[#09172D] tabular-nums">
                      {formatCurrency(inv.total, inv.currency || org.currency)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-emerald-700 tabular-nums hidden md:table-cell">
                      {formatCurrency(inv.amountPaid || 0, inv.currency || org.currency)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-semibold text-[#09172D] tabular-nums hidden lg:table-cell">
                      {formatCurrency(balance, inv.currency || org.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={overdue ? 'Overdue' : inv.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => downloadInvoicePdf(org, inv)}
                        className="p-1.5 text-slate-500 hover:text-[#087FE8] cursor-pointer"
                        title="Download PDF"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      {canEdit && inv.status === 'Draft' && (
                        <button
                          onClick={() => openEditDraft(inv)}
                          className="p-1.5 text-slate-500 hover:text-[#087FE8] ml-0.5 cursor-pointer"
                          title="Edit draft invoice"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                      {canEdit && inv.status !== 'Void' && inv.status !== 'Paid' && balance > 0 && (
                        <button
                          onClick={() => openPaymentModal(inv)}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 ml-0.5 cursor-pointer"
                          title="Record manual payment"
                        >
                          <CreditCard className="w-4 h-4" />
                        </button>
                      )}
                      {isAdmin && inv.status === 'Draft' && (
                        <button
                          onClick={() => setPendingDelete(inv)}
                          className="p-1.5 text-slate-500 hover:text-red-600 ml-0.5 cursor-pointer"
                          title="Delete unissued draft"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {renderModals()}
    </div>
  );
}
