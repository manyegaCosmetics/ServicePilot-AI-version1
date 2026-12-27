import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  Gauge,
  History,
  Lightbulb,
  Lock,
  MessageSquarePlus,
  PenLine,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AI_REPORT_TYPES,
  AI_WRITING_TYPES,
  PROHIBITED_AI_CAPABILITIES,
} from '../../lib/aiContext';
import { formatCurrency } from '../../lib/format';
import {
  deleteAiConversation,
  executeConfirmedAiActionOnServer,
  fetchAiUsageOnServer,
  generateAiReportOnServer,
  generateAiWritingDraftOnServer,
  listAiConversations,
  saveAiConversation,
  sendAiChatOnServer,
  updateAiSettingsOnServer,
} from '../../services/firestoreService';
import type {
  AiActionProposal,
  AiConversation,
  AiMessage,
  AiReportResult,
  AiReportType,
  AiSettings,
  AiUsageLog,
  AiUsageSummary,
  AiWritingResult,
  AiWritingType,
  Appointment,
  AppSection,
  Customer,
  Estimate,
  Invoice,
  Job,
  Lead,
  Organization,
  OrgRole,
} from '../../types/domain';
import { ConfirmDialog, Modal } from '../BrandUI';

type AiTab = 'chat' | 'reports' | 'writing' | 'usage';

interface Props {
  org: Organization;
  userId: string;
  role: OrgRole;
  customers: Customer[];
  leads: Lead[];
  jobs: Job[];
  appointments: Appointment[];
  estimates: Estimate[];
  invoices: Invoice[];
  getIdToken: () => Promise<string | null>;
  refreshData: () => Promise<void>;
  onNavigate: (section: AppSection) => void;
}

const MANAGER_STARTER_QUESTIONS = [
  'What jobs are scheduled today?',
  'Which jobs are overdue?',
  'How many estimates are waiting for approval?',
  'Which customers have outstanding invoices?',
  'Summarize this week’s activities.',
  'Which leads require follow-up?',
  'What is my total outstanding balance?',
  'Summarize technician workload.',
];

const TECH_STARTER_QUESTIONS = [
  'What jobs are assigned to me today?',
  'Do I have any overdue assigned jobs?',
  'Summarize my current workload.',
  'Help me draft a polite appointment arrival update.',
];

function formatOutcomeStyle(outcome: string): string {
  if (outcome === 'success') return 'text-emerald-700 bg-emerald-50 border-emerald-200';
  if (outcome === 'blocked') return 'text-amber-700 bg-amber-50 border-amber-200';
  if (outcome === 'rate_limited') return 'text-orange-700 bg-orange-50 border-orange-200';
  return 'text-red-700 bg-red-50 border-red-200';
}

