import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  CalendarClock,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  MessageSquare,
  RefreshCw,
  Send,
  Settings,
  ShieldAlert,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatDateString } from '../../lib/format';
import { DEFAULT_PORTAL_CONFIG } from '../../lib/customerPortal';
import {
  createCustomerPortalInviteOnServer,
  fetchPortalAdminOverview,
  postJobCustomerUpdateOnServer,
  replyCustomerPortalMessageOnServer,
  resendCustomerPortalInviteOnServer,
  reviewCustomerRequestOnServer,
  revokeCustomerPortalInviteOnServer,
  updateCustomerPortalAccountStatusOnServer,
  updateCustomerPortalConfigOnServer,
  type PortalAdminOverviewData,
} from '../../services/firestoreService';
import type { Customer, CustomerMessage, CustomerPortalConfig, CustomerServiceRequest, Job } from '../../types/domain';
import { ConfirmDialog, Modal } from '../BrandUI';

type AdminTab = 'access' | 'requests' | 'messages' | 'updates' | 'activity' | 'settings';

export function CustomerPortalAdminView({
  customers,
  jobs,
  onToast,
}: {
  customers: Customer[];
  jobs: Job[];
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const { user, org, membership } = useAuth();
  const role = membership?.role || null;
  const [subTab, setSubTab] = useState<AdminTab>('access');
  const [data, setData] = useState<PortalAdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Invite modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteCustomerId, setInviteCustomerId] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteDays, setInviteDays] = useState(7);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [generatedLink, setGeneratedLink] = useState<{ url: string; email: string; deliveryStatus: string; deliveryNote: string } | null>(null);

  // Confirmations
  const [revokeTarget, setRevokeTarget] = useState<{ tokenHash: string; email: string } | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ userId: string; name: string; next: 'Active' | 'Suspended' } | null>(null);

  // Request review modal
  const [reviewReq, setReviewReq] = useState<{ req: CustomerServiceRequest; decision: 'Approved' | 'Rejected' } | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Message reply state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusy, setReplyBusy] = useState<string>('');

  // Job customer-visible update form
  const [updJobId, setUpdJobId] = useState('');
  const [updMessage, setUpdMessage] = useState('');
  const [updBusy, setUpdBusy] = useState(false);

  // Settings form
  const [cfg, setCfg] = useState<CustomerPortalConfig>(DEFAULT_PORTAL_CONFIG);
  const [cfgBusy, setCfgBusy] = useState(false);

  const canManageAccess = role === 'Owner' || role === 'Administrator';
  const canViewPortalAdmin = role === 'Owner' || role === 'Administrator' || role === 'Manager';

  const loadOverview = useCallback(async () => {
    if (!user || !org || !canViewPortalAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const token = await user.getIdToken();
      const res = await fetchPortalAdminOverview(token, org.id);
      setData(res);
      setCfg(res.portalConfig || DEFAULT_PORTAL_CONFIG);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customer portal management data.');
    } finally {
      setLoading(false);
    }
  }, [user, org, canViewPortalAdmin]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const selected = customers.find((c) => c.id === inviteCustomerId);
    if (selected?.email) setInviteEmail(selected.email);
  }, [inviteCustomerId, customers]);

  const threads = useMemo(() => {
    const map = new Map<string, CustomerMessage[]>();
    for (const m of data?.messages || []) {
      const key = m.threadId || m.id;
      const list = map.get(key) || [];
      list.push(m);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort((a, b) => {
      const aLast = a[1][a[1].length - 1]?.createdAtIso || '';
      const bLast = b[1][b[1].length - 1]?.createdAtIso || '';
      return bLast.localeCompare(aLast);
    });
  }, [data?.messages]);

  if (!canViewPortalAdmin) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-amber-500 mx-auto" />
        <h2 className="text-base font-semibold text-[#09172D]">Restricted Area</h2>
        <p className="text-sm text-slate-600">Only Owners, Administrators, and Managers can access Customer Portal management.</p>
      </div>
    );
  }

  async function handleCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast('success', 'Link copied to clipboard.');
    } catch {
      onToast('error', 'Unable to copy link automatically. Please select and copy it manually.');
    }
  }

  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !org) return;
    setInviteBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await createCustomerPortalInviteOnServer(token, {
        orgId: org.id,
        customerId: inviteCustomerId,
        email: inviteEmail.trim(),
        expiresDays: inviteDays,
      });
      setGeneratedLink({
        url: res.inviteUrl,
        email: res.email,
        deliveryStatus: res.deliveryStatus,
        deliveryNote: res.deliveryNote,
      });
      setInviteOpen(false);
      onToast('success', `Invitation created (${res.deliveryStatus}).`);
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to create invitation.');
    } finally {
      setInviteBusy(false);
    }
  }

  async function handleResendInvite(tokenHash: string) {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const res = await resendCustomerPortalInviteOnServer(token, tokenHash);
      setGeneratedLink({
        url: res.inviteUrl,
        email: '',
        deliveryStatus: res.deliveryStatus,
        deliveryNote: res.deliveryNote,
      });
      onToast('success', `Fresh invitation issued (${res.deliveryStatus}).`);
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to resend invitation.');
    }
  }

  async function handleConfirmRevoke() {
    if (!user || !revokeTarget) return;
    try {
      const token = await user.getIdToken();
      await revokeCustomerPortalInviteOnServer(token, revokeTarget.tokenHash);
      onToast('success', `Revoked invitation for ${revokeTarget.email}.`);
      setRevokeTarget(null);
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to revoke invitation.');
    }
  }

  async function handleConfirmStatus() {
    if (!user || !statusTarget) return;
    try {
      const token = await user.getIdToken();
      await updateCustomerPortalAccountStatusOnServer(token, statusTarget.userId, {
        status: statusTarget.next,
        reason: statusTarget.next === 'Suspended' ? 'Access suspended by organization administrator.' : '',
      });
      onToast('success', `${statusTarget.name} is now ${statusTarget.next}.`);
      setStatusTarget(null);
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update portal access status.');
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !reviewReq) return;
    setReviewBusy(true);
    try {
      const token = await user.getIdToken();
      await reviewCustomerRequestOnServer(token, reviewReq.req.id, {
        decision: reviewReq.decision,
        contractorResponse: reviewNote.trim(),
      });
      onToast('success', `Request marked as ${reviewReq.decision}.`);
      setReviewReq(null);
      setReviewNote('');
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to review request.');
    } finally {
      setReviewBusy(false);
    }
  }

  async function handleReplyThread(threadId: string, customerId: string, subject: string) {
    if (!user || !org) return;
    const text = (replyDrafts[threadId] || '').trim();
    if (!text) return;
    setReplyBusy(threadId);
    try {
      const token = await user.getIdToken();
      const res = await replyCustomerPortalMessageOnServer(token, {
        orgId: org.id,
        customerId,
        threadId,
        subject,
        body: text,
      });
      setReplyDrafts((prev) => ({ ...prev, [threadId]: '' }));
      onToast('success', `Reply sent (${res.deliveryStatus}).`);
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setReplyBusy('');
    }
  }

  async function handlePostJobUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !updJobId || !updMessage.trim()) return;
    setUpdBusy(true);
    try {
      const token = await user.getIdToken();
      await postJobCustomerUpdateOnServer(token, updJobId, updMessage.trim());
      setUpdMessage('');
      onToast('success', 'Customer-visible update posted and customer notified.');
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to post update.');
    } finally {
      setUpdBusy(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !org) return;
    setCfgBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await updateCustomerPortalConfigOnServer(token, { orgId: org.id, portalConfig: cfg });
      setCfg(res.portalConfig);
      onToast('success', 'Portal visibility settings saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save portal settings.');
    } finally {
      setCfgBusy(false);
    }
  }

  const portalLoginUrl = `${window.location.origin}/?portal=1`;
  const pendingRequestsCount = (data?.requests || []).filter((r) => r.status === 'Pending Review').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D]">Customer Self-Service Portal</h1>
          <p className="text-sm text-slate-600 mt-1">
            Invite customers, control access, review appointment requests, reply to messages, and configure portal visibility.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleCopy(portalLoginUrl)}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" /> Copy Portal Sign-In URL
          </button>
          <button
            onClick={loadOverview}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          {canManageAccess && (
            <button
              onClick={() => {
                setInviteCustomerId(customers[0]?.id || '');
                setInviteEmail(customers[0]?.email || '');
                setInviteOpen(true);
              }}
              className="px-4 py-2 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" /> Invite Customer
            </button>
          )}
        </div>
      </div>

      {/* Email provider notice */}
      {data && !data.emailConfigured && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
          <Mail className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <span className="font-semibold">Email Delivery Not Configured:</span> Invitations and portal message replies are saved securely and tracked as <span className="font-medium">Email Pending (No Provider)</span>. Share generated invitation links directly with your customers until an email provider is configured on the server.
          </div>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {([
          { id: 'access', label: 'Accounts & Invites', icon: Users },
          { id: 'requests', label: `Requests${pendingRequestsCount ? ` (${pendingRequestsCount})` : ''}`, icon: CalendarClock },
          { id: 'messages', label: 'Messages & Feedback', icon: MessageSquare },
          { id: 'updates', label: 'Job Updates', icon: Globe },
          { id: 'activity', label: 'Audit Activity', icon: Activity },
          { id: 'settings', label: 'Visibility Settings', icon: Settings },
        ] as const).map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setSubTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                active ? 'bg-[#09172D] text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {item.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
          <Loader2 className="w-6 h-6 text-[#087FE8] animate-spin mx-auto" />
        </div>
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 text-sm text-rose-800">{error}</div>
      ) : (
        <>
          {/* TAB 1: ACCESS & INVITES */}
          {subTab === 'access' && (
            <div className="space-y-6">
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#09172D]">Active & Suspended Customer Accounts</span>
                  <span className="text-xs text-slate-500">{data!.accounts.length} account(s)</span>
                </div>
                {data!.accounts.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No customers have activated portal access yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-600">
                        <tr>
                          <th className="text-left px-5 py-2.5 font-medium">Customer</th>
                          <th className="text-left px-5 py-2.5 font-medium">Email</th>
                          <th className="text-left px-5 py-2.5 font-medium">Status</th>
                          <th className="text-left px-5 py-2.5 font-medium">Activated</th>
                          {canManageAccess && <th className="text-right px-5 py-2.5 font-medium">Actions</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data!.accounts.map((acc) => (
                          <tr key={acc.userId}>
                            <td className="px-5 py-3 font-medium text-[#09172D]">{acc.displayName}</td>
                            <td className="px-5 py-3 text-slate-600 text-xs">{acc.email}</td>
                            <td className="px-5 py-3">
                              <span className={`px-2 py-0.5 text-[11px] font-medium rounded-full border ${
                                acc.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}>
                                {acc.status}
                              </span>
                            </td>
                            <td className="px-5 py-3 text-xs text-slate-500">{acc.createdAtIso ? formatDateString(acc.createdAtIso.slice(0, 10)) : '—'}</td>
                            {canManageAccess && (
                              <td className="px-5 py-3 text-right">
                                {acc.status === 'Active' ? (
                                  <button
                                    onClick={() => setStatusTarget({ userId: acc.userId, name: acc.displayName, next: 'Suspended' })}
                                    className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-medium inline-flex items-center gap-1"
                                  >
                                    <Ban className="w-3 h-3" /> Suspend
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => setStatusTarget({ userId: acc.userId, name: acc.displayName, next: 'Active' })}
                                    className="px-2.5 py-1 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 text-xs font-medium inline-flex items-center gap-1"
                                  >
                                    <UserCheck className="w-3 h-3" /> Reactivate
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#09172D]">Portal Invitations</span>
                  <span className="text-xs text-slate-500">{data!.invitations.length} invitation(s)</span>
                </div>
                {data!.invitations.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No invitations sent yet. Click &ldquo;Invite Customer&rdquo; to generate a secure link.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-600">
                        <tr>
                          <th className="text-left px-5 py-2.5 font-medium">Customer</th>
                          <th className="text-left px-5 py-2.5 font-medium">Email</th>
                          <th className="text-left px-5 py-2.5 font-medium">Status</th>
                          <th className="text-left px-5 py-2.5 font-medium">Delivery</th>
                          <th className="text-left px-5 py-2.5 font-medium">Expires</th>
                          {canManageAccess && <th className="text-right px-5 py-2.5 font-medium">Actions</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data!.invitations.map((inv) => {
                          const effectiveStatus = inv.revoked ? 'Revoked' : inv.status;
                          return (
                            <tr key={inv.tokenHash}>
                              <td className="px-5 py-3 font-medium text-[#09172D]">{inv.customerName}</td>
                              <td className="px-5 py-3 text-xs text-slate-600">{inv.email}</td>
                              <td className="px-5 py-3">
                                <span className={`px-2 py-0.5 text-[11px] font-medium rounded-full border ${
                                  effectiveStatus === 'Accepted'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : effectiveStatus === 'Pending'
                                      ? 'bg-blue-50 text-[#087FE8] border-blue-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}>
                                  {effectiveStatus}
                                </span>
                              </td>
                              <td className="px-5 py-3 text-xs text-slate-500">{inv.deliveryStatus}</td>
                              <td className="px-5 py-3 text-xs text-slate-500">{formatDateString(inv.expiresAtIso.slice(0, 10))}</td>
                              {canManageAccess && (
                                <td className="px-5 py-3 text-right space-x-2">
                                  {effectiveStatus === 'Pending' && (
                                    <>
                                      <button
                                        onClick={() => handleResendInvite(inv.tokenHash)}
                                        className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium"
                                      >
                                        Reissue Link
                                      </button>
                                      <button
                                        onClick={() => setRevokeTarget({ tokenHash: inv.tokenHash, email: inv.email })}
                                        className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-medium"
                                      >
                                        Revoke
                                      </button>
                                    </>
                                  )}
                                </td>
                              )}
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

          {/* TAB 2: APPOINTMENT REQUESTS */}
          {subTab === 'requests' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-semibold text-[#09172D]">Customer Appointment Requests</div>
              {data!.requests.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No appointment requests received yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data!.requests.map((r) => (
                    <div key={r.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-[#09172D]">{r.customerName}</span>
                          <span className="text-xs text-slate-500 capitalize">· {r.requestType.replace('_', ' ')}</span>
                          <span className={`px-2 py-0.5 text-[11px] font-medium rounded-full border ${
                            r.status === 'Approved'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : r.status === 'Rejected'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-blue-50 text-[#087FE8] border-blue-200'
                          }`}>{r.status}</span>
                        </div>
                        <div className="text-xs font-medium text-slate-700">{r.serviceType}</div>
                        <p className="text-xs text-slate-600">{r.reason}</p>
                        {(r.preferredDate || r.preferredTimeWindow) && (
                          <div className="text-[11px] text-slate-500">Preferred: {r.preferredDate || 'Flexible'} · {r.preferredTimeWindow || 'Any time'}</div>
                        )}
                        {r.contractorResponse && (
                          <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2 mt-1">
                            Response ({r.reviewedByName}): {r.contractorResponse}
                          </div>
                        )}
                      </div>
                      {r.status === 'Pending Review' && (
                        <div className="flex gap-2 shrink-0">
                          <button
                            onClick={() => { setReviewReq({ req: r, decision: 'Rejected' }); setReviewNote(''); }}
                            className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                          <button
                            onClick={() => { setReviewReq({ req: r, decision: 'Approved' }); setReviewNote(''); }}
                            className="px-3 py-1.5 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MESSAGES */}
          {subTab === 'messages' && (
            <div className="space-y-4">
              {threads.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">No customer portal messages or feedback yet.</div>
              ) : (
                threads.map(([threadId, items]) => {
                  const first = items[0];
                  return (
                    <div key={threadId} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          <div className="text-sm font-semibold text-[#09172D]">{first.subject}</div>
                          <div className="text-xs text-slate-500">{first.customerName} · {first.category.replace('_', ' ')}</div>
                        </div>
                      </div>
                      <div className="space-y-2">
                        {items.map((m) => (
                          <div key={m.id} className={`p-3 rounded-lg border text-xs ${m.senderRole === 'contractor' ? 'bg-blue-50/70 border-blue-200' : 'bg-slate-50 border-slate-200'}`}>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-semibold text-[#09172D]">{m.senderName} ({m.senderRole})</span>
                              <span className="text-[10px] text-slate-500">{m.deliveryStatus}</span>
                            </div>
                            <p className="text-slate-700 whitespace-pre-wrap">{m.body}</p>
                            {m.rating && <div className="mt-1 text-amber-600 font-medium">Feedback rating: {m.rating} / 5</div>}
                            <div className="text-[10px] text-slate-400 mt-1">{new Date(m.createdAtIso).toLocaleString()}</div>
                          </div>
                        ))}
                      </div>
                      <div className="flex gap-2 pt-2">
                        <input
                          value={replyDrafts[threadId] || ''}
                          onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [threadId]: e.target.value }))}
                          placeholder="Write a customer-visible reply..."
                          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs"
                        />
                        <button
                          onClick={() => handleReplyThread(threadId, first.customerId, first.subject)}
                          disabled={replyBusy === threadId || !(replyDrafts[threadId] || '').trim()}
                          className="px-4 py-2 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {replyBusy === threadId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                          Reply
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 4: POST CUSTOMER-VISIBLE JOB UPDATE */}
          {subTab === 'updates' && (
            <form onSubmit={handlePostJobUpdate} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 max-w-xl">
              <div>
                <h2 className="text-base font-semibold text-[#09172D]">Post Customer-Visible Job Update</h2>
                <p className="text-xs text-slate-600 mt-1">
                  Updates posted here are visible to the customer in their portal and strictly separate from internal contractor notes.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Select Job</label>
                <select required value={updJobId} onChange={(e) => setUpdJobId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                  <option value="">Choose a job...</option>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>{j.jobNumber} — {j.customerName} ({j.status})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Customer-Visible Message</label>
                <textarea required rows={3} value={updMessage} onChange={(e) => setUpdMessage(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" placeholder="e.g., Parts have arrived and your technician is scheduled to complete installation tomorrow morning." />
              </div>
              <button
                type="submit"
                disabled={updBusy}
                className="px-4 py-2 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60"
              >
                {updBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                Post Update & Notify Customer
              </button>
            </form>
          )}

          {/* TAB 5: AUDIT ACTIVITY */}
          {subTab === 'activity' && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-semibold text-[#09172D]">Immutable Portal Audit Log</div>
              {data!.activity.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No portal activity recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {data!.activity.map((act) => (
                    <div key={act.id} className="px-5 py-3 flex items-start justify-between gap-3 text-xs">
                      <div>
                        <div className="font-medium text-[#09172D]">{act.summary}</div>
                        <div className="text-slate-500 mt-0.5">{act.customerName} · {act.actorRole} · <span className="font-mono">{act.action}</span></div>
                      </div>
                      <div className="text-slate-400 shrink-0">{new Date(act.createdAtIso).toLocaleString()}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 6: VISIBILITY SETTINGS */}
          {subTab === 'settings' && (
            <form onSubmit={handleSaveConfig} className="bg-white rounded-xl border border-slate-200 p-6 space-y-5 max-w-xl">
              <div>
                <h2 className="text-base font-semibold text-[#09172D]">Portal Visibility & Permissions</h2>
                <p className="text-xs text-slate-600 mt-1">
                  {canManageAccess ? 'Control what customers can see and do inside their self-service portal.' : 'Only Owners and Administrators may modify these settings.'}
                </p>
              </div>
              <div className="space-y-3">
                {([
                  ['showCompletedJobs', 'Show completed jobs in customer portal'],
                  ['showServiceAddress', 'Display service address on jobs & appointments'],
                  ['allowAppointmentRequests', 'Allow customers to submit appointment / reschedule / cancel requests'],
                  ['allowEstimateApproval', 'Allow online estimate approval & rejection'],
                  ['allowFeedback', 'Allow post-job feedback & ratings'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManageAccess}
                      checked={cfg[key]}
                      onChange={(e) => setCfg((prev) => ({ ...prev, [key]: e.target.checked }))}
                      className="rounded border-slate-300 text-[#087FE8]"
                    />
                    {label}
                  </label>
                ))}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Portal Welcome Message</label>
                <textarea
                  disabled={!canManageAccess}
                  rows={3}
                  value={cfg.welcomeMessage}
                  onChange={(e) => setCfg((prev) => ({ ...prev, welcomeMessage: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm disabled:bg-slate-50"
                />
              </div>
              {canManageAccess && (
                <button
                  type="submit"
                  disabled={cfgBusy}
                  className="px-5 py-2.5 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60"
                >
                  {cfgBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  Save Portal Settings
                </button>
              )}
            </form>
          )}
        </>
      )}

      {/* Invite Customer Modal */}
      <Modal
        open={inviteOpen}
        title="Invite Customer to Portal"
        subtitle="Generates a cryptographically hashed, expiring, revocable single-use invitation link."
        onClose={() => setInviteOpen(false)}
      >
        <form onSubmit={handleCreateInvite} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Customer</label>
            <select required value={inviteCustomerId} onChange={(e) => setInviteCustomerId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
              <option value="">Select a customer...</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.email ? ` (${c.email})` : ''}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Invitation Email</label>
            <input type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" placeholder="customer@example.com" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Link Expiration (Days)</label>
            <input type="number" min={1} max={30} value={inviteDays} onChange={(e) => setInviteDays(Number(e.target.value) || 7)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setInviteOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700">Cancel</button>
            <button type="submit" disabled={inviteBusy} className="px-4 py-2 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60">
              {inviteBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              Generate Invitation
            </button>
          </div>
        </form>
      </Modal>

      {/* Generated Link Modal */}
      <Modal
        open={Boolean(generatedLink)}
        title="Invitation Link Ready"
        subtitle={generatedLink ? `Delivery Status: ${generatedLink.deliveryStatus}` : ''}
        onClose={() => setGeneratedLink(null)}
      >
        {generatedLink && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600">{generatedLink.deliveryNote}</p>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 break-all text-xs font-mono text-slate-800">
              {generatedLink.url}
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setGeneratedLink(null)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700">Close</button>
              <button onClick={() => handleCopy(generatedLink.url)} className="px-4 py-2 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold inline-flex items-center gap-1.5">
                <Copy className="w-4 h-4" /> Copy Link
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Review Request Modal */}
      <Modal
        open={Boolean(reviewReq)}
        title={reviewReq ? `${reviewReq.decision} Request` : ''}
        subtitle={reviewReq ? `${reviewReq.req.customerName} — ${reviewReq.req.serviceType}` : ''}
        onClose={() => setReviewReq(null)}
      >
        <form onSubmit={handleSubmitReview} className="space-y-4">
          <p className="text-xs text-slate-600">
            Approving or rejecting this request notifies the customer. Confirmed appointments on the calendar should be updated manually in Schedule so no conflicts are introduced automatically.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Response Message to Customer</label>
            <textarea rows={3} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" placeholder="Optional note explaining confirmation or alternative times..." />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReviewReq(null)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700">Cancel</button>
            <button
              type="submit"
              disabled={reviewBusy}
              className={`px-4 py-2 rounded-lg text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 ${
                reviewReq?.decision === 'Approved' ? 'bg-[#087FE8] hover:bg-[#0669bf]' : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {reviewBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              Confirm {reviewReq?.decision}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke Customer Invitation?"
        message={`The invitation link sent to ${revokeTarget?.email || ''} will stop working immediately.`}
        destructive
        confirmLabel="Revoke Invitation"
        onConfirm={handleConfirmRevoke}
        onCancel={() => setRevokeTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.next === 'Suspended' ? 'Suspend Portal Access?' : 'Reactivate Portal Access?'}
        message={
          statusTarget?.next === 'Suspended'
            ? `${statusTarget.name} will be immediately blocked from accessing the customer portal and all records.`
            : `${statusTarget?.name} will regain access to their customer portal.`
        }
        destructive={statusTarget?.next === 'Suspended'}
        confirmLabel={statusTarget?.next === 'Suspended' ? 'Suspend Access' : 'Reactivate'}
        onConfirm={handleConfirmStatus}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}
