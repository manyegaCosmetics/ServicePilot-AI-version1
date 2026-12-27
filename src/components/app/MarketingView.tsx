import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Filter,
  GitBranch,
  Globe,
  Mail,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { extractFriendlyError } from '../../lib/firebase';
import {
  MARKETING_AI_CONTENT_TYPES,
  MARKETING_CAMPAIGN_TYPES,
  MARKETING_SEGMENT_RULES,
  MAX_WORKFLOW_ITEMS_PER_RUN,
  PREDEFINED_WORKFLOW_TEMPLATES,
  canApproveAndSendMarketing,
  canManageMarketing,
} from '../../lib/marketingEngine';
import {
  approveMarketingCampaignOnServer,
  createMarketingCampaignOnServer,
  createMarketingSegmentOnServer,
  createMarketingWorkflowOnServer,
  fetchMarketingOverview,
  generateMarketingAiDraftOnServer,
  previewMarketingSegmentOnServer,
  reviewMarketingMessageOnServer,
  runMarketingWorkflowOnServer,
  sendMarketingCampaignOnServer,
  sendMarketingMessageOnServer,
  updateMarketingCampaignOnServer,
  updateMarketingPreferenceOnServer,
  updateMarketingWorkflowOnServer,
  type MarketingOverviewResponse,
} from '../../services/firestoreService';
import type {
  Customer,
  Lead,
  MarketingAiContentType,
  MarketingAudienceMember,
  MarketingCampaign,
  MarketingCampaignStatus,
  MarketingCampaignType,
  MarketingChannel,
  MarketingConsentState,
  MarketingMessage,
  MarketingPreference,
  MarketingSegmentRule,
  MarketingWorkflowAction,
  MarketingWorkflowTrigger,
  Organization,
  OrgRole,
} from '../../types/domain';
import { Modal, type ToastItem } from '../BrandUI';

type MarketingTab =
  | 'overview'
  | 'campaigns'
  | 'segments'
  | 'workflows'
  | 'queue'
  | 'analytics'
  | 'consent';

interface MarketingViewProps {
  org: Organization;
  role: OrgRole;
  customers: Customer[];
  leads: Lead[];
  getIdToken: () => Promise<string | null>;
  onToast: (tone: ToastItem['tone'], message: string) => void;
}

const TABS: Array<{ id: MarketingTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'campaigns', label: 'Campaigns', icon: Mail },
  { id: 'segments', label: 'Segments', icon: Users },
  { id: 'workflows', label: 'Workflows', icon: GitBranch },
  { id: 'queue', label: 'AI & Review Queue', icon: Sparkles },
  { id: 'analytics', label: 'Analytics', icon: FileText },
  { id: 'consent', label: 'Consent & Logs', icon: ShieldCheck },
];

const CHANNEL_LABELS: Record<MarketingChannel, string> = {
  email: 'Email',
  sms: 'SMS',
  whatsapp: 'WhatsApp Business',
};

const TRIGGER_LABELS: Record<MarketingWorkflowTrigger, string> = {
  new_lead: 'New Lead Detected',
  unanswered_estimate: 'Unanswered Estimate',
  completed_job: 'Job Completed',
  maintenance_due: 'Maintenance Due',
};

const ACTION_LABELS: Record<MarketingWorkflowAction, string> = {
  create_reminder: 'Create Reminder',
  create_task: 'Create Follow-Up Task',
  generate_draft: 'Generate Draft Message',
};

