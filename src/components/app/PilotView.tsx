import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  FlaskConical,
  MessageSquarePlus,
  PlayCircle,
  RefreshCw,
  Rocket,
  RotateCcw,
  ScrollText,
  Server,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { extractFriendlyError } from '../../lib/firebase';
import {
  ISOLATED_FIRST_JOB_WALKTHROUGH,
  PILOT_STATUS_BANNER,
  buildDefaultPricingExperimentTiers,
  detectSensitiveDataInFeedback,
} from '../../lib/pilotEngine';
import {
  deletePricingExperimentOnServer,
  downloadPilotEvaluationCsv,
  fetchPilotOverview,
  respondToPilotFeedbackOnServer,
  saveOnboardingProgressOnServer,
  savePilotEnrollmentOnServer,
  savePricingExperimentOnServer,
  submitPilotFeedbackOnServer,
} from '../../services/firestoreService';
import type {
  OnboardingStepState,
  Organization,
  OrgRole,
  PilotEvaluationStatus,
  PilotFeedback,
  PilotFeedbackCategory,
  PilotFeedbackPriority,
  PilotFeedbackStatus,
  PilotOnboardingStatus,
  PilotOverviewResponse,
} from '../../types/domain';
import type { ToastItem } from '../BrandUI';

type PilotTab =
  | 'onboarding'
  | 'demo'
  | 'feedback'
  | 'analytics'
  | 'management'
  | 'pricing'
  | 'audit';

const CATEGORY_LABELS: Record<PilotFeedbackCategory, string> = {
  general_feedback: 'General Feedback',
  feature_request: 'Feature Request',
  usability_issue: 'Usability Problem',
  bug_report: 'Bug Report',
  integration_issue: 'Integration Problem',
};

const INTEGRATION_BADGE: Record<
  PilotOverviewResponse['integrationHealth'][number]['status'],
  { label: string; className: string }
> = {
  live_verified: { label: 'Live & Verified', className: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  configured_unverified: { label: 'Configured (Unverified)', className: 'bg-blue-50 text-[#087FE8] border border-blue-200' },
  sandbox: { label: 'Sandbox Mode', className: 'bg-amber-50 text-amber-800 border border-amber-200' },
  not_configured: { label: 'Not Configured', className: 'bg-slate-100 text-slate-600 border border-slate-200' },
};

function formatCurrency(val: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(val);
  } catch {
    return `$${val.toFixed(2)}`;
  }
}

