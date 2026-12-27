import React from 'react';
import { X, AlertCircle, CheckCircle2, Info } from 'lucide-react';

export function ServicePilotMark({ className = 'w-7 h-7', light = false }: { className?: string; light?: boolean }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="8"
        fill={light ? '#087FE8' : '#09172D'}
      />
      <path
        d="M11 22.5L18 9.5L25 22.5H19.8L18 18.6L16.2 22.5H11Z"
        fill="#FFFFFF"
      />
      <path
        d="M13 25.5H23"
        stroke="#35B6FF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] no-print"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const Icon =
          t.tone === 'success' ? CheckCircle2 : t.tone === 'error' ? AlertCircle : Info;
        const style =
          t.tone === 'success'
            ? 'bg-[#09172D] text-white border-[#102746]'
            : t.tone === 'error'
              ? 'bg-red-950 text-red-50 border-red-800'
              : 'bg-white text-[#09172D] border-slate-200';
        return (
          <div
            key={t.id}
            className={`flex items-start gap-2.5 px-4 py-3 rounded-lg border shadow-lg text-sm ${style}`}
          >
            <Icon
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                t.tone === 'success'
                  ? 'text-[#35B6FF]'
                  : t.tone === 'error'
                    ? 'text-red-300'
                    : 'text-[#087FE8]'
              }`}
            />
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              onClick={() => onDismiss(t.id)}
              className="opacity-70 hover:opacity-100 transition-opacity shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#09172D]/60 backdrop-blur-[2px] no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto bg-white rounded-xl border border-slate-200 shadow-2xl`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
          <div>
            <h3 className="text-lg font-semibold text-[#09172D]">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#09172D] transition-colors shrink-0"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl px-6 py-12 text-center">
      <h4 className="text-base font-semibold text-[#09172D]">{title}</h4>
      <p className="text-sm text-slate-600 mt-1.5 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="mt-5 px-4 py-2 text-sm font-medium text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg transition-colors whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function StatusText({ status }: { status: string }) {
  const map: Record<string, string> = {
    Active: 'text-emerald-700',
    Completed: 'text-emerald-700',
    Approved: 'text-emerald-700',
    Paid: 'text-emerald-700',
    Confirmed: 'text-emerald-700',
    Converted: 'text-emerald-700',
    'In Progress': 'text-[#087FE8]',
    'En Route': 'text-[#087FE8]',
    Scheduled: 'text-[#087FE8]',
    Sent: 'text-[#087FE8]',
    Qualified: 'text-[#087FE8]',
    Contacted: 'text-amber-700',
    Pending: 'text-amber-700',
    'Partially Paid': 'text-amber-700',
    'Estimate Sent': 'text-amber-700',
    High: 'text-amber-700',
    Emergency: 'text-red-700',
    Overdue: 'text-red-700',
    Declined: 'text-red-700',
    Rejected: 'text-red-700',
    Void: 'text-red-700 line-through',
    Viewed: 'text-indigo-700',
    Cancelled: 'text-red-700',
    Lost: 'text-red-700',
    Expired: 'text-slate-500',
    Inactive: 'text-slate-500',
    Draft: 'text-slate-600',
    New: 'text-[#09172D]',
    Low: 'text-slate-600',
    Medium: 'text-[#09172D]',
  };
  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${map[status] || 'text-slate-700'}`}>
      {status}
    </span>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} maxWidth="max-w-md">
      <p className="text-sm text-slate-600 leading-relaxed">{message}</p>
      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void onConfirm()}
          disabled={loading}
          className={`px-4 py-2 text-sm font-semibold text-white rounded-lg cursor-pointer disabled:opacity-60 ${
            destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-[#087FE8] hover:bg-[#0669C2]'
          }`}
        >
          {loading ? 'Working...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