export function MarketingView({
  org,
  role,
  customers,
  leads,
  getIdToken,
  onToast,
}: MarketingViewProps) {
  const [tab, setTab] = useState<MarketingTab>('overview');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<MarketingOverviewResponse | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Campaign modal state
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<MarketingCampaign | null>(null);
  const [cmpName, setCmpName] = useState('');
  const [cmpDescription, setCmpDescription] = useState('');
  const [cmpType, setCmpType] = useState<MarketingCampaignType>('seasonal_reminder');
  const [cmpChannel, setCmpChannel] = useState<MarketingChannel>('email');
  const [cmpSegmentId, setCmpSegmentId] = useState('');
  const [cmpRule, setCmpRule] = useState<MarketingSegmentRule>('all_customers');
  const [cmpSubject, setCmpSubject] = useState('');
  const [cmpBody, setCmpBody] = useState('');
  const [cmpWaTemplate, setCmpWaTemplate] = useState('');
  const [cmpSchedule, setCmpSchedule] = useState('');
  const [cmpTag, setCmpTag] = useState('');
  const [savingCampaign, setSavingCampaign] = useState(false);

  // Segment modal & preview state
  const [segmentModalOpen, setSegmentModalOpen] = useState(false);
  const [segName, setSegName] = useState('');
  const [segDescription, setSegDescription] = useState('');
  const [segRule, setSegRule] = useState<MarketingSegmentRule>('all_customers');
  const [segServiceKw, setSegServiceKw] = useState('');
  const [segAreaKw, setSegAreaKw] = useState('');
  const [segInactiveDays, setSegInactiveDays] = useState('90');
  const [savingSegment, setSavingSegment] = useState(false);
  const [previewMembers, setPreviewMembers] = useState<MarketingAudienceMember[] | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewTotal, setPreviewTotal] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Workflow modal state
  const [workflowModalOpen, setWorkflowModalOpen] = useState(false);
  const [wfName, setWfName] = useState('');
  const [wfDesc, setWfDesc] = useState('');
  const [wfTrigger, setWfTrigger] = useState<MarketingWorkflowTrigger>('new_lead');
  const [wfDelayDays, setWfDelayDays] = useState('1');
  const [wfMinDaysSince, setWfMinDaysSince] = useState('0');
  const [wfServiceKw, setWfServiceKw] = useState('');
  const [wfAreaKw, setWfAreaKw] = useState('');
  const [wfAction, setWfAction] = useState<MarketingWorkflowAction>('generate_draft');
  const [wfChannel, setWfChannel] = useState<MarketingChannel>('email');
  const [wfMaxItems, setWfMaxItems] = useState('15');
  const [wfActive, setWfActive] = useState(true);
  const [savingWorkflow, setSavingWorkflow] = useState(false);

  // AI Draft state
  const [aiContentType, setAiContentType] = useState<MarketingAiContentType>('customer_followup');
  const [aiChannel, setAiChannel] = useState<MarketingChannel>('email');
  const [aiInstructions, setAiInstructions] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);

  // Message review modal state
  const [reviewingMsg, setReviewingMsg] = useState<MarketingMessage | null>(null);
  const [reviewSubject, setReviewSubject] = useState('');
  const [reviewBody, setReviewBody] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  // Consent editor state
  const [consentFilter, setConsentFilter] = useState<'all' | 'customer' | 'lead'>('all');
  const [consentSearch, setConsentSearch] = useState('');
  const [editingPref, setEditingPref] = useState<{
    contactType: 'customer' | 'lead';
    contactId: string;
    displayName: string;
    email: string;
    phone: string;
    emailConsent: MarketingConsentState;
    smsConsent: MarketingConsentState;
    whatsappConsent: MarketingConsentState;
    suppressed: boolean;
    suppressionReason: string;
    consentSource: string;
    jurisdictionNote: string;
  } | null>(null);
  const [savingPref, setSavingPref] = useState(false);

  const allowedManage = canManageMarketing(role);
  const allowedApprove = canApproveAndSendMarketing(role);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired. Please sign in again.');
      const res = await fetchMarketingOverview(token, org.id);
      setData(res);
    } catch (err) {
      setLoadError(extractFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [getIdToken, org.id]);

  useEffect(() => {
    if (allowedManage) {
      void loadOverview();
    } else {
      setLoading(false);
    }
  }, [allowedManage, loadOverview]);

  const prefMap = useMemo(() => {
    const map = new Map<string, MarketingPreference>();
    for (const p of data?.preferences || []) {
      map.set(`${p.contactType}:${p.contactId}`, p);
    }
    return map;
  }, [data?.preferences]);

  const combinedContacts = useMemo(() => {
    const items: Array<{
      contactType: 'customer' | 'lead';
      contactId: string;
      displayName: string;
      email: string;
      phone: string;
      pref?: MarketingPreference;
    }> = [];
    for (const c of customers) {
      items.push({
        contactType: 'customer',
        contactId: c.id,
        displayName: c.name,
        email: c.email || '',
        phone: c.phone || '',
        pref: prefMap.get(`customer:${c.id}`),
      });
    }
    for (const l of leads) {
      items.push({
        contactType: 'lead',
        contactId: l.id,
        displayName: l.name,
        email: l.email || '',
        phone: l.phone || '',
        pref: prefMap.get(`lead:${l.id}`),
      });
    }
    const q = consentSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (consentFilter !== 'all' && item.contactType !== consentFilter) return false;
      if (!q) return true;
      return (
        item.displayName.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q)
      );
    });
  }, [customers, leads, prefMap, consentFilter, consentSearch]);

  if (!allowedManage) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h2 className="text-base font-semibold text-[#09172D]">Manager Access Required</h2>
        <p className="text-sm text-slate-600 mt-1">
          Marketing campaigns, audience segmentation, and communication consent controls are restricted to Owners, Administrators, and Managers.
        </p>
      </div>
    );
  }

  function openNewCampaign() {
    setEditingCampaign(null);
    setCmpName('');
    setCmpDescription('');
    setCmpType('seasonal_reminder');
    setCmpChannel('email');
    setCmpSegmentId('');
    setCmpRule('all_customers');
    setCmpSubject('');
    setCmpBody('');
    setCmpWaTemplate('');
    setCmpSchedule('');
    setCmpTag('');
    setCampaignModalOpen(true);
  }

  function openEditCampaign(c: MarketingCampaign) {
    setEditingCampaign(c);
    setCmpName(c.name);
    setCmpDescription(c.description);
    setCmpType(c.campaignType);
    setCmpChannel(c.channel);
    setCmpSegmentId(c.segmentId || '');
    setCmpRule(c.audienceRule);
    setCmpSubject(c.subject);
    setCmpBody(c.messageBody);
    setCmpWaTemplate(c.whatsappTemplateName || '');
    setCmpSchedule(c.scheduledForIso ? c.scheduledForIso.slice(0, 16) : '');
    setCmpTag(c.attributionTag || '');
    setCampaignModalOpen(true);
  }

  async function handleSaveCampaign(e: React.FormEvent) {
    e.preventDefault();
    setSavingCampaign(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const selectedSeg = data?.segments.find((s) => s.id === cmpSegmentId);
      const scheduledForIso = cmpSchedule ? new Date(cmpSchedule).toISOString() : undefined;

      if (editingCampaign) {
        await updateMarketingCampaignOnServer(token, editingCampaign.id, {
          name: cmpName.trim(),
          description: cmpDescription.trim(),
          subject: cmpSubject.trim() || cmpName.trim(),
          messageBody: cmpBody.trim(),
          channel: cmpChannel,
          audienceRule: selectedSeg?.rule || cmpRule,
          whatsappTemplateName: cmpChannel === 'whatsapp' ? cmpWaTemplate.trim() : undefined,
          scheduledForIso,
        });
        onToast('success', 'Campaign updated. Content changes require re-approval before sending.');
      } else {
        await createMarketingCampaignOnServer(token, {
          orgId: org.id,
          name: cmpName.trim(),
          description: cmpDescription.trim(),
          campaignType: cmpType,
          channel: cmpChannel,
          segmentId: selectedSeg?.id,
          segmentName: selectedSeg?.name,
          audienceRule: selectedSeg?.rule || cmpRule,
          subject: cmpSubject.trim() || cmpName.trim(),
          messageBody: cmpBody.trim(),
          whatsappTemplateName: cmpChannel === 'whatsapp' ? cmpWaTemplate.trim() : undefined,
          scheduledForIso,
          attributionTag: cmpTag.trim() || undefined,
        });
        onToast('success', 'Campaign created in Pending Review state.');
      }
      setCampaignModalOpen(false);
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSavingCampaign(false);
    }
  }

  async function handleCampaignDecision(c: MarketingCampaign, decision: 'Approved' | 'Rejected') {
    setBusyId(c.id);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await approveMarketingCampaignOnServer(token, c.id, decision);
      onToast('success', `Campaign "${c.name}" marked ${decision}.`);
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCampaignStatus(c: MarketingCampaign, status: MarketingCampaignStatus) {
    setBusyId(c.id);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await updateMarketingCampaignOnServer(token, c.id, { status });
      onToast('info', `Campaign status changed to ${status}.`);
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendCampaign(c: MarketingCampaign) {
    setBusyId(c.id);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await sendMarketingCampaignOnServer(token, c.id);
      onToast(
        res.acceptedCount > 0 ? 'success' : 'info',
        `${c.name}: ${res.acceptedCount} accepted, ${res.skippedCount} skipped (consent/suppression), ${res.duplicateCount} duplicate(s) blocked, ${res.failedCount} failed.`
      );
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateSegment(e: React.FormEvent) {
    e.preventDefault();
    setSavingSegment(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await createMarketingSegmentOnServer(token, {
        orgId: org.id,
        name: segName.trim(),
        description: segDescription.trim(),
        rule: segRule,
        serviceKeyword: segServiceKw.trim() || undefined,
        areaKeyword: segAreaKw.trim() || undefined,
        inactiveDaysThreshold: Number(segInactiveDays) > 0 ? Number(segInactiveDays) : undefined,
      });
      onToast('success', 'Audience segment saved.');
      setSegmentModalOpen(false);
      setSegName('');
      setSegDescription('');
      setSegServiceKw('');
      setSegAreaKw('');
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSavingSegment(false);
    }
  }

  async function handlePreviewSegment(payload: {
    title: string;
    rule: MarketingSegmentRule;
    serviceKeyword?: string;
    areaKeyword?: string;
    inactiveDaysThreshold?: number;
  }) {
    setPreviewLoading(true);
    setPreviewTitle(payload.title);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await previewMarketingSegmentOnServer(token, {
        orgId: org.id,
        rule: payload.rule,
        serviceKeyword: payload.serviceKeyword,
        areaKeyword: payload.areaKeyword,
        inactiveDaysThreshold: payload.inactiveDaysThreshold,
      });
      setPreviewTotal(res.total);
      setPreviewMembers(res.members);
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleSaveWorkflow(e: React.FormEvent) {
    e.preventDefault();
    setSavingWorkflow(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const clampedMax = Math.min(MAX_WORKFLOW_ITEMS_PER_RUN, Math.max(1, Number(wfMaxItems) || 15));
      await createMarketingWorkflowOnServer(token, {
        orgId: org.id,
        name: wfName.trim(),
        description: wfDesc.trim(),
        trigger: wfTrigger,
        conditions: {
          minDaysSince: Math.max(0, Number(wfMinDaysSince) || 0),
          requireConsent: true,
          excludeSuppressed: true,
          serviceKeyword: wfServiceKw.trim() || undefined,
          areaKeyword: wfAreaKw.trim() || undefined,
        },
        delayDays: Math.max(0, Number(wfDelayDays) || 0),
        action: wfAction,
        channel: wfChannel,
        active: wfActive,
        maxItemsPerRun: clampedMax,
      });
      onToast('success', 'Follow-up workflow created (approval-gated).');
      setWorkflowModalOpen(false);
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSavingWorkflow(false);
    }
  }

  async function handleToggleWorkflow(wfId: string, nextActive: boolean) {
    setBusyId(wfId);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await updateMarketingWorkflowOnServer(token, wfId, { active: nextActive });
      onToast('info', nextActive ? 'Workflow activated.' : 'Workflow paused.');
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunWorkflow(wfId: string) {
    setBusyId(wfId);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await runMarketingWorkflowOnServer(token, wfId);
      onToast('success', res.summary);
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleGenerateAiDraft(e: React.FormEvent) {
    e.preventDefault();
    setAiGenerating(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await generateMarketingAiDraftOnServer(token, {
        orgId: org.id,
        contentType: aiContentType,
        channel: aiChannel,
        instructions: aiInstructions.trim() || undefined,
      });
      onToast('success', 'AI draft created and placed in the review queue.');
      setAiInstructions('');
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setAiGenerating(false);
    }
  }

  async function handleReviewDecision(decision: 'Approved' | 'Rejected') {
    if (!reviewingMsg) return;
    setReviewBusy(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await reviewMarketingMessageOnServer(token, reviewingMsg.id, {
        decision,
        subject: reviewSubject.trim(),
        body: reviewBody.trim(),
      });
      onToast('success', `Message marked ${decision}.`);
      setReviewingMsg(null);
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setReviewBusy(false);
    }
  }

  async function handleSendQueuedMessage(msg: MarketingMessage) {
    setBusyId(msg.id);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await sendMarketingMessageOnServer(token, msg.id);
      onToast(
        res.deliveryStatus === 'Accepted' ? 'success' : 'info',
        res.failureReason
          ? `${res.deliveryStatus}: ${res.failureReason}`
          : `Provider status: ${res.deliveryStatus}`
      );
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleSavePreference(e: React.FormEvent) {
    e.preventDefault();
    if (!editingPref) return;
    setSavingPref(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await updateMarketingPreferenceOnServer(token, {
        orgId: org.id,
        ...editingPref,
      });
      onToast('success', `Saved consent preferences for ${editingPref.displayName}.`);
      setEditingPref(null);
      await loadOverview();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSavingPref(false);
    }
  }

  const analytics = data?.analytics;
  const channels = data?.channels || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#09172D] tracking-tight">
            Marketing Automation & Retention
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Consent-first campaigns, CRM audience segments, approval-gated follow-up workflows, and honest delivery reporting.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openNewCampaign}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg hover:bg-[#0669c2] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Campaign
          </button>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="border-b border-slate-200 overflow-x-auto">
        <nav className="flex items-center gap-1 min-w-max">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            const pendingCount =
              t.id === 'queue' ? analytics?.pendingApprovalDrafts || 0 : 0;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#087FE8] text-[#087FE8]'
                    : 'border-transparent text-slate-600 hover:text-[#09172D]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {pendingCount > 0 && (
                  <span className="text-[11px] font-bold text-[#087FE8] tabular-nums">
                    ({pendingCount})
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {loadError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* OVERVIEW */}
          {tab === 'overview' && analytics && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard
                  label="Total Campaigns"
                  value={String(analytics.totalCampaigns)}
                  meta={`${analytics.activeCampaigns} active/scheduled · ${analytics.draftCampaigns} draft`}
                />
                <MetricCard
                  label="Pending Draft Reviews"
                  value={String(analytics.pendingApprovalDrafts)}
                  meta="Human review required before sending"
                />
                <MetricCard
                  label="Leads Attributed"
                  value={String(analytics.leadsAttributedToCampaigns)}
                  meta={`${analytics.repeatCustomerEnquiries} repeat customer enquiries`}
                />
                <MetricCard
                  label="Tracked Consent"
                  value={`${analytics.optedInEmailCount} / ${analytics.totalContactsTracked}`}
                  meta={`Email opted-in · ${analytics.suppressedOrUnsubscribedCount} suppressed/opted-out`}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Honest Delivery Breakdown */}
                <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
                  <h2 className="text-sm font-semibold text-[#09172D]">Delivery & Engagement Breakdown</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Real organization records only. Accepted means handed to the provider API; Delivered/Opened require webhook confirmation.
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 pt-4 border-t border-slate-100">
                    <div>
                      <p className="text-xs text-slate-500">Attempted</p>
                      <p className="text-2xl font-bold text-[#09172D] tabular-nums mt-0.5">
                        {analytics.messagesAttempted}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Provider Accepted</p>
                      <p className="text-2xl font-bold text-[#087FE8] tabular-nums mt-0.5">
                        {analytics.providerAccepted}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Confirmed Delivered</p>
                      <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-0.5">
                        {analytics.providerConfirmedDelivered}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Skipped (Compliance)</p>
                      <p className="text-2xl font-bold text-slate-700 tabular-nums mt-0.5">
                        {analytics.skippedComplianceCount}
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                    <span>Bounced: {analytics.bouncedCount}</span>
                    <span>·</span>
                    <span>Opened: {analytics.openedCount}</span>
                    <span>·</span>
                    <span>Replied: {analytics.repliedCount}</span>
                    <span>·</span>
                    <span>Failed: {analytics.failedCount}</span>
                  </div>
                </div>

                {/* Channel Providers */}
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h2 className="text-sm font-semibold text-[#09172D]">Communication Channels</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Server-side credentials only. Unconfigured channels will not simulate sends.
                  </p>
                  <div className="divide-y divide-slate-100 mt-3">
                    {channels.map((ch) => (
                      <div key={ch.channel} className="py-3 first:pt-1 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#09172D]">{ch.label}</span>
                          <span
                            className={`text-[11px] font-semibold ${
                              ch.configured ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {ch.configured ? ch.provider : 'Not Configured'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{ch.note}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Global Compliance Notice */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                <Globe className="w-4 h-4 text-[#087FE8] shrink-0 mt-0.5" />
                <div className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-[#09172D]">Global privacy & marketing compliance:</span>{' '}
                  Laws governing consent, sender identification, quiet hours, and opt-outs vary by jurisdiction (for example GDPR/ePrivacy, UK PECR, CASL, CAN-SPAM, TCPA, Kenya DPA, or Australia Spam Act). Only send to contacts with verified permission applicable to your operating region. Financial amounts and invoice numbers are omitted from marketing messages automatically.
                </div>
              </div>
            </div>
          )}

          {/* CAMPAIGNS */}
          {tab === 'campaigns' && (
            <div className="space-y-4">
              {(!data?.campaigns || data.campaigns.length === 0) ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
                  <Mail className="w-8 h-8 text-slate-300 mx-auto mb-3" />
                  <h3 className="text-sm font-semibold text-[#09172D]">No campaigns yet</h3>
                  <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                    Create a seasonal reminder, announcement, maintenance notice, or lead follow-up campaign. All campaigns start in Pending Review.
                  </p>
                  <button
                    type="button"
                    onClick={openNewCampaign}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg hover:bg-[#0669c2] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Create First Campaign
                  </button>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Campaign</th>
                          <th className="px-4 py-3 font-semibold">Channel & Audience</th>
                          <th className="px-4 py-3 font-semibold">Approval</th>
                          <th className="px-4 py-3 font-semibold">Status & Delivery</th>
                          <th className="px-4 py-3 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.campaigns.map((c) => {
                          const chConfigured = channels.find((ch) => ch.channel === c.channel)?.configured;
                          const typeLabel =
                            MARKETING_CAMPAIGN_TYPES.find((t) => t.id === c.campaignType)?.label || c.campaignType;
                          return (
                            <tr key={c.id} className="hover:bg-slate-50/60">
                              <td className="px-4 py-3.5 align-top">
                                <p className="font-semibold text-[#09172D]">{c.name}</p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  {typeLabel}
                                  {c.attributionTag ? ` · tag: ${c.attributionTag}` : ''}
                                </p>
                                {c.description && (
                                  <p className="text-[11px] text-slate-600 mt-1 line-clamp-2 max-w-sm">
                                    {c.description}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-3.5 align-top text-slate-600">
                                <p className="font-medium text-[#09172D]">{CHANNEL_LABELS[c.channel]}</p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  {c.segmentName || c.audienceRule.replace(/_/g, ' ')}
                                </p>
                                {!chConfigured && (
                                  <p className="text-[11px] text-amber-700 mt-0.5">Provider not configured</p>
                                )}
                              </td>
                              <td className="px-4 py-3.5 align-top">
                                <span
                                  className={`font-semibold ${
                                    c.approvalStatus === 'Approved'
                                      ? 'text-emerald-700'
                                      : c.approvalStatus === 'Rejected'
                                      ? 'text-red-700'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  {c.approvalStatus}
                                </span>
                                {c.approvedByName && (
                                  <p className="text-[11px] text-slate-500 mt-0.5">by {c.approvedByName}</p>
                                )}
                              </td>
                              <td className="px-4 py-3.5 align-top text-slate-600">
                                <p className="font-medium text-[#09172D]">{c.status}</p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  Delivery: {c.deliveryStatus}
                                </p>
                                {c.scheduledForIso && (
                                  <p className="text-[11px] text-slate-500 mt-0.5">
                                    Scheduled: {c.scheduledForIso.slice(0, 16).replace('T', ' ')}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-3.5 align-top text-right">
                                <div className="inline-flex flex-wrap justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openEditCampaign(c)}
                                    className="px-2.5 py-1 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-100 cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                  {allowedApprove && c.approvalStatus !== 'Approved' && (
                                    <button
                                      type="button"
                                      disabled={busyId === c.id}
                                      onClick={() => void handleCampaignDecision(c, 'Approved')}
                                      className="px-2.5 py-1 border border-emerald-200 text-emerald-700 rounded-md hover:bg-emerald-50 disabled:opacity-50 cursor-pointer"
                                    >
                                      Approve
                                    </button>
                                  )}
                                  {allowedApprove && c.approvalStatus === 'Pending Review' && (
                                    <button
                                      type="button"
                                      disabled={busyId === c.id}
                                      onClick={() => void handleCampaignDecision(c, 'Rejected')}
                                      className="px-2.5 py-1 border border-red-200 text-red-700 rounded-md hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                                    >
                                      Reject
                                    </button>
                                  )}
                                  {c.status !== 'Paused' && c.status !== 'Archived' && (
                                    <button
                                      type="button"
                                      disabled={busyId === c.id}
                                      onClick={() => void handleCampaignStatus(c, 'Paused')}
                                      className="px-2 py-1 border border-slate-200 text-slate-600 rounded-md hover:bg-slate-100 cursor-pointer"
                                      title="Pause campaign"
                                    >
                                      <Pause className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {c.status === 'Paused' && (
                                    <button
                                      type="button"
                                      disabled={busyId === c.id}
                                      onClick={() => void handleCampaignStatus(c, 'Scheduled')}
                                      className="px-2 py-1 border border-slate-200 text-slate-600 rounded-md hover:bg-slate-100 cursor-pointer"
                                      title="Resume / Schedule"
                                    >
                                      <Play className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {c.status !== 'Archived' && (
                                    <button
                                      type="button"
                                      disabled={busyId === c.id}
                                      onClick={() => void handleCampaignStatus(c, 'Archived')}
                                      className="px-2 py-1 border border-slate-200 text-slate-500 rounded-md hover:bg-slate-100 cursor-pointer"
                                      title="Archive campaign"
                                    >
                                      <Archive className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {allowedApprove && (
                                    <button
                                      type="button"
                                      disabled={busyId === c.id || c.approvalStatus !== 'Approved' || !chConfigured}
                                      onClick={() => void handleSendCampaign(c)}
                                      title={
                                        c.approvalStatus !== 'Approved'
                                          ? 'Approve campaign first'
                                          : !chConfigured
                                          ? 'Channel provider not configured on server'
                                          : 'Send bounded batch to opted-in contacts'
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#09172D] text-white rounded-md hover:bg-[#102746] disabled:opacity-40 cursor-pointer"
                                    >
                                      <Send className="w-3 h-3" />
                                      Send Batch
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SEGMENTS */}
          {tab === 'segments' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#09172D]">Reusable CRM Audience Segments</h2>
                  <p className="text-xs text-slate-500">
                    Computed dynamically from organization-scoped records. Invoice balances and account numbers are never exposed in messages.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSegmentModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg hover:bg-[#0669c2] cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Segment
                </button>
              </div>

              {(!data?.segments || data.segments.length === 0) ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                  <Filter className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-[#09172D]">No saved segments yet</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Save segments like New Leads, Completed Jobs, or HVAC Service Area to reuse across campaigns.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.segments.map((seg) => {
                    const counts = data.segmentCounts[seg.id] || { total: 0, emailEligible: 0, smsEligible: 0 };
                    const ruleMeta = MARKETING_SEGMENT_RULES.find((r) => r.id === seg.rule);
                    return (
                      <div key={seg.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                        <div>
                          <p className="text-sm font-semibold text-[#09172D]">{seg.name}</p>
                          <p className="text-[11px] text-[#087FE8] font-medium mt-0.5">{ruleMeta?.label || seg.rule}</p>
                          {seg.description && (
                            <p className="text-xs text-slate-600 mt-2">{seg.description}</p>
                          )}
                          {(seg.serviceKeyword || seg.areaKeyword) && (
                            <p className="text-[11px] text-slate-500 mt-2">
                              {seg.serviceKeyword ? `Service: "${seg.serviceKeyword}"` : ''}
                              {seg.serviceKeyword && seg.areaKeyword ? ' · ' : ''}
                              {seg.areaKeyword ? `Area: "${seg.areaKeyword}"` : ''}
                            </p>
                          )}
                        </div>
                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                          <div className="text-[11px] text-slate-600 tabular-nums">
                            <span className="font-semibold text-[#09172D]">{counts.total}</span> matched ·{' '}
                            <span>{counts.emailEligible} email ok</span> ·{' '}
                            <span>{counts.smsEligible} SMS ok</span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handlePreviewSegment({
                                title: seg.name,
                                rule: seg.rule,
                                serviceKeyword: seg.serviceKeyword,
                                areaKeyword: seg.areaKeyword,
                                inactiveDaysThreshold: seg.inactiveDaysThreshold,
                              })
                            }
                            className="text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer shrink-0"
                          >
                            Preview
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Live Preview Table */}
              {(previewLoading || previewMembers !== null) && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#09172D]">
                        Audience Preview: {previewTitle}
                      </h3>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {previewLoading ? 'Resolving CRM records...' : `${previewTotal} matching contact(s) (showing up to 100)`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewMembers(null)}
                      className="p-1.5 text-slate-400 hover:text-[#09172D] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {!previewLoading && previewMembers && previewMembers.length === 0 ? (
                    <p className="p-6 text-xs text-slate-500 text-center">No contacts currently match this segment rule.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="px-4 py-2.5 font-semibold">Contact</th>
                            <th className="px-4 py-2.5 font-semibold">Match Reason</th>
                            <th className="px-4 py-2.5 font-semibold">Email</th>
                            <th className="px-4 py-2.5 font-semibold">SMS</th>
                            <th className="px-4 py-2.5 font-semibold">WhatsApp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(previewMembers || []).map((m) => (
                            <tr key={`${m.contactType}:${m.contactId}`}>
                              <td className="px-4 py-2.5">
                                <p className="font-medium text-[#09172D]">{m.name}</p>
                                <p className="text-[11px] text-slate-500">
                                  {m.contactType} {m.email ? `· ${m.email}` : ''}
                                </p>
                              </td>
                              <td className="px-4 py-2.5 text-slate-600">{m.reason}</td>
                              <td className="px-4 py-2.5">
                                <ConsentText state={m.suppressed ? 'suppressed' : m.emailConsent} />
                              </td>
                              <td className="px-4 py-2.5">
                                <ConsentText state={m.suppressed ? 'suppressed' : m.smsConsent} />
                              </td>
                              <td className="px-4 py-2.5">
                                <ConsentText state={m.suppressed ? 'suppressed' : m.whatsappConsent} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* WORKFLOWS */}
          {tab === 'workflows' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#09172D]">Visual Follow-Up Workflow Builder</h2>
                  <p className="text-xs text-slate-500">
                    Workflows create reminders, tasks, or draft messages only — never automatic sends. Capped at {MAX_WORKFLOW_ITEMS_PER_RUN} items per run.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setWfName('');
                    setWfDesc('');
                    setWfTrigger('new_lead');
                    setWfDelayDays('1');
                    setWfMinDaysSince('0');
                    setWfServiceKw('');
                    setWfAreaKw('');
                    setWfAction('generate_draft');
                    setWfChannel('email');
                    setWfMaxItems('15');
                    setWfActive(true);
                    setWorkflowModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg hover:bg-[#0669c2] cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Workflow
                </button>
              </div>

              {/* Predefined templates */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h3 className="text-xs font-semibold text-[#09172D] uppercase tracking-wider mb-3">
                  Predefined Templates
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  {PREDEFINED_WORKFLOW_TEMPLATES.map((tpl) => (
                    <div key={tpl.name} className="border border-slate-200 rounded-lg p-3.5 flex flex-col justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-[#09172D]">{tpl.name}</p>
                        <p className="text-[11px] text-slate-500 mt-1">{tpl.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setWfName(tpl.name);
                          setWfDesc(tpl.description);
                          setWfTrigger(tpl.trigger);
                          setWfDelayDays(String(tpl.delayDays));
                          setWfMinDaysSince(String(tpl.minDaysSince));
                          setWfAction(tpl.action);
                          setWfChannel(tpl.channel);
                          setWfMaxItems('15');
                          setWfActive(true);
                          setWorkflowModalOpen(true);
                        }}
                        className="text-xs font-semibold text-[#087FE8] hover:underline text-left cursor-pointer"
                      >
                        Use template
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Saved Workflows as Visual Step Pipelines */}
              {(!data?.workflows || data.workflows.length === 0) ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                  <GitBranch className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-[#09172D]">No active workflows configured</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Load one of the templates above to start generating approval-gated follow-up drafts.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {data.workflows.map((wf) => (
                    <div key={wf.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold text-[#09172D]">{wf.name}</h3>
                            <span
                              className={`text-[11px] font-semibold ${
                                wf.active ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              · {wf.active ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                          {wf.description && (
                            <p className="text-xs text-slate-500 mt-0.5">{wf.description}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === wf.id}
                            onClick={() => void handleToggleWorkflow(wf.id, !wf.active)}
                            className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            {wf.active ? 'Pause' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === wf.id || !wf.active}
                            onClick={() => void handleRunWorkflow(wf.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#09172D] text-white rounded-lg hover:bg-[#102746] disabled:opacity-40 cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            Run Now (Create Drafts)
                          </button>
                        </div>
                      </div>

                      {/* Visual Pipeline Steps */}
                      <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2">
                        <WorkflowStepCard
                          step="1. Trigger"
                          value={TRIGGER_LABELS[wf.trigger]}
                        />
                        <ArrowRight className="w-4 h-4 text-slate-300 shrink-0 hidden lg:block" />
                        <WorkflowStepCard
                          step="2. Conditions"
                          value={`>= ${wf.conditions.minDaysSince}d · Consent checked · Suppressed excluded`}
                        />
                        <ArrowRight className="w-4 h-4 text-slate-300 shrink-0 hidden lg:block" />
                        <WorkflowStepCard
                          step="3. Delay"
                          value={`${wf.delayDays} day(s) · Cap ${wf.maxItemsPerRun}/run`}
                        />
                        <ArrowRight className="w-4 h-4 text-slate-300 shrink-0 hidden lg:block" />
                        <WorkflowStepCard
                          step="4. Action"
                          value={`${ACTION_LABELS[wf.action]} (${CHANNEL_LABELS[wf.channel]})`}
                        />
                        <ArrowRight className="w-4 h-4 text-slate-300 shrink-0 hidden lg:block" />
                        <WorkflowStepCard
                          step="5. Gate"
                          value="Approval Required (Locked ON)"
                        />
                      </div>

                      {wf.lastRunSummary && (
                        <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <Clock className="w-3 h-3" />
                          Last run {wf.lastRunAtIso ? `(${wf.lastRunAtIso.slice(0, 16).replace('T', ' ')})` : ''}:{' '}
                          {wf.lastRunSummary}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* AI & REVIEW QUEUE */}
          {tab === 'queue' && (
            <div className="space-y-6">
              {/* AI Generator */}
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#09172D] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#087FE8]" />
                      AI Marketing Draft Assistant
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Generates drafts strictly from verified business profile details. Never invents discounts, prices, licenses, testimonials, or guarantees. All outputs require human review.
                    </p>
                  </div>
                  {!data?.aiConfigured && (
                    <span className="text-[11px] font-semibold text-amber-700 shrink-0">
                      GEMINI_API_KEY not set
                    </span>
                  )}
                </div>

                {!data?.aiConfigured && (
                  <div className="mt-3 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                    The AI draft generator requires <code className="font-mono">GEMINI_API_KEY</code> on the server. You can still review and approve workflow-generated drafts below.
                  </div>
                )}

                <form onSubmit={(e) => void handleGenerateAiDraft(e)} className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">Content Type</label>
                    <select
                      value={aiContentType}
                      onChange={(e) => setAiContentType(e.target.value as MarketingAiContentType)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {MARKETING_AI_CONTENT_TYPES.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">Channel</label>
                    <select
                      value={aiChannel}
                      onChange={(e) => setAiChannel(e.target.value as MarketingChannel)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="email">Email</option>
                      <option value="sms">SMS</option>
                      <option value="whatsapp">WhatsApp Business</option>
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Verified Instructions (do not ask AI to invent offers or guarantees)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        value={aiInstructions}
                        onChange={(e) => setAiInstructions(e.target.value)}
                        placeholder="e.g. Remind past cooling customers that spring check-ups can be scheduled by replying."
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      />
                      <button
                        type="submit"
                        disabled={aiGenerating || !data?.aiConfigured}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg hover:bg-[#0669c2] disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {aiGenerating ? 'Drafting...' : 'Generate Draft'}
                      </button>
                    </div>
                  </div>
                </form>
              </div>

              {/* Message Review Queue */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-[#09172D]">Review & Send Queue</h3>
                    <p className="text-xs text-slate-500">
                      Every draft, reminder, task, and campaign message log with truthful delivery status.
                    </p>
                  </div>
                </div>
                {(!data?.messages || data.messages.length === 0) ? (
                  <div className="p-8 text-center">
                    <MessageSquare className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                    <p className="text-xs text-slate-500">No drafts or message logs yet.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {data.messages.map((m) => {
                      const isSendable =
                        allowedApprove &&
                        m.approvalStatus === 'Approved' &&
                        m.contactId !== 'ai_review_draft' &&
                        m.deliveryStatus !== 'Accepted' &&
                        m.deliveryStatus !== 'Delivered';
                      return (
                        <div key={m.id} className="p-4 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span className="font-semibold text-[#09172D]">{m.subject}</span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-600">{m.recipientName}</span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-500">{CHANNEL_LABELS[m.channel]}</span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-500">{m.messageKind}</span>
                              {m.aiGenerated && (
                                <>
                                  <span className="text-slate-400">·</span>
                                  <span className="text-[#087FE8] font-medium">AI draft</span>
                                </>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 whitespace-pre-wrap line-clamp-3">
                              {m.body}
                            </p>
                            {m.reviewNotice && (
                              <p className="text-[11px] text-amber-700">{m.reviewNotice}</p>
                            )}
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              Approval:{' '}
                              <span
                                className={
                                  m.approvalStatus === 'Approved'
                                    ? 'text-emerald-700 font-semibold'
                                    : m.approvalStatus === 'Rejected'
                                    ? 'text-red-700 font-semibold'
                                    : 'text-amber-700 font-semibold'
                                }
                              >
                                {m.approvalStatus}
                              </span>{' '}
                              · Delivery: <span className="font-medium text-slate-700">{m.deliveryStatus}</span>
                              {m.providerMessageId ? ` · ID: ${m.providerMessageId}` : ''}
                              {m.failureReason ? ` · ${m.failureReason}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setReviewingMsg(m);
                                setReviewSubject(m.subject);
                                setReviewBody(m.body);
                              }}
                              className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Review / Edit
                            </button>
                            {isSendable && (
                              <button
                                type="button"
                                disabled={busyId === m.id}
                                onClick={() => void handleSendQueuedMessage(m)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#09172D] text-white rounded-lg hover:bg-[#102746] disabled:opacity-40 cursor-pointer"
                              >
                                <Send className="w-3 h-3" />
                                Send
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ANALYTICS */}
          {tab === 'analytics' && analytics && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard
                  label="Messages Attempted"
                  value={String(analytics.messagesAttempted)}
                  meta={`${analytics.failedCount} failed · ${analytics.skippedComplianceCount} compliance-skipped`}
                />
                <MetricCard
                  label="Provider Accepted"
                  value={String(analytics.providerAccepted)}
                  meta="Accepted by Resend/Twilio/Meta API"
                />
                <MetricCard
                  label="Confirmed Delivered"
                  value={String(analytics.providerConfirmedDelivered)}
                  meta={`Bounced: ${analytics.bouncedCount} · Opened: ${analytics.openedCount} · Replied: ${analytics.repliedCount}`}
                />
                <MetricCard
                  label="Rates (Real Only)"
                  value={analytics.unsubscribeRatePercent !== null ? `${analytics.unsubscribeRatePercent}%` : '—'}
                  meta={`Unsubscribe rate · Conversion: ${
                    analytics.campaignConversionRatePercent !== null
                      ? `${analytics.campaignConversionRatePercent}%`
                      : 'Unavailable'
                  }`}
                />
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <h2 className="text-sm font-semibold text-[#09172D]">Campaign Performance</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Attempted vs provider-accepted vs confirmed-delivered vs attributed leads.
                </p>

                {!analytics.hasMeasuredSends || analytics.campaignPerformance.length === 0 ? (
                  <div className="py-12 text-center">
                    <BarChart3 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-[#09172D]">No measured campaign sends yet</p>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                      Charts remain empty until real approved messages are sent through a configured provider or attributed leads are recorded.
                    </p>
                  </div>
                ) : (
                  <div className="h-72 mt-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.campaignPerformance}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="attempted" name="Attempted" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="accepted" name="Accepted" fill="#087FE8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="delivered" name="Delivered" fill="#059669" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="attributedLeads" name="Attributed Leads" fill="#09172D" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}

                <div className="mt-4 pt-3 border-t border-slate-100 space-y-1">
                  {analytics.notes.map((n) => (
                    <p key={n} className="text-[11px] text-slate-500">
                      • {n}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* CONSENT & LOGS */}
          {tab === 'consent' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#09172D]">
                      Communication Consent & Suppression List
                    </h2>
                    <p className="text-xs text-slate-500">
                      Explicit opt-in is required before outbound marketing sends. Unsubscribes and suppressions always take priority.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={consentFilter}
                      onChange={(e) => setConsentFilter(e.target.value as 'all' | 'customer' | 'lead')}
                      className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="all">All Contacts</option>
                      <option value="customer">Customers</option>
                      <option value="lead">Leads</option>
                    </select>
                    <input
                      value={consentSearch}
                      onChange={(e) => setConsentSearch(e.target.value)}
                      placeholder="Filter contacts..."
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-44"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Contact</th>
                        <th className="px-4 py-2.5 font-semibold">Email</th>
                        <th className="px-4 py-2.5 font-semibold">SMS</th>
                        <th className="px-4 py-2.5 font-semibold">WhatsApp</th>
                        <th className="px-4 py-2.5 font-semibold">Status</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Edit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {combinedContacts.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                            No matching customers or leads found.
                          </td>
                        </tr>
                      ) : (
                        combinedContacts.slice(0, 80).map((item) => {
                          const p = item.pref;
                          return (
                            <tr key={`${item.contactType}:${item.contactId}`}>
                              <td className="px-4 py-2.5">
                                <p className="font-medium text-[#09172D]">{item.displayName}</p>
                                <p className="text-[11px] text-slate-500">
                                  {item.contactType}
                                  {item.email ? ` · ${item.email}` : ''}
                                </p>
                              </td>
                              <td className="px-4 py-2.5">
                                <ConsentText state={p?.emailConsent || 'unknown'} />
                              </td>
                              <td className="px-4 py-2.5">
                                <ConsentText state={p?.smsConsent || 'unknown'} />
                              </td>
                              <td className="px-4 py-2.5">
                                <ConsentText state={p?.whatsappConsent || 'unknown'} />
                              </td>
                              <td className="px-4 py-2.5">
                                {p?.suppressed ? (
                                  <span className="font-semibold text-red-700">Suppressed</span>
                                ) : (
                                  <span className="text-slate-500">{p?.consentSource || 'Not recorded'}</span>
                                )}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingPref({
                                      contactType: item.contactType,
                                      contactId: item.contactId,
                                      displayName: item.displayName,
                                      email: item.email,
                                      phone: item.phone,
                                      emailConsent: p?.emailConsent || 'unknown',
                                      smsConsent: p?.smsConsent || 'unknown',
                                      whatsappConsent: p?.whatsappConsent || 'unknown',
                                      suppressed: Boolean(p?.suppressed),
                                      suppressionReason: p?.suppressionReason || '',
                                      consentSource: p?.consentSource || 'Manual Entry',
                                      jurisdictionNote: p?.jurisdictionNote || '',
                                    })
                                  }
                                  className="px-2.5 py-1 border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  Manage
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Audit Logs */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-[#09172D]">Immutable Marketing Audit Log</h3>
                  <p className="text-xs text-slate-500">
                    Append-only record of approvals, campaign attempts, workflow runs, AI drafts, consent changes, and unsubscribes.
                  </p>
                </div>
                {(!data?.auditLogs || data.auditLogs.length === 0) ? (
                  <p className="p-6 text-xs text-slate-500 text-center">No marketing audit entries yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                    {data.auditLogs.map((log) => (
                      <div key={log.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
                        <div className="min-w-0">
                          <span className="font-semibold text-[#09172D]">{log.summary}</span>
                          <p className="text-[11px] text-slate-500">
                            {log.actorName} ({log.actorRole}) · {log.action}
                          </p>
                        </div>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {log.createdAtIso ? log.createdAtIso.slice(0, 19).replace('T', ' ') : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Campaign Modal */}
      <Modal
        open={campaignModalOpen}
        title={editingCampaign ? 'Edit Campaign' : 'New Marketing Campaign'}
        subtitle="Content edits reset approval status to Pending Review"
        onClose={() => !savingCampaign && setCampaignModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={(e) => void handleSaveCampaign(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Campaign Name *</label>
              <input
                value={cmpName}
                onChange={(e) => setCmpName(e.target.value)}
                required
                placeholder="Spring Cooling Readiness Reminder"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Campaign Type</label>
              <select
                value={cmpType}
                onChange={(e) => setCmpType(e.target.value as MarketingCampaignType)}
                disabled={Boolean(editingCampaign)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
              >
                {MARKETING_CAMPAIGN_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Channel</label>
              <select
                value={cmpChannel}
                onChange={(e) => setCmpChannel(e.target.value as MarketingChannel)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="email">Email (Resend)</option>
                <option value="sms">SMS (Twilio)</option>
                <option value="whatsapp">WhatsApp Business (Approved Template)</option>
              </select>
            </div>
            {cmpChannel === 'whatsapp' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Approved Meta WhatsApp Template Name *
                </label>
                <input
                  value={cmpWaTemplate}
                  onChange={(e) => setCmpWaTemplate(e.target.value)}
                  required
                  placeholder="service_reminder_v1"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Saved Segment (optional)</label>
              <select
                value={cmpSegmentId}
                onChange={(e) => setCmpSegmentId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Use direct rule</option>
                {(data?.segments || []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            {!cmpSegmentId && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Audience Rule</label>
                <select
                  value={cmpRule}
                  onChange={(e) => setCmpRule(e.target.value as MarketingSegmentRule)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {MARKETING_SEGMENT_RULES.map((r) => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Schedule (optional)</label>
              <input
                type="datetime-local"
                value={cmpSchedule}
                onChange={(e) => setCmpSchedule(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            {!editingCampaign && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Attribution Tag</label>
                <input
                  value={cmpTag}
                  onChange={(e) => setCmpTag(e.target.value)}
                  placeholder="spring_ac_2027"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input
                value={cmpDescription}
                onChange={(e) => setCmpDescription(e.target.value)}
                placeholder="Internal note describing the campaign goal"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject / Heading *</label>
              <input
                value={cmpSubject}
                onChange={(e) => setCmpSubject(e.target.value)}
                required
                placeholder="Ready for seasonal service checkups?"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Message Body *</label>
              <textarea
                value={cmpBody}
                onChange={(e) => setCmpBody(e.target.value)}
                required
                rows={5}
                placeholder="Write a clear message without private financial figures. Email sends automatically include a one-click unsubscribe link."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCampaignModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCampaign}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg hover:bg-[#0669c2] disabled:opacity-50 cursor-pointer"
            >
              {savingCampaign ? 'Saving...' : editingCampaign ? 'Save Changes' : 'Create Campaign'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Segment Modal */}
      <Modal
        open={segmentModalOpen}
        title="Create Audience Segment"
        subtitle="Segments resolve dynamically from organization CRM data"
        onClose={() => !savingSegment && setSegmentModalOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={(e) => void handleCreateSegment(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Segment Name *</label>
            <input
              value={segName}
              onChange={(e) => setSegName(e.target.value)}
              required
              placeholder="North Metro Completed HVAC Jobs"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Rule</label>
            <select
              value={segRule}
              onChange={(e) => setSegRule(e.target.value as MarketingSegmentRule)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {MARKETING_SEGMENT_RULES.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              {MARKETING_SEGMENT_RULES.find((r) => r.id === segRule)?.description}
            </p>
          </div>
          {segRule === 'service_interest' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Service Keyword</label>
              <input
                value={segServiceKw}
                onChange={(e) => setSegServiceKw(e.target.value)}
                placeholder="HVAC"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          )}
          {segRule === 'service_area' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Area / City / Postal Keyword</label>
              <input
                value={segAreaKw}
                onChange={(e) => setSegAreaKw(e.target.value)}
                placeholder="Austin"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          )}
          {segRule === 'past_customers' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Inactive Threshold (days)</label>
              <input
                type="number"
                min={1}
                max={1825}
                value={segInactiveDays}
                onChange={(e) => setSegInactiveDays(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <input
              value={segDescription}
              onChange={(e) => setSegDescription(e.target.value)}
              placeholder="Optional description"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSegmentModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingSegment}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg hover:bg-[#0669c2] disabled:opacity-50 cursor-pointer"
            >
              {savingSegment ? 'Saving...' : 'Save Segment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Workflow Modal */}
      <Modal
        open={workflowModalOpen}
        title="Configure Follow-Up Workflow"
        subtitle="Generates reminders, tasks, or drafts only — human approval is locked ON"
        onClose={() => !savingWorkflow && setWorkflowModalOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveWorkflow(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Workflow Name *</label>
            <input
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              required
              placeholder="New Lead Follow-Up Reminder"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <input
              value={wfDesc}
              onChange={(e) => setWfDesc(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Trigger</label>
              <select
                value={wfTrigger}
                onChange={(e) => setWfTrigger(e.target.value as MarketingWorkflowTrigger)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(TRIGGER_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Action (No Auto-Send)</label>
              <select
                value={wfAction}
                onChange={(e) => setWfAction(e.target.value as MarketingWorkflowAction)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(ACTION_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Channel</label>
              <select
                value={wfChannel}
                onChange={(e) => setWfChannel(e.target.value as MarketingChannel)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="email">Email</option>
                <option value="sms">SMS</option>
                <option value="whatsapp">WhatsApp Business</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max Items / Run (hard cap {MAX_WORKFLOW_ITEMS_PER_RUN})
              </label>
              <input
                type="number"
                min={1}
                max={MAX_WORKFLOW_ITEMS_PER_RUN}
                value={wfMaxItems}
                onChange={(e) => setWfMaxItems(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Delay (days)</label>
              <input
                type="number"
                min={0}
                max={365}
                value={wfDelayDays}
                onChange={(e) => setWfDelayDays(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Min Age Condition (days)</label>
              <input
                type="number"
                min={0}
                max={730}
                value={wfMinDaysSince}
                onChange={(e) => setWfMinDaysSince(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Service Filter (optional)</label>
              <input
                value={wfServiceKw}
                onChange={(e) => setWfServiceKw(e.target.value)}
                placeholder="HVAC"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Area Filter (optional)</label>
              <input
                value={wfAreaKw}
                onChange={(e) => setWfAreaKw(e.target.value)}
                placeholder="Dallas"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Requires approval is locked ON. Suppressed and opted-out contacts are automatically excluded.
            </span>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={wfActive}
              onChange={(e) => setWfActive(e.target.checked)}
            />
            Activate workflow immediately
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setWorkflowModalOpen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingWorkflow}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg hover:bg-[#0669c2] disabled:opacity-50 cursor-pointer"
            >
              {savingWorkflow ? 'Saving...' : 'Save Workflow'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Review Message Modal */}
      <Modal
        open={Boolean(reviewingMsg)}
        title="Review Marketing Draft"
        subtitle={reviewingMsg ? `${reviewingMsg.recipientName} · ${CHANNEL_LABELS[reviewingMsg.channel]}` : ''}
        onClose={() => !reviewBusy && setReviewingMsg(null)}
        maxWidth="max-w-lg"
      >
        {reviewingMsg && (
          <div className="space-y-4">
            {reviewingMsg.reviewNotice && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                {reviewingMsg.reviewNotice}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <input
                value={reviewSubject}
                onChange={(e) => setReviewSubject(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Message Body</label>
              <textarea
                value={reviewBody}
                onChange={(e) => setReviewBody(e.target.value)}
                rows={7}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => void handleReviewDecision('Rejected')}
                className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold border border-red-200 text-red-700 rounded-lg hover:bg-red-50 disabled:opacity-50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Reject
              </button>
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => void handleReviewDecision('Approved')}
                className="inline-flex items-center gap-1 px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Approve Draft
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Consent Preference Modal */}
      <Modal
        open={Boolean(editingPref)}
        title={editingPref ? `Preferences: ${editingPref.displayName}` : 'Preferences'}
        subtitle="Record verifiable consent and suppression status"
        onClose={() => !savingPref && setEditingPref(null)}
        maxWidth="max-w-md"
      >
        {editingPref && (
          <form onSubmit={(e) => void handleSavePreference(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email Marketing Consent</label>
                <select
                  value={editingPref.emailConsent}
                  onChange={(e) =>
                    setEditingPref({ ...editingPref, emailConsent: e.target.value as MarketingConsentState })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="unknown">Unknown (blocked from marketing sends)</option>
                  <option value="opted_in">Opted In</option>
                  <option value="opted_out">Opted Out</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">SMS Marketing Consent</label>
                <select
                  value={editingPref.smsConsent}
                  onChange={(e) =>
                    setEditingPref({ ...editingPref, smsConsent: e.target.value as MarketingConsentState })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="unknown">Unknown (blocked)</option>
                  <option value="opted_in">Opted In</option>
                  <option value="opted_out">Opted Out</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">WhatsApp Consent</label>
                <select
                  value={editingPref.whatsappConsent}
                  onChange={(e) =>
                    setEditingPref({ ...editingPref, whatsappConsent: e.target.value as MarketingConsentState })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="unknown">Unknown (blocked)</option>
                  <option value="opted_in">Opted In</option>
                  <option value="opted_out">Opted Out</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-red-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={editingPref.suppressed}
                  onChange={(e) => setEditingPref({ ...editingPref, suppressed: e.target.checked })}
                />
                Place contact on organization suppression list
              </label>
              {editingPref.suppressed && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Suppression Reason</label>
                  <input
                    value={editingPref.suppressionReason}
                    onChange={(e) => setEditingPref({ ...editingPref, suppressionReason: e.target.value })}
                    placeholder="Customer requested do-not-contact"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Consent Source</label>
                <input
                  value={editingPref.consentSource}
                  onChange={(e) => setEditingPref({ ...editingPref, consentSource: e.target.value })}
                  placeholder="Website checkbox, signed form, verbal confirmation..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jurisdiction Note (optional)</label>
                <input
                  value={editingPref.jurisdictionNote}
                  onChange={(e) => setEditingPref({ ...editingPref, jurisdictionNote: e.target.value })}
                  placeholder="e.g. EU GDPR, UK PECR, Kenya DPA, US CAN-SPAM"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPref(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPref}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] rounded-lg hover:bg-[#0669c2] disabled:opacity-50 cursor-pointer"
              >
                {savingPref ? 'Saving...' : 'Save Preferences'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

function MetricCard({ label, value, meta }: { label: string; value: string; meta: string }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="text-2xl font-bold text-[#09172D] tabular-nums mt-1">{value}</p>
      <p className="text-[11px] text-slate-500 mt-1">{meta}</p>
    </div>
  );
}

function WorkflowStepCard({ step, value }: { step: string; value: string }) {
  return (
    <div className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{step}</p>
      <p className="text-xs font-medium text-[#09172D] mt-0.5 truncate" title={value}>
        {value}
      </p>
    </div>
  );
}

function ConsentText({ state }: { state: MarketingConsentState | 'suppressed' }) {
  if (state === 'suppressed') return <span className="font-semibold text-red-700">Suppressed</span>;
  if (state === 'opted_in') return <span className="font-semibold text-emerald-700">Opted In</span>;
  if (state === 'opted_out') return <span className="font-semibold text-red-700">Opted Out</span>;
  return <span className="text-slate-400">Unknown</span>;
}
