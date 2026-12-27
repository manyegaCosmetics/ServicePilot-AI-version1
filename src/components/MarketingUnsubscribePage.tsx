import React, { useState } from 'react';
import { CheckCircle2, MailX, AlertTriangle, ArrowLeft } from 'lucide-react';
import { submitMarketingUnsubscribe } from '../services/firestoreService';
import { ServicePilotMark } from './BrandUI';

interface MarketingUnsubscribePageProps {
  token: string;
  onReturnHome: () => void;
}

export function MarketingUnsubscribePage({ token, onReturnHome }: MarketingUnsubscribePageProps) {
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [message, setMessage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const isMalformed = !/^[a-f0-9]{64}$/i.test(token.trim());

  async function handleConfirmUnsubscribe() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await submitMarketingUnsubscribe(token.trim());
      setConfirmed(true);
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process unsubscribe request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm">
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <ServicePilotMark className="w-8 h-8" />
          <span className="text-base font-bold text-[#09172D]">Communication Preferences</span>
        </div>

        {isMalformed ? (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-semibold text-[#09172D]">Invalid unsubscribe link</h1>
            <p className="text-sm text-slate-600">
              This link appears incomplete or malformed. If you received a marketing message by email, please use the full link at the bottom of that message or contact the sender directly.
            </p>
          </div>
        ) : confirmed ? (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-semibold text-[#09172D]">Unsubscribe confirmed</h1>
            <p className="text-sm text-slate-600">
              {message || 'You have been removed from future marketing messages for this sender.'}
            </p>
            <p className="text-xs text-slate-500">
              Note: Transactional service updates related to active jobs, estimates, or invoices may still be sent when requested.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-[#09172D] flex items-center justify-center mx-auto">
              <MailX className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-semibold text-[#09172D]">Unsubscribe from marketing messages</h1>
            <p className="text-sm text-slate-600">
              Confirm below to opt out of future promotional, seasonal, or follow-up marketing emails sent through this link.
            </p>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 text-left">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleConfirmUnsubscribe()}
              className="w-full py-2.5 px-4 rounded-lg bg-[#09172D] text-white text-sm font-semibold hover:bg-[#102746] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? 'Processing request...' : 'Confirm Unsubscribe'}
            </button>
            <p className="text-[11px] text-slate-500">
              Clicking confirm prevents automated email scanners from unsubscribing you accidentally.
            </p>
          </div>
        )}

        <div className="mt-8 pt-5 border-t border-slate-100">
          <button
            type="button"
            onClick={onReturnHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#087FE8] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to ServicePilot AI
          </button>
        </div>
      </div>
    </div>
  );
}