export function AiAssistantView({
  org,
  userId,
  role,
  customers,
  leads,
  jobs,
  appointments,
  estimates,
  invoices,
  getIdToken,
  refreshData,
  onNavigate,
}: Props) {
  const isAdmin = role === 'Owner' || role === 'Administrator';
  const isManagerPlus = isAdmin || role === 'Manager';
  const isTech = role === 'Technician';

  const [activeTab, setActiveTab] = useState<AiTab>('chat');
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [convLoading, setConvLoading] = useState(false);
  const [showHistoryMobile, setShowHistoryMobile] = useState(false);
  const [deleteTargetConv, setDeleteTargetConv] = useState<AiConversation | null>(null);

  const [input, setInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Action confirmation modal
  const [pendingAction, setPendingAction] = useState<{ messageId: string; action: AiActionProposal } | null>(null);
  const [executingAction, setExecutingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Reports tab
  const [selectedReport, setSelectedReport] = useState<AiReportType>('daily_operations');
  const [reportResult, setReportResult] = useState<AiReportResult | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  // Writing tab
  const [selectedWriting, setSelectedWriting] = useState<AiWritingType>(isTech ? 'job_completion_message' : 'customer_email');
  const [writingTone, setWritingTone] = useState<'professional' | 'friendly' | 'concise' | 'firm'>('professional');
  const [writingRecordId, setWritingRecordId] = useState('');
  const [writingInstructions, setWritingInstructions] = useState('');
  const [writingResult, setWritingResult] = useState<AiWritingResult | null>(null);
  const [writingLoading, setWritingLoading] = useState(false);
  const [writingError, setWritingError] = useState<string | null>(null);

  // Usage & limits tab
  const [usageSummary, setUsageSummary] = useState<AiUsageSummary | null>(null);
  const [usageLogs, setUsageLogs] = useState<AiUsageLog[]>([]);
  const [usageConfigured, setUsageConfigured] = useState<boolean>(true);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<AiSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  const loadConversations = useCallback(async () => {
    setConvLoading(true);
    try {
      const list = await listAiConversations(org.id, userId);
      setConversations(list);
    } finally {
      setConvLoading(false);
    }
  }, [org.id, userId]);

  const loadUsage = useCallback(async () => {
    setUsageLoading(true);
    setUsageError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await fetchAiUsageOnServer(token, org.id);
      setUsageConfigured(res.aiConfigured);
      setUsageSummary(res.summary);
      setUsageLogs(res.logs);
      setSettingsDraft(res.settings);
    } catch (err) {
      setUsageError(err instanceof Error ? err.message : 'Unable to load AI usage.');
    } finally {
      setUsageLoading(false);
    }
  }, [getIdToken, org.id]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (activeTab === 'usage') {
      void loadUsage();
    }
  }, [activeTab, loadUsage]);

  const handleNewConversation = () => {
    setActiveConvId(null);
    setMessages([]);
    setChatError(null);
    setInput('');
    setShowHistoryMobile(false);
  };

  const handleSelectConversation = (conv: AiConversation) => {
    setActiveConvId(conv.id);
    setMessages(conv.messages || []);
    setChatError(null);
    setShowHistoryMobile(false);
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const persistConversation = async (nextMessages: AiMessage[], existingId: string | null, firstQuestion?: string) => {
    try {
      const existingConv = existingId ? conversations.find((c) => c.id === existingId) : undefined;
      const title = existingConv?.title || (firstQuestion || nextMessages[0]?.content || 'Operations Chat').trim().slice(0, 60);
      const saved = await saveAiConversation({
        id: existingId || undefined,
        orgId: org.id,
        userId,
        title,
        messages: nextMessages,
        createdAtIso: existingConv?.createdAtIso,
      });
      setActiveConvId(saved.id);
      setConversations((prev) => {
        const rest = prev.filter((c) => c.id !== saved.id);
        return [saved, ...rest];
      });
    } catch {
      // Do not break chat UX if history save fails transiently
    }
  };

  const handleSendMessage = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (text.length < 2 || chatLoading) return;
    setChatError(null);
    setInput('');

    const userMsg: AiMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
      createdAtIso: new Date().toISOString(),
    };
    const nextWithUser = [...messages, userMsg];
    setMessages(nextWithUser);
    setChatLoading(true);

    try {
      const token = await getIdToken();
      if (!token) throw new Error('Your session expired. Please sign in again.');

      const res = await sendAiChatOnServer(token, {
        orgId: org.id,
        message: text,
        history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
      });

      const assistantMsg: AiMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: res.answer,
        facts: res.facts,
        recommendations: res.recommendations,
        followUpQuestions: res.followUpQuestions,
        proposedActions: res.proposedActions,
        dataSources: res.dataSources,
        hasDemoData: res.hasDemoData,
        blockedAction: res.blockedAction,
        usage: res.usage,
        createdAtIso: res.generatedAtIso,
      };
      if (res.usageSummary) setUsageSummary(res.usageSummary);
      const updated = [...nextWithUser, assistantMsg];
      setMessages(updated);
      await persistConversation(updated, activeConvId, text);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Unable to reach the AI Assistant.';
      setChatError(errMsg);
    } finally {
      setChatLoading(false);
    }
  };

  const handleConfirmExecuteAction = async () => {
    if (!pendingAction) return;
    setExecutingAction(true);
    setActionError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Your session expired. Please sign in again.');
      const res = await executeConfirmedAiActionOnServer(token, {
        orgId: org.id,
        actionType: pendingAction.action.type,
        confirmed: true,
        parameters: pendingAction.action.parameters,
      });

      const nextMessages = messages.map((m) => {
        if (m.id !== pendingAction.messageId) return m;
        return {
          ...m,
          proposedActions: (m.proposedActions || []).map((a) =>
            a.id === pendingAction.action.id
              ? {
                  ...a,
                  status: 'executed' as const,
                  resultSummary: res.resultSummary,
                  createdEntityId: res.createdEntityId,
                  createdEntityNumber: res.createdEntityNumber,
                }
              : a
          ),
        };
      });
      setMessages(nextMessages);
      await persistConversation(nextMessages, activeConvId);
      if (pendingAction.action.type === 'create_draft_estimate') {
        await refreshData();
      }
      setPendingAction(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to execute confirmed action.');
    } finally {
      setExecutingAction(false);
    }
  };

  const handleDismissAction = async (messageId: string, actionId: string) => {
    const nextMessages = messages.map((m) => {
      if (m.id !== messageId) return m;
      return {
        ...m,
        proposedActions: (m.proposedActions || []).map((a) =>
          a.id === actionId ? { ...a, status: 'dismissed' as const } : a
        ),
      };
    });
    setMessages(nextMessages);
    await persistConversation(nextMessages, activeConvId);
  };

  const handleGenerateReport = async () => {
    setReportLoading(true);
    setReportError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await generateAiReportOnServer(token, {
        orgId: org.id,
        reportType: selectedReport,
      });
      setReportResult(res);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Failed to generate business report.');
    } finally {
      setReportLoading(false);
    }
  };

  const writingRecordOptions = useMemo(() => {
    const cfg = AI_WRITING_TYPES.find((w) => w.id === selectedWriting);
    if (!cfg?.recordKind) return [];
    switch (cfg.recordKind) {
      case 'customer':
        return customers.slice(0, 40).map((c) => ({ id: c.id, label: c.name }));
      case 'estimate':
        return estimates.slice(0, 40).map((e) => ({ id: e.id, label: `${e.estimateNumber} — ${e.customerName} (${formatCurrency(e.total, org.currency)})` }));
      case 'invoice':
        return invoices.slice(0, 40).map((i) => ({ id: i.id, label: `${i.invoiceNumber} — ${i.customerName} (${i.status})` }));
      case 'job':
        return jobs.slice(0, 40).map((j) => ({ id: j.id, label: `${j.jobNumber} — ${j.title}` }));
      case 'appointment':
        return appointments.slice(0, 40).map((a) => ({ id: a.id, label: `${a.date} ${a.startTime} — ${a.title}` }));
      case 'lead':
        return leads.slice(0, 40).map((l) => ({ id: l.id, label: `${l.name} (${l.status})` }));
      default:
        return [];
    }
  }, [appointments, customers, estimates, invoices, jobs, leads, org.currency, selectedWriting]);

  const handleGenerateWriting = async (e: React.FormEvent) => {
    e.preventDefault();
    setWritingLoading(true);
    setWritingError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await generateAiWritingDraftOnServer(token, {
        orgId: org.id,
        writingType: selectedWriting,
        tone: writingTone,
        instructions: writingInstructions,
        recordId: writingRecordId || undefined,
      });
      setWritingResult(res);
    } catch (err) {
      setWritingError(err instanceof Error ? err.message : 'Unable to generate draft.');
    } finally {
      setWritingLoading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft || !isAdmin) return;
    setSavingSettings(true);
    setUsageError(null);
    setSettingsSavedMsg(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const updated = await updateAiSettingsOnServer(token, {
        orgId: org.id,
        enabled: settingsDraft.enabled,
        dailyOrgLimit: Number(settingsDraft.dailyOrgLimit),
        dailyUserLimit: Number(settingsDraft.dailyUserLimit),
        monthlyOrgLimit: Number(settingsDraft.monthlyOrgLimit),
      });
      setSettingsDraft(updated);
      setSettingsSavedMsg('AI usage limits saved.');
      await loadUsage();
    } catch (err) {
      setUsageError(err instanceof Error ? err.message : 'Failed to save AI settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const starterQuestions = isTech ? TECH_STARTER_QUESTIONS : MANAGER_STARTER_QUESTIONS;

  const availableReports = AI_REPORT_TYPES.filter((r) =>
    isTech ? !['lead_conversion', 'estimate_performance', 'outstanding_invoices'].includes(r.id) : true
  );
  const availableWritingTypes = AI_WRITING_TYPES.filter((w) =>
    isTech ? !['invoice_reminder', 'estimate_description', 'follow_up_message'].includes(w.id) : true
  );

  return (
    <div className="space-y-5">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight flex items-center gap-2.5">
            <Sparkles className="w-6 h-6 text-[#087FE8]" />
            Business Operations Assistant
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Organization-aware AI scoped to <strong className="text-[#09172D]">{org.name}</strong> ({role}). All responses use live authorized Firestore records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1 shadow-xs">
          {([
            { id: 'chat', label: 'Operations Chat', icon: Sparkles },
            { id: 'reports', label: 'Business Reports', icon: BarChart3 },
            { id: 'writing', label: 'Writing Assistant', icon: PenLine },
            { id: 'usage', label: 'Usage & Limits', icon: Gauge },
          ] as const).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#09172D] text-white'
                    : 'text-slate-600 hover:text-[#09172D] hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Role scope notice for Technicians */}
      {isTech && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#102746] flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-[#087FE8] shrink-0 mt-0.5" />
          <span>
            <strong>Technician Access Scope:</strong> The assistant only retrieves jobs and appointments assigned to you. Organization-wide financial totals, invoices, leads, and estimates are restricted by role policy.
          </span>
        </div>
      )}

      {/* CHAT TAB */}
      {activeTab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Conversation Sidebar */}
          <aside className={`lg:col-span-3 bg-white border border-slate-200 rounded-xl p-3 space-y-3 ${showHistoryMobile ? 'block' : 'hidden lg:block'}`}>
            <button
              onClick={handleNewConversation}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#087FE8] hover:bg-[#0669C2] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4" />
              New Conversation
            </button>

            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1">
                <History className="w-3 h-3" /> Private History
              </span>
              <span className="text-[11px] text-slate-400">{conversations.length}</span>
            </div>

            <div className="space-y-1 max-h-[420px] overflow-y-auto pr-0.5">
              {convLoading && (
                <p className="text-xs text-slate-400 px-2 py-4 text-center">Loading history...</p>
              )}
              {!convLoading && conversations.length === 0 && (
                <p className="text-xs text-slate-400 px-2 py-4 text-center">
                  No saved conversations yet. Start by asking a question.
                </p>
              )}
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                    activeConvId === conv.id
                      ? 'bg-[#09172D] text-white'
                      : 'hover:bg-slate-100 text-[#09172D]'
                  }`}
                >
                  <button
                    onClick={() => handleSelectConversation(conv)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-medium truncate">{conv.title}</div>
                    <div className={`text-[10px] truncate mt-0.5 ${activeConvId === conv.id ? 'text-slate-300' : 'text-slate-400'}`}>
                      {conv.messageCount} msgs · {conv.updatedAtIso.slice(0, 10)}
                    </div>
                  </button>
                  <button
                    onClick={() => setDeleteTargetConv(conv)}
                    title="Delete conversation"
                    className={`p-1 rounded opacity-70 hover:opacity-100 cursor-pointer ${
                      activeConvId === conv.id ? 'hover:bg-white/10 text-slate-200' : 'hover:bg-red-50 text-slate-400 hover:text-red-600'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed px-1">
              Conversations are private to your account and scoped to <strong>{org.name}</strong>.
            </div>
          </aside>

          {/* Main Chat Window */}
          <section className="lg:col-span-9 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[580px] overflow-hidden">
            {/* Mobile history bar */}
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100 bg-[#F4F7FB]">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#09172D]">
                <ShieldCheck className="w-4 h-4 text-[#087FE8]" />
                Server-Verified Organization Context
              </div>
              <div className="flex items-center gap-2">
                {messages.length > 0 && (
                  <button
                    onClick={handleNewConversation}
                    className="text-xs font-medium text-slate-600 hover:text-[#09172D] cursor-pointer"
                  >
                    Clear View
                  </button>
                )}
                <button
                  onClick={() => setShowHistoryMobile((v) => !v)}
                  className="lg:hidden text-xs font-medium text-[#087FE8] cursor-pointer"
                >
                  {showHistoryMobile ? 'Hide History' : `History (${conversations.length})`}
                </button>
              </div>
            </div>

            {/* Message Feed */}
            <div className="flex-1 p-5 space-y-5 overflow-y-auto max-h-[540px]">
              {messages.length === 0 && (
                <div className="py-6 space-y-6">
                  <div className="text-center max-w-xl mx-auto space-y-2">
                    <div className="w-11 h-11 rounded-xl bg-[#09172D] text-[#35B6FF] flex items-center justify-center mx-auto">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <h2 className="text-lg font-bold text-[#09172D]">Ask About Your Live Operations</h2>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Get answers grounded directly in your authorized Firestore records. Facts are always separated from recommendations, and sensitive financial actions require manual execution.
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-2.5 max-w-2xl mx-auto">
                    {starterQuestions.map((q) => (
                      <button
                        key={q}
                        onClick={() => void handleSendMessage(q)}
                        className="text-left px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-[#087FE8] hover:bg-blue-50/40 text-xs font-medium text-[#09172D] transition-colors cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {msg.role === 'user' ? (
                    <div className="max-w-xl rounded-2xl rounded-tr-sm bg-[#09172D] text-white px-4 py-2.5 text-sm leading-relaxed">
                      {msg.content}
                    </div>
                  ) : (
                    <div className={`w-full max-w-3xl rounded-2xl rounded-tl-sm border p-4 space-y-3.5 ${
                      msg.blockedAction ? 'bg-amber-50/60 border-amber-300' : 'bg-[#F8FAFC] border-slate-200'
                    }`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {msg.blockedAction ? (
                            <ShieldAlert className="w-4 h-4 text-amber-600" />
                          ) : (
                            <Sparkles className="w-4 h-4 text-[#087FE8]" />
                          )}
                          <span className="text-xs font-semibold text-[#09172D]">
                            {msg.blockedAction ? 'Safety Guardrail' : 'ServicePilot AI'}
                          </span>
                          {msg.hasDemoData && (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              Includes Demo Records
                            </span>
                          )}
                        </div>
                        <button
                          onClick={() => void handleCopyText(msg.id, msg.content)}
                          className="text-[11px] font-medium text-slate-500 hover:text-[#09172D] inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          {copiedId === msg.id ? 'Copied' : 'Copy'}
                        </button>
                      </div>

                      <div className="text-sm text-[#09172D] whitespace-pre-wrap leading-relaxed">
                        {msg.content}
                      </div>

                      {/* Confirmed Facts */}
                      {msg.facts && msg.facts.length > 0 && (
                        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Confirmed Facts
                          </div>
                          <ul className="space-y-1 text-xs text-slate-700">
                            {msg.facts.map((f, i) => (
                              <li key={i} className="flex items-start gap-2">
                                <span className="text-emerald-600 mt-0.5">•</span>
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Recommendations */}
                      {msg.recommendations && msg.recommendations.length > 0 && (
                        <div className="bg-blue-50/60 border border-blue-200/80 rounded-xl p-3 space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#087FE8] flex items-center gap-1.5">
                            <Lightbulb className="w-3.5 h-3.5" /> Recommendations
                          </div>
                          <ul className="space-y-1 text-xs text-[#102746]">
                            {msg.recommendations.map((r, i) => (
                              <li key={i} className="flex items-start gap-2">
                                <span className="text-[#087FE8] mt-0.5">•</span>
                                <span>{r}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Proposed Safe Actions */}
                      {msg.proposedActions && msg.proposedActions.length > 0 && (
                        <div className="space-y-2">
                          {msg.proposedActions.map((act) => (
                            <div
                              key={act.id}
                              className="bg-white border border-indigo-200 rounded-xl p-3.5 space-y-2"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                  <div className="text-xs font-bold text-[#09172D] flex items-center gap-1.5">
                                    <FileCheck2 className="w-4 h-4 text-[#087FE8]" />
                                    {act.title}
                                  </div>
                                  <p className="text-xs text-slate-600 mt-0.5">{act.summary}</p>
                                </div>
                                {act.status === 'executed' ? (
                                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg whitespace-nowrap">
                                    Confirmed & Prepared
                                  </span>
                                ) : act.status === 'dismissed' ? (
                                  <span className="text-[11px] font-medium text-slate-500">Dismissed</span>
                                ) : (
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      onClick={() => void handleDismissAction(msg.id, act.id)}
                                      className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-[#09172D] border border-slate-200 rounded-lg cursor-pointer"
                                    >
                                      Dismiss
                                    </button>
                                    <button
                                      onClick={() => {
                                        setActionError(null);
                                        setPendingAction({ messageId: msg.id, action: act });
                                      }}
                                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg cursor-pointer"
                                    >
                                      Review & Confirm
                                    </button>
                                  </div>
                                )}
                              </div>
                              {act.resultSummary && (
                                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-[#09172D] whitespace-pre-wrap">
                                  {act.resultSummary}
                                  {act.createdEntityId && act.type === 'create_draft_estimate' && (
                                    <button
                                      onClick={() => onNavigate('estimates')}
                                      className="block mt-2 text-xs font-semibold text-[#087FE8] hover:underline cursor-pointer"
                                    >
                                      Open Estimates Module →
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Data sources metadata */}
                      {msg.dataSources && msg.dataSources.length > 0 && (
                        <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200/70 flex flex-wrap gap-x-3 gap-y-1">
                          <span className="font-semibold text-slate-600">Sources:</span>
                          {msg.dataSources.map((s) => (
                            <span key={s.module}>
                              {s.module}: {s.count}
                              {s.demoCount ? ` (${s.demoCount} demo)` : ''}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Follow-up questions */}
                      {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {msg.followUpQuestions.map((fq) => (
                            <button
                              key={fq}
                              disabled={chatLoading}
                              onClick={() => void handleSendMessage(fq)}
                              className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-[#087FE8] text-slate-700 hover:text-[#087FE8] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {fq}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {chatLoading && (
                <div className="flex items-center gap-2.5 text-xs text-slate-500 px-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#087FE8]" />
                  Retrieving authorized organization records and analyzing...
                </div>
              )}
            </div>

            {chatError && (
              <div className="mx-4 mb-3 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{chatError}</span>
              </div>
            )}

            {/* Input Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMessage();
              }}
              className="p-4 border-t border-slate-200 bg-white space-y-2"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about jobs today, overdue invoices, estimates, leads, or request a draft..."
                  className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:border-[#087FE8] focus:outline-none"
                  maxLength={4000}
                />
                <button
                  type="submit"
                  disabled={chatLoading || input.trim().length < 2}
                  className="px-4 py-2.5 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                  Send
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                AI cannot autonomously record payments, void invoices, approve estimates, delete records, or modify permissions.
              </p>
            </form>
          </section>
        </div>
      )}

      {/* REPORTS TAB */}
      {activeTab === 'reports' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 space-y-2">
            {availableReports.map((rep) => (
              <button
                key={rep.id}
                onClick={() => {
                  setSelectedReport(rep.id);
                  setReportError(null);
                }}
                className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  selectedReport === rep.id
                    ? 'bg-[#09172D] text-white border-[#09172D]'
                    : 'bg-white text-[#09172D] border-slate-200 hover:border-[#087FE8]'
                }`}
              >
                <div className="text-xs font-semibold">{rep.label}</div>
                <div className={`text-[11px] mt-1 leading-relaxed ${selectedReport === rep.id ? 'text-slate-300' : 'text-slate-500'}`}>
                  {rep.description}
                </div>
              </button>
            ))}
            <button
              onClick={() => void handleGenerateReport()}
              disabled={reportLoading}
              className="w-full mt-2 px-4 py-3 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-xl inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <BarChart3 className="w-4 h-4" />
              {reportLoading ? 'Generating Report...' : 'Generate Report'}
            </button>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5 min-h-[420px]">
            {reportError && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{reportError}</span>
              </div>
            )}

            {!reportResult && !reportLoading && (
              <div className="py-16 text-center space-y-2 text-slate-500">
                <BarChart3 className="w-8 h-8 mx-auto text-slate-300" />
                <p className="text-sm font-medium text-[#09172D]">Select a report and click Generate Report</p>
                <p className="text-xs max-w-md mx-auto">
                  All numbers are calculated deterministically on the server from your authorized Firestore records in {org.timeZone}. AI adds the executive narrative and recommendations.
                </p>
              </div>
            )}

            {reportLoading && (
              <div className="py-16 text-center text-xs text-slate-500 flex flex-col items-center gap-3">
                <RefreshCw className="w-6 h-6 animate-spin text-[#087FE8]" />
                Computing verified metrics and generating executive report...
              </div>
            )}

            {reportResult && !reportLoading && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-lg font-bold text-[#09172D]">{reportResult.title}</h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Date Range: <strong className="text-slate-700">{reportResult.dateRange.label}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {reportResult.hasDemoData && (
                      <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                        Includes Demo Records
                      </span>
                    )}
                    <button
                      onClick={() =>
                        void handleCopyText(
                          'report',
                          `${reportResult.title}\n${reportResult.dateRange.label}\n\n${reportResult.computedMetrics.map((m) => `- ${m.label}: ${m.value} (${m.source})`).join('\n')}\n\n${reportResult.narrative}\n\nRecommendations:\n${reportResult.recommendations.map((r) => `- ${r}`).join('\n')}`
                        )
                      }
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedId === 'report' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedId === 'report' ? 'Copied' : 'Copy Report'}
                    </button>
                  </div>
                </div>

                {/* Verified deterministic metrics grid */}
                <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {reportResult.computedMetrics.map((m) => (
                    <div key={m.label} className="p-3.5 rounded-xl bg-[#F4F7FB] border border-slate-200">
                      <div className="text-[11px] font-medium text-slate-500">{m.label}</div>
                      <div className="text-base font-bold text-[#09172D] mt-1">{m.value}</div>
                      <div className="text-[10px] text-slate-400 mt-1">Source: {m.source}</div>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Executive Summary</h3>
                  <p className="text-sm text-[#09172D] leading-relaxed whitespace-pre-wrap">{reportResult.narrative}</p>
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-2">
                    <h4 className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Confirmed Facts
                    </h4>
                    <ul className="space-y-1.5 text-xs text-slate-700">
                      {reportResult.facts.map((f, i) => <li key={i}>• {f}</li>)}
                    </ul>
                  </div>
                  <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2">
                    <h4 className="text-xs font-bold text-[#087FE8] flex items-center gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5" /> Recommendations
                    </h4>
                    <ul className="space-y-1.5 text-xs text-[#102746]">
                      {reportResult.recommendations.map((r, i) => <li key={i}>• {r}</li>)}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* WRITING ASSISTANT TAB */}
      {activeTab === 'writing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form onSubmit={handleGenerateWriting} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#09172D]">Draft Contractor Message</h2>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Document / Message Type</label>
              <select
                value={selectedWriting}
                onChange={(e) => {
                  setSelectedWriting(e.target.value as AiWritingType);
                  setWritingRecordId('');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {availableWritingTypes.map((w) => (
                  <option key={w.id} value={w.id}>{w.label}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Tone</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['professional', 'friendly', 'concise', 'firm'] as const).map((t) => (
                  <button
                    type="button"
                    key={t}
                    onClick={() => setWritingTone(t)}
                    className={`px-2 py-1.5 text-xs font-medium rounded-lg border capitalize cursor-pointer ${
                      writingTone === t ? 'bg-[#09172D] text-white border-[#09172D]' : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {writingRecordOptions.length > 0 && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Attach Org Record Context (Optional)</label>
                <select
                  value={writingRecordId}
                  onChange={(e) => setWritingRecordId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">None (general draft)</option>
                  {writingRecordOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>{opt.label}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Additional Instructions</label>
              <textarea
                rows={4}
                value={writingInstructions}
                onChange={(e) => setWritingInstructions(e.target.value)}
                placeholder="Key points to cover, scheduling window, customer concern, or preferred next step..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                maxLength={2500}
              />
            </div>

            {writingError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{writingError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={writingLoading}
              className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <PenLine className="w-4 h-4" />
              {writingLoading ? 'Drafting...' : 'Generate Draft'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4 min-h-[380px]">
            {!writingResult && !writingLoading && (
              <div className="py-16 text-center space-y-2 text-slate-500">
                <PenLine className="w-8 h-8 mx-auto text-slate-300" />
                <p className="text-sm font-medium text-[#09172D]">Your draft will appear here</p>
                <p className="text-xs max-w-md mx-auto">
                  All drafts require human review before sending. ServicePilot AI never sends messages automatically or claims delivery without provider confirmation.
                </p>
              </div>
            )}

            {writingLoading && (
              <div className="py-16 text-center text-xs text-slate-500 flex flex-col items-center gap-3">
                <RefreshCw className="w-6 h-6 animate-spin text-[#087FE8]" />
                Preparing draft for your review...
              </div>
            )}

            {writingResult && !writingLoading && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                    Draft Only — Not Sent
                  </span>
                  {writingResult.sourceSummary && (
                    <span className="text-[11px] text-slate-500">Context: {writingResult.sourceSummary}</span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-500">Subject / Title</label>
                    <button
                      onClick={() => void handleCopyText('w_subj', writingResult.subject)}
                      className="text-[11px] text-[#087FE8] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === 'w_subj' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedId === 'w_subj' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#F4F7FB] border border-slate-200 text-sm font-semibold text-[#09172D]">
                    {writingResult.subject}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-500">Draft Body</label>
                    <button
                      onClick={() => void handleCopyText('w_body', writingResult.body)}
                      className="text-[11px] text-[#087FE8] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === 'w_body' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedId === 'w_body' ? 'Copied' : 'Copy Body'}
                    </button>
                  </div>
                  <div className="p-4 rounded-lg bg-[#F8FAFC] border border-slate-200 text-sm text-[#09172D] whitespace-pre-wrap leading-relaxed">
                    {writingResult.body}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
                  <div className="text-xs font-bold text-amber-800">Before Sending Checklist</div>
                  <ul className="text-xs text-amber-900 space-y-1">
                    {writingResult.reviewNotes.map((n, i) => <li key={i}>• {n}</li>)}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* USAGE & LIMITS TAB */}
      {activeTab === 'usage' && (
        <div className="space-y-5">
          {usageError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{usageError}</span>
            </div>
          )}

          {!usageConfigured && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>The AI service is not configured on the server yet. Please contact your workspace administrator to enable server-side AI access.</span>
            </div>
          )}

          {/* Usage Quotas */}
          {usageSummary && (
            <div className="grid sm:grid-cols-3 gap-4">
              {([
                { label: 'Your Daily Requests', used: usageSummary.todayUserCount, limit: usageSummary.dailyUserLimit },
                { label: 'Organization Daily Requests', used: usageSummary.todayOrgCount, limit: usageSummary.dailyOrgLimit },
                { label: 'Organization Monthly Requests', used: usageSummary.monthOrgCount, limit: usageSummary.monthlyOrgLimit },
              ]).map((card) => {
                const pct = Math.min(100, Math.round((card.used / Math.max(1, card.limit)) * 100));
                return (
                  <div key={card.label} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs text-slate-600 font-medium">
                      <span>{card.label}</span>
                      <span className="font-bold text-[#09172D]">{card.used} / {card.limit}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-[#087FE8]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-slate-400">Development Preview — No billing charges</div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Admin Limits Config */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#09172D]">Configurable AI Limits</h2>
                <span className="text-[11px] text-slate-500">Preview Mode</span>
              </div>

              {settingsDraft && (
                <form onSubmit={handleSaveSettings} className="space-y-3.5">
                  <label className="flex items-center justify-between p-3 rounded-lg bg-[#F4F7FB] border border-slate-200 cursor-pointer">
                    <span className="text-xs font-semibold text-[#09172D]">Enable AI Assistant for Org</span>
                    <input
                      type="checkbox"
                      disabled={!isAdmin}
                      checked={settingsDraft.enabled}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, enabled: e.target.checked })}
                      className="w-4 h-4 accent-[#087FE8]"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-600">Daily Requests per User (1–1,000)</label>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        disabled={!isAdmin}
                        value={settingsDraft.dailyUserLimit}
                        onChange={(e) => setSettingsDraft({ ...settingsDraft, dailyUserLimit: Number(e.target.value) })}
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-600">Daily Org Limit (1–5,000)</label>
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        disabled={!isAdmin}
                        value={settingsDraft.dailyOrgLimit}
                        onChange={(e) => setSettingsDraft({ ...settingsDraft, dailyOrgLimit: Number(e.target.value) })}
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-600">Monthly Org Limit (1–50,000)</label>
                      <input
                        type="number"
                        min={1}
                        max={50000}
                        disabled={!isAdmin}
                        value={settingsDraft.monthlyOrgLimit}
                        onChange={(e) => setSettingsDraft({ ...settingsDraft, monthlyOrgLimit: Number(e.target.value) })}
                        className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                      />
                    </div>
                  </div>

                  {settingsSavedMsg && (
                    <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                      {settingsSavedMsg}
                    </div>
                  )}

                  {isAdmin ? (
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="w-full px-4 py-2 text-xs font-semibold text-white bg-[#09172D] hover:bg-[#102746] rounded-lg disabled:opacity-60 cursor-pointer"
                    >
                      {savingSettings ? 'Saving...' : 'Save Usage Limits'}
                    </button>
                  ) : (
                    <p className="text-xs text-slate-500">Only Owners and Administrators can modify AI usage limits.</p>
                  )}
                </form>
              )}

              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="text-xs font-bold text-[#09172D] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#087FE8]" /> Blocked Autonomous Actions
                </div>
                <ul className="text-[11px] text-slate-600 space-y-1">
                  {PROHIBITED_AI_CAPABILITIES.map((cap) => (
                    <li key={cap} className="flex items-start gap-1.5">
                      <X className="w-3 h-3 text-red-500 shrink-0 mt-0.5" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Recent Request Audit Log */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#09172D]">Recent AI Requests</h2>
                <button
                  onClick={() => void loadUsage()}
                  disabled={usageLoading}
                  className="text-xs font-medium text-[#087FE8] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${usageLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[#F4F7FB] text-slate-500 text-left">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Time</th>
                      <th className="px-4 py-2.5 font-semibold">User</th>
                      <th className="px-4 py-2.5 font-semibold">Endpoint</th>
                      <th className="px-4 py-2.5 font-semibold">Outcome</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Tokens</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {usageLogs.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          {usageLoading ? 'Loading usage logs...' : 'No AI requests recorded yet for this organization.'}
                        </td>
                      </tr>
                    )}
                    {usageLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                          {log.createdAtIso?.slice(0, 16).replace('T', ' ')}
                        </td>
                        <td className="px-4 py-2.5 text-[#09172D] font-medium truncate max-w-[120px]">{log.userName}</td>
                        <td className="px-4 py-2.5 text-slate-600 font-mono text-[11px]">{log.endpoint.replace('/api/ai/', '')}</td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold capitalize ${formatOutcomeStyle(log.outcome)}`}>
                            {log.outcome.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right text-slate-600">
                          {log.totalTokens !== undefined ? log.totalTokens.toLocaleString() : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Safe AI Actions */}
      <Modal
        open={Boolean(pendingAction)}
        title="Confirm Proposed Action"
        onClose={() => { if (!executingAction) setPendingAction(null); }}
      >
        {pendingAction && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#102746] space-y-1">
              <div className="font-bold text-[#09172D]">{pendingAction.action.title}</div>
              <p>{pendingAction.action.summary}</p>
            </div>

            <div className="text-xs text-slate-600 space-y-1.5">
              <div className="font-semibold text-[#09172D]">Action Details</div>
              <pre className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] overflow-x-auto max-h-48 whitespace-pre-wrap">
                {JSON.stringify(pendingAction.action.parameters, null, 2)}
              </pre>
            </div>

            <p className="text-[11px] text-slate-500">
              {pendingAction.action.type === 'create_draft_estimate'
                ? 'This creates a Draft estimate only. No customer email is sent and tax/pricing must be reviewed before issuing.'
                : 'This prepares a review-only draft. No record is modified and no external email is sent.'}
            </p>

            {actionError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{actionError}</div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setPendingAction(null)}
                disabled={executingAction}
                className="px-4 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleConfirmExecuteAction()}
                disabled={executingAction}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {executingAction ? 'Executing...' : 'Confirm & Execute'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Conversation ConfirmDialog */}
      <ConfirmDialog
        open={Boolean(deleteTargetConv)}
        title="Delete Conversation?"
        message={deleteTargetConv ? `Permanently delete "${deleteTargetConv.title}" from your private AI conversation history?` : ''}
        confirmLabel="Delete Conversation"
        destructive
        onCancel={() => setDeleteTargetConv(null)}
        onConfirm={async () => {
          if (!deleteTargetConv) return;
          const targetId = deleteTargetConv.id;
          setDeleteTargetConv(null);
          await deleteAiConversation(targetId);
          setConversations((prev) => prev.filter((c) => c.id !== targetId));
          if (activeConvId === targetId) {
            setActiveConvId(null);
            setMessages([]);
          }
        }}
      />
    </div>
  );
}
