import React, { useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Lock,
  Mail,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  calculateDocumentTotals,
  ESTIMATE_STATUSES,
  LINE_ITEM_KINDS,
  normalizeLineItemKind,
  sanitizeLineItemsForStorage,
} from '../../lib/finance';
import { formatCurrency, formatDateString, makeSafeId, offsetDateIso, todayIso } from '../../lib/format';
import { downloadEstimatePdf } from '../../lib/pdfGenerator';
import type { EmailSendResult } from '../../services/firestoreService';
import type {
  Customer,
  DiscountType,
  Estimate,
  EstimateStatus,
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

export function EstimatesView({
  org,
  estimates,
  customers,
  jobs,
  canEdit,
  canDelete,
  getIdToken,
  onCreate,
  onUpdate,
  onDuplicate,
  onDelete,
  onCreateApprovalLink,
  onSyncApproval,
  onSendEmail,
  onConvertToInvoice,
  onCreateJobFromEstimate,
  onOpenJob,
}: {
  org: Organization;
  estimates: Estimate[];
  customers: Customer[];
  jobs: Job[];
  canEdit: boolean;
  canDelete: boolean;
  getIdToken: () => Promise<string | null>;
  onCreate: (payload: Record<string, unknown>) => Promise<void>;
  onUpdate: (estimateId: string, payload: Record<string, unknown>) => Promise<void>;
  onDuplicate: (estimate: Estimate) => Promise<void>;
  onDelete: (estimate: Estimate) => Promise<void>;
  onCreateApprovalLink: (estimate: Estimate, expiresInDays: number) => Promise<{ approvalUrl: string; expiresAtIso: string; status: string }>;
  onSyncApproval: (estimate: Estimate) => Promise<{ synced: boolean; status: string }>;
  onSendEmail: (estimate: Estimate, payload: { to?: string; approvalUrl?: string }) => Promise<EmailSendResult>;
  onConvertToInvoice: (estimate: Estimate) => Promise<void>;
  onCreateJobFromEstimate: (estimate: Estimate) => Promise<void>;
  onOpenJob: (jobId: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | EstimateStatus>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Estimate | null>(null);
  const [saving, setSaving] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<Estimate | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [approvalModalEst, setApprovalModalEst] = useState<Estimate | null>(null);
  const [approvalDays, setApprovalDays] = useState(14);
  const [approvalUrl, setApprovalUrl] = useState<string | null>(null);
  const [approvalExpires, setApprovalExpires] = useState<string | null>(null);
  const [approvalLoading, setApprovalLoading] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [emailModalEst, setEmailModalEst] = useState<Estimate | null>(null);
  const [emailTo, setEmailTo] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  const [emailResult, setEmailResult] = useState<EmailSendResult | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  // Form state
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [serviceTitle, setServiceTitle] = useState('');
  const [serviceDescription, setServiceDescription] = useState('');
  const [lineItems, setLineItems] = useState<LineItem[]>([createBlankLineItem('Labour')]);
  const [taxRate, setTaxRate] = useState(String(org.defaultTaxRate ?? 0));
  const [taxLabel, setTaxLabel] = useState(org.taxLabel || 'Configurable Tax');
  const [issueDate, setIssueDate] = useState(todayIso());
  const [validUntil, setValidUntil] = useState(offsetDateIso(30));
  const [terms, setTerms] = useState(
    org.defaultTerms || 'Estimate valid for 30 days. Review tax configuration for your jurisdiction.'
  );
  const [notes, setNotes] = useState('');
  const [approvalInstructions, setApprovalInstructions] = useState(
    'Use the secure approval link shared with this estimate to review scope and approve or decline.'
  );
  const [status, setStatus] = useState<EstimateStatus>('Draft');

  const preview = useMemo(
    () => (previewId ? estimates.find((e) => e.id === previewId) || null : null),
    [estimates, previewId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return estimates.filter((e) => {
      if (statusFilter !== 'All') {
        const normalizedStatus = e.status === 'Declined' ? 'Rejected' : e.status;
        if (normalizedStatus !== statusFilter && e.status !== statusFilter) return false;
      }
      if (!q) return true;
      return (
        e.estimateNumber.toLowerCase().includes(q) ||
        e.customerName.toLowerCase().includes(q) ||
        e.serviceTitle.toLowerCase().includes(q) ||
        (e.customerEmail || '').toLowerCase().includes(q)
      );
    });
  }, [estimates, search, statusFilter]);

  const liveTotals = useMemo(
    () => calculateDocumentTotals(lineItems, taxRate),
    [lineItems, taxRate]
  );

  function openCreate() {
    const first = customers[0];
    setEditing(null);
    setCustomerId(first?.id || '');
    setCustomerName(first?.name || '');
    setCustomerEmail(first?.email || '');
    setCustomerAddress(
      first ? [first.address, first.city, first.state, first.postalCode].filter(Boolean).join(', ') : ''
    );
    setServiceTitle('');
    setServiceDescription('');
    setLineItems([createBlankLineItem('Labour')]);
    setTaxRate(String(org.defaultTaxRate ?? 0));
    setTaxLabel(org.taxLabel || 'Configurable Tax');
    setIssueDate(todayIso());
    setValidUntil(offsetDateIso(30));
    setTerms(
      org.defaultTerms || 'Estimate valid for 30 days. Work begins upon written approval.'
    );
    setNotes('');
    setApprovalInstructions(
      'Review this estimate using the secure approval link provided, enter your full name, and select Approve or Reject.'
    );
    setStatus('Draft');
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(est: Estimate) {
    setEditing(est);
    setCustomerId(est.customerId);
    setCustomerName(est.customerName);
    setCustomerEmail(est.customerEmail || '');
    setCustomerAddress(est.customerAddress || '');
    setServiceTitle(est.serviceTitle);
    setServiceDescription(est.serviceDescription || '');
    setLineItems(
      est.lineItems.length > 0
        ? est.lineItems.map((li) => ({
            ...li,
            kind: normalizeLineItemKind(li.kind),
            discount: li.discount ?? 0,
            discountType: li.discountType ?? 'amount',
            taxable: li.taxable !== false,
          }))
        : [createBlankLineItem('Labour')]
    );
    setTaxRate(String(est.taxRate));
    setTaxLabel(est.taxLabel || org.taxLabel || 'Configurable Tax');
    setIssueDate(est.issueDate || todayIso());
    setValidUntil(est.validUntil || offsetDateIso(30));
    setTerms(est.terms || '');
    setNotes(est.notes || '');
    setApprovalInstructions(est.approvalInstructions || '');
    setStatus(est.status === 'Declined' ? 'Rejected' : est.status);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleAiDraft() {
    if (serviceTitle.trim().length < 3) {
      setFormError('Enter a Service Title first so AI can draft itemized lines.');
      return;
    }
    setFormError(null);
    setAiLoading(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required.');
      const resp = await fetch('/api/ai/estimate-draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          serviceTitle: serviceTitle.trim(),
          notes: serviceDescription.trim(),
          currency: org.currency,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setFormError(data.error || 'AI estimate drafting failed.');
        return;
      }
      if (data.serviceDescription) setServiceDescription(data.serviceDescription);
      if (data.termsNote) setTerms(data.termsNote);
      if (Array.isArray(data.lineItems) && data.lineItems.length > 0) {
        setLineItems(
          data.lineItems.map(
            (li: { kind?: string; description: string; quantity: number; unitPrice: number }) => ({
              id: makeSafeId('li'),
              kind: normalizeLineItemKind(li.kind),
              description: String(li.description || ''),
              quantity: Number(li.quantity) || 1,
              unitPrice: Number(li.unitPrice) || 0,
              discount: 0,
              discountType: 'amount' as DiscountType,
              taxable: true,
            })
          )
        );
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to reach AI drafting endpoint.');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!serviceTitle.trim()) {
      setFormError('Service title is required.');
      return;
    }
    const cleanItems = liveTotals.lineItems.filter((li) => li.description.trim().length > 0);
    if (cleanItems.length === 0) {
      setFormError('Add at least one line item with a description.');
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
        serviceTitle: serviceTitle.trim(),
        serviceDescription: serviceDescription.trim(),
        lineItems: sanitizeLineItemsForStorage(cleanItems),
        taxRate: liveTotals.taxRate,
        taxLabel: taxLabel.trim() || 'Configurable Tax',
        issueDate,
        validUntil,
        terms: terms.trim(),
        notes: notes.trim(),
        approvalInstructions: approvalInstructions.trim(),
        status,
        currency: org.currency,
      };
      if (editing) {
        await onUpdate(editing.id, payload);
      } else {
        await onCreate(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save estimate.');
    } finally {
      setSaving(false);
    }
  }

  function openApprovalModal(est: Estimate) {
    setApprovalModalEst(est);
    setApprovalUrl(null);
    setApprovalExpires(est.approvalExpiresAtIso || null);
    setApprovalError(null);
    setCopiedLink(false);
  }

  async function handleGenerateLink() {
    if (!approvalModalEst) return;
    setApprovalLoading(true);
    setApprovalError(null);
    try {
      const res = await onCreateApprovalLink(approvalModalEst, approvalDays);
      setApprovalUrl(res.approvalUrl);
      setApprovalExpires(res.expiresAtIso);
    } catch (err) {
      setApprovalError(err instanceof Error ? err.message : 'Unable to generate approval link.');
    } finally {
      setApprovalLoading(false);
    }
  }

  function openEmailModal(est: Estimate) {
    setEmailModalEst(est);
    setEmailTo(est.customerEmail || '');
    setEmailResult(null);
    setEmailError(null);
  }

  async function handleSendEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!emailModalEst) return;
    setEmailSending(true);
    setEmailError(null);
    setEmailResult(null);
    try {
      const res = await onSendEmail(emailModalEst, {
        to: emailTo.trim(),
        approvalUrl: approvalModalEst?.id === emailModalEst.id && approvalUrl ? approvalUrl : undefined,
      });
      setEmailResult(res);
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Unable to send email.');
    } finally {
      setEmailSending(false);
    }
  }

  function canDeleteEstimate(est: Estimate): boolean {
    if (est.status === 'Converted') return false;
    if (canDelete) return true;
    return canEdit && est.status === 'Draft';
  }

  function isLocked(est: Estimate): boolean {
    return est.status !== 'Draft';
  }

  // Preview View
  if (preview) {
    const currency = preview.currency || org.currency;
    const previewTotals = calculateDocumentTotals(preview.lineItems || [], preview.taxRate);
    const linkedJob =
      jobs.find((j) => j.id === preview.linkedJobId || j.estimateId === preview.id) || null;
    const canSync =
      canEdit &&
      Boolean(preview.approvalTokenHash) &&
      (preview.status === 'Sent' || preview.status === 'Viewed');

    return (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <button
            onClick={() => setPreviewId(null)}
            className="text-sm font-medium text-[#087FE8] hover:underline self-start cursor-pointer"
          >
            Back to Estimates
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            {canSync && (
              <button
                onClick={async () => {
                  setActionBusyId(preview.id);
                  try {
                    await onSyncApproval(preview);
                  } finally {
                    setActionBusyId(null);
                  }
                }}
                disabled={actionBusyId === preview.id}
                className="px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${actionBusyId === preview.id ? 'animate-spin' : ''}`} />
                Sync Response
              </button>
            )}
            {canEdit && (preview.status === 'Draft' || preview.status === 'Sent' || preview.status === 'Viewed') && (
              <button
                onClick={() => openApprovalModal(preview)}
                className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-300 hover:border-[#087FE8] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-[#087FE8]" />
                Approval Link
              </button>
            )}
            {canEdit && (
              <button
                onClick={() => openEmailModal(preview)}
                className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-300 hover:border-[#087FE8] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5 text-[#087FE8]" />
                Send Email
              </button>
            )}
            {canEdit && (
              <button
                onClick={async () => {
                  setActionBusyId(preview.id);
                  try {
                    await onDuplicate(preview);
                  } finally {
                    setActionBusyId(null);
                  }
                }}
                disabled={actionBusyId === preview.id}
                className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-300 hover:border-[#087FE8] rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Copy className="w-3.5 h-3.5" />
                Duplicate
              </button>
            )}
            {linkedJob ? (
              <button
                onClick={() => onOpenJob(linkedJob.id)}
                className="px-3.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                View {linkedJob.jobNumber}
              </button>
            ) : (
              canEdit &&
              preview.status === 'Approved' && (
                <button
                  onClick={() => void onCreateJobFromEstimate(preview)}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#09172D] hover:bg-[#102746] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  Create Job
                </button>
              )
            )}
            {canEdit && (preview.status === 'Approved' || preview.status === 'Converted') && (
              <button
                onClick={() => void onConvertToInvoice(preview)}
                className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-300 hover:border-[#087FE8] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowRightCircle className="w-3.5 h-3.5" />
                Create Invoice
              </button>
            )}
            <button
              onClick={() => downloadEstimatePdf(org, preview)}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>

        {isLocked(preview) && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600 flex items-center gap-2 no-print">
            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>
              This estimate is <strong>{preview.status}</strong> and locked from direct line-item edits to protect pricing integrity. Use <strong>Duplicate</strong> to create a new editable Draft revision.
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
              {org.phone && <p className="text-xs text-slate-600">{org.phone}</p>}
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-semibold text-[#087FE8]">ESTIMATE</p>
              <p className="text-2xl font-bold font-mono text-[#09172D] mt-0.5">{preview.estimateNumber}</p>
              <p className="text-xs text-slate-500 mt-1">
                Status: <StatusText status={preview.status} />
              </p>
              {preview.issueDate && (
                <p className="text-xs text-slate-500 mt-0.5">
                  Issued: {formatDateString(preview.issueDate, org.dateFormat)}
                </p>
              )}
              <p className="text-xs text-slate-500 mt-0.5">
                Valid until: {formatDateString(preview.validUntil, org.dateFormat)}
              </p>
            </div>
          </div>

          <div className="py-6 grid grid-cols-1 sm:grid-cols-2 gap-6 border-b border-slate-200">
            <div>
              <p className="text-xs font-semibold text-slate-500 mb-1">Prepared For</p>
              <p className="text-sm font-semibold text-[#09172D]">{preview.customerName}</p>
              {preview.customerAddress && <p className="text-xs text-slate-600 mt-0.5">{preview.customerAddress}</p>}
              {preview.customerEmail && <p className="text-xs text-slate-600">{preview.customerEmail}</p>}
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 mb-1">Scope Summary</p>
              <p className="text-sm font-semibold text-[#09172D]">{preview.serviceTitle}</p>
              {preview.serviceDescription && (
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{preview.serviceDescription}</p>
              )}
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
                {previewTotals.lineItems.map((li) => (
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
                    <td className="py-3 px-2 text-center text-xs text-slate-600">
                      {li.taxable ? 'Yes' : 'No'}
                    </td>
                    <td className="py-3 pl-2 text-right font-medium tabular-nums">
                      {formatCurrency(li.lineTotal, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row justify-between gap-6 items-start">
            <div className="w-full sm:max-w-sm space-y-3">
              {(preview.respondedByName || preview.customerComment || preview.approvedAtIso || preview.rejectedAtIso) && (
                <div className="bg-[#F4F7FB] border border-slate-200 rounded-lg p-4 text-xs space-y-1">
                  <p className="font-semibold text-[#09172D]">Customer Response</p>
                  {preview.respondedByName && (
                    <p className="text-slate-700">Name: <strong>{preview.respondedByName}</strong></p>
                  )}
                  {(preview.approvedAtIso || preview.rejectedAtIso) && (
                    <p className="text-slate-500">
                      Recorded: {(preview.approvedAtIso || preview.rejectedAtIso || '').slice(0, 16).replace('T', ' ')} UTC
                    </p>
                  )}
                  {preview.customerComment && (
                    <p className="text-slate-700 pt-1 italic">&ldquo;{preview.customerComment}&rdquo;</p>
                  )}
                </div>
              )}
              {preview.notes && (
                <div className="text-xs text-slate-600">
                  <p className="font-semibold text-[#09172D] mb-0.5">Notes</p>
                  <p className="whitespace-pre-line">{preview.notes}</p>
                </div>
              )}
            </div>

            <div className="w-full sm:max-w-xs space-y-2 text-sm border-t border-slate-200 pt-4">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatCurrency(previewTotals.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Discounts</span>
                <span className="tabular-nums">
                  {previewTotals.discountTotal > 0 ? `-${formatCurrency(previewTotals.discountTotal, currency)}` : formatCurrency(0, currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Taxable Amount</span>
                <span className="tabular-nums">{formatCurrency(previewTotals.taxableAmount, currency)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>
                  {preview.taxLabel || org.taxLabel || 'Tax'} ({previewTotals.taxRate}%)
                </span>
                <span className="tabular-nums">{formatCurrency(previewTotals.taxAmount, currency)}</span>
              </div>
              <div className="flex justify-between font-bold text-[#09172D] text-base pt-2 border-t border-slate-200">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatCurrency(previewTotals.total, currency)}</span>
              </div>
            </div>
          </div>

          {(preview.terms || preview.approvalInstructions) && (
            <div className="mt-8 pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs text-slate-600 leading-relaxed">
              {preview.terms && (
                <div>
                  <p className="font-semibold text-[#09172D] mb-1">Terms & Conditions</p>
                  <p className="whitespace-pre-line">{preview.terms}</p>
                </div>
              )}
              {preview.approvalInstructions && (
                <div>
                  <p className="font-semibold text-[#09172D] mb-1">Approval Instructions</p>
                  <p className="whitespace-pre-line">{preview.approvalInstructions}</p>
                </div>
              )}
            </div>
          )}

          <p className="mt-6 text-[11px] text-slate-400">
            Tax rates are configured by the business and should be reviewed for the applicable jurisdiction.
          </p>
        </div>

        {/* Shared modals when inside preview */}
        {renderModals()}
      </div>
    );
  }

  function renderModals() {
    return (
      <>
        <Modal
          open={modalOpen}
          title={editing ? `Edit Draft ${editing.estimateNumber}` : 'Create Estimate'}
          subtitle="All totals are calculated with decimal-safe integer cents and recalculated on the server."
          maxWidth="max-w-4xl"
          onClose={() => setModalOpen(false)}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {formError}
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Service Address</label>
                <input
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-end">
              <div className="flex-1 w-full">
                <label className="block text-xs font-medium text-slate-700 mb-1">Service Title *</label>
                <input
                  value={serviceTitle}
                  onChange={(e) => setServiceTitle(e.target.value)}
                  placeholder="e.g., 4-Ton Dual-Stage Heat Pump Replacement"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>
              <button
                type="button"
                onClick={handleAiDraft}
                disabled={aiLoading}
                className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-[#F4F7FB] border border-slate-300 hover:border-[#087FE8] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#087FE8]" />
                {aiLoading ? 'Drafting...' : 'Draft with AI'}
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Service Description</label>
              <textarea
                rows={2}
                value={serviceDescription}
                onChange={(e) => setServiceDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {/* Line Items */}
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#09172D]">
                  Itemized Line Items (Labour, Material, Equipment, Service)
                </label>
                <button
                  type="button"
                  onClick={() => setLineItems((prev) => [...prev, createBlankLineItem('Material')])}
                  className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
                >
                  + Add Line Item
                </button>
              </div>
              <div className="hidden md:grid grid-cols-12 gap-2 text-[11px] font-medium text-slate-500 px-1">
                <span className="col-span-2">Type</span>
                <span className="col-span-3">Description</span>
                <span className="col-span-1 text-right">Qty</span>
                <span className="col-span-2 text-right">Unit Price</span>
                <span className="col-span-2">Discount</span>
                <span className="col-span-1 text-center">Tax</span>
                <span className="col-span-1 text-right">Total</span>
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
                      placeholder="Qty"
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
                      placeholder="Unit $"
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
                        placeholder="Disc"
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
                        aria-label="Discount type"
                      >
                        <option value="amount">$</option>
                        <option value="percent">%</option>
                      </select>
                    </div>
                    <div className="col-span-3 md:col-span-1 flex items-center justify-center gap-1">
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
                        className="rounded border-slate-300 text-[#087FE8]"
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
                        aria-label="Remove line item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-3 border-t border-slate-200">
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
                <label className="block text-xs font-medium text-slate-700 mb-1">Valid Until</label>
                <input
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as EstimateStatus)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {(['Draft', 'Sent', 'Expired'] as EstimateStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="bg-[#F4F7FB] rounded-lg p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Subtotal</p>
                <p className="font-semibold text-[#09172D] tabular-nums mt-0.5">
                  {formatCurrency(liveTotals.subtotal, org.currency)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Discounts</p>
                <p className="font-semibold text-[#09172D] tabular-nums mt-0.5">
                  {liveTotals.discountTotal > 0 ? `-${formatCurrency(liveTotals.discountTotal, org.currency)}` : formatCurrency(0, org.currency)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Taxable Amount</p>
                <p className="font-semibold text-[#09172D] tabular-nums mt-0.5">
                  {formatCurrency(liveTotals.taxableAmount, org.currency)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">
                  {taxLabel || 'Tax'} ({liveTotals.taxRate}%)
                </p>
                <p className="font-semibold text-[#09172D] tabular-nums mt-0.5">
                  {formatCurrency(liveTotals.taxAmount, org.currency)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Grand Total</p>
                <p className="font-bold text-sm text-[#09172D] tabular-nums mt-0.5">
                  {formatCurrency(liveTotals.total, org.currency)}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Tax configuration notice: rates are not hardcoded to any state or region. Review configured tax rate and taxable line items for the applicable jurisdiction before issuing.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Terms & Conditions</label>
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
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Approval Instructions</label>
                <textarea
                  rows={2}
                  value={approvalInstructions}
                  onChange={(e) => setApprovalInstructions(e.target.value)}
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
                {saving ? 'Saving...' : editing ? 'Save Draft Changes' : 'Create Estimate'}
              </button>
            </div>
          </form>
        </Modal>

        {/* Customer Approval Link Modal */}
        <Modal
          open={Boolean(approvalModalEst)}
          title={`Customer Approval Link — ${approvalModalEst?.estimateNumber || ''}`}
          subtitle="Secure, expiring single-response link. Only a sanitized snapshot is exposed — customers never get Firestore access."
          maxWidth="max-w-lg"
          onClose={() => setApprovalModalEst(null)}
        >
          <div className="space-y-4">
            {approvalError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {approvalError}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Link Expiration Window
              </label>
              <select
                value={approvalDays}
                onChange={(e) => setApprovalDays(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value={7}>7 days</option>
                <option value={14}>14 days</option>
                <option value={30}>30 days</option>
                <option value={60}>60 days</option>
              </select>
            </div>
            {approvalUrl ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-emerald-700">
                  Link generated and saved. Expires {approvalExpires?.slice(0, 10)}.
                </p>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={approvalUrl}
                    className="flex-1 px-3 py-2 text-xs font-mono bg-[#F4F7FB] border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(approvalUrl);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className="px-3 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedLink ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Generating a new link will automatically revoke any previously issued link for this estimate and mark Draft estimates as Sent.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                Share this link with <strong>{approvalModalEst?.customerName}</strong> so they can review the estimate and approve or reject it once. The raw token is never stored in the database (only its SHA-256 hash is kept).
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setApprovalModalEst(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleGenerateLink()}
                disabled={approvalLoading}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#09172D] hover:bg-[#102746] rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {approvalLoading ? 'Generating...' : approvalUrl ? 'Regenerate Link' : 'Generate Secure Link'}
              </button>
            </div>
          </div>
        </Modal>

        {/* Send Email Modal */}
        <Modal
          open={Boolean(emailModalEst)}
          title={`Send ${emailModalEst?.estimateNumber || ''} via Email`}
          subtitle="Uses configured server-side email integration (Resend). No delivery is fabricated if unconfigured."
          maxWidth="max-w-lg"
          onClose={() => setEmailModalEst(null)}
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
                      {emailModalEst && (
                        <button
                          type="button"
                          onClick={() => downloadEstimatePdf(org, emailModalEst)}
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
                onClick={() => setEmailModalEst(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={emailSending}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {emailSending ? 'Sending...' : 'Send Estimate'}
              </button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          open={Boolean(pendingDelete)}
          title="Delete estimate?"
          message={`Permanently delete "${pendingDelete?.estimateNumber || ''}"? This cannot be undone.`}
          confirmLabel="Delete Estimate"
          destructive
          loading={deleting}
          onCancel={() => setPendingDelete(null)}
          onConfirm={async () => {
            if (!pendingDelete) return;
            setDeleting(true);
            try {
              await onDelete(pendingDelete);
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">Estimates</h1>
          <p className="text-sm text-slate-600">
            Sequential estimates, decimal-safe line items, PDF generation, and secure customer approvals
          </p>
        </div>
        {canEdit && (
          <button
            onClick={openCreate}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-1.5 self-start whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Estimate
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
            placeholder="Search by estimate number, customer, email, or service title..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#087FE8]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'All' | EstimateStatus)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="All">All statuses</option>
          {ESTIMATE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={estimates.length === 0 ? 'No estimates yet' : 'No matching estimates'}
          description={
            estimates.length === 0
              ? 'Create itemized estimates with decimal-safe calculations, downloadable PDFs, and secure expiring approval links.'
              : 'Try adjusting your search query or status filter.'
          }
          actionLabel={canEdit && estimates.length === 0 ? 'Create First Estimate' : undefined}
          onAction={canEdit && estimates.length === 0 ? openCreate : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F4F7FB] text-xs font-semibold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Estimate</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3 hidden sm:table-cell">Valid Until</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((est) => {
                const linkedJob = jobs.find(
                  (j) => j.id === est.linkedJobId || j.estimateId === est.id
                );
                return (
                  <tr key={est.id} className="hover:bg-[#F4F7FB]/60">
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setPreviewId(est.id)}
                        className="text-left cursor-pointer group"
                      >
                        <p className="font-mono text-xs font-semibold text-[#087FE8] group-hover:underline">
                          {est.estimateNumber}
                        </p>
                        <p className="text-xs text-[#09172D] font-medium truncate max-w-[230px]">
                          {est.serviceTitle}
                          {est.isDemo && (
                            <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                              Demo
                            </span>
                          )}
                        </p>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{est.customerName}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 tabular-nums hidden sm:table-cell">
                      {formatDateString(est.validUntil, org.dateFormat)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs font-semibold text-[#09172D] tabular-nums">
                      {formatCurrency(est.total, est.currency || org.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={est.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {linkedJob ? (
                        <button
                          onClick={() => onOpenJob(linkedJob.id)}
                          className="text-xs font-semibold text-emerald-700 hover:underline mr-2 cursor-pointer"
                          title={`Linked to ${linkedJob.jobNumber}`}
                        >
                          {linkedJob.jobNumber}
                        </button>
                      ) : (
                        canEdit &&
                        est.status === 'Approved' && (
                          <button
                            onClick={() => void onCreateJobFromEstimate(est)}
                            className="text-xs font-semibold text-[#087FE8] hover:underline mr-2 cursor-pointer"
                          >
                            Create Job
                          </button>
                        )
                      )}
                      <button
                        onClick={() => downloadEstimatePdf(org, est)}
                        className="p-1.5 text-slate-500 hover:text-[#087FE8] cursor-pointer"
                        title="Download PDF"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      {canEdit && (
                        <button
                          onClick={() => void onDuplicate(est)}
                          className="p-1.5 text-slate-500 hover:text-[#087FE8] ml-0.5 cursor-pointer"
                          title="Duplicate estimate"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      )}
                      {canEdit && est.status === 'Draft' && (
                        <button
                          onClick={() => openEdit(est)}
                          className="p-1.5 text-slate-500 hover:text-[#087FE8] ml-0.5 cursor-pointer"
                          title="Edit draft estimate"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                      {canDeleteEstimate(est) && (
                        <button
                          onClick={() => setPendingDelete(est)}
                          className="p-1.5 text-slate-500 hover:text-red-600 ml-0.5 cursor-pointer"
                          title="Delete estimate"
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
