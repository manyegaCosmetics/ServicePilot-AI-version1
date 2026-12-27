import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Lock, ShieldCheck, XCircle } from 'lucide-react';
import { ServicePilotMark } from './BrandUI';

interface SignOffPublicData {
  jobNumber: string;
  orgName: string;
  customerName: string;
  serviceSummary: string;
  status: 'Pending' | 'Acknowledged' | 'Declined';
  expired: boolean;
  expiresAtIso: string;
  requiresVerificationPin: boolean;
  verifiedName: string | null;
  customerComment: string | null;
  acknowledgedAtIso: string | null;
  notPaymentDisclaimer: string;
}

const DEFAULT_DISCLAIMER =
  'This acknowledgement confirms work completion only. It is not proof of payment and does not authorize additional charges.';

export function JobSignOffPortal({
  token,
  onReturnHome,
}: {
  token: string;
  onReturnHome: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SignOffPublicData | null>(null);
  const [signerName, setSignerName] = useState('');
  const [verificationPin, setVerificationPin] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] = useState<{
    status: 'Acknowledged' | 'Declined';
    verifiedName: string;
    acknowledgedAtIso: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const resp = await fetch(`/api/public/job-signoff/${encodeURIComponent(token)}`);
        const json = (await resp.json().catch(() => ({}))) as Partial<SignOffPublicData> & { error?: string };
        if (!resp.ok) {
          if (!cancelled) {
            setError(json.error || 'This completion acknowledgement link is unavailable or has expired.');
          }
          return;
        }
        if (!cancelled) {
          setData({
            jobNumber: String(json.jobNumber || ''),
            orgName: String(json.orgName || 'Service Provider'),
            customerName: String(json.customerName || 'Customer'),
            serviceSummary: String(json.serviceSummary || ''),
            status: (json.status as SignOffPublicData['status']) || 'Pending',
            expired: Boolean(json.expired),
            expiresAtIso: String(json.expiresAtIso || ''),
            requiresVerificationPin: Boolean(json.requiresVerificationPin),
            verifiedName: json.verifiedName ?? null,
            customerComment: json.customerComment ?? null,
            acknowledgedAtIso: json.acknowledgedAtIso ?? null,
            notPaymentDisclaimer: json.notPaymentDisclaimer || DEFAULT_DISCLAIMER,
          });
          setSignerName(String(json.customerName || ''));
        }
      } catch {
        if (!cancelled) setError('Unable to reach the server. Please check your connection and try again.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleRespond(decision: 'Acknowledged' | 'Declined') {
    setSubmitError(null);
    const cleanedName = signerName.trim();
    if (cleanedName.length < 2) {
      setSubmitError('Please enter your full name to verify your acknowledgement.');
      return;
    }
    if (data?.requiresVerificationPin && verificationPin.trim().length < 4) {
      setSubmitError('Please enter the verification PIN provided by your technician.');
      return;
    }
    setSubmitting(true);
    try {
      const resp = await fetch(`/api/public/job-signoff/${encodeURIComponent(token)}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          signerName: cleanedName,
          comment: comment.trim(),
          verificationPin: verificationPin.trim(),
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: 'Acknowledged' | 'Declined';
        verifiedName?: string;
        acknowledgedAtIso?: string;
        error?: string;
      };
      if (!resp.ok) {
        setSubmitError(
          json.error ||
            'Unable to record your response right now. Please confirm in person with your technician.'
        );
        return;
      }
      setSubmittedResult({
        status: json.status || decision,
        verifiedName: json.verifiedName || cleanedName,
        acknowledgedAtIso: json.acknowledgedAtIso || new Date().toISOString(),
      });
    } catch {
      setSubmitError('Network error while recording your response. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-[#09172D] text-white px-6 py-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ServicePilotMark className="w-7 h-7 shrink-0" light />
            <div>
              <p className="text-sm font-bold leading-tight">Service Completion Acknowledgement</p>
              <p className="text-[11px] text-slate-300 leading-tight">
                {data?.orgName || 'ServicePilot AI'}
              </p>
            </div>
          </div>
          <Lock className="w-4 h-4 text-[#63B3FF] shrink-0" />
        </div>

        <div className="p-6 space-y-5">
          {loading && (
            <div className="py-10 text-center space-y-2">
              <div className="w-7 h-7 border-2 border-[#087FE8] border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-sm text-slate-600">Loading completion record...</p>
            </div>
          )}

          {!loading && error && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-amber-900">Link Unavailable</p>
                  <p className="text-xs text-amber-800 mt-1">{error}</p>
                </div>
              </div>
            </div>
          )}

          {!loading && data && (
            <>
              <div className="bg-[#F4F7FB] rounded-xl p-4 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500">Job Reference</span>
                  <span className="text-xs font-bold text-[#09172D]">{data.jobNumber || 'Service Job'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500">Customer</span>
                  <span className="text-xs font-semibold text-[#09172D]">{data.customerName}</span>
                </div>
                {data.serviceSummary && (
                  <div className="pt-2 border-t border-slate-200">
                    <p className="text-[11px] font-medium text-slate-500 mb-1">Summary of Work</p>
                    <p className="text-sm text-slate-700 whitespace-pre-wrap">{data.serviceSummary}</p>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#087FE8] shrink-0 mt-0.5" />
                <p className="text-xs text-[#09172D] leading-relaxed">
                  <strong>Important:</strong> {data.notPaymentDisclaimer}
                </p>
              </div>

              {submittedResult ? (
                <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                  {submittedResult.status === 'Acknowledged' ? (
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                  ) : (
                    <XCircle className="w-8 h-8 text-amber-600 mx-auto" />
                  )}
                  <p className="text-sm font-bold text-[#09172D]">
                    {submittedResult.status === 'Acknowledged'
                      ? 'Completion Acknowledged'
                      : 'Completion Declined'}
                  </p>
                  <p className="text-xs text-slate-600">
                    Recorded for {submittedResult.verifiedName} on{' '}
                    {new Date(submittedResult.acknowledgedAtIso).toLocaleString()}.
                  </p>
                </div>
              ) : data.status !== 'Pending' ? (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#09172D]">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Already recorded as {data.status}
                  </div>
                  {data.verifiedName && (
                    <p className="text-xs text-slate-600">By: {data.verifiedName}</p>
                  )}
                  {data.acknowledgedAtIso && (
                    <p className="text-xs text-slate-500">
                      On: {new Date(data.acknowledgedAtIso).toLocaleString()}
                    </p>
                  )}
                  {data.customerComment && (
                    <p className="text-xs text-slate-700 pt-1">Comment: {data.customerComment}</p>
                  )}
                </div>
              ) : data.expired ? (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2.5 text-xs text-amber-900">
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                  This acknowledgement link expired on {new Date(data.expiresAtIso).toLocaleDateString()}.
                </div>
              ) : (
                <div className="space-y-4">
                  {submitError && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      {submitError}
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Full Name (for identity verification) *
                    </label>
                    <input
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full min-h-[44px] px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#087FE8]/30"
                      maxLength={140}
                    />
                  </div>
                  {data.requiresVerificationPin && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Verification PIN (provided by technician) *
                      </label>
                      <input
                        value={verificationPin}
                        onChange={(e) => setVerificationPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                        inputMode="numeric"
                        placeholder="Enter 4–8 digit PIN"
                        className="w-full min-h-[44px] px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#087FE8]/30"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Comments (optional)
                    </label>
                    <textarea
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      rows={3}
                      maxLength={1000}
                      placeholder="Add any feedback, questions, or follow-up notes..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#087FE8]/30"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleRespond('Declined')}
                      className="min-h-[44px] px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl disabled:opacity-50 cursor-pointer"
                    >
                      Needs Follow-Up
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleRespond('Acknowledged')}
                      className="min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-xl disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? 'Submitting...' : 'Confirm Completion'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="pt-2 border-t border-slate-100 text-center">
            <button
              type="button"
              onClick={onReturnHome}
              className="text-xs font-medium text-[#087FE8] hover:underline cursor-pointer"
            >
              Return to ServicePilot AI
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
