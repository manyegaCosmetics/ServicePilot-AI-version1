import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { calculateDocumentTotals } from '../lib/finance';
import type { LineItem } from '../types/domain';

interface ApprovalSnapshot {
  estimateNumber: string;
  orgName: string;
  orgPhone?: string;
  orgEmail?: string;
  orgAddress?: string;
  customerName: string;
  customerAddress?: string;
  serviceTitle: string;
  serviceDescription?: string;
  lineItems: LineItem[];
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  taxRate: number;
  taxLabel?: string;
  taxAmount: number;
  total: number;
  currency: string;
  issueDate?: string;
  validUntil?: string;
  terms?: string;
  notes?: string;
  approvalInstructions?: string;
}

interface PortalResponse {
  status: string;
  expired: boolean;
  expiresAtIso: string;
  viewedAtIso: string | null;
  respondedAtIso: string | null;
  respondedByName: string | null;
  customerComment: string | null;
  snapshot: ApprovalSnapshot;
}

function fmtCurrency(amount: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function EstimateApprovalPortal({
  token,
  onReturnHome,
}: {
  token: string;
  onReturnHome: () => void;
}) {
  const [data, setData] = useState<PortalResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signerName, setSignerName] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [resultStatus, setResultStatus] = useState<'Approved' | 'Rejected' | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetch(`/api/public/estimates/${encodeURIComponent(token)}`)
      .then(async (resp) => {
        const body = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(body.error || 'Unable to load estimate approval link.');
        }
        return body as PortalResponse;
      })
      .then((json) => {
        if (!active) return;
        setData(json);
        if (json.status === 'Approved' || json.status === 'Rejected') {
          setResultStatus(json.status);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load estimate.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function submitDecision(decision: 'Approved' | 'Rejected') {
    setSubmitError('');
    if (signerName.trim().length < 2) {
      setSubmitError('Please enter your full name before recording your decision.');
      return;
    }
    setSubmitting(true);
    try {
      const resp = await fetch(`/api/public/estimates/${encodeURIComponent(token)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          name: signerName.trim(),
          comment: comment.trim(),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json.error || 'Could not record your response.');
      }
      setResultStatus(decision);
      setData((prev) =>
        prev
          ? {
              ...prev,
              status: decision,
              respondedAtIso: json.respondedAtIso,
              respondedByName: json.respondedByName,
              customerComment: comment.trim() || null,
            }
          : prev
      );
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-9 h-9 border-2 border-[#087FE8] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600">Loading estimate securely...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-[#09172D]">Link Unavailable</h1>
          <p className="text-sm text-slate-600">{error || 'This estimate link cannot be accessed.'}</p>
          <button
            type="button"
            onClick={onReturnHome}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#09172D] text-white hover:bg-[#102746]"
          >
            Return to Homepage
          </button>
        </div>
      </div>
    );
  }

  const snap = data.snapshot;
  const currency = snap.currency || 'USD';
  const totals = calculateDocumentTotals(snap.lineItems || [], snap.taxRate ?? 0);
  const canRespond = !data.expired && !resultStatus;

  return (
    <div className="min-h-screen bg-[#F4F7FB] py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Brand Header */}
        <div className="bg-[#09172D] text-white rounded-2xl overflow-hidden shadow-lg">
          <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-[#35B6FF]">
                <ShieldCheck className="w-4 h-4" /> Secure Estimate Review
              </div>
              <h1 className="text-2xl font-bold tracking-tight">{snap.orgName}</h1>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
                {snap.orgPhone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" /> {snap.orgPhone}
                  </span>
                )}
                {snap.orgEmail && (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5" /> {snap.orgEmail}
                  </span>
                )}
                {snap.orgAddress && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" /> {snap.orgAddress}
                  </span>
                )}
              </div>
            </div>
            <div className="text-left sm:text-right shrink-0">
              <div className="text-xs uppercase tracking-wider text-slate-400">Estimate</div>
              <div className="text-xl font-bold tabular-nums">{snap.estimateNumber}</div>
              <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-white/10 text-xs font-medium text-[#35B6FF]">
                <FileText className="w-3 h-3" /> {data.expired && !resultStatus ? 'Expired' : data.status}
              </div>
            </div>
          </div>
          <div className="h-1 bg-gradient-to-r from-[#087FE8] to-[#35B6FF]" />
        </div>

        {/* Expiration or Decision Banner */}
        {data.expired && !resultStatus && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-sm text-amber-900">
            <Clock className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
            <div>
              <p className="font-semibold">This approval link has expired.</p>
              <p className="text-amber-800">
                Link expired on {data.expiresAtIso.slice(0, 10)}. Please contact {snap.orgName} to request an updated quote.
              </p>
            </div>
          </div>
        )}

        {resultStatus && (
          <div
            className={`rounded-xl p-5 border flex items-start gap-3 text-sm ${
              resultStatus === 'Approved'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {resultStatus === 'Approved' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <p className="font-semibold">Estimate {resultStatus}</p>
              <p>
                Recorded for <strong>{data.respondedByName || 'Customer'}</strong>
                {data.respondedAtIso ? ` on ${data.respondedAtIso.slice(0, 16).replace('T', ' ')} UTC` : ''}.
              </p>
              {data.customerComment && <p className="italic opacity-90">“{data.customerComment}”</p>}
            </div>
          </div>
        )}

        {/* Document Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 sm:p-8 space-y-6">
            <div className="grid sm:grid-cols-2 gap-6 border-b border-slate-100 pb-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Prepared For</p>
                <p className="font-semibold text-[#09172D] mt-1">{snap.customerName}</p>
                {snap.customerAddress && <p className="text-sm text-slate-600 mt-0.5">{snap.customerAddress}</p>}
              </div>
              <div className="sm:text-right text-sm space-y-1 text-slate-600">
                <p>
                  <span className="text-slate-400">Issue Date:</span>{' '}
                  <span className="font-medium text-slate-800">{snap.issueDate || '—'}</span>
                </p>
                <p>
                  <span className="text-slate-400">Valid Until:</span>{' '}
                  <span className="font-medium text-slate-800">{snap.validUntil || '—'}</span>
                </p>
                <p>
                  <span className="text-slate-400">Link Expires:</span>{' '}
                  <span className="font-medium text-slate-800">{data.expiresAtIso.slice(0, 10)}</span>
                </p>
              </div>
            </div>

            <div>
              <h2 className="text-lg font-bold text-[#09172D]">{snap.serviceTitle}</h2>
              {snap.serviceDescription && (
                <p className="text-sm text-slate-600 mt-1.5 whitespace-pre-line">{snap.serviceDescription}</p>
              )}
            </div>

            {/* Line Items Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-sm">
                <thead className="bg-[#102746] text-white text-xs uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium">Description</th>
                    <th className="text-left px-3 py-3 font-medium">Type</th>
                    <th className="text-right px-3 py-3 font-medium">Qty</th>
                    <th className="text-right px-3 py-3 font-medium">Unit</th>
                    <th className="text-right px-3 py-3 font-medium">Discount</th>
                    <th className="text-right px-4 py-3 font-medium">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {totals.lineItems.map((li) => (
                    <tr key={li.id}>
                      <td className="px-4 py-3 text-slate-900">
                        {li.description}
                        {!li.taxable && (
                          <span className="ml-2 text-[10px] uppercase tracking-wider text-slate-400">Non-taxable</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-500">{li.kind}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">{li.quantity}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                        {fmtCurrency(li.unitPrice, currency)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-500">
                        {li.discountCents > 0
                          ? li.discountType === 'percent'
                            ? `${li.discount}%`
                            : `-${fmtCurrency(li.discountCents / 100, currency)}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#09172D]">
                        {fmtCurrency(li.lineTotal, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals Summary */}
            <div className="flex justify-end">
              <div className="w-full sm:w-80 bg-[#F4F7FB] rounded-xl p-4 space-y-2 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{fmtCurrency(totals.subtotal, currency)}</span>
                </div>
                {totals.discountTotal > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Discounts</span>
                    <span className="tabular-nums">-{fmtCurrency(totals.discountTotal, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>Taxable Amount</span>
                  <span className="tabular-nums">{fmtCurrency(totals.taxableAmount, currency)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>
                    {snap.taxLabel || 'Tax'} ({totals.taxRate}%)
                  </span>
                  <span className="tabular-nums">{fmtCurrency(totals.taxAmount, currency)}</span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between text-base font-bold text-[#09172D]">
                  <span>Grand Total</span>
                  <span className="tabular-nums">{fmtCurrency(totals.total, currency)}</span>
                </div>
              </div>
            </div>

            {/* Terms & Notes */}
            {(snap.terms || snap.notes || snap.approvalInstructions) && (
              <div className="space-y-4 border-t border-slate-100 pt-5 text-xs text-slate-600">
                {snap.terms && (
                  <div>
                    <p className="font-semibold uppercase tracking-wider text-slate-400 mb-1">Terms & Conditions</p>
                    <p className="whitespace-pre-line">{snap.terms}</p>
                  </div>
                )}
                {snap.notes && (
                  <div>
                    <p className="font-semibold uppercase tracking-wider text-slate-400 mb-1">Notes</p>
                    <p className="whitespace-pre-line">{snap.notes}</p>
                  </div>
                )}
                {snap.approvalInstructions && (
                  <div>
                    <p className="font-semibold uppercase tracking-wider text-slate-400 mb-1">Approval Instructions</p>
                    <p className="whitespace-pre-line">{snap.approvalInstructions}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Decision Form */}
          {canRespond && (
            <div className="bg-slate-50 border-t border-slate-200 p-6 sm:p-8 space-y-4">
              <h3 className="text-base font-bold text-[#09172D]">Approve or Reject Estimate</h3>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name (required) *
                  </label>
                  <input
                    type="text"
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    placeholder="Enter your full name to confirm"
                    maxLength={140}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-[#087FE8] focus:ring-2 focus:ring-[#087FE8]/20 outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Comments or Questions (optional)
                  </label>
                  <textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    rows={3}
                    maxLength={1500}
                    placeholder="Add scheduling preferences, scope notes, or reason for rejection..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-[#087FE8] focus:ring-2 focus:ring-[#087FE8]/20 outline-none"
                  />
                </div>
              </div>
              {submitError && (
                <p className="text-sm text-red-600 font-medium">{submitError}</p>
              )}
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => submitDecision('Approved')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submitting ? 'Submitting...' : 'Approve Estimate'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => submitDecision('Rejected')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-red-300 bg-white hover:bg-red-50 text-red-700 text-sm font-semibold disabled:opacity-60"
                >
                  <XCircle className="w-4 h-4" />
                  Reject Estimate
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Your response and timestamp are recorded exclusively for this estimate. Tax rates are configured by {snap.orgName}.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