export function PilotView({
  org,
  role,
  isPlatformAdmin,
  getIdToken,
  onToast,
}: {
  org: Organization;
  role: OrgRole;
  isPlatformAdmin: boolean;
  getIdToken: () => Promise<string | null>;
  onToast: (tone: ToastItem['tone'], message: string) => void;
}) {
  const isAdmin = role === 'Owner' || role === 'Administrator' || isPlatformAdmin;
  const isManager = isAdmin || role === 'Manager';

  const [tab, setTab] = useState<PilotTab>(isManager ? 'onboarding' : 'demo');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PilotOverviewResponse | null>(null);
  const [saving, setSaving] = useState(false);

  // Onboarding draft state
  const [stepsDraft, setStepsDraft] = useState<OnboardingStepState[]>([]);
  const [importConsent, setImportConsent] = useState(false);

  // Isolated first-job demo walkthrough state (strictly client-side!)
  const [demoStepIdx, setDemoStepIdx] = useState(0);

  // Feedback submission form
  const [fbCategory, setFbCategory] = useState<PilotFeedbackCategory>('general_feedback');
  const [fbPriority, setFbPriority] = useState<PilotFeedbackPriority>('Medium');
  const [fbTitle, setFbTitle] = useState('');
  const [fbDescription, setFbDescription] = useState('');
  const [fbError, setFbError] = useState<string | null>(null);

  // Admin feedback response drafts
  const [replyDrafts, setReplyDrafts] = useState<Record<string, { status: PilotFeedbackStatus; adminResponse: string }>>({});

  // Enrollment editor state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [pilotStartDate, setPilotStartDate] = useState('');
  const [reviewDate, setReviewDate] = useState('');
  const [onboardingStatus, setOnboardingStatus] = useState<PilotOnboardingStatus>('Not Started');
  const [evaluationStatus, setEvaluationStatus] = useState<PilotEvaluationStatus>('Pending');
  const [enrollNotes, setEnrollNotes] = useState('');

  // Pricing experiment form state
  const [expName, setExpName] = useState('');
  const [expHypothesis, setExpHypothesis] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await fetchPilotOverview(token, org.id);
      setData(res);
      setStepsDraft(res.onboarding.steps);
      setImportConsent(Boolean(res.onboarding.customerImportConsentGranted));
      if (res.enrollment) {
        setContactName(res.enrollment.contactName || '');
        setContactEmail(res.enrollment.contactEmail || '');
        setPilotStartDate(res.enrollment.pilotStartDate || '');
        setReviewDate(res.enrollment.reviewDate || '');
        setOnboardingStatus(res.enrollment.onboardingStatus);
        setEvaluationStatus(res.enrollment.evaluationStatus);
        setEnrollNotes(res.enrollment.notes || '');
      }
    } catch (err) {
      const msg = extractFriendlyError(err);
      setError(msg);
      onToast('error', msg);
    } finally {
      setLoading(false);
    }
  }, [getIdToken, onToast, org.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveOnboarding = async () => {
    if (!isManager) return;
    const customerImportStep = stepsDraft.find((s) => s.key === 'customer_import');
    if (customerImportStep?.completed && !importConsent) {
      onToast('error', 'Please grant explicit owner authorization before marking Customer Import completed.');
      return;
    }
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const res = await saveOnboardingProgressOnServer(token, {
        orgId: org.id,
        steps: stepsDraft.map((s) => ({ key: s.key, completed: s.completed, notes: s.notes })),
        customerImportConsentGranted: importConsent,
      });
      setStepsDraft(res.onboarding.steps);
      setImportConsent(res.onboarding.customerImportConsentGranted);
      setData((prev) => (prev ? { ...prev, onboarding: res.onboarding } : prev));
      onToast('success', `Onboarding progress saved (${res.onboarding.completionPct}% complete).`);
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setFbError(null);
    const sensitive = detectSensitiveDataInFeedback(`${fbTitle}\n${fbDescription}`);
    if (sensitive) {
      setFbError(sensitive);
      return;
    }
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await submitPilotFeedbackOnServer(token, {
        orgId: org.id,
        category: fbCategory,
        priority: fbPriority,
        title: fbTitle.trim(),
        description: fbDescription.trim(),
      });
      setFbTitle('');
      setFbDescription('');
      onToast('success', 'Feedback submitted securely.');
      await load();
    } catch (err) {
      const msg = extractFriendlyError(err);
      setFbError(msg);
      onToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const handleAdminRespondFeedback = async (item: PilotFeedback) => {
    const draft = replyDrafts[item.id] || {
      status: item.status,
      adminResponse: item.adminResponse || '',
    };
    const sensitive = detectSensitiveDataInFeedback(draft.adminResponse);
    if (sensitive) {
      onToast('error', sensitive);
      return;
    }
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await respondToPilotFeedbackOnServer(token, item.id, draft);
      onToast('success', 'Feedback response saved.');
      await load();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await savePilotEnrollmentOnServer(token, {
        orgId: org.id,
        orgName: org.name,
        trade: org.trade,
        contactName: contactName.trim(),
        contactEmail: contactEmail.trim(),
        pilotStartDate,
        reviewDate,
        onboardingStatus,
        evaluationStatus,
        notes: enrollNotes.trim(),
      });
      onToast('success', 'Pilot enrollment record saved.');
      await load();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = async () => {
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      const csvText = await downloadPilotEvaluationCsv(token, org.id);
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `pilot-evaluation-${org.id}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      onToast('success', 'Pilot evaluation CSV report exported.');
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePricingExperiment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (expName.trim().length < 2) {
      onToast('error', 'Enter an experiment name (at least 2 characters).');
      return;
    }
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await savePricingExperimentOnServer(token, {
        orgId: org.id,
        name: expName.trim(),
        hypothesis: expHypothesis.trim(),
        status: 'Draft',
        tiers: buildDefaultPricingExperimentTiers(),
      });
      setExpName('');
      setExpHypothesis('');
      onToast('success', 'Draft pricing experiment saved (live billing remains unchanged).');
      await load();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePricingExperiment = async (id: string) => {
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired.');
      await deletePricingExperimentOnServer(token, id);
      onToast('info', 'Pricing experiment deleted.');
      await load();
    } catch (err) {
      onToast('error', extractFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ id: PilotTab; label: string; icon: React.ComponentType<{ className?: string }>; show: boolean }> = [
    { id: 'onboarding', label: 'Guided Onboarding', icon: ClipboardCheck, show: isManager },
    { id: 'demo', label: 'First-Job Demo', icon: PlayCircle, show: true },
    { id: 'feedback', label: 'Feedback & Support', icon: MessageSquarePlus, show: true },
    { id: 'analytics', label: 'Pilot Analytics', icon: BarChart3, show: isManager },
    { id: 'management', label: 'Pilot Management', icon: Rocket, show: isAdmin },
    { id: 'pricing', label: 'Pricing Lab', icon: FlaskConical, show: isAdmin },
    { id: 'audit', label: 'Support & Audit', icon: ScrollText, show: isAdmin },
  ];

  const completedCount = stepsDraft.filter((s) => s.completed).length;
  const pct = stepsDraft.length ? Math.round((completedCount / stepsDraft.length) * 100) : 0;
  const currentDemoStep = ISOLATED_FIRST_JOB_WALKTHROUGH[demoStepIdx];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D]">Pilot & Guided Setup</h1>
          <p className="text-sm text-slate-600">
            Controlled pilot preparation, 11-step onboarding, isolated walkthroughs, feedback tracking, and operational review for {org.name}.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void load()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#09172D] text-white text-sm font-semibold hover:bg-[#102746] disabled:opacity-60 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Honest pilot readiness banner */}
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="text-sm font-bold text-amber-950">Controlled Pilot Preparation Mode</p>
          <p className="text-xs text-amber-900">{data?.pilotStatusBanner || PILOT_STATUS_BANNER}</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs
          .filter((t) => t.show)
          .map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#087FE8] text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}

      {loading && !data ? (
        <div className="h-64 bg-white rounded-2xl border border-slate-200 animate-pulse" />
      ) : (
        <>
          {/* 1. GUIDED 11-STEP ONBOARDING */}
          {tab === 'onboarding' && isManager && (
            <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#09172D]">Guided Contractor Onboarding</h2>
                  <p className="text-xs text-slate-600">
                    Resumable 11-step setup checklist. Customer data is never auto-imported without explicit owner authorization.
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xl font-bold text-[#087FE8]">{pct}%</p>
                  <p className="text-[11px] text-slate-500">
                    {completedCount} of {stepsDraft.length} complete
                  </p>
                </div>
              </div>

              <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#087FE8] transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="space-y-2.5">
                {stepsDraft.map((step, idx) => (
                  <div
                    key={step.key}
                    className={`p-3.5 rounded-xl border transition-colors ${
                      step.completed ? 'bg-emerald-50/50 border-emerald-200' : 'bg-[#F4F7FB] border-slate-200'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={step.completed}
                        disabled={saving || (step.requiresConsent && !importConsent && !step.completed)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setStepsDraft((prev) =>
                            prev.map((s) => (s.key === step.key ? { ...s, completed: checked } : s))
                          );
                        }}
                        className="mt-1 h-4 w-4 accent-[#087FE8] cursor-pointer"
                        aria-label={`Mark ${step.title} complete`}
                      />
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-slate-400">{String(idx + 1).padStart(2, '0')}</span>
                          <p className="text-sm font-semibold text-[#09172D]">{step.title}</p>
                          {step.completed && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                              Done
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600">{step.description}</p>
                        {step.requiresConsent && (
                          <label className="flex items-start gap-2 mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={importConsent}
                              onChange={(e) => {
                                const granted = e.target.checked;
                                setImportConsent(granted);
                                if (!granted) {
                                  setStepsDraft((prev) =>
                                    prev.map((s) => (s.key === 'customer_import' ? { ...s, completed: false } : s))
                                  );
                                }
                              }}
                              className="mt-0.5 h-3.5 w-3.5 accent-amber-600"
                            />
                            <span>
                              I explicitly authorize importing customer records for {org.name} (required before completing this step).
                            </span>
                          </label>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveOnboarding()}
                  className="px-5 py-2.5 rounded-xl bg-[#087FE8] text-white text-sm font-semibold hover:bg-[#0669C2] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Onboarding Progress'}
                </button>
              </div>
            </section>
          )}

          {/* 2. ISOLATED FIRST-JOB DEMO WALKTHROUGH */}
          {tab === 'demo' && (
            <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-[#09172D]">First-Job Guided Experience</h2>
                  <p className="text-xs text-slate-600">
                    Step through the complete Lead → Customer → Estimate → Approval → Job → Assignment → Materials → Completion → Invoice → Payment workflow.
                  </p>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900 shrink-0 w-fit">
                  Demo Preview Only — Not saved to live org data
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {ISOLATED_FIRST_JOB_WALKTHROUGH.map((s, idx) => (
                  <button
                    key={s.index}
                    type="button"
                    onClick={() => setDemoStepIdx(idx)}
                    className={`p-2.5 rounded-xl text-left border text-xs transition-colors cursor-pointer ${
                      idx === demoStepIdx
                        ? 'bg-[#09172D] text-white border-[#09172D]'
                        : idx < demoStepIdx
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                        : 'bg-[#F4F7FB] text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <p className="text-[10px] opacity-75">Step {s.index}</p>
                    <p className="font-semibold truncate">{s.stage}</p>
                  </button>
                ))}
              </div>

              {currentDemoStep && (
                <div className="p-5 rounded-2xl bg-[#F4F7FB] border border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wide text-[#087FE8]">
                      Step {currentDemoStep.index} of {ISOLATED_FIRST_JOB_WALKTHROUGH.length}: {currentDemoStep.stage}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-2.5 py-0.5 rounded">
                      Role: {currentDemoStep.roleHint}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#09172D]">{currentDemoStep.title}</h3>
                  <p className="text-sm text-slate-700">{currentDemoStep.summary}</p>
                  <div className="p-3 rounded-xl bg-white border border-dashed border-slate-300 text-xs font-mono text-slate-800">
                    {currentDemoStep.sampleRecord}
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <button
                      type="button"
                      disabled={demoStepIdx === 0}
                      onClick={() => setDemoStepIdx((i) => Math.max(0, i - 1))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Previous
                    </button>
                    <button
                      type="button"
                      onClick={() => setDemoStepIdx(0)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#09172D] cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Demo
                    </button>
                    <button
                      type="button"
                      disabled={demoStepIdx === ISOLATED_FIRST_JOB_WALKTHROUGH.length - 1}
                      onClick={() => setDemoStepIdx((i) => Math.min(ISOLATED_FIRST_JOB_WALKTHROUGH.length - 1, i + 1))}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#087FE8] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Next Step
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 3. FEEDBACK & SUPPORT */}
          {tab === 'feedback' && (
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              <form
                onSubmit={(e) => void handleSubmitFeedback(e)}
                className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 h-fit"
              >
                <div>
                  <h2 className="text-base font-bold text-[#09172D]">Submit Feedback or Report Issue</h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Never include passwords, payment card numbers, access tokens, or secret credentials.
                  </p>
                </div>

                {fbError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{fbError}</div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                    <select
                      value={fbCategory}
                      onChange={(e) => setFbCategory(e.target.value as PilotFeedbackCategory)}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {(Object.keys(CATEGORY_LABELS) as PilotFeedbackCategory[]).map((k) => (
                        <option key={k} value={k}>
                          {CATEGORY_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                    <select
                      value={fbPriority}
                      onChange={(e) => setFbPriority(e.target.value as PilotFeedbackPriority)}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                      <option value="Critical">Critical</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Title *</label>
                  <input
                    value={fbTitle}
                    onChange={(e) => setFbTitle(e.target.value)}
                    placeholder="Brief summary of the feedback or bug"
                    minLength={3}
                    maxLength={180}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description *</label>
                  <textarea
                    value={fbDescription}
                    onChange={(e) => setFbDescription(e.target.value)}
                    placeholder="Steps to reproduce or usability suggestion (no passwords or card numbers)"
                    rows={4}
                    minLength={5}
                    maxLength={2000}
                    required
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg resize-y"
                  />
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-2.5 rounded-xl bg-[#087FE8] text-white text-sm font-semibold hover:bg-[#0669C2] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Submitting...' : 'Submit Feedback'}
                </button>
              </form>

              <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <h2 className="text-base font-bold text-[#09172D]">
                  Organization Feedback ({data?.feedback.length || 0})
                </h2>
                {!data || data.feedback.length === 0 ? (
                  <p className="text-sm text-slate-500 py-8 text-center">
                    No feedback or support requests submitted for {org.name} yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {data.feedback.map((item) => {
                      const draft = replyDrafts[item.id] || {
                        status: item.status,
                        adminResponse: item.adminResponse || '',
                      };
                      return (
                        <div key={item.id} className="p-4 rounded-xl bg-[#F4F7FB] border border-slate-200 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[#09172D]">{item.title}</p>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                              {item.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            {CATEGORY_LABELS[item.category]} • {item.priority} priority • {item.submittedByName} ({item.submittedByRole}) •{' '}
                            {new Date(item.createdAtIso).toLocaleDateString()}
                          </p>
                          <p className="text-xs text-slate-700 whitespace-pre-wrap">{item.description}</p>
                          {item.adminResponse && !isAdmin && (
                            <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-slate-800">
                              <span className="font-semibold text-[#087FE8]">Admin response: </span>
                              {item.adminResponse}
                            </div>
                          )}
                          {isAdmin && (
                            <div className="pt-2 border-t border-slate-200 space-y-2">
                              <div className="flex flex-col sm:flex-row gap-2">
                                <select
                                  value={draft.status}
                                  onChange={(e) =>
                                    setReplyDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: { ...draft, status: e.target.value as PilotFeedbackStatus },
                                    }))
                                  }
                                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                                >
                                  <option value="Open">Open</option>
                                  <option value="Acknowledged">Acknowledged</option>
                                  <option value="In Progress">In Progress</option>
                                  <option value="Resolved">Resolved</option>
                                  <option value="Closed">Closed</option>
                                </select>
                                <input
                                  value={draft.adminResponse}
                                  onChange={(e) =>
                                    setReplyDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: { ...draft, adminResponse: e.target.value },
                                    }))
                                  }
                                  placeholder="Add admin response..."
                                  className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                                />
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleAdminRespondFeedback(item)}
                                  className="px-3 py-1.5 rounded-lg bg-[#09172D] text-white text-xs font-semibold hover:bg-[#102746] cursor-pointer"
                                >
                                  Update
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4. PILOT ANALYTICS (Measured vs Participant Opinions) */}
          {tab === 'analytics' && isManager && data && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-[#09172D]">Measured Usage Data</h2>
                    <p className="text-xs text-slate-600">
                      Live organization records only. Demo walkthrough data is strictly excluded.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded bg-slate-100 text-slate-700 border border-slate-200 w-fit">
                    Source: Verified Records
                  </span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    { label: 'Active Users', value: data.analytics.measuredMetrics.activeUsers },
                    { label: 'Leads Created', value: data.analytics.measuredMetrics.leadsCreated },
                    { label: 'Estimates Generated', value: data.analytics.measuredMetrics.estimatesGenerated },
                    { label: 'Jobs Completed', value: data.analytics.measuredMetrics.jobsCompleted },
                    { label: 'Tech Adoption', value: data.analytics.measuredMetrics.technicianAdoptionCount },
                    { label: 'Portal Accounts', value: data.analytics.measuredMetrics.customerPortalAccountsCount },
                    { label: 'Inventory Items', value: data.analytics.measuredMetrics.inventoryItemsCount },
                    { label: 'Repeat Customers', value: data.analytics.measuredMetrics.repeatCustomersCount },
                  ].map((m) => (
                    <div key={m.label} className="p-3.5 rounded-xl bg-[#F4F7FB] border border-slate-200">
                      <p className="text-xs text-slate-500">{m.label}</p>
                      <p className="text-2xl font-bold text-[#09172D] mt-0.5">{m.value}</p>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div className="p-4 rounded-xl border border-slate-200 bg-white">
                    <p className="text-xs text-slate-500">Issued Invoices Total (NOT Paid)</p>
                    <p className="text-xl font-bold text-[#09172D] mt-0.5">
                      {formatCurrency(data.analytics.measuredMetrics.invoicedTotal, org.currency)}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50">
                    <p className="text-xs text-emerald-800">Recorded Payments Total</p>
                    <p className="text-xl font-bold text-emerald-900 mt-0.5">
                      {formatCurrency(data.analytics.measuredMetrics.recordedPaymentsTotal, org.currency)}
                    </p>
                  </div>
                  <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50">
                    <p className="text-xs text-amber-800">Outstanding Balance</p>
                    <p className="text-xl font-bold text-amber-900 mt-0.5">
                      {formatCurrency(data.analytics.measuredMetrics.outstandingBalance, org.currency)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-[#09172D]">Participant Opinions (Feedback)</h2>
                    <p className="text-xs text-slate-600">
                      Reported separately from measured usage metrics so qualitative feedback is never mixed with operational stats.
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded bg-blue-50 text-[#087FE8] border border-blue-200 w-fit">
                    Source: Participant Opinions
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl bg-[#F4F7FB] border border-slate-200">
                    <p className="text-xs text-slate-500">Total Submissions</p>
                    <p className="text-2xl font-bold text-[#09172D]">{data.analytics.opinionMetrics.totalFeedbackItems}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F4F7FB] border border-slate-200">
                    <p className="text-xs text-slate-500">Open Issues</p>
                    <p className="text-2xl font-bold text-[#09172D]">{data.analytics.opinionMetrics.openIssuesCount}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F4F7FB] border border-slate-200">
                    <p className="text-xs text-slate-500">Resolved Issues</p>
                    <p className="text-2xl font-bold text-[#09172D]">{data.analytics.opinionMetrics.resolvedIssuesCount}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F4F7FB] border border-slate-200">
                    <p className="text-xs text-slate-500">Avg Resolution</p>
                    <p className="text-xl font-bold text-[#09172D]">
                      {data.analytics.opinionMetrics.averageResolutionHours !== null
                        ? `${data.analytics.opinionMetrics.averageResolutionHours}h`
                        : '—'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 5. PILOT MANAGEMENT (Owner/Admin/PlatformAdmin) */}
          {tab === 'management' && isAdmin && (
            <div className="space-y-6">
              <form
                onSubmit={(e) => void handleSaveEnrollment(e)}
                className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[#09172D]">Pilot Organization Record</h2>
                    <p className="text-xs text-slate-600">
                      Track enrollment contact, start/review dates, onboarding status, and pilot exit evaluation.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleExportCsv()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#09172D] hover:bg-slate-50 cursor-pointer shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Evaluation CSV
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Primary Pilot Contact Name</label>
                    <input
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Jane Doe"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Contact Email</label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="owner@contractor.com"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Pilot Start Date</label>
                    <input
                      type="date"
                      value={pilotStartDate}
                      onChange={(e) => setPilotStartDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Scheduled Review Date</label>
                    <input
                      type="date"
                      value={reviewDate}
                      onChange={(e) => setReviewDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Onboarding Status</label>
                    <select
                      value={onboardingStatus}
                      onChange={(e) => setOnboardingStatus(e.target.value as PilotOnboardingStatus)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Not Started">Not Started</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                      <option value="On Hold">On Hold</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Evaluation Status</label>
                    <select
                      value={evaluationStatus}
                      onChange={(e) => setEvaluationStatus(e.target.value as PilotEvaluationStatus)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Active Pilot">Active Pilot</option>
                      <option value="Under Review">Under Review</option>
                      <option value="Graduated">Graduated</option>
                      <option value="Exited">Exited</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Evaluation Notes</label>
                  <textarea
                    value={enrollNotes}
                    onChange={(e) => setEnrollNotes(e.target.value)}
                    rows={3}
                    placeholder="Onboarding blockers, review notes, or exit criteria summary..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2.5 rounded-xl bg-[#087FE8] text-white text-sm font-semibold hover:bg-[#0669C2] disabled:opacity-60 cursor-pointer"
                  >
                    {saving ? 'Saving...' : 'Save Pilot Record'}
                  </button>
                </div>
              </form>

              {isPlatformAdmin && data && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <h2 className="text-base font-bold text-[#09172D]">All Enrolled Pilot Organizations (Platform Admin)</h2>
                  {data.allEnrollments.length === 0 ? (
                    <p className="text-xs text-slate-500">No pilot organizations have been enrolled yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-3">Organization</th>
                            <th className="py-2 pr-3">Contact</th>
                            <th className="py-2 pr-3">Onboarding</th>
                            <th className="py-2 pr-3">Evaluation</th>
                            <th className="py-2">Review Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {data.allEnrollments.map((en) => (
                            <tr key={en.orgId}>
                              <td className="py-2.5 pr-3 font-semibold text-[#09172D]">{en.orgName}</td>
                              <td className="py-2.5 pr-3 text-slate-600">{en.contactName || en.contactEmail || '—'}</td>
                              <td className="py-2.5 pr-3">{en.onboardingStatus} ({en.onboardingCompletionPct}%)</td>
                              <td className="py-2.5 pr-3">{en.evaluationStatus}</td>
                              <td className="py-2.5">{en.reviewDate || '—'}</td>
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

          {/* 6. PRICING EXPERIMENTS (Experimental Only — NEVER activates live billing) */}
          {tab === 'pricing' && isAdmin && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 flex items-start gap-3">
                <FlaskConical className="w-5 h-5 text-[#087FE8] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-[#09172D]">Experimental Only — Live Billing Disabled</p>
                  <p className="text-xs text-slate-700">
                    These draft pricing comparisons are strictly for internal pilot validation and never modify Stripe plans, subscriptions, or customer charges.
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => void handleCreatePricingExperiment(e)}
                className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
              >
                <h2 className="text-base font-bold text-[#09172D]">Create Draft Pricing Comparison</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    value={expName}
                    onChange={(e) => setExpName(e.target.value)}
                    placeholder="Experiment name (e.g., Q1 HVAC Tier Test)"
                    required
                    minLength={2}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <input
                    value={expHypothesis}
                    onChange={(e) => setExpHypothesis(e.target.value)}
                    placeholder="Validation hypothesis..."
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#09172D] text-white text-xs font-semibold hover:bg-[#102746] cursor-pointer"
                >
                  Save Draft Experiment (3 Default Tiers)
                </button>
              </form>

              {data && data.pricingExperiments.length > 0 ? (
                data.pricingExperiments.map((exp) => (
                  <div key={exp.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-base font-bold text-[#09172D]">{exp.name}</p>
                        <p className="text-xs text-slate-600">{exp.hypothesis || 'Internal pricing hypothesis draft.'}</p>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleDeletePricingExperiment(exp.id)}
                        className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                        title="Delete experiment"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {exp.tiers.map((tier) => (
                        <div key={tier.id} className="p-4 rounded-xl bg-[#F4F7FB] border border-slate-200 space-y-1.5">
                          <p className="text-sm font-bold text-[#09172D]">{tier.name}</p>
                          <p className="text-xl font-bold text-[#087FE8]">
                            ${tier.monthlyPriceUsd}
                            <span className="text-xs font-normal text-slate-500"> / mo (draft)</span>
                          </p>
                          <p className="text-[11px] text-slate-600">
                            ${tier.annualPriceUsd}/yr • {tier.maxUsers} users • {tier.maxJobsPerMonth} jobs/mo
                          </p>
                          {tier.notes && <p className="text-[11px] text-slate-500 pt-1">{tier.notes}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                  No pricing experiments saved yet. Create one above to compare draft tiers internally.
                </div>
              )}
            </div>
          )}

          {/* 7. SUPPORT, INTEGRATION HEALTH & IMMUTABLE AUDIT LOGS */}
          {tab === 'audit' && isAdmin && data && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#09172D] flex items-center gap-2">
                    <Server className="w-4 h-4 text-[#087FE8]" />
                    Integration Health (No Secrets Shown)
                  </h2>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                    {data.failedBackgroundTasksCount} failed tasks
                  </span>
                </div>
                <div className="divide-y divide-slate-100">
                  {data.integrationHealth.map((intg) => {
                    const badge = INTEGRATION_BADGE[intg.status];
                    return (
                      <div key={intg.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[#09172D]">{intg.name}</p>
                          <p className="text-xs text-slate-600">{intg.notes}</p>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded text-[11px] font-semibold shrink-0 w-fit ${badge.className}`}>
                          {badge.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <h2 className="text-base font-bold text-[#09172D] flex items-center gap-2">
                  <ScrollText className="w-4 h-4 text-[#087FE8]" />
                  Immutable Pilot Audit History
                </h2>
                {data.auditLogs.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">No pilot audit entries recorded yet.</p>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {data.auditLogs.map((log) => (
                      <div key={log.id} className="p-3 rounded-xl bg-[#F4F7FB] border border-slate-200 text-xs space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#09172D]">{log.action.replace(/_/g, ' ')}</span>
                          <span className="text-[10px] text-slate-500">
                            {new Date(log.createdAtIso).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-slate-700">{log.summary}</p>
                        <p className="text-[11px] text-slate-500">By {log.actorName}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {!isAdmin && (tab === 'management' || tab === 'pricing' || tab === 'audit') && (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
              <ShieldAlert className="w-8 h-8 text-amber-600 mx-auto" />
              <p className="text-sm font-bold text-[#09172D]">Owner / Administrator Access Required</p>
              <p className="text-xs text-slate-600">
                Pilot enrollment, experimental pricing, and operational diagnostics are restricted to authorized administrators.
              </p>
            </div>
          )}

          {!isManager && (tab === 'onboarding' || tab === 'analytics') && (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-[#087FE8] mx-auto" />
              <p className="text-sm font-bold text-[#09172D]">Manager Access Required</p>
              <p className="text-xs text-slate-600">
                Onboarding setup and pilot analytics are visible to Managers, Administrators, and Owners. You can use the First-Job Demo and submit Feedback anytime.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
