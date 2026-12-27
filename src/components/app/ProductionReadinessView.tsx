import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  HardDrive,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Webhook,
} from 'lucide-react';
import { extractFriendlyError } from '../../lib/firebase';
import { fetchProductionReadiness } from '../../services/firestoreService';
import type { Organization, OrgRole, ProductionReadinessOverview } from '../../types/domain';
import type { ToastItem } from '../BrandUI';

const INTEGRATION_BADGE: Record<
  ProductionReadinessOverview['integrations'][number]['status'],
  { label: string; className: string }
> = {
  live_verified: { label: 'Live & Verified', className: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  configured_unverified: {
    label: 'Configured (Unverified)',
    className: 'bg-blue-50 text-[#087FE8] border border-blue-200',
  },
  sandbox: { label: 'Sandbox Mode', className: 'bg-amber-50 text-amber-800 border border-amber-200' },
  not_configured: { label: 'Not Configured', className: 'bg-slate-100 text-slate-600 border border-slate-200' },
};

export function ProductionReadinessView({
  org,
  role,
  getIdToken,
  onToast,
}: {
  org: Organization;
  role: OrgRole;
  getIdToken: () => Promise<string | null>;
  onToast: (tone: ToastItem['tone'], message: string) => void;
}) {
  const isAllowed = role === 'Owner' || role === 'Administrator';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ProductionReadinessOverview | null>(null);

  const load = useCallback(async () => {
    if (!isAllowed) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await fetchProductionReadiness(token, org.id);
      setData(res);
    } catch (err) {
      const msg = extractFriendlyError(err);
      setError(msg);
      onToast('error', msg);
    } finally {
      setLoading(false);
    }
  }, [getIdToken, isAllowed, onToast, org.id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isAllowed) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-amber-600 mx-auto" />
        <h2 className="text-base font-bold text-[#09172D]">Owner / Administrator Access Only</h2>
        <p className="text-sm text-slate-600">
          Production readiness, integration status, and deployment checks are restricted to organization Owners and Administrators.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D]">Production Readiness</h1>
          <p className="text-sm text-slate-600">
            Database security status, integration configuration, storage migration readiness, and pending launch tasks for {org.name}.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void load()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#09172D] text-white text-sm font-semibold hover:bg-[#102746] disabled:opacity-60 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white rounded-xl border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : data ? (
        <>
          {/* Honest Pilot Status Banner */}
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-amber-950">
                Controlled Pilot Status: Action Required Before Live Traffic
              </p>
              <p className="text-xs text-amber-900">
                Updated rules ({data.firebase.localRuleCollections} collections) must be verified and deployed to Firebase project{' '}
                <span className="font-semibold">{data.firebase.projectId}</span> before broad pilot use. External integrations remain unverified until tested with live provider credentials.
              </p>
            </div>
          </div>

          {/* Summary KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Firestore Rules (Local)</span>
                <Database className="w-4 h-4 text-[#087FE8]" />
              </div>
              <p className="text-2xl font-bold text-[#09172D]">{data.firebase.localRuleCollections}</p>
              <p className="text-[11px] text-slate-500">
                {data.firebase.openRuleDetected ? 'Open rule detected!' : 'No open allow rules found'}
              </p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Attachment Storage</span>
                <HardDrive className="w-4 h-4 text-[#087FE8]" />
              </div>
              <p className="text-lg font-bold text-[#09172D]">
                {data.attachmentStorage.activeBackend === 'gcs_private' ? 'Cloud Storage' : 'Firestore (600 KB)'}
              </p>
              <p className="text-[11px] text-slate-500">
                {data.attachmentStorage.firestoreAttachmentCount} files •{' '}
                {(data.attachmentStorage.firestoreAttachmentTotalBytes / 1024).toFixed(1)} KB stored
              </p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>API Latency (p95)</span>
                <Activity className="w-4 h-4 text-[#087FE8]" />
              </div>
              <p className="text-2xl font-bold text-[#09172D]">{data.telemetry.latencyP95Ms} ms</p>
              <p className="text-[11px] text-slate-500">
                {data.telemetry.totalRequests} requests • {data.telemetry.total5xx} server errors
              </p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>Auth & Webhooks</span>
                <Webhook className="w-4 h-4 text-[#087FE8]" />
              </div>
              <p className="text-2xl font-bold text-[#09172D]">{data.telemetry.authFailures}</p>
              <p className="text-[11px] text-slate-500">
                Auth rejections • {data.webhookSummary.failuresThisSession} webhook failures
              </p>
            </div>
          </div>

          {/* Firebase Project & Security Posture */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-base font-bold text-[#09172D] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#087FE8]" />
              Database & Security Posture
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F4F7FB] border border-slate-200">
                <p className="text-slate-500">Active Firebase Project</p>
                <p className="font-bold text-[#09172D] mt-0.5">{data.firebase.projectId}</p>
              </div>
              <div className="p-3 rounded-xl bg-[#F4F7FB] border border-slate-200">
                <p className="text-slate-500">Firestore Database ID</p>
                <p className="font-bold text-[#09172D] mt-0.5 break-all">{data.firebase.firestoreDatabaseId}</p>
              </div>
              <div className="p-3 rounded-xl bg-[#F4F7FB] border border-slate-200">
                <p className="text-slate-500">Remote Rules Deployment</p>
                <p className="font-semibold text-amber-800 mt-0.5">Pending Manual Verification</p>
              </div>
              <div className="p-3 rounded-xl bg-[#F4F7FB] border border-slate-200">
                <p className="text-slate-500">Local Firestore Emulator</p>
                <p className="font-semibold text-slate-700 mt-0.5">Unavailable (Java runtime not installed in container)</p>
              </div>
            </div>
          </section>

          {/* Integrations Table */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-base font-bold text-[#09172D] flex items-center gap-2">
              <Server className="w-4 h-4 text-[#087FE8]" />
              External Integrations (Zero Secrets Exposed)
            </h2>
            <div className="divide-y divide-slate-100">
              {data.integrations.map((intg) => {
                const badge = INTEGRATION_BADGE[intg.status];
                return (
                  <div key={intg.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-[#09172D]">{intg.name}</p>
                      <p className="text-xs text-slate-600">{intg.notes}</p>
                      {intg.envVarsMissing.length > 0 && (
                        <p className="text-[11px] text-slate-500">
                          Missing env vars: {intg.envVarsMissing.join(', ')}
                        </p>
                      )}
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 w-fit ${badge.className}`}>
                      {badge.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Pending Deployment Tasks */}
          <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-base font-bold text-[#09172D]">Pending Deployment Tasks</h2>
            <div className="space-y-2.5">
              {data.pendingDeploymentTasks.map((task) => (
                <div
                  key={task.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-[#F4F7FB] flex items-start justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[#09172D]">{task.title}</p>
                    <p className="text-xs text-slate-600">{task.detail}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase shrink-0 ${
                      task.severity === 'blocker'
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-blue-50 text-[#087FE8] border border-blue-200'
                    }`}
                  >
                    {task.severity}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Outstanding Security Items & Recent Redacted Events */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="text-base font-bold text-[#09172D]">Outstanding Security Items</h2>
              {data.outstandingSecurityItems.length === 0 ? (
                <div className="flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 p-3.5 rounded-xl">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>No open rule or high-severity static issues detected locally.</span>
                </div>
              ) : (
                data.outstandingSecurityItems.map((item, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                    <p className="font-bold">{item.title}</p>
                    <p>{item.detail}</p>
                  </div>
                ))
              )}
              <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Failed Background Tasks</p>
                  <p className="font-bold text-[#09172D]">{data.telemetry.backgroundTaskFailures}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Usage Limit Alerts</p>
                  <p className="font-bold text-[#09172D]">{data.telemetry.usageLimitAlerts}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Database Errors</p>
                  <p className="font-bold text-[#09172D]">{data.telemetry.databaseErrors}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Webhook Duplicates</p>
                  <p className="font-bold text-[#09172D]">{data.telemetry.webhookDuplicates}</p>
                </div>
              </div>
            </section>

            <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h2 className="text-base font-bold text-[#09172D]">Recent Monitoring Events (Redacted)</h2>
              {data.telemetry.recentEvents.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  No errors, auth rejections, or webhook failures recorded since server startup.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {data.telemetry.recentEvents.map((ev, idx) => (
                    <div key={idx} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#09172D]">{ev.category.replace('_', ' ')}</span>
                        <span className="text-[10px] text-slate-500">
                          {new Date(ev.timestampIso).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 truncate">
                        {ev.route} {ev.statusCode ? `(${ev.statusCode})` : ''}
                      </p>
                      <p className="text-[11px] text-slate-700">{ev.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
