import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Home,
  Loader2,
  LogOut,
  MailCheck,
  MessageSquare,
  Receipt,
  RefreshCw,
  Send,
  ShieldCheck,
  Star,
  User as UserIcon,
  XCircle,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { formatCurrency, formatDateString } from '../lib/format';
import { downloadEstimatePdf, downloadInvoicePdf } from '../lib/pdfGenerator';
import {
  fetchCustomerPortalAppointments,
  fetchCustomerPortalEstimates,
  fetchCustomerPortalInvoices,
  fetchCustomerPortalJobs,
  fetchCustomerPortalMessages,
  fetchCustomerPortalOverview,
  fetchPublicPortalInvite,
  markCustomerNotificationReadOnServer,
  redeemPortalInviteOnServer,
  respondCustomerEstimateOnServer,
  sendCustomerPortalMessageOnServer,
  submitCustomerRequestOnServer,
  updateCustomerPortalProfileOnServer,
  type CustomerPortalOverviewData,
  type PortalInvitePreview,
} from '../services/firestoreService';
import type {
  CustomerMessage,
  CustomerMessageCategory,
  CustomerNotificationPrefs,
  CustomerPortalPublicOrg,
  CustomerRequestType,
  CustomerSafeAppointment,
  CustomerSafeEstimate,
  CustomerSafeInvoice,
  CustomerSafeJob,
  CustomerServiceRequest,
  Estimate,
  Invoice,
  Organization,
} from '../types/domain';
import { Modal, ServicePilotMark } from './BrandUI';

type PortalTab =
  | 'overview'
  | 'appointments'
  | 'jobs'
  | 'estimates'
  | 'invoices'
  | 'messages'
  | 'notifications'
  | 'profile';

function friendlyAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
    return 'Incorrect email or password. Please try again.';
  }
  if (raw.includes('auth/user-not-found')) return 'No account found with this email address.';
  if (raw.includes('auth/email-already-in-use')) {
    return 'An account already exists for this email. Switch to Sign In to activate your invitation.';
  }
  if (raw.includes('auth/weak-password')) return 'Please choose a password with at least 6 characters.';
  if (raw.includes('auth/too-many-requests')) return 'Too many attempts. Please wait a moment and try again.';
  return raw;
}

function toPdfOrg(org: CustomerPortalPublicOrg): Organization {
  return {
    id: org.id,
    name: org.name,
    trade: org.trade,
    phone: org.phone,
    email: org.email,
    city: org.city,
    state: org.state,
    country: org.country,
    currency: org.currency,
    timeZone: org.timeZone,
    dateFormat: org.dateFormat,
    taxLabel: 'Tax',
    defaultTaxRate: 0,
    ownerId: '',
  };
}

function toPdfEstimate(est: CustomerSafeEstimate, orgId: string): Estimate {
  return {
    id: est.id,
    orgId,
    estimateNumber: est.estimateNumber,
    customerId: '',
    customerName: est.customerName,
    customerAddress: est.customerAddress,
    serviceTitle: est.serviceTitle,
    serviceDescription: est.serviceDescription,
    lineItems: est.lineItems,
    subtotal: est.subtotal,
    discountTotal: est.discountTotal,
    taxableAmount: est.taxableAmount,
    taxRate: est.taxRate,
    taxLabel: est.taxLabel,
    taxAmount: est.taxAmount,
    total: est.total,
    currency: est.currency,
    issueDate: est.issueDate,
    validUntil: est.validUntil,
    terms: est.terms,
    approvalInstructions: est.approvalInstructions,
    status: est.status,
    approvedAtIso: est.approvedAtIso,
    rejectedAtIso: est.rejectedAtIso,
    respondedByName: est.respondedByName,
    customerComment: est.customerComment,
    createdBy: '',
  };
}

function toPdfInvoice(inv: CustomerSafeInvoice, orgId: string): Invoice {
  return {
    id: inv.id,
    orgId,
    invoiceNumber: inv.invoiceNumber,
    customerId: '',
    customerName: inv.customerName,
    customerAddress: inv.customerAddress,
    jobReference: inv.jobReference,
    lineItems: inv.lineItems,
    subtotal: inv.subtotal,
    discountTotal: inv.discountTotal,
    taxableAmount: inv.taxableAmount,
    taxRate: inv.taxRate,
    taxLabel: inv.taxLabel,
    taxAmount: inv.taxAmount,
    total: inv.total,
    amountPaid: inv.amountPaid,
    balanceDue: inv.balanceDue,
    currency: inv.currency,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    terms: inv.terms,
    status: inv.status,
    voidReason: inv.voidReason,
    payments: inv.payments.map((p) => ({
      ...p,
      recordedBy: '',
      recordedByName: '',
      recordedAtIso: '',
    })),
    createdBy: '',
  };
}

function statusPillClasses(status: string): string {
  const s = status.toLowerCase();
  if (['active', 'approved', 'paid', 'completed', 'confirmed'].includes(s)) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (['pending', 'pending review', 'sent', 'viewed', 'scheduled', 'dispatched', 'in progress', 'partially paid'].includes(s)) {
    return 'bg-blue-50 text-[#087FE8] border-blue-200';
  }
  if (['overdue', 'rejected', 'declined', 'cancelled', 'void', 'suspended', 'expired'].includes(s)) {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function CustomerPortal({
  inviteToken,
  onClearInvite,
  onReturnHome,
}: {
  inviteToken: string;
  onClearInvite: () => void;
  onReturnHome: () => void;
}) {
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Public invite preview state
  const [invitePreview, setInvitePreview] = useState<PortalInvitePreview | null>(null);
  const [inviteLoading, setInviteLoading] = useState(Boolean(inviteToken));
  const [inviteError, setInviteError] = useState('');

  // Auth form state
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>(inviteToken ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  // Portal workspace state
  const [tab, setTab] = useState<PortalTab>('overview');
  const [overview, setOverview] = useState<CustomerPortalOverviewData | null>(null);
  const [portalError, setPortalError] = useState('');
  const [portalLoading, setPortalLoading] = useState(false);
  const [activatingInvite, setActivatingInvite] = useState(false);

  // Tab data
  const [jobs, setJobs] = useState<CustomerSafeJob[]>([]);
  const [appointments, setAppointments] = useState<CustomerSafeAppointment[]>([]);
  const [requests, setRequests] = useState<CustomerServiceRequest[]>([]);
  const [estimates, setEstimates] = useState<CustomerSafeEstimate[]>([]);
  const [invoices, setInvoices] = useState<CustomerSafeInvoice[]>([]);
  const [messages, setMessages] = useState<CustomerMessage[]>([]);
  const [emailConfigured, setEmailConfigured] = useState(false);

  // Action feedback
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const notify = useCallback((tone: 'success' | 'error', text: string) => {
    setToast({ tone, text });
    setTimeout(() => setToast(null), 4500);
  }, []);

  // Modals / forms
  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqType, setReqType] = useState<CustomerRequestType>('new_appointment');
  const [reqApptId, setReqApptId] = useState('');
  const [reqServiceType, setReqServiceType] = useState('HVAC Maintenance / Service');
  const [reqDate, setReqDate] = useState('');
  const [reqWindow, setReqWindow] = useState('Morning (8am – 12pm)');
  const [reqReason, setReqReason] = useState('');
  const [reqBusy, setReqBusy] = useState(false);

  const [estModal, setEstModal] = useState<{ estimate: CustomerSafeEstimate; mode: 'Approved' | 'Rejected' } | null>(null);
  const [estSigner, setEstSigner] = useState('');
  const [estComment, setEstComment] = useState('');
  const [estBusy, setEstBusy] = useState(false);

  const [msgCategory, setMsgCategory] = useState<CustomerMessageCategory>('enquiry');
  const [msgSubject, setMsgSubject] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgJobId, setMsgJobId] = useState('');
  const [msgEstId, setMsgEstId] = useState('');
  const [msgRating, setMsgRating] = useState<number>(5);
  const [msgBusy, setMsgBusy] = useState(false);

  // Profile form
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [profAddress, setProfAddress] = useState('');
  const [profPrefs, setProfPrefs] = useState<CustomerNotificationPrefs>({
    emailAppointments: true,
    emailEstimates: true,
    emailJobs: true,
    emailInvoices: true,
    emailMessages: true,
  });
  const [profBusy, setProfBusy] = useState(false);

  // Persist invite token in sessionStorage during email verification round-trip
  const [storedInviteToken, setStoredInviteToken] = useState<string>(() => {
    if (inviteToken) {
      try { sessionStorage.setItem('sp_portal_invite', inviteToken); } catch { /* ignore */ }
      return inviteToken;
    }
    try { return sessionStorage.getItem('sp_portal_invite') || ''; } catch { return ''; }
  });

  useEffect(() => {
    if (inviteToken) {
      setStoredInviteToken(inviteToken);
      try { sessionStorage.setItem('sp_portal_invite', inviteToken); } catch { /* ignore */ }
      setAuthMode('register');
    }
  }, [inviteToken]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!storedInviteToken) {
      setInviteLoading(false);
      return;
    }
    let active = true;
    setInviteLoading(true);
    setInviteError('');
    fetchPublicPortalInvite(storedInviteToken)
      .then((preview) => {
        if (!active) return;
        setInvitePreview(preview);
        setEmail((prev) => prev || preview.email);
        setDisplayName((prev) => prev || preview.customerName);
      })
      .catch((err) => {
        if (!active) return;
        setInviteError(err instanceof Error ? err.message : 'Unable to verify invitation link.');
        setInvitePreview(null);
      })
      .finally(() => {
        if (active) setInviteLoading(false);
      });
    return () => { active = false; };
  }, [storedInviteToken]);

  const loadPortalOverview = useCallback(async (user: User) => {
    setPortalLoading(true);
    setPortalError('');
    try {
      const idToken = await user.getIdToken();
      const data = await fetchCustomerPortalOverview(idToken);
      setOverview(data);
      setEmailConfigured(data.emailConfigured);
      setProfName(data.account.displayName);
      setProfPhone(data.account.phone || '');
      setProfAddress(data.account.address || '');
      setProfPrefs(data.account.notificationPrefs);
      setEstSigner(data.account.displayName);
    } catch (err) {
      setOverview(null);
      setPortalError(err instanceof Error ? err.message : 'Unable to load customer portal.');
    } finally {
      setPortalLoading(false);
    }
  }, []);

  const loadTabData = useCallback(async (user: User, nextTab: PortalTab) => {
    try {
      const idToken = await user.getIdToken();
      if (nextTab === 'jobs') {
        const res = await fetchCustomerPortalJobs(idToken);
        setJobs(res.jobs);
      } else if (nextTab === 'appointments') {
        const res = await fetchCustomerPortalAppointments(idToken);
        setAppointments(res.appointments);
        setRequests(res.requests);
      } else if (nextTab === 'estimates') {
        const res = await fetchCustomerPortalEstimates(idToken);
        setEstimates(res.estimates);
      } else if (nextTab === 'invoices') {
        const res = await fetchCustomerPortalInvoices(idToken);
        setInvoices(res.invoices);
      } else if (nextTab === 'messages') {
        const [msgRes, jobRes, estRes] = await Promise.all([
          fetchCustomerPortalMessages(idToken),
          fetchCustomerPortalJobs(idToken),
          fetchCustomerPortalEstimates(idToken),
        ]);
        setMessages(msgRes.messages);
        setEmailConfigured(msgRes.emailConfigured);
        setJobs(jobRes.jobs);
        setEstimates(estRes.estimates);
      } else if (nextTab === 'overview' || nextTab === 'notifications') {
        await loadPortalOverview(user);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load records.');
    }
  }, [loadPortalOverview, notify]);

  const attemptInviteActivation = useCallback(async (user: User) => {
    if (!storedInviteToken) return;
    setActivatingInvite(true);
    setAuthError('');
    try {
      const idToken = await user.getIdToken(true);
      await redeemPortalInviteOnServer(idToken, {
        token: storedInviteToken,
        displayName: displayName.trim() || invitePreview?.customerName || user.displayName || 'Customer',
        phone: phone.trim(),
        address: address.trim(),
      });
      try { sessionStorage.removeItem('sp_portal_invite'); } catch { /* ignore */ }
      setStoredInviteToken('');
      setInvitePreview(null);
      onClearInvite();
      notify('success', 'Your customer portal account is now active.');
      await loadPortalOverview(user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to activate invitation.');
    } finally {
      setActivatingInvite(false);
    }
  }, [storedInviteToken, displayName, invitePreview, phone, address, onClearInvite, notify, loadPortalOverview]);

  useEffect(() => {
    if (!authReady || !fbUser) return;
    if (!fbUser.emailVerified) return;
    if (storedInviteToken && invitePreview) {
      // Ready to activate once user clicks or automatically if verified
      return;
    }
    loadPortalOverview(fbUser);
  }, [authReady, fbUser, storedInviteToken, invitePreview, loadPortalOverview]);

  useEffect(() => {
    if (!fbUser || !overview) return;
    loadTabData(fbUser, tab);
  }, [tab, fbUser, overview ? overview.account.userId : '', loadTabData]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setAuthBusy(true);
    try {
      if (authMode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setAuthNotice('Password reset instructions have been sent to your email address.');
        return;
      }
      if (authMode === 'register') {
        if (!storedInviteToken || !invitePreview) {
          throw new Error('Customer portal registration requires an authorized invitation link from your contractor.');
        }
        if (email.trim().toLowerCase() !== invitePreview.email.toLowerCase()) {
          throw new Error(`Please register using the invited email address (${invitePreview.email}).`);
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await sendEmailVerification(cred.user);
        setAuthNotice('Account created! Please check your inbox and click the verification link, then return here to activate your portal.');
        return;
      }
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (cred.user.emailVerified && storedInviteToken && invitePreview) {
        await attemptInviteActivation(cred.user);
      } else if (cred.user.emailVerified) {
        await loadPortalOverview(cred.user);
      }
    } catch (err) {
      setAuthError(friendlyAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleCheckVerification() {
    if (!fbUser) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      await reload(fbUser);
      const refreshed = auth.currentUser;
      if (refreshed && refreshed.emailVerified) {
        setFbUser(refreshed);
        await refreshed.getIdToken(true);
        if (storedInviteToken) {
          await attemptInviteActivation(refreshed);
        } else {
          await loadPortalOverview(refreshed);
        }
      } else {
        setAuthError('Your email is not verified yet. Please click the verification link in your email inbox and try again.');
      }
    } catch (err) {
      setAuthError(friendlyAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!fbUser) return;
    setReqBusy(true);
    try {
      const idToken = await fbUser.getIdToken();
      await submitCustomerRequestOnServer(idToken, {
        requestType: reqType,
        appointmentId: reqType !== 'new_appointment' ? reqApptId : '',
        serviceType: reqServiceType,
        preferredDate: reqDate,
        preferredTimeWindow: reqWindow,
        reason: reqReason,
      });
      setReqModalOpen(false);
      setReqReason('');
      setReqApptId('');
      notify('success', 'Request submitted (Pending Review). Your contractor will confirm any schedule changes.');
      await loadTabData(fbUser, 'appointments');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setReqBusy(false);
    }
  }

  async function handleRespondEstimate(e: React.FormEvent) {
    e.preventDefault();
    if (!fbUser || !estModal) return;
    setEstBusy(true);
    try {
      const idToken = await fbUser.getIdToken();
      await respondCustomerEstimateOnServer(idToken, estModal.estimate.id, {
        decision: estModal.mode,
        respondedByName: estSigner.trim() || overview?.account.displayName || 'Customer',
        comment: estComment.trim(),
      });
      notify('success', `Estimate ${estModal.estimate.estimateNumber} marked as ${estModal.mode}.`);
      setEstModal(null);
      setEstComment('');
      await Promise.all([loadTabData(fbUser, 'estimates'), loadPortalOverview(fbUser)]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to submit estimate response.');
    } finally {
      setEstBusy(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!fbUser) return;
    setMsgBusy(true);
    try {
      const idToken = await fbUser.getIdToken();
      await sendCustomerPortalMessageOnServer(idToken, {
        category: msgCategory,
        subject: msgSubject.trim(),
        body: msgBody.trim(),
        relatedJobId: msgCategory === 'job_question' ? msgJobId : '',
        relatedEstimateId: msgCategory === 'estimate_clarification' ? msgEstId : '',
        rating: msgCategory === 'feedback' ? msgRating : undefined,
      });
      setMsgSubject('');
      setMsgBody('');
      notify('success', 'Message delivered to your service team in the portal.');
      await loadTabData(fbUser, 'messages');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setMsgBusy(false);
    }
  }

  async function handleMarkNotifRead(notifId: string) {
    if (!fbUser) return;
    try {
      const idToken = await fbUser.getIdToken();
      await markCustomerNotificationReadOnServer(idToken, notifId);
      await loadPortalOverview(fbUser);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to mark notification read.');
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!fbUser) return;
    setProfBusy(true);
    try {
      const idToken = await fbUser.getIdToken();
      const res = await updateCustomerPortalProfileOnServer(idToken, {
        displayName: profName.trim(),
        phone: profPhone.trim(),
        address: profAddress.trim(),
        notificationPrefs: profPrefs,
      });
      setOverview((prev) => (prev ? { ...prev, account: res.account } : prev));
      notify('success', 'Your profile and notification preferences have been updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setProfBusy(false);
    }
  }

  const groupedThreads = useMemo(() => {
    const map = new Map<string, CustomerMessage[]>();
    for (const m of messages) {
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
  }, [messages]);

  if (!authReady || inviteLoading) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 text-[#087FE8] animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Loading Customer Portal...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated, unverified, invite-activation, or suspended gate
  const needsAuthOrGate = !fbUser || !fbUser.emailVerified || (storedInviteToken && invitePreview && !overview) || (!overview && !portalLoading);

  if (needsAuthOrGate) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex flex-col">
        <header className="bg-[#09172D] text-white border-b border-white/10">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <button onClick={onReturnHome} className="flex items-center gap-2.5 text-left">
              <ServicePilotMark className="w-8 h-8" light />
              <div>
                <div className="text-sm font-semibold tracking-tight leading-none">ServicePilot AI</div>
                <div className="text-[11px] text-[#35B6FF] mt-0.5">Customer Self-Service Portal</div>
              </div>
            </button>
            <button
              onClick={onReturnHome}
              className="text-xs font-medium text-slate-300 hover:text-white inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Website
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
            {inviteError && (
              <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm flex gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{inviteError}</span>
              </div>
            )}

            {invitePreview && (
              <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-1">
                <div className="text-xs font-semibold uppercase tracking-wide text-[#087FE8]">Authorized Invitation</div>
                <div className="text-sm font-semibold text-[#09172D]">{invitePreview.orgName}</div>
                <div className="text-xs text-slate-600">
                  Invited: <span className="font-medium text-slate-900">{invitePreview.customerName}</span> ({invitePreview.email})
                </div>
                <div className="text-[11px] text-slate-500">Expires {formatDateString(invitePreview.expiresAtIso.slice(0, 10))}</div>
              </div>
            )}

            {/* Case 1: Logged in but email not yet verified */}
            {fbUser && !fbUser.emailVerified ? (
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#087FE8] flex items-center justify-center">
                  <MailCheck className="w-6 h-6" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-[#09172D]">Verify Your Email</h1>
                  <p className="text-sm text-slate-600 mt-1">
                    We sent a verification email to <span className="font-semibold">{fbUser.email}</span>. Verify your inbox to securely access your customer portal.
                  </p>
                </div>
                {authError && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{authError}</div>}
                {authNotice && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">{authNotice}</div>}
                <div className="space-y-2.5">
                  <button
                    onClick={handleCheckVerification}
                    disabled={authBusy}
                    className="w-full py-2.5 px-4 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                    I&apos;ve Verified My Email
                  </button>
                  <button
                    onClick={async () => {
                      try {
                        await sendEmailVerification(fbUser);
                        setAuthNotice('A fresh verification link has been sent to your email.');
                      } catch (err) {
                        setAuthError(friendlyAuthError(err));
                      }
                    }}
                    className="w-full py-2 px-4 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium"
                  >
                    Resend Verification Email
                  </button>
                  <button
                    onClick={() => signOut(auth)}
                    className="w-full py-2 text-xs text-slate-500 hover:text-slate-700"
                  >
                    Sign out and use another account
                  </button>
                </div>
              </div>
            ) : fbUser && fbUser.emailVerified && storedInviteToken && invitePreview ? (
              /* Case 2: Verified user ready to redeem invitation */
              <div className="space-y-4">
                <h1 className="text-xl font-bold text-[#09172D]">Activate Portal Access</h1>
                <p className="text-sm text-slate-600">
                  Signed in as <span className="font-medium text-slate-900">{fbUser.email}</span>. Confirm your details to link your account to {invitePreview.orgName}.
                </p>
                {authError && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{authError}</div>}
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Phone (optional)</label>
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Service Address (optional)</label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>
                <button
                  onClick={() => attemptInviteActivation(fbUser)}
                  disabled={activatingInvite}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {activatingInvite ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  Activate My Customer Portal
                </button>
                <button
                  onClick={() => signOut(auth)}
                  className="w-full py-2 text-xs text-slate-500 hover:text-slate-700"
                >
                  Sign out
                </button>
              </div>
            ) : fbUser && portalError ? (
              /* Case 3: Logged in but suspended or not a customer portal account */
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h1 className="text-xl font-bold text-[#09172D]">Portal Access Unavailable</h1>
                  <p className="text-sm text-slate-600 mt-1.5">{portalError}</p>
                </div>
                <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  Note: Contractor staff accounts and customer portal accounts are kept strictly separate. If you received a customer portal invitation, open that link directly or sign in with your invited customer email.
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => loadPortalOverview(fbUser)}
                    className="flex-1 py-2 px-4 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Retry
                  </button>
                  <button
                    onClick={() => signOut(auth)}
                    className="flex-1 py-2 px-4 rounded-lg bg-[#09172D] text-white text-sm font-semibold hover:bg-[#102746]"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              /* Case 4: Standard Login / Invite Registration / Password Reset */
              <form onSubmit={handleAuthSubmit} className="space-y-4">
                <div>
                  <h1 className="text-xl font-bold text-[#09172D]">
                    {authMode === 'register'
                      ? 'Create Customer Account'
                      : authMode === 'reset'
                        ? 'Reset Password'
                        : 'Customer Portal Sign In'}
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">
                    {authMode === 'register'
                      ? 'Set a password for your invited customer portal account.'
                      : authMode === 'reset'
                        ? 'Enter your email address to receive a password reset link.'
                        : 'Access your appointments, service progress, estimates, and invoices.'}
                  </p>
                </div>

                {authError && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{authError}</div>}
                {authNotice && <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">{authNotice}</div>}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#087FE8]/30 focus:border-[#087FE8]"
                  />
                </div>

                {authMode !== 'reset' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#087FE8]/30 focus:border-[#087FE8]"
                    />
                  </div>
                )}

                {authMode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                    <input
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your Name"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#087FE8]/30 focus:border-[#087FE8]"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {authBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  {authMode === 'register'
                    ? 'Create Account & Verify Email'
                    : authMode === 'reset'
                      ? 'Send Reset Link'
                      : 'Sign In to Portal'}
                </button>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  {authMode !== 'reset' ? (
                    <button
                      type="button"
                      onClick={() => { setAuthMode('reset'); setAuthError(''); setAuthNotice(''); }}
                      className="text-[#087FE8] hover:underline font-medium"
                    >
                      Forgot password?
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => { setAuthMode('login'); setAuthError(''); setAuthNotice(''); }}
                      className="text-[#087FE8] hover:underline font-medium"
                    >
                      Back to sign in
                    </button>
                  )}

                  {invitePreview && authMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => { setAuthMode('register'); setAuthError(''); setAuthNotice(''); }}
                      className="text-slate-600 hover:text-[#09172D] font-medium"
                    >
                      Register from invite
                    </button>
                  )}
                  {authMode === 'register' && (
                    <button
                      type="button"
                      onClick={() => { setAuthMode('login'); setAuthError(''); setAuthNotice(''); }}
                      className="text-slate-600 hover:text-[#09172D] font-medium"
                    >
                      Already have an account?
                    </button>
                  )}
                </div>

                {!invitePreview && (
                  <p className="text-[11px] text-slate-500 text-center">
                    Customer portal accounts are invitation-only. Ask your contractor for an invitation link if you do not have access yet.
                  </p>
                )}
              </form>
            )}
          </div>
        </main>
      </div>
    );
  }

  if (portalLoading && !overview) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 text-[#087FE8] animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Loading your customer portal...</p>
        </div>
      </div>
    );
  }

  const org = overview!.org;
  const acct = overview!.account;
  const currency = org.currency || 'USD';
  const navItems: Array<{ id: PortalTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }> = [
    { id: 'overview', label: 'Dashboard', icon: Home },
    { id: 'appointments', label: 'Appointments', icon: Calendar, badge: overview!.summary.upcomingAppointmentsCount },
    { id: 'jobs', label: 'My Jobs', icon: Briefcase, badge: overview!.summary.activeJobsCount },
    { id: 'estimates', label: 'Estimates', icon: FileText, badge: overview!.summary.pendingEstimatesCount },
    { id: 'invoices', label: 'Invoices', icon: Receipt, badge: overview!.summary.outstandingInvoicesCount },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: overview!.summary.unreadNotificationsCount },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex flex-col md:flex-row">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm px-4 py-3 rounded-xl shadow-lg text-sm font-medium text-white flex items-center gap-2 bg-[#09172D] border border-white/10">
          {toast.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#35B6FF] shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col bg-[#09172D] text-white shrink-0 border-r border-white/10">
        <div className="p-5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <ServicePilotMark className="w-8 h-8 shrink-0" light />
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{org.name}</div>
              <div className="text-[11px] text-[#35B6FF]">Customer Portal</div>
            </div>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active ? 'bg-[#087FE8] text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className={`px-1.5 py-0.5 text-[10px] rounded-full font-semibold ${active ? 'bg-white/20 text-white' : 'bg-[#102746] text-[#35B6FF]'}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-xs text-slate-300 truncate">
            <div className="font-semibold text-white truncate">{acct.displayName}</div>
            <div className="text-[11px] text-slate-400 truncate">{acct.email}</div>
          </div>
          <button
            onClick={async () => {
              await signOut(auth);
              setOverview(null);
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Header & Horizontal Tabs */}
        <header className="md:hidden bg-[#09172D] text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <ServicePilotMark className="w-7 h-7 shrink-0" light />
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{org.name}</div>
              <div className="text-[10px] text-[#35B6FF]">Customer Portal</div>
            </div>
          </div>
          <button
            onClick={async () => { await signOut(auth); setOverview(null); }}
            className="p-2 rounded-lg bg-white/10 text-white"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </header>
        <nav className="md:hidden bg-white border-b border-slate-200 flex overflow-x-auto px-2 py-2 gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap flex items-center gap-1.5 ${
                  active ? 'bg-[#087FE8] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {item.label}
              </button>
            );
          })}
        </nav>

        <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
          {/* OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-[#09172D]">Hello, {acct.displayName}</h1>
                  <p className="text-sm text-slate-600 mt-1">{org.portalConfig.welcomeMessage}</p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  {org.portalConfig.allowAppointmentRequests && (
                    <button
                      onClick={() => { setTab('appointments'); setReqType('new_appointment'); setReqModalOpen(true); }}
                      className="px-4 py-2 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold"
                    >
                      Request Service
                    </button>
                  )}
                  <button
                    onClick={() => setTab('messages')}
                    className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium"
                  >
                    Message Team
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="text-xs font-medium text-slate-500">Upcoming Visits</div>
                  <div className="text-2xl font-bold text-[#09172D] mt-1">{overview!.summary.upcomingAppointmentsCount}</div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="text-xs font-medium text-slate-500">Active Jobs</div>
                  <div className="text-2xl font-bold text-[#09172D] mt-1">{overview!.summary.activeJobsCount}</div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="text-xs font-medium text-slate-500">Pending Estimates</div>
                  <div className="text-2xl font-bold text-[#087FE8] mt-1">{overview!.summary.pendingEstimatesCount}</div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-4">
                  <div className="text-xs font-medium text-slate-500">Outstanding Balance</div>
                  <div className="text-2xl font-bold text-[#09172D] mt-1">{formatCurrency(overview!.summary.outstandingBalance, currency)}</div>
                </div>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#09172D]">Upcoming Appointments</h2>
                    <button onClick={() => setTab('appointments')} className="text-xs text-[#087FE8] font-medium hover:underline">View all</button>
                  </div>
                  {overview!.upcomingAppointments.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">No upcoming appointments scheduled.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {overview!.upcomingAppointments.map((a) => (
                        <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-medium text-[#09172D]">{a.title}</div>
                            <div className="text-xs text-slate-500">{formatDateString(a.date)} · {a.startTime} – {a.endTime}</div>
                          </div>
                          <span className={`px-2 py-0.5 text-[11px] font-medium border rounded-full ${statusPillClasses(a.status)}`}>{a.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#09172D]">Pending Estimates</h2>
                    <button onClick={() => setTab('estimates')} className="text-xs text-[#087FE8] font-medium hover:underline">Review</button>
                  </div>
                  {overview!.pendingEstimates.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">No estimates awaiting your response.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {overview!.pendingEstimates.map((e) => (
                        <div key={e.id} className="py-3 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-medium text-[#09172D]">{e.estimateNumber} — {e.serviceTitle}</div>
                            <div className="text-xs text-slate-500">{formatCurrency(e.total, e.currency)} · Valid until {e.validUntil ? formatDateString(e.validUntil) : 'N/A'}</div>
                          </div>
                          <span className={`px-2 py-0.5 text-[11px] font-medium border rounded-full ${statusPillClasses(e.status)}`}>{e.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#09172D]">Recent Payments Recorded</h2>
                    <button onClick={() => setTab('invoices')} className="text-xs text-[#087FE8] font-medium hover:underline">Invoices</button>
                  </div>
                  {overview!.recentPayments.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">No payments have been recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {overview!.recentPayments.slice(0, 5).map((p) => (
                        <div key={p.id} className="py-3 flex items-center justify-between text-sm">
                          <div>
                            <div className="font-medium text-[#09172D]">{p.invoiceNumber}</div>
                            <div className="text-xs text-slate-500">{formatDateString(p.date)} · {p.method}</div>
                          </div>
                          <div className="font-semibold text-emerald-700">{formatCurrency(p.amount, p.currency)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-[#09172D]">Notifications</h2>
                    <button onClick={() => setTab('notifications')} className="text-xs text-[#087FE8] font-medium hover:underline">View all</button>
                  </div>
                  {overview!.notifications.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">You&apos;re all caught up.</p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {overview!.notifications.slice(0, 4).map((n) => (
                        <div key={n.id} className="py-2.5">
                          <div className="text-sm font-medium text-[#09172D] flex items-center gap-2">
                            {!n.read && <span className="w-2 h-2 rounded-full bg-[#087FE8]" />}
                            {n.title}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">{n.body}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* APPOINTMENTS */}
          {tab === 'appointments' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-bold text-[#09172D]">Appointments & Requests</h1>
                  <p className="text-sm text-slate-600">Changes submitted here enter Pending Review and never alter confirmed schedules automatically.</p>
                </div>
                {org.portalConfig.allowAppointmentRequests && (
                  <button
                    onClick={() => { setReqType('new_appointment'); setReqApptId(''); setReqModalOpen(true); }}
                    className="px-4 py-2 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold shrink-0"
                  >
                    New Appointment Request
                  </button>
                )}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-semibold text-[#09172D]">Scheduled Visits</div>
                {appointments.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No appointments scheduled for your account yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {appointments.map((a) => (
                      <div key={a.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-[#09172D]">{a.title}</span>
                            <span className={`px-2 py-0.5 text-[11px] font-medium border rounded-full ${statusPillClasses(a.status)}`}>{a.status}</span>
                            {a.isDemo && <span className="px-2 py-0.5 text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200 rounded-full">Demo</span>}
                          </div>
                          <div className="text-xs text-slate-600 flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {formatDateString(a.date)} · {a.startTime} – {a.endTime}</span>
                            {a.location && <span>· {a.location}</span>}
                          </div>
                        </div>
                        {org.portalConfig.allowAppointmentRequests && !['Cancelled', 'Completed'].includes(a.status) && (
                          <div className="flex gap-2">
                            <button
                              onClick={() => { setReqType('reschedule'); setReqApptId(a.id); setReqServiceType(a.title); setReqModalOpen(true); }}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Request Reschedule
                            </button>
                            <button
                              onClick={() => { setReqType('cancel'); setReqApptId(a.id); setReqServiceType(a.title); setReqModalOpen(true); }}
                              className="px-3 py-1.5 rounded-lg border border-rose-200 text-xs font-medium text-rose-700 hover:bg-rose-50"
                            >
                              Request Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-semibold text-[#09172D]">Your Submitted Requests</div>
                {requests.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No service requests submitted yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {requests.map((r) => (
                      <div key={r.id} className="p-5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="text-sm font-semibold text-[#09172D] capitalize">
                            {r.requestType.replace('_', ' ')} — {r.serviceType}
                          </div>
                          <span className={`px-2 py-0.5 text-[11px] font-medium border rounded-full ${statusPillClasses(r.status)}`}>{r.status}</span>
                        </div>
                        <p className="text-xs text-slate-600">{r.reason}</p>
                        {(r.preferredDate || r.preferredTimeWindow) && (
                          <div className="text-xs text-slate-500">Preferred: {r.preferredDate || 'Flexible'} · {r.preferredTimeWindow || 'Any time'}</div>
                        )}
                        {r.contractorResponse && (
                          <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                            <span className="font-semibold">Team Response ({r.reviewedByName || 'Contractor'}):</span> {r.contractorResponse}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* JOBS */}
          {tab === 'jobs' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-[#09172D]">Job Tracking</h1>
                <p className="text-sm text-slate-600">Track status and customer-visible progress updates for your service jobs.</p>
              </div>
              {jobs.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">No jobs are currently listed for your account.</div>
              ) : (
                <div className="space-y-4">
                  {jobs.map((j) => (
                    <div key={j.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono font-semibold text-[#087FE8]">{j.jobNumber}</span>
                            <span className={`px-2 py-0.5 text-[11px] font-medium border rounded-full ${statusPillClasses(j.status)}`}>{j.status}</span>
                            {j.isDemo && <span className="px-2 py-0.5 text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200 rounded-full">Demo</span>}
                          </div>
                          <h2 className="text-base font-semibold text-[#09172D] mt-1">{j.title}</h2>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {j.serviceCategory}
                            {j.scheduledDate ? ` · Scheduled ${formatDateString(j.scheduledDate)}` : ''}
                            {j.serviceAddress ? ` · ${j.serviceAddress}` : ''}
                          </div>
                        </div>
                      </div>
                      {j.status === 'Completed' && j.completionSummary && (
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                          <div className="font-semibold mb-0.5">Completion Summary {j.actualCompletionDate ? `(${formatDateString(j.actualCompletionDate)})` : ''}</div>
                          <p>{j.completionSummary}</p>
                        </div>
                      )}
                      {j.customerUpdates.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-slate-100">
                          <div className="text-xs font-semibold text-slate-700">Progress Updates</div>
                          {j.customerUpdates.map((u) => (
                            <div key={u.id} className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                              <div className="text-slate-800">{u.message}</div>
                              <div className="text-[10px] text-slate-500 mt-1">{u.authorName} · {new Date(u.createdAtIso).toLocaleString()}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ESTIMATES */}
          {tab === 'estimates' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-[#09172D]">Estimates</h1>
                <p className="text-sm text-slate-600">Review itemized quotes, download PDF copies, and submit your approval or decision.</p>
              </div>
              {estimates.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">No estimates have been shared with you yet.</div>
              ) : (
                <div className="space-y-4">
                  {estimates.map((e) => {
                    const canRespond = org.portalConfig.allowEstimateApproval && (e.status === 'Sent' || e.status === 'Viewed');
                    return (
                      <div key={e.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-mono font-semibold text-[#087FE8]">{e.estimateNumber}</span>
                              <span className={`px-2 py-0.5 text-[11px] font-medium border rounded-full ${statusPillClasses(e.status)}`}>{e.status}</span>
                              {e.isDemo && <span className="px-2 py-0.5 text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200 rounded-full">Demo</span>}
                            </div>
                            <h2 className="text-base font-semibold text-[#09172D] mt-1">{e.serviceTitle}</h2>
                            {e.serviceDescription && <p className="text-xs text-slate-600 mt-0.5">{e.serviceDescription}</p>}
                            <div className="text-xs text-slate-500 mt-1">
                              Issued: {e.issueDate ? formatDateString(e.issueDate) : '—'} · Valid until: {e.validUntil ? formatDateString(e.validUntil) : '—'}
                            </div>
                          </div>
                          <div className="text-left sm:text-right shrink-0">
                            <div className="text-lg font-bold text-[#09172D]">{formatCurrency(e.total, e.currency)}</div>
                            <button
                              onClick={() => downloadEstimatePdf(toPdfOrg(org), toPdfEstimate(e, org.id))}
                              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
                            >
                              <Download className="w-3.5 h-3.5" /> Download PDF
                            </button>
                          </div>
                        </div>

                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50 text-slate-600">
                              <tr>
                                <th className="text-left px-3 py-2 font-medium">Description</th>
                                <th className="text-left px-3 py-2 font-medium">Type</th>
                                <th className="text-right px-3 py-2 font-medium">Qty</th>
                                <th className="text-right px-3 py-2 font-medium">Unit Price</th>
                                <th className="text-right px-3 py-2 font-medium">Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {e.lineItems.map((li) => (
                                <tr key={li.id}>
                                  <td className="px-3 py-2 text-slate-800">{li.description}</td>
                                  <td className="px-3 py-2 text-slate-500">{li.kind}</td>
                                  <td className="px-3 py-2 text-right">{li.quantity}</td>
                                  <td className="px-3 py-2 text-right">{formatCurrency(li.unitPrice, e.currency)}</td>
                                  <td className="px-3 py-2 text-right font-medium">{formatCurrency(li.lineTotal ?? li.quantity * li.unitPrice, e.currency)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                          <div className="text-xs text-slate-600 space-y-0.5">
                            <div>Subtotal: {formatCurrency(e.subtotal, e.currency)} · {e.taxLabel} ({e.taxRate}%): {formatCurrency(e.taxAmount, e.currency)}</div>
                            {e.respondedByName && (
                              <div className="text-emerald-700 font-medium">
                                Response recorded by {e.respondedByName}{e.customerComment ? ` — “${e.customerComment}”` : ''}
                              </div>
                            )}
                          </div>
                          {canRespond && (
                            <div className="flex gap-2">
                              <button
                                onClick={() => { setEstModal({ estimate: e, mode: 'Rejected' }); setEstComment(''); }}
                                className="px-3.5 py-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5"
                              >
                                <XCircle className="w-3.5 h-3.5" /> Reject
                              </button>
                              <button
                                onClick={() => { setEstModal({ estimate: e, mode: 'Approved' }); setEstComment(''); }}
                                className="px-3.5 py-2 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Approve Estimate
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* INVOICES */}
          {tab === 'invoices' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-[#09172D]">Invoices & Payments</h1>
                <p className="text-sm text-slate-600">View issued invoices, download PDF statements, and review recorded payments. Draft invoices are never shown here.</p>
              </div>
              {invoices.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">No issued invoices are available for your account yet.</div>
              ) : (
                <div className="space-y-4">
                  {invoices.map((inv) => (
                    <div key={inv.id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono font-semibold text-[#087FE8]">{inv.invoiceNumber}</span>
                            <span className={`px-2 py-0.5 text-[11px] font-medium border rounded-full ${statusPillClasses(inv.isOverdue ? 'Overdue' : inv.status)}`}>
                              {inv.isOverdue ? 'Overdue' : inv.status}
                            </span>
                            {inv.isDemo && <span className="px-2 py-0.5 text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200 rounded-full">Demo</span>}
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            Issued: {inv.issueDate ? formatDateString(inv.issueDate) : '—'} · Due: {inv.dueDate ? formatDateString(inv.dueDate) : '—'}
                            {inv.jobReference ? ` · Job ${inv.jobReference}` : ''}
                          </div>
                          {inv.status === 'Void' && inv.voidReason && (
                            <div className="text-xs text-rose-700 mt-1">Void reason: {inv.voidReason}</div>
                          )}
                        </div>
                        <div className="text-left sm:text-right">
                          <div className="text-xs text-slate-500">Balance Due</div>
                          <div className="text-lg font-bold text-[#09172D]">{formatCurrency(inv.balanceDue, inv.currency)}</div>
                          <div className="text-[11px] text-slate-500">Total {formatCurrency(inv.total, inv.currency)} · Paid {formatCurrency(inv.amountPaid, inv.currency)}</div>
                          <button
                            onClick={() => downloadInvoicePdf(toPdfOrg(org), toPdfInvoice(inv, org.id))}
                            className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
                          >
                            <Download className="w-3.5 h-3.5" /> Download PDF
                          </button>
                        </div>
                      </div>

                      {inv.payments.length > 0 && (
                        <div className="border-t border-slate-100 pt-3">
                          <div className="text-xs font-semibold text-slate-700 mb-2">Recorded Payments (Read-Only)</div>
                          <div className="space-y-1.5">
                            {inv.payments.map((p) => (
                              <div key={p.id} className="flex items-center justify-between text-xs bg-emerald-50/60 border border-emerald-200 rounded-lg px-3 py-2">
                                <span className="text-slate-700">{formatDateString(p.date)} · {p.method}{p.reference ? ` (${p.reference})` : ''}</span>
                                <span className="font-semibold text-emerald-700">{formatCurrency(p.amount, inv.currency)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {inv.balanceDue > 0 && inv.status !== 'Void' && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                          Online card payment processing is not enabled in this portal. Please contact {org.name}{org.phone ? ` at ${org.phone}` : ''}{org.email ? ` (${org.email})` : ''} to arrange payment.
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* MESSAGES */}
          {tab === 'messages' && (
            <div className="grid lg:grid-cols-5 gap-6">
              <form onSubmit={handleSendMessage} className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 space-y-3 h-fit">
                <h2 className="text-base font-semibold text-[#09172D]">Send a Message</h2>
                <div className="text-xs text-slate-500">
                  {emailConfigured
                    ? 'Messages are saved in the portal and forwarded via email.'
                    : 'Delivery mode: Stored inside the portal (email notifications pending — no provider configured).'}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Topic</label>
                  <select
                    value={msgCategory}
                    onChange={(e) => setMsgCategory(e.target.value as CustomerMessageCategory)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="enquiry">General Service Enquiry</option>
                    <option value="job_question">Question About a Job</option>
                    <option value="estimate_clarification">Estimate Clarification</option>
                    {org.portalConfig.allowFeedback && <option value="feedback">Post-Job Feedback</option>}
                  </select>
                </div>
                {msgCategory === 'job_question' && jobs.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Related Job</label>
                    <select value={msgJobId} onChange={(e) => setMsgJobId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                      <option value="">Select a job (optional)</option>
                      {jobs.map((j) => <option key={j.id} value={j.id}>{j.jobNumber} — {j.title}</option>)}
                    </select>
                  </div>
                )}
                {msgCategory === 'estimate_clarification' && estimates.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Related Estimate</label>
                    <select value={msgEstId} onChange={(e) => setMsgEstId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                      <option value="">Select an estimate (optional)</option>
                      {estimates.map((e) => <option key={e.id} value={e.id}>{e.estimateNumber} — {e.serviceTitle}</option>)}
                    </select>
                  </div>
                )}
                {msgCategory === 'feedback' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Rating</label>
                    <div className="flex gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setMsgRating(n)}
                          className="p-1"
                          aria-label={`Rate ${n} stars`}
                        >
                          <Star className={`w-5 h-5 ${n <= msgRating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                  <input required value={msgSubject} onChange={(e) => setMsgSubject(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" placeholder="How can we help?" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Message</label>
                  <textarea required rows={4} value={msgBody} onChange={(e) => setMsgBody(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" placeholder="Write your message..." />
                </div>
                <button
                  type="submit"
                  disabled={msgBusy}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {msgBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  Send Message
                </button>
              </form>

              <div className="lg:col-span-3 space-y-4">
                <h2 className="text-base font-semibold text-[#09172D]">Communication History</h2>
                {groupedThreads.length === 0 ? (
                  <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">No messages yet. Start a conversation using the form.</div>
                ) : (
                  groupedThreads.map(([threadId, items]) => (
                    <div key={threadId} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                      <div className="text-sm font-semibold text-[#09172D]">{items[0].subject}</div>
                      <div className="space-y-2">
                        {items.map((m) => (
                          <div key={m.id} className={`p-3 rounded-lg border text-xs ${m.senderRole === 'contractor' ? 'bg-blue-50/70 border-blue-200' : 'bg-slate-50 border-slate-200'}`}>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-semibold text-[#09172D]">
                                {m.senderName} {m.senderRole === 'contractor' ? '(Service Team)' : '(You)'}
                              </span>
                              <span className="text-[10px] text-slate-500">{m.deliveryStatus}</span>
                            </div>
                            <p className="text-slate-700 whitespace-pre-wrap">{m.body}</p>
                            {m.rating && <div className="mt-1 text-amber-600 font-medium">Rating: {m.rating} / 5</div>}
                            <div className="text-[10px] text-slate-400 mt-1">{new Date(m.createdAtIso).toLocaleString()}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* NOTIFICATIONS */}
          {tab === 'notifications' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-[#09172D]">Notifications</h1>
                <p className="text-sm text-slate-600">Updates on appointments, estimates, jobs, invoices, and messages.</p>
              </div>
              {overview!.notifications.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">No notifications yet.</div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {overview!.notifications.map((n) => (
                    <div key={n.id} className="p-4 flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-[#09172D] flex items-center gap-2">
                          {!n.read && <span className="w-2 h-2 rounded-full bg-[#087FE8]" />}
                          {n.title}
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">{n.body}</p>
                        <div className="text-[10px] text-slate-400 mt-1">
                          {new Date(n.createdAtIso).toLocaleString()} · Email: {n.emailDeliveryStatus}
                        </div>
                      </div>
                      {!n.read && (
                        <button
                          onClick={() => handleMarkNotifRead(n.id)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 shrink-0"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PROFILE */}
          {tab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="bg-white rounded-xl border border-slate-200 p-6 space-y-5 max-w-xl">
              <div>
                <h1 className="text-xl font-bold text-[#09172D]">Your Profile</h1>
                <p className="text-sm text-slate-600">Manage your contact details and notification preferences. Account ownership fields are locked for security.</p>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Display Name</label>
                  <input required value={profName} onChange={(e) => setProfName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email (Read-Only)</label>
                  <input disabled value={acct.email} className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-500 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input value={profPhone} onChange={(e) => setProfPhone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Service Provider</label>
                  <input disabled value={org.name} className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-500 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Primary Address</label>
                <input value={profAddress} onChange={(e) => setProfAddress(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="text-xs font-semibold text-slate-700">Email Notification Preferences</div>
                {([
                  ['emailAppointments', 'Appointment confirmations & changes'],
                  ['emailEstimates', 'New estimates & approval confirmations'],
                  ['emailJobs', 'Job status & completion updates'],
                  ['emailInvoices', 'Issued invoice notifications'],
                  ['emailMessages', 'Message replies from service team'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={profPrefs[key]}
                      onChange={(e) => setProfPrefs((prev) => ({ ...prev, [key]: e.target.checked }))}
                      className="rounded border-slate-300 text-[#087FE8]"
                    />
                    {label}
                  </label>
                ))}
              </div>

              <button
                type="submit"
                disabled={profBusy}
                className="px-5 py-2.5 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60"
              >
                {profBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Profile
              </button>
            </form>
          )}
        </main>
      </div>

      {/* Appointment Request Modal */}
      <Modal
        open={reqModalOpen}
        title={reqType === 'new_appointment' ? 'Request New Appointment' : reqType === 'reschedule' ? 'Request Reschedule' : 'Request Cancellation'}
        subtitle="Your request enters Pending Review and will be confirmed by our dispatch team."
        onClose={() => setReqModalOpen(false)}
      >
        <form onSubmit={handleSubmitRequest} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Service Type</label>
            <input required value={reqServiceType} onChange={(e) => setReqServiceType(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          {reqType !== 'cancel' && (
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Preferred Date</label>
                <input type="date" value={reqDate} onChange={(e) => setReqDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Preferred Window</label>
                <select value={reqWindow} onChange={(e) => setReqWindow(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                  <option>Morning (8am – 12pm)</option>
                  <option>Afternoon (12pm – 5pm)</option>
                  <option>Anytime / First Available</option>
                </select>
              </div>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Details / Reason</label>
            <textarea required rows={3} value={reqReason} onChange={(e) => setReqReason(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" placeholder="Describe what you need..." />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReqModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700">Cancel</button>
            <button type="submit" disabled={reqBusy} className="px-4 py-2 rounded-lg bg-[#087FE8] hover:bg-[#0669bf] text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60">
              {reqBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              Submit Request
            </button>
          </div>
        </form>
      </Modal>

      {/* Estimate Respond Modal */}
      <Modal
        open={Boolean(estModal)}
        title={estModal ? `${estModal.mode === 'Approved' ? 'Approve' : 'Reject'} Estimate ${estModal.estimate.estimateNumber}` : ''}
        subtitle={estModal ? `${estModal.estimate.serviceTitle} — ${formatCurrency(estModal.estimate.total, estModal.estimate.currency)}` : ''}
        onClose={() => setEstModal(null)}
      >
        <form onSubmit={handleRespondEstimate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Your Name</label>
            <input required value={estSigner} onChange={(e) => setEstSigner(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Comment (optional)</label>
            <textarea rows={3} value={estComment} onChange={(e) => setEstComment(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" placeholder="Add any questions or approval notes..." />
          </div>
          <p className="text-xs text-slate-500">Your decision is final and cannot be resubmitted through this portal once recorded.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEstModal(null)} className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700">Cancel</button>
            <button
              type="submit"
              disabled={estBusy}
              className={`px-4 py-2 rounded-lg text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60 ${
                estModal?.mode === 'Approved' ? 'bg-[#087FE8] hover:bg-[#0669bf]' : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {estBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              Confirm {estModal?.mode}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
