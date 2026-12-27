import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  LayoutTemplate,
  Lock,
  Monitor,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  UploadCloud,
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
import {
  PLAN_WEBSITE_ENTITLEMENTS,
  WEBSITE_AI_CONTENT_TYPES,
  WEBSITE_TEMPLATES,
  canEditWebsite,
  canPublishWebsite,
  getWebsiteTemplate,
  slugifyBusinessName,
} from '../../lib/websiteBuilder';
import {
  checkWebsiteDomainOnServer,
  createWebsiteOnServer,
  fetchWebsiteAnalyticsOnServer,
  fetchWebsitesData,
  generateWebsiteAiDraftOnServer,
  publishWebsiteOnServer,
  reviewWebsiteAiDraftOnServer,
  syncWebsiteLeadsOnServer,
  unpublishWebsiteOnServer,
  updateWebsiteDomainOnServer,
  updateWebsiteOnServer,
  updateWebsitePermissionsOnServer,
  type WebsitesOverviewResponse,
} from '../../services/firestoreService';
import type {
  ContractorWebsite,
  OrgRole,
  Organization,
  WebsiteAiContentType,
  WebsiteAiDraft,
  WebsiteAnalyticsSummary,
  WebsiteContent,
  WebsiteTemplateId,
} from '../../types/domain';
import { ContractorSiteRenderer } from '../ContractorSiteRenderer';
import { Modal, type ToastItem } from '../BrandUI';

type BuilderTab = 'overview' | 'editor' | 'ai' | 'analytics' | 'settings';
type EditorSection =
  | 'branding'
  | 'hero'
  | 'services'
  | 'about'
  | 'locations'
  | 'contact'
  | 'testimonials'
  | 'faqs'
  | 'seo';

const HERO_IMAGE_PRESETS = [
  { label: 'HVAC System', url: '/src/assets/images/hero_hvac_texas_1798301713705.jpg' },
  { label: 'Plumbing Repair', url: '/src/assets/images/template_plumbing_hero_1798352018308.jpg' },
  { label: 'Electrical Panel', url: '/src/assets/images/template_electrical_hero_1798352018059.jpg' },
  { label: 'Roofing Exterior', url: '/src/assets/images/template_roofing_hero_1798352017959.jpg' },
  { label: 'Home Cleaning', url: '/src/assets/images/template_cleaning_hero_1798352018350.jpg' },
  { label: 'Home Services', url: '/src/assets/images/template_home_services_hero_1798352019696.jpg' },
  { label: 'Operations Office', url: '/src/assets/images/about_operations_office_1798301714181.jpg' },
  { label: 'Field Dispatch', url: '/src/assets/images/feature_field_dispatch_1798301713828.jpg' },
  { label: 'Commercial HVAC', url: '/src/assets/images/solutions_commercial_hvac_1798301715759.jpg' },
];

function cloneContent(content: WebsiteContent): WebsiteContent {
  return {
    ...content,
    colors: { ...content.colors },
    seo: { ...content.seo },
    services: content.services.map((s) => ({ ...s })),
    serviceLocations: [...content.serviceLocations],
    businessHours: content.businessHours.map((h) => ({ ...h })),
    testimonials: content.testimonials.map((t) => ({ ...t })),
    faqs: content.faqs.map((f) => ({ ...f })),
  };
}

function makeItemId(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

export function WebsiteBuilderView({
  org,
  role,
  getIdToken,
  onToast,
  onLeadsSynced,
}: {
  org: Organization;
  role: OrgRole;
  getIdToken: () => Promise<string | null>;
  onToast: (tone: ToastItem['tone'], message: string) => void;
  onLeadsSynced: () => Promise<void>;
}) {
  const [data, setData] = useState<WebsitesOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [tab, setTab] = useState<BuilderTab>('overview');
  const [editorSection, setEditorSection] = useState<EditorSection>('branding');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [showMobilePreview, setShowMobilePreview] = useState(false);

  // Local editable draft state
  const [draft, setDraft] = useState<WebsiteContent | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [syncingLeads, setSyncingLeads] = useState(false);
  const [newLocationInput, setNewLocationInput] = useState('');

  // Creation wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [wizTemplate, setWizTemplate] = useState<WebsiteTemplateId>('hvac');
  const [wizName, setWizName] = useState(org.name || '');
  const [wizSlug, setWizSlug] = useState(slugifyBusinessName(org.name || ''));
  const [wizSlugEdited, setWizSlugEdited] = useState(false);
  const [wizPhone, setWizPhone] = useState(org.phone || '');
  const [wizEmail, setWizEmail] = useState(org.email || '');
  const [wizAddress, setWizAddress] = useState(
    [org.city, org.state].filter(Boolean).join(', ')
  );
  const [wizAreas, setWizAreas] = useState(
    [org.city, org.state].filter(Boolean).join(', ')
  );
  const [creating, setCreating] = useState(false);

  // AI Assistant state
  const [aiType, setAiType] = useState<WebsiteAiContentType>('homepage_heading');
  const [aiTargetService, setAiTargetService] = useState('');
  const [aiTargetArea, setAiTargetArea] = useState('');
  const [aiInstructions, setAiInstructions] = useState('');
  const [generatingAi, setGeneratingAi] = useState(false);
  const [reviewingDraftId, setReviewingDraftId] = useState<string | null>(null);

  // Analytics state
  const [analyticsRange, setAnalyticsRange] = useState<number>(30);
  const [analyticsGranularity, setAnalyticsGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [analytics, setAnalytics] = useState<WebsiteAnalyticsSummary | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);

  // Settings & domain state
  const [domainInput, setDomainInput] = useState('');
  const [slugInput, setSlugInput] = useState('');
  const [privacyInput, setPrivacyInput] = useState('');
  const [analyticsEnabledInput, setAnalyticsEnabledInput] = useState(true);
  const [domainBusy, setDomainBusy] = useState(false);
  const [domainMessage, setDomainMessage] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadAll = useCallback(async (preferredSiteId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication session expired. Please sign in again.');
      const res = await fetchWebsitesData(token, org.id);
      setData(res);
      setSelectedSiteId((prev) => {
        const target = preferredSiteId || prev;
        if (target && res.websites.some((w) => w.id === target)) return target;
        return res.websites[0]?.id || null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load website builder data.');
    } finally {
      setLoading(false);
    }
  }, [org.id, getIdToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeSite: ContractorWebsite | null = useMemo(() => {
    if (!data?.websites.length) return null;
    return data.websites.find((w) => w.id === selectedSiteId) || data.websites[0] || null;
  }, [data, selectedSiteId]);

  useEffect(() => {
    if (!activeSite) {
      setDraft(null);
      setDirty(false);
      return;
    }
    setDraft(cloneContent(activeSite.draftContent));
    setDirty(false);
    setDomainInput(activeSite.customDomain?.hostname || '');
    setSlugInput(activeSite.slug || '');
    setPrivacyInput(activeSite.privacyNoticeText || '');
    setAnalyticsEnabledInput(activeSite.analyticsEnabled !== false);
    setDomainMessage(null);
    setAiTargetService(activeSite.draftContent.services[0]?.name || '');
    setAiTargetArea(activeSite.draftContent.serviceLocations[0] || '');
  }, [activeSite?.id, activeSite?.publishedVersion]);

  const loadAnalytics = useCallback(async (siteId: string, rangeDays: number) => {
    setAnalyticsLoading(true);
    try {
      const token = await getIdToken();
      if (!token) return;
      const res = await fetchWebsiteAnalyticsOnServer(token, siteId, rangeDays);
      setAnalytics(res.analytics);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load analytics.');
    } finally {
      setAnalyticsLoading(false);
    }
  }, [getIdToken, onToast]);

  useEffect(() => {
    if ((tab === 'analytics' || tab === 'overview') && activeSite?.id) {
      void loadAnalytics(activeSite.id, analyticsRange);
    }
  }, [tab, activeSite?.id, analyticsRange, loadAnalytics]);

  const canEdit = activeSite ? canEditWebsite(role, activeSite.permissions) : role === 'Owner' || role === 'Administrator' || role === 'Manager';
  const canPublish = activeSite ? canPublishWebsite(role, activeSite.permissions) : false;
  const isAdmin = role === 'Owner' || role === 'Administrator';
  const entitlements = data?.entitlements || PLAN_WEBSITE_ENTITLEMENTS.Starter;

  const siteSubmissions = useMemo(() => {
    if (!data || !activeSite) return [];
    return data.submissions.filter((s) => s.siteId === activeSite.id);
  }, [data, activeSite]);

  const pendingSyncCount = useMemo(
    () => (data?.submissions || []).filter((s) => s.syncStatus === 'Pending Sync').length,
    [data]
  );

  const siteDrafts = useMemo(() => {
    if (!data || !activeSite) return [];
    return data.aiDrafts.filter((d) => d.siteId === activeSite.id);
  }, [data, activeSite]);

  const siteLogs = useMemo(() => {
    if (!data || !activeSite) return [];
    return data.auditLogs.filter((l) => l.siteId === activeSite.id);
  }, [data, activeSite]);

  const publicUrl = useMemo(() => {
    if (!activeSite || !data) return '';
    const base = (data.baseUrl || window.location.origin).replace(/\/+$/, '');
    return `${base}/sites/${encodeURIComponent(activeSite.slug)}`;
  }, [activeSite, data]);

  function copyText(key: string, value: string) {
    if (!value) return;
    navigator.clipboard?.writeText(value).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    }).catch(() => {
      onToast('error', 'Clipboard copy failed.');
    });
  }

  function updateDraft(updater: (prev: WebsiteContent) => WebsiteContent) {
    setDraft((prev) => {
      if (!prev) return prev;
      return updater(cloneContent(prev));
    });
    setDirty(true);
  }

  async function handleCreateWebsite() {
    if (wizName.trim().length < 2) {
      onToast('error', 'Enter a business name of at least 2 characters.');
      return;
    }
    setCreating(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await createWebsiteOnServer(token, {
        orgId: org.id,
        templateId: wizTemplate,
        businessName: wizName.trim(),
        slug: wizSlug.trim() || undefined,
        contactPhone: wizPhone.trim(),
        contactEmail: wizEmail.trim(),
        contactAddress: wizAddress.trim(),
        serviceLocations: wizAreas.split(',').map((s) => s.trim()).filter(Boolean),
      });
      setWizardOpen(false);
      setWizardStep(1);
      onToast('success', 'Draft website created. Customize and publish when ready.');
      await loadAll(res.website.id);
      setTab('editor');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to create website.');
    } finally {
      setCreating(false);
    }
  }

  async function handleSaveDraft(overrideContent?: WebsiteContent) {
    if (!activeSite) return;
    const payloadContent = overrideContent || draft;
    if (!payloadContent) return;
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await updateWebsiteOnServer(token, activeSite.id, {
        draftContent: payloadContent,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              websites: prev.websites.map((w) => (w.id === res.website.id ? res.website : w)),
            }
          : prev
      );
      setDraft(cloneContent(res.website.draftContent));
      setDirty(false);
      onToast('success', 'Draft saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save draft.');
    } finally {
      setSaving(false);
    }
  }

  async function handleApplyTemplate(templateId: WebsiteTemplateId) {
    if (!activeSite || !draft || !canEdit) return;
    const allowed = entitlements.allowedTemplates.includes(templateId);
    if (!allowed) {
      onToast('error', `The ${getWebsiteTemplate(templateId).name} template requires a higher plan entitlement.`);
      return;
    }
    const tpl = getWebsiteTemplate(templateId);
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const nextContent: WebsiteContent = {
        ...cloneContent(draft),
        colors: { ...tpl.colors },
        heroImageUrl: tpl.heroImageUrl,
        aboutImageUrl: tpl.aboutImageUrl,
      };
      const res = await updateWebsiteOnServer(token, activeSite.id, {
        templateId,
        draftContent: nextContent,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              websites: prev.websites.map((w) => (w.id === res.website.id ? res.website : w)),
            }
          : prev
      );
      setDraft(cloneContent(res.website.draftContent));
      setDirty(false);
      onToast('success', `Switched design template to ${tpl.name}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to switch template.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish() {
    if (!activeSite || !canPublish) return;
    if (dirty && draft) {
      await handleSaveDraft(draft);
    }
    setPublishing(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await publishWebsiteOnServer(token, activeSite.id);
      onToast('success', `Website published live at ${res.publicUrl}`);
      await loadAll(activeSite.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to publish website.');
    } finally {
      setPublishing(false);
    }
  }

  async function handleUnpublish() {
    if (!activeSite || !canPublish) return;
    setPublishing(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      await unpublishWebsiteOnServer(token, activeSite.id);
      onToast('info', 'Website unpublished. Public visitors can no longer access it.');
      await loadAll(activeSite.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to unpublish website.');
    } finally {
      setPublishing(false);
    }
  }

  async function handleSyncLeads() {
    setSyncingLeads(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await syncWebsiteLeadsOnServer(token, org.id);
      if (res.syncedCount > 0) {
        onToast('success', `Synced ${res.syncedCount} website lead${res.syncedCount === 1 ? '' : 's'} to CRM Leads.`);
        await onLeadsSynced();
      } else {
        onToast('info', 'No pending website leads to sync.');
      }
      await loadAll(activeSite?.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to sync leads.');
    } finally {
      setSyncingLeads(false);
    }
  }

  async function handleGenerateAi() {
    if (!activeSite) return;
    setGeneratingAi(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await generateWebsiteAiDraftOnServer(token, activeSite.id, {
        contentType: aiType,
        targetServiceName: aiTargetService.trim() || undefined,
        targetArea: aiTargetArea.trim() || undefined,
        instructions: aiInstructions.trim() || undefined,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              aiDrafts: [res.draft, ...prev.aiDrafts],
              monthlyAiDraftCount: prev.monthlyAiDraftCount + 1,
            }
          : prev
      );
      setAiInstructions('');
      onToast('success', 'AI draft created. Review and approve before applying it to your site.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'AI draft generation failed.');
    } finally {
      setGeneratingAi(false);
    }
  }

  async function handleReviewAiDraft(aiDraft: WebsiteAiDraft, decision: 'Approved' | 'Rejected') {
    if (!activeSite) return;
    setReviewingDraftId(aiDraft.id);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await reviewWebsiteAiDraftOnServer(token, activeSite.id, aiDraft.id, decision);
      setData((prev) =>
        prev
          ? {
              ...prev,
              aiDrafts: prev.aiDrafts.map((d) => (d.id === aiDraft.id ? res.draft : d)),
            }
          : prev
      );

      if (decision === 'Approved' && draft) {
        const next = cloneContent(draft);
        if (aiDraft.contentType === 'homepage_heading') {
          if (aiDraft.generatedTitle) next.heroHeading = aiDraft.generatedTitle;
          if (aiDraft.generatedText) next.heroDescription = aiDraft.generatedText;
        } else if (aiDraft.contentType === 'about_us') {
          if (aiDraft.generatedTitle) next.aboutHeading = aiDraft.generatedTitle;
          if (aiDraft.generatedText) next.aboutBody = aiDraft.generatedText;
        } else if (aiDraft.contentType === 'seo_description') {
          if (aiDraft.generatedTitle) next.seo.pageTitle = aiDraft.generatedTitle.slice(0, 100);
          if (aiDraft.generatedText) next.seo.metaDescription = aiDraft.generatedText.slice(0, 220);
        } else if (aiDraft.contentType === 'service_description') {
          const targetIdx = next.services.findIndex(
            (s) => s.name.toLowerCase() === (aiDraft.targetField || '').toLowerCase()
          );
          if (targetIdx >= 0) {
            next.services[targetIdx].shortDescription = aiDraft.generatedText.slice(0, 320);
          } else if (next.services.length > 0) {
            next.services[0].shortDescription = aiDraft.generatedText.slice(0, 320);
          }
        } else if (aiDraft.contentType === 'faqs' && aiDraft.generatedItems?.length) {
          const additions = aiDraft.generatedItems.map((item) => ({
            id: makeItemId('faq'),
            question: item.heading,
            answer: item.body,
          }));
          next.faqs = [...additions, ...next.faqs].slice(0, 15);
        } else if (aiDraft.contentType === 'service_area_page') {
          next.aboutBody = `${next.aboutBody}\n\n${aiDraft.generatedText}`.trim().slice(0, 2000);
        }
        await handleSaveDraft(next);
        onToast('success', 'AI draft approved and applied to your site draft. Review before publishing.');
      } else {
        onToast('info', 'AI draft rejected.');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to record draft review.');
    } finally {
      setReviewingDraftId(null);
    }
  }

  async function handleSaveSettings() {
    if (!activeSite) return;
    setSaving(true);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await updateWebsiteOnServer(token, activeSite.id, {
        slug: slugInput !== activeSite.slug && activeSite.status !== 'Published' ? slugInput : undefined,
        privacyNoticeText: privacyInput,
        analyticsEnabled: analyticsEnabledInput,
      });
      onToast('success', 'Website settings updated.');
      await loadAll(res.website.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveDomain() {
    if (!activeSite) return;
    setDomainBusy(true);
    setDomainMessage(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await updateWebsiteDomainOnServer(token, activeSite.id, domainInput);
      setData((prev) =>
        prev
          ? {
              ...prev,
              websites: prev.websites.map((w) =>
                w.id === activeSite.id ? { ...w, customDomain: res.customDomain } : w
              ),
            }
          : prev
      );
      setDomainMessage(
        res.customDomain.hostname
          ? 'DNS TXT record generated. Verification stays Pending until your DNS record resolves.'
          : 'Custom domain cleared.'
      );
    } catch (err) {
      setDomainMessage(err instanceof Error ? err.message : 'Unable to update custom domain.');
    } finally {
      setDomainBusy(false);
    }
  }

  async function handleCheckDomain() {
    if (!activeSite) return;
    setDomainBusy(true);
    setDomainMessage(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await checkWebsiteDomainOnServer(token, activeSite.id);
      setData((prev) =>
        prev
          ? {
              ...prev,
              websites: prev.websites.map((w) =>
                w.id === activeSite.id ? { ...w, customDomain: res.customDomain } : w
              ),
            }
          : prev
      );
      setDomainMessage(res.message);
      onToast(res.verified ? 'success' : 'info', res.message);
    } catch (err) {
      setDomainMessage(err instanceof Error ? err.message : 'DNS check failed.');
    } finally {
      setDomainBusy(false);
    }
  }

  async function handleTogglePermission(
    key: 'allowManagersPublish' | 'allowTechniciansEdit' | 'allowTechniciansPublish',
    value: boolean
  ) {
    if (!activeSite || !isAdmin) return;
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication expired.');
      const res = await updateWebsitePermissionsOnServer(token, activeSite.id, { [key]: value });
      setData((prev) =>
        prev
          ? {
              ...prev,
              websites: prev.websites.map((w) =>
                w.id === activeSite.id ? { ...w, permissions: res.permissions } : w
              ),
            }
          : prev
      );
      onToast('success', 'Role permissions updated.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update permissions.');
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-9 w-64 bg-slate-200/70 rounded-lg animate-pulse" />
        <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 bg-white border border-red-200 rounded-xl text-sm text-red-700 space-y-3">
        <p className="font-semibold">Unable to load Website Builder</p>
        <p>{error}</p>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="px-4 py-2 bg-[#09172D] text-white rounded-lg text-xs font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const renderWizardBody = () => (
    <div className="space-y-6">
      {/* Step indicator */}
      <div className="flex items-center gap-3 text-xs font-medium text-slate-500 border-b border-slate-200 pb-3">
        <span className={wizardStep === 1 ? 'text-[#087FE8] font-semibold' : ''}>1. Choose Template</span>
        <span>·</span>
        <span className={wizardStep === 2 ? 'text-[#087FE8] font-semibold' : ''}>2. Business & URL</span>
        <span>·</span>
        <span className={wizardStep === 3 ? 'text-[#087FE8] font-semibold' : ''}>3. Contact & Launch Draft</span>
      </div>

      {wizardStep === 1 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {WEBSITE_TEMPLATES.map((tpl) => {
              const allowed = entitlements.allowedTemplates.includes(tpl.id);
              const selected = wizTemplate === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={!allowed}
                  onClick={() => setWizTemplate(tpl.id)}
                  className={`text-left rounded-xl border overflow-hidden transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                    selected
                      ? 'border-[#087FE8] ring-2 ring-[#087FE8]/20 bg-white'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <div className="aspect-[16/9] bg-slate-900 overflow-hidden relative">
                    <img
                      src={tpl.heroImageUrl}
                      alt={tpl.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#09172D]">{tpl.name}</p>
                      {!allowed && <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                    </div>
                    <p className="mt-1 text-xs text-slate-500 leading-relaxed">{tpl.description}</p>
                    {!allowed && (
                      <p className="mt-2 text-[11px] font-medium text-amber-700">
                        Requires Growth or Enterprise plan
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setWizardStep(2)}
              className="px-5 py-2 rounded-lg text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] cursor-pointer"
            >
              Continue
            </button>
          </div>
        </div>
      )}

      {wizardStep === 2 && (
        <div className="space-y-4 max-w-xl">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Business Name *</label>
            <input
              value={wizName}
              onChange={(e) => {
                setWizName(e.target.value);
                if (!wizSlugEdited) setWizSlug(slugifyBusinessName(e.target.value));
              }}
              placeholder="Apex Climate Services"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Public URL Slug *</label>
            <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-slate-50">
              <span className="px-3 py-2 text-xs text-slate-500 border-r border-slate-200 whitespace-nowrap">
                /sites/
              </span>
              <input
                value={wizSlug}
                onChange={(e) => {
                  setWizSlugEdited(true);
                  setWizSlug(slugifyBusinessName(e.target.value));
                }}
                placeholder="apex-climate-services"
                className="flex-1 px-3 py-2 text-sm bg-white focus:outline-none"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Preview URL: {(data?.baseUrl || window.location.origin).replace(/\/+$/, '')}/sites/{wizSlug || 'your-business'}
            </p>
          </div>
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setWizardStep(1)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => setWizardStep(3)}
              className="px-5 py-2 rounded-lg text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] cursor-pointer"
            >
              Continue
            </button>
          </div>
        </div>
      )}

      {wizardStep === 3 && (
        <div className="space-y-4 max-w-xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Phone</label>
              <input
                value={wizPhone}
                onChange={(e) => setWizPhone(e.target.value)}
                placeholder="(512) 555-0190"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Email</label>
              <input
                value={wizEmail}
                onChange={(e) => setWizEmail(e.target.value)}
                placeholder="dispatch@yourbusiness.com"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Business Address</label>
            <input
              value={wizAddress}
              onChange={(e) => setWizAddress(e.target.value)}
              placeholder="Austin, TX"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Service Areas (comma-separated)</label>
            <input
              value={wizAreas}
              onChange={(e) => setWizAreas(e.target.value)}
              placeholder="Austin, Round Rock, Cedar Park"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <p className="text-xs text-slate-500">
            Your site will be created as a private Draft. Public visitors cannot access it until you explicitly publish.
          </p>
          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setWizardStep(2)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
            >
              Back
            </button>
            <button
              type="button"
              disabled={creating}
              onClick={() => void handleCreateWebsite()}
              className="px-5 py-2 rounded-lg text-sm font-semibold text-white bg-[#09172D] hover:bg-[#102746] disabled:opacity-60 cursor-pointer"
            >
              {creating ? 'Creating Draft...' : 'Create Draft Website'}
            </button>
          </div>
        </div>
      )}
    </div>
  );

  // Empty state: Launch Website Creation Wizard immediately
  if (!activeSite) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="max-w-2xl mb-6">
            <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">
              Launch your contractor website
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Choose an industry-ready template to create a private draft website with built-in lead capture synced directly to your ServicePilot AI CRM.
            </p>
          </div>
          {canEdit ? (
            renderWizardBody()
          ) : (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-600">
              Your organization has not created a contractor website yet. Ask an Owner, Administrator, or Manager to set one up.
            </div>
          )}
        </div>
      </div>
    );
  }

  const trendData =
    analyticsGranularity === 'weekly'
      ? analytics?.weeklyTrends || []
      : analyticsGranularity === 'monthly'
      ? analytics?.monthlyTrends || []
      : analytics?.dailyTrends || [];

  const subTabs: Array<{ id: BuilderTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'editor', label: 'Design & Preview' },
    { id: 'ai', label: 'AI Content' },
    { id: 'analytics', label: 'Analytics' },
    { id: 'settings', label: 'Settings & Domain' },
  ];

  const editorSections: Array<{ id: EditorSection; label: string }> = [
    { id: 'branding', label: 'Brand & Colors' },
    { id: 'hero', label: 'Hero & CTAs' },
    { id: 'services', label: 'Services' },
    { id: 'about', label: 'About' },
    { id: 'locations', label: 'Areas & Hours' },
    { id: 'contact', label: 'Contact & Footer' },
    { id: 'testimonials', label: 'Testimonials' },
    { id: 'faqs', label: 'FAQs' },
    { id: 'seo', label: 'SEO' },
  ];

  const statusTone =
    activeSite.status === 'Published'
      ? 'text-emerald-700'
      : activeSite.status === 'Unpublished'
      ? 'text-amber-700'
      : 'text-slate-600';

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="text-xl sm:text-2xl font-bold text-[#09172D] tracking-tight truncate">
              {activeSite.draftContent.businessName}
            </h1>
            <span className="text-slate-300">·</span>
            <span className={`text-sm font-semibold ${statusTone}`}>{activeSite.status}</span>
            {activeSite.publishedVersion > 0 && (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-xs text-slate-500 tabular-nums">
                  v{activeSite.publishedVersion}
                </span>
              </>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span className="truncate max-w-md">{publicUrl}</span>
            <button
              type="button"
              onClick={() => copyText('publicUrl', publicUrl)}
              className="inline-flex items-center gap-1 text-[#087FE8] hover:underline cursor-pointer"
            >
              {copiedKey === 'publicUrl' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKey === 'publicUrl' ? 'Copied' : 'Copy URL'}</span>
            </button>
            {activeSite.status === 'Published' && (
              <a
                href={`/sites/${encodeURIComponent(activeSite.slug)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#087FE8] hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Open live</span>
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {data && data.websites.length > 1 && (
            <select
              value={activeSite.id}
              onChange={(e) => setSelectedSiteId(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
            >
              {data.websites.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.draftContent.businessName} ({w.status})
                </option>
              ))}
            </select>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setWizardStep(1);
                setWizName('');
                setWizSlug('');
                setWizSlugEdited(false);
                setWizardOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Site</span>
            </button>
          )}
          {dirty && canEdit && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveDraft()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Draft'}</span>
            </button>
          )}
          {canPublish && activeSite.status === 'Published' && (
            <button
              type="button"
              disabled={publishing}
              onClick={() => void handleUnpublish()}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
            >
              Unpublish
            </button>
          )}
          {canPublish && (
            <button
              type="button"
              disabled={publishing}
              onClick={() => void handlePublish()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#09172D] hover:bg-[#102746] disabled:opacity-60 cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>
                {publishing
                  ? 'Publishing...'
                  : activeSite.status === 'Published'
                  ? 'Publish Changes'
                  : 'Publish Website'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
        {subTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`pb-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
              tab === t.id
                ? 'border-[#087FE8] text-[#09172D]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {pendingSyncCount > 0 && (
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-sm text-[#09172D]">
                <span className="font-semibold tabular-nums">{pendingSyncCount}</span>{' '}
                website lead submission{pendingSyncCount === 1 ? '' : 's'} waiting to sync to CRM Leads.
              </div>
              <button
                type="button"
                disabled={syncingLeads}
                onClick={() => void handleSyncLeads()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] disabled:opacity-60 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingLeads ? 'animate-spin' : ''}`} />
                <span>Sync to CRM Leads</span>
              </button>
            </div>
          )}

          {/* Measured KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Measured Visits (30d)</p>
              <p className="mt-2 text-2xl font-bold text-[#09172D] tabular-nums">
                {analytics ? analytics.measuredVisits.toLocaleString() : '0'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Lead Submissions</p>
              <p className="mt-2 text-2xl font-bold text-[#09172D] tabular-nums">
                {siteSubmissions.length.toLocaleString()}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Conversion Rate (30d)</p>
              <p className="mt-2 text-2xl font-bold text-[#09172D] tabular-nums">
                {analytics?.conversionRatePercent !== null && analytics?.conversionRatePercent !== undefined
                  ? `${analytics.conversionRatePercent}%`
                  : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Custom Domain</p>
              <p className="mt-2 text-sm font-semibold text-[#09172D] truncate">
                {activeSite.customDomain?.hostname || 'Not configured'}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {activeSite.customDomain?.status || 'Not Configured'}
              </p>
            </div>
          </div>

          {/* Template Switcher */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-base font-semibold text-[#09172D]">Industry Templates</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Switch visual style and hero imagery while keeping your business copy and services.
                </p>
              </div>
              <span className="text-xs text-slate-500">
                Plan: {data?.plan || 'Starter'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {WEBSITE_TEMPLATES.map((tpl) => {
                const isCurrent = activeSite.templateId === tpl.id;
                const allowed = entitlements.allowedTemplates.includes(tpl.id);
                return (
                  <div
                    key={tpl.id}
                    className={`rounded-xl border overflow-hidden flex flex-col justify-between ${
                      isCurrent ? 'border-[#087FE8] ring-1 ring-[#087FE8]/25' : 'border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="aspect-[16/9] bg-slate-900 overflow-hidden">
                        <img
                          src={tpl.heroImageUrl}
                          alt={tpl.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-center"
                        />
                      </div>
                      <div className="p-4">
                        <p className="text-sm font-semibold text-[#09172D]">{tpl.name}</p>
                        <p className="mt-1 text-xs text-slate-500">{tpl.trade}</p>
                      </div>
                    </div>
                    <div className="px-4 pb-4">
                      {isCurrent ? (
                        <p className="text-xs font-semibold text-[#087FE8]">Active template</p>
                      ) : allowed && canEdit ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleApplyTemplate(tpl.id)}
                          className="text-xs font-semibold text-[#09172D] border border-slate-300 rounded-lg px-3 py-1.5 hover:bg-slate-50 cursor-pointer"
                        >
                          Use template
                        </button>
                      ) : !allowed ? (
                        <p className="text-xs text-amber-700 inline-flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          <span>Plan upgrade required</span>
                        </p>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Website Submissions */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[#09172D]">Recent Website Lead Submissions</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Source recorded as Website. Verified submissions sync directly into CRM Leads.
                </p>
              </div>
              <button
                type="button"
                disabled={syncingLeads}
                onClick={() => void handleSyncLeads()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingLeads ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
            </div>
            {siteSubmissions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No lead submissions yet. Once published, visitor inquiries from your website form appear here and sync to CRM Leads.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-3 font-medium">Reference</th>
                      <th className="px-4 py-3 font-medium">Customer</th>
                      <th className="px-4 py-3 font-medium">Service</th>
                      <th className="px-4 py-3 font-medium">Submitted</th>
                      <th className="px-6 py-3 font-medium">CRM Sync</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {siteSubmissions.slice(0, 12).map((sub) => (
                      <tr key={sub.id} className="hover:bg-slate-50/60">
                        <td className="px-6 py-3 font-medium text-[#09172D] tabular-nums">
                          {sub.referenceCode}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{sub.name}</p>
                          <p className="text-slate-500">{sub.email || sub.phone}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{sub.serviceRequested}</td>
                        <td className="px-4 py-3 text-slate-500 tabular-nums">
                          {sub.submittedAtIso.slice(0, 10)}
                        </td>
                        <td className="px-6 py-3 font-medium">
                          <span
                            className={
                              sub.syncStatus === 'Synced'
                                ? 'text-emerald-700'
                                : sub.syncStatus === 'Duplicate Skipped'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                            }
                          >
                            {sub.syncStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DESIGN & CONTENT EDITOR + LIVE PREVIEW */}
      {tab === 'editor' && draft && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {editorSections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setEditorSection(sec.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    editorSection === sec.id
                      ? 'bg-[#09172D] text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {sec.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowMobilePreview((v) => !v)}
                className="xl:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showMobilePreview ? 'Show Editor' : 'Show Preview'}</span>
              </button>
              <div className="hidden sm:flex items-center bg-white border border-slate-200 rounded-lg p-0.5">
                {([
                  { id: 'desktop', icon: Monitor, label: 'Desktop' },
                  { id: 'tablet', icon: Tablet, label: 'Tablet' },
                  { id: 'mobile', icon: Smartphone, label: 'Mobile' },
                ] as const).map(({ id, icon: Icon, label }) => (
                  <button
                    key={id}
                    type="button"
                    title={`${label} preview`}
                    aria-label={`${label} preview`}
                    onClick={() => setPreviewViewport(id)}
                    className={`p-1.5 rounded cursor-pointer ${
                      previewViewport === id
                        ? 'bg-[#09172D] text-white'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                ))}
              </div>
              {canEdit && (
                <button
                  type="button"
                  disabled={saving || !dirty}
                  onClick={() => void handleSaveDraft()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : dirty ? 'Save Draft' : 'Saved'}</span>
                </button>
              )}
            </div>
          </div>

          {!canEdit && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
              Read-only view. Your role ({role}) does not have permission to edit this website.
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Editor Form Panel */}
            <fieldset
              disabled={!canEdit}
              className={`xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4 ${
                showMobilePreview ? 'hidden xl:block' : 'block'
              }`}
            >
              {editorSection === 'branding' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Business Name</label>
                    <input
                      value={draft.businessName}
                      onChange={(e) => updateDraft((d) => ({ ...d, businessName: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Tagline</label>
                    <input
                      value={draft.tagline}
                      onChange={(e) => updateDraft((d) => ({ ...d, tagline: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Logo URL (optional, https://)</label>
                    <input
                      value={draft.logoUrl || ''}
                      onChange={(e) => updateDraft((d) => ({ ...d, logoUrl: e.target.value }))}
                      placeholder="https://example.com/logo.png"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {([
                      { key: 'primary', label: 'Primary' },
                      { key: 'accent', label: 'Accent' },
                      { key: 'surface', label: 'Surface' },
                      { key: 'text', label: 'Text' },
                    ] as const).map(({ key, label }) => (
                      <label key={key} className="block text-xs font-medium text-slate-700">
                        {label}
                        <div className="mt-1 flex items-center gap-2 border border-slate-300 rounded-lg px-2 py-1.5">
                          <input
                            type="color"
                            value={draft.colors[key]}
                            onChange={(e) =>
                              updateDraft((d) => ({
                                ...d,
                                colors: { ...d.colors, [key]: e.target.value },
                              }))
                            }
                            className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
                          />
                          <input
                            value={draft.colors[key]}
                            onChange={(e) =>
                              updateDraft((d) => ({
                                ...d,
                                colors: { ...d.colors, [key]: e.target.value },
                              }))
                            }
                            className="w-full text-xs uppercase font-mono focus:outline-none"
                          />
                        </div>
                      </label>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.showEmergencyBanner)}
                        onChange={(e) =>
                          updateDraft((d) => ({ ...d, showEmergencyBanner: e.target.checked }))
                        }
                      />
                      <span>Show top priority / emergency banner</span>
                    </label>
                    {draft.showEmergencyBanner && (
                      <input
                        value={draft.emergencyBannerText || ''}
                        onChange={(e) =>
                          updateDraft((d) => ({ ...d, emergencyBannerText: e.target.value }))
                        }
                        placeholder="Need urgent service? Request a callback."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    )}
                  </div>
                </>
              )}

              {editorSection === 'hero' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Hero Heading</label>
                    <textarea
                      rows={3}
                      value={draft.heroHeading}
                      onChange={(e) => updateDraft((d) => ({ ...d, heroHeading: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Hero Description</label>
                    <textarea
                      rows={4}
                      value={draft.heroDescription}
                      onChange={(e) => updateDraft((d) => ({ ...d, heroDescription: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Primary CTA</label>
                      <input
                        value={draft.primaryCtaLabel}
                        onChange={(e) => updateDraft((d) => ({ ...d, primaryCtaLabel: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Secondary CTA</label>
                      <input
                        value={draft.secondaryCtaLabel}
                        onChange={(e) => updateDraft((d) => ({ ...d, secondaryCtaLabel: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Hero Image URL</label>
                    <input
                      value={draft.heroImageUrl}
                      onChange={(e) => updateDraft((d) => ({ ...d, heroImageUrl: e.target.value }))}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      {HERO_IMAGE_PRESETS.slice(0, 6).map((preset) => (
                        <button
                          key={preset.url}
                          type="button"
                          onClick={() => updateDraft((d) => ({ ...d, heroImageUrl: preset.url }))}
                          className={`rounded overflow-hidden border aspect-[16/10] cursor-pointer ${
                            draft.heroImageUrl === preset.url ? 'border-[#087FE8] ring-2 ring-[#087FE8]/30' : 'border-slate-200'
                          }`}
                          title={preset.label}
                        >
                          <img
                            src={preset.url}
                            alt={preset.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {editorSection === 'services' && (
                <div className="space-y-4">
                  {draft.services.map((svc, idx) => (
                    <div key={svc.id} className="p-3 rounded-lg border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-500">Service {idx + 1}</span>
                        {draft.services.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((d) => ({
                                ...d,
                                services: d.services.filter((item) => item.id !== svc.id),
                              }))
                            }
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                            aria-label="Remove service"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <input
                        value={svc.name}
                        onChange={(e) =>
                          updateDraft((d) => {
                            d.services[idx].name = e.target.value;
                            return d;
                          })
                        }
                        placeholder="Service name"
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded"
                      />
                      <textarea
                        rows={2}
                        value={svc.shortDescription}
                        onChange={(e) =>
                          updateDraft((d) => {
                            d.services[idx].shortDescription = e.target.value;
                            return d;
                          })
                        }
                        placeholder="Short description"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                      <input
                        value={svc.priceNote || ''}
                        onChange={(e) =>
                          updateDraft((d) => {
                            d.services[idx].priceNote = e.target.value;
                            return d;
                          })
                        }
                        placeholder="Optional note (e.g. Written estimate)"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((d) => ({
                        ...d,
                        services: [
                          ...d.services,
                          {
                            id: makeItemId('svc'),
                            name: 'New Service',
                            shortDescription: 'Describe what this service includes.',
                          },
                        ],
                      }))
                    }
                    className="w-full py-2 text-xs font-semibold text-[#087FE8] border border-dashed border-[#087FE8]/50 rounded-lg hover:bg-blue-50 cursor-pointer"
                  >
                    + Add Service
                  </button>
                </div>
              )}

              {editorSection === 'about' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">About Heading</label>
                    <input
                      value={draft.aboutHeading}
                      onChange={(e) => updateDraft((d) => ({ ...d, aboutHeading: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">About Copy</label>
                    <textarea
                      rows={6}
                      value={draft.aboutBody}
                      onChange={(e) => updateDraft((d) => ({ ...d, aboutBody: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">About Image URL</label>
                    <input
                      value={draft.aboutImageUrl || ''}
                      onChange={(e) => updateDraft((d) => ({ ...d, aboutImageUrl: e.target.value }))}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                      {HERO_IMAGE_PRESETS.slice(6).map((preset) => (
                        <button
                          key={preset.url}
                          type="button"
                          onClick={() => updateDraft((d) => ({ ...d, aboutImageUrl: preset.url }))}
                          className="rounded overflow-hidden border border-slate-200 aspect-[16/10] cursor-pointer"
                          title={preset.label}
                        >
                          <img
                            src={preset.url}
                            alt={preset.label}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {editorSection === 'locations' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Service Locations</label>
                    <div className="flex gap-2 mb-2">
                      <input
                        value={newLocationInput}
                        onChange={(e) => setNewLocationInput(e.target.value)}
                        placeholder="Add city or neighborhood"
                        className="flex-1 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const val = newLocationInput.trim();
                          if (!val) return;
                          updateDraft((d) => ({
                            ...d,
                            serviceLocations: Array.from(new Set([...d.serviceLocations, val])),
                          }));
                          setNewLocationInput('');
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#09172D] rounded-lg cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {draft.serviceLocations.map((loc) => (
                        <div key={loc} className="flex items-center justify-between text-xs px-2.5 py-1.5 bg-slate-50 rounded border border-slate-200">
                          <span>{loc}</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((d) => ({
                                ...d,
                                serviceLocations: d.serviceLocations.filter((l) => l !== loc),
                              }))
                            }
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <label className="block text-xs font-medium text-slate-700">Business Hours</label>
                    {draft.businessHours.map((h, idx) => (
                      <div key={idx} className="space-y-1 p-2 rounded border border-slate-200">
                        <div className="flex gap-2">
                          <input
                            value={h.day}
                            onChange={(e) =>
                              updateDraft((d) => {
                                d.businessHours[idx].day = e.target.value;
                                return d;
                              })
                            }
                            className="w-1/2 px-2 py-1 text-xs border border-slate-300 rounded"
                          />
                          <input
                            value={h.hours}
                            onChange={(e) =>
                              updateDraft((d) => {
                                d.businessHours[idx].hours = e.target.value;
                                return d;
                              })
                            }
                            className="w-1/2 px-2 py-1 text-xs border border-slate-300 rounded"
                          />
                        </div>
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-500">
                          <input
                            type="checkbox"
                            checked={Boolean(h.closed)}
                            onChange={(e) =>
                              updateDraft((d) => {
                                d.businessHours[idx].closed = e.target.checked;
                                return d;
                              })
                            }
                          />
                          <span>Closed / by request</span>
                        </label>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {editorSection === 'contact' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                    <input
                      value={draft.contactPhone}
                      onChange={(e) => updateDraft((d) => ({ ...d, contactPhone: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                    <input
                      value={draft.contactEmail}
                      onChange={(e) => updateDraft((d) => ({ ...d, contactEmail: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Address / Area</label>
                    <input
                      value={draft.contactAddress}
                      onChange={(e) => updateDraft((d) => ({ ...d, contactAddress: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Footer Note</label>
                    <textarea
                      rows={3}
                      value={draft.footerNote}
                      onChange={(e) => updateDraft((d) => ({ ...d, footerNote: e.target.value }))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}

              {editorSection === 'testimonials' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    Only add genuine customer feedback you have permission to publish. Unapproved entries are never shown publicly.
                  </p>
                  {draft.testimonials.map((t, idx) => (
                    <div key={t.id} className="p-3 rounded-lg border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                          <input
                            type="checkbox"
                            checked={t.approved}
                            onChange={(e) =>
                              updateDraft((d) => {
                                d.testimonials[idx].approved = e.target.checked;
                                return d;
                              })
                            }
                          />
                          <span>Approved for public display</span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((d) => ({
                              ...d,
                              testimonials: d.testimonials.filter((item) => item.id !== t.id),
                            }))
                          }
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        value={t.authorName}
                        onChange={(e) =>
                          updateDraft((d) => {
                            d.testimonials[idx].authorName = e.target.value;
                            return d;
                          })
                        }
                        placeholder="Customer name"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                      <input
                        value={t.locationOrRole}
                        onChange={(e) =>
                          updateDraft((d) => {
                            d.testimonials[idx].locationOrRole = e.target.value;
                            return d;
                          })
                        }
                        placeholder="Neighborhood or property type"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                      <textarea
                        rows={3}
                        value={t.quote}
                        onChange={(e) =>
                          updateDraft((d) => {
                            d.testimonials[idx].quote = e.target.value;
                            return d;
                          })
                        }
                        placeholder="Verified customer quote"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((d) => ({
                        ...d,
                        testimonials: [
                          ...d.testimonials,
                          {
                            id: makeItemId('test'),
                            authorName: '',
                            locationOrRole: '',
                            quote: '',
                            approved: false,
                          },
                        ],
                      }))
                    }
                    className="w-full py-2 text-xs font-semibold text-[#087FE8] border border-dashed border-[#087FE8]/50 rounded-lg hover:bg-blue-50 cursor-pointer"
                  >
                    + Add Verified Testimonial
                  </button>
                </div>
              )}

              {editorSection === 'faqs' && (
                <div className="space-y-3">
                  {draft.faqs.map((faq, idx) => (
                    <div key={faq.id} className="p-3 rounded-lg border border-slate-200 space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-semibold text-slate-500">FAQ {idx + 1}</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((d) => ({
                              ...d,
                              faqs: d.faqs.filter((item) => item.id !== faq.id),
                            }))
                          }
                          className="text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        value={faq.question}
                        onChange={(e) =>
                          updateDraft((d) => {
                            d.faqs[idx].question = e.target.value;
                            return d;
                          })
                        }
                        placeholder="Question"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                      <textarea
                        rows={3}
                        value={faq.answer}
                        onChange={(e) =>
                          updateDraft((d) => {
                            d.faqs[idx].answer = e.target.value;
                            return d;
                          })
                        }
                        placeholder="Answer"
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((d) => ({
                        ...d,
                        faqs: [
                          ...d.faqs,
                          { id: makeItemId('faq'), question: 'New question?', answer: 'Provide a clear answer.' },
                        ],
                      }))
                    }
                    className="w-full py-2 text-xs font-semibold text-[#087FE8] border border-dashed border-[#087FE8]/50 rounded-lg hover:bg-blue-50 cursor-pointer"
                  >
                    + Add FAQ
                  </button>
                </div>
              )}

              {editorSection === 'seo' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">SEO Page Title</label>
                    <input
                      value={draft.seo.pageTitle}
                      maxLength={100}
                      onChange={(e) =>
                        updateDraft((d) => ({ ...d, seo: { ...d.seo, pageTitle: e.target.value } }))
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Meta Description</label>
                    <textarea
                      rows={3}
                      maxLength={220}
                      value={draft.seo.metaDescription}
                      onChange={(e) =>
                        updateDraft((d) => ({ ...d, seo: { ...d.seo, metaDescription: e.target.value } }))
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Social Sharing Image URL</label>
                    <input
                      value={draft.seo.ogImageUrl || ''}
                      onChange={(e) =>
                        updateDraft((d) => ({ ...d, seo: { ...d.seo, ogImageUrl: e.target.value } }))
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.seo.noIndex)}
                      onChange={(e) =>
                        updateDraft((d) => ({ ...d, seo: { ...d.seo, noIndex: e.target.checked } }))
                      }
                    />
                    <span>Discourage search engine indexing (noindex)</span>
                  </label>
                </>
              )}
            </fieldset>

            {/* Live Preview Panel */}
            <div
              className={`xl:col-span-8 bg-slate-200/70 border border-slate-300 rounded-xl p-3 sm:p-4 overflow-hidden ${
                showMobilePreview ? 'block' : 'hidden xl:block'
              }`}
            >
              <div className="mb-2 flex items-center justify-between text-[11px] text-slate-600 px-1">
                <span>Live Preview · {previewViewport}</span>
                <span>{dirty ? 'Unsaved draft changes' : 'Synced with saved draft'}</span>
              </div>
              <div className="flex justify-center overflow-x-auto">
                <div
                  className={`bg-white border border-slate-300 rounded-lg overflow-y-auto max-h-[760px] transition-all duration-200 ${
                    previewViewport === 'mobile'
                      ? 'w-[390px]'
                      : previewViewport === 'tablet'
                      ? 'w-[768px]'
                      : 'w-full'
                  }`}
                >
                  <ContractorSiteRenderer
                    templateId={activeSite.templateId}
                    content={draft}
                    previewMode
                    viewport={previewViewport}
                    privacyNoticeText={privacyInput}
                    analyticsEnabled={analyticsEnabledInput}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI CONTENT ASSISTANT */}
      {tab === 'ai' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#09172D] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#087FE8]" />
                  <span>AI Website Content Assistant</span>
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Drafts require explicit human review and approval before being applied or published.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
                {data?.monthlyAiDraftCount ?? 0} / {entitlements.monthlyAiDraftLimit} mo
              </span>
            </div>

            {!data?.aiConfigured && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Gemini API key is not configured on the server. AI drafting will remain unavailable until GEMINI_API_KEY is configured.
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Content Type</label>
              <select
                value={aiType}
                onChange={(e) => setAiType(e.target.value as WebsiteAiContentType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {WEBSITE_AI_CONTENT_TYPES.map((ct) => (
                  <option key={ct.id} value={ct.id}>
                    {ct.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">
                {WEBSITE_AI_CONTENT_TYPES.find((c) => c.id === aiType)?.description}
              </p>
            </div>

            {aiType === 'service_description' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Service</label>
                <select
                  value={aiTargetService}
                  onChange={(e) => setAiTargetService(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {(draft?.services || activeSite.draftContent.services).map((svc) => (
                    <option key={svc.id} value={svc.name}>
                      {svc.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {aiType === 'service_area_page' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Service Area</label>
                <input
                  value={aiTargetArea}
                  onChange={(e) => setAiTargetArea(e.target.value)}
                  placeholder="Austin, Round Rock, etc."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Verified Facts & Tone Guidance (optional)
              </label>
              <textarea
                rows={4}
                value={aiInstructions}
                onChange={(e) => setAiInstructions(e.target.value)}
                placeholder="Share only factual details you want included (e.g. residential & light commercial, written quotes, clear scheduling)."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="button"
              disabled={generatingAi || !canEdit || !data?.aiConfigured}
              onClick={() => void handleGenerateAi()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] disabled:opacity-55 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{generatingAi ? 'Generating Draft...' : 'Generate Draft for Review'}</span>
            </button>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <h3 className="text-sm font-semibold text-[#09172D]">
              Draft Review Queue ({siteDrafts.length})
            </h3>
            {siteDrafts.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                No AI drafts yet. Generated drafts always enter Pending Review and are never published automatically.
              </div>
            ) : (
              siteDrafts.map((item) => {
                const label =
                  WEBSITE_AI_CONTENT_TYPES.find((c) => c.id === item.contentType)?.label ||
                  item.contentType;
                return (
                  <div key={item.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs">
                        <span className="font-semibold text-[#09172D]">{label}</span>
                        {item.targetField && (
                          <span className="text-slate-500"> · {item.targetField}</span>
                        )}
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          item.status === 'Approved'
                            ? 'text-emerald-700'
                            : item.status === 'Rejected'
                            ? 'text-slate-500'
                            : 'text-amber-700'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>

                    {item.generatedTitle && (
                      <p className="text-sm font-bold text-[#09172D]">{item.generatedTitle}</p>
                    )}
                    <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                      {item.generatedText}
                    </p>
                    {item.generatedItems && item.generatedItems.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        {item.generatedItems.map((gi, idx) => (
                          <div key={idx} className="text-xs">
                            <p className="font-semibold text-slate-900">{gi.heading}</p>
                            <p className="text-slate-600 mt-0.5">{gi.body}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      {item.reviewNotice ||
                        'Review carefully for accuracy. Do not approve invented licenses, certifications, awards, or reviews.'}
                    </p>

                    {item.status === 'Pending Review' && canEdit && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={reviewingDraftId === item.id}
                          onClick={() => void handleReviewAiDraft(item, 'Approved')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve & Apply to Draft</span>
                        </button>
                        <button
                          type="button"
                          disabled={reviewingDraftId === item.id}
                          onClick={() => void handleReviewAiDraft(item, 'Rejected')}
                          className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                    {item.reviewedByName && (
                      <p className="text-[11px] text-slate-400">
                        Reviewed by {item.reviewedByName} · {(item.reviewedAtIso || '').slice(0, 10)}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ANALYTICS */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#09172D]">Website Analytics</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Retained up to {entitlements.analyticsRetentionDays} days on the {data?.plan || 'Starter'} plan.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={analyticsRange}
                onChange={(e) => setAnalyticsRange(Number(e.target.value))}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg"
              >
                <option value={7}>Last 7 days</option>
                <option value={30}>Last 30 days</option>
                {entitlements.analyticsRetentionDays >= 90 && (
                  <option value={90}>Last 90 days</option>
                )}
                {entitlements.analyticsRetentionDays >= 180 && (
                  <option value={180}>Last 180 days</option>
                )}
              </select>
              <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 text-xs">
                {(['daily', 'weekly', 'monthly'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setAnalyticsGranularity(g)}
                    className={`px-2.5 py-1 rounded capitalize font-medium cursor-pointer ${
                      analyticsGranularity === g
                        ? 'bg-[#09172D] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Measured Visits</p>
              <p className="mt-1 text-2xl font-bold text-[#09172D] tabular-nums">
                {analytics?.measuredVisits ?? 0}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Est. Unique Visitors</p>
              <p className="mt-1 text-2xl font-bold text-[#09172D] tabular-nums">
                {analytics?.estimatedUniqueVisitors ?? 0}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Lead Submissions</p>
              <p className="mt-1 text-2xl font-bold text-[#09172D] tabular-nums">
                {analytics?.leadSubmissions ?? 0}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">Conversion Rate</p>
              <p className="mt-1 text-2xl font-bold text-[#09172D] tabular-nums">
                {analytics?.conversionRatePercent !== null && analytics?.conversionRatePercent !== undefined
                  ? `${analytics.conversionRatePercent}%`
                  : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">CTA Clicks</p>
              <p className="mt-1 text-2xl font-bold text-[#09172D] tabular-nums">
                {analytics?.ctaClicks ?? 0}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-semibold text-[#09172D] mb-4 capitalize">
              {analyticsGranularity} visits & lead submissions
            </h3>
            {analyticsLoading ? (
              <div className="h-64 bg-slate-100 rounded-lg animate-pulse" />
            ) : !analytics?.hasData || trendData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg px-6">
                No measured visitor or lead events recorded for this date range yet. Real data appears here once your site is published and visited.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="visits" name="Measured Visits" fill="#09172D" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="leads" name="Lead Submissions" fill="#087FE8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-[#09172D] mb-3">Most Viewed Services</h3>
              {!analytics?.topServices.length ? (
                <p className="text-xs text-slate-500">No service selection events measured yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {analytics.topServices.map((s) => (
                    <div key={s.name} className="py-2 flex items-center justify-between text-xs">
                      <span className="text-slate-800">{s.name}</span>
                      <span className="font-semibold text-[#09172D] tabular-nums">{s.views}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-[#09172D] mb-3">Lead Sources</h3>
              {!analytics?.leadSources.length ? (
                <p className="text-xs text-slate-500">No lead submissions in this date range.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {analytics.leadSources.map((src) => (
                    <div key={src.source} className="py-2 flex items-center justify-between text-xs">
                      <span className="text-slate-800">{src.source}</span>
                      <span className="font-semibold text-[#09172D] tabular-nums">{src.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <p className="text-xs text-slate-500 bg-white border border-slate-200 rounded-lg px-4 py-3">
            {analytics?.privacyNote ||
              'Page views and lead submissions are measured directly. Unique visitors are estimated using daily-rotating salted hashes without tracking cookies. Browser Do Not Track signals and visitor opt-outs are honored automatically.'}
          </p>
        </div>
      )}

      {/* SETTINGS & DOMAIN */}
      {tab === 'settings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* General & Privacy Settings */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-[#09172D]">Publishing & Privacy</h2>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Public URL Slug</label>
                <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-slate-50">
                  <span className="px-3 py-2 text-xs text-slate-500 border-r border-slate-200">/sites/</span>
                  <input
                    value={slugInput}
                    disabled={!isAdmin || activeSite.status === 'Published'}
                    onChange={(e) => setSlugInput(slugifyBusinessName(e.target.value))}
                    className="flex-1 px-3 py-2 text-sm bg-white disabled:bg-slate-50 disabled:text-slate-500"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {activeSite.status === 'Published'
                    ? 'Unpublish the website first to change its public URL slug.'
                    : 'Only Owners and Administrators can modify the site slug.'}
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={analyticsEnabledInput}
                  onChange={(e) => setAnalyticsEnabledInput(e.target.checked)}
                />
                <span>Enable privacy-preserving visit statistics</span>
              </label>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Visitor Privacy Notice</label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={privacyInput}
                  onChange={(e) => setPrivacyInput(e.target.value)}
                  placeholder="Optional notice shown in your public website footer."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
              {canEdit && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveSettings()}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#09172D] hover:bg-[#102746] disabled:opacity-60 cursor-pointer"
                >
                  Save Settings
                </button>
              )}
              <div className="pt-3 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between">
                <span>Sitemap XML</span>
                <a
                  href={`/sites/${encodeURIComponent(activeSite.slug)}/sitemap.xml`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#087FE8] hover:underline inline-flex items-center gap-1"
                >
                  <span>/sites/{activeSite.slug}/sitemap.xml</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            {/* Custom Domain */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#09172D] flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#087FE8]" />
                  <span>Custom Domain</span>
                </h2>
                <span
                  className={`text-xs font-semibold ${
                    activeSite.customDomain?.status === 'Verified'
                      ? 'text-emerald-700'
                      : activeSite.customDomain?.status === 'Pending Verification'
                      ? 'text-amber-700'
                      : 'text-slate-500'
                  }`}
                >
                  {activeSite.customDomain?.status || 'Not Configured'}
                </span>
              </div>

              {!entitlements.customDomainAllowed && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  Custom domains are available on Growth and Enterprise plan entitlements. Your site remains accessible at /sites/{activeSite.slug}.
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Domain Hostname</label>
                <input
                  value={domainInput}
                  disabled={!isAdmin || !entitlements.customDomainAllowed}
                  onChange={(e) => setDomainInput(e.target.value)}
                  placeholder="www.yourbusiness.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>

              {activeSite.customDomain?.verificationToken && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                  <p className="font-semibold text-slate-800">DNS Verification Record Required</p>
                  <p className="text-slate-600">
                    Host: <span className="font-mono">_servicepilot.{activeSite.customDomain.hostname}</span>
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-slate-600 truncate font-mono">
                      TXT: {activeSite.customDomain.verificationToken}
                    </p>
                    <button
                      type="button"
                      onClick={() => copyText('dns', activeSite.customDomain.verificationToken || '')}
                      className="text-[#087FE8] hover:underline shrink-0 cursor-pointer"
                    >
                      {copiedKey === 'dns' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}

              {domainMessage && (
                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                  {domainMessage}
                </p>
              )}

              {isAdmin && entitlements.customDomainAllowed && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={domainBusy}
                    onClick={() => void handleSaveDomain()}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#09172D] hover:bg-[#102746] disabled:opacity-60 cursor-pointer"
                  >
                    Save Domain
                  </button>
                  {activeSite.customDomain?.hostname && (
                    <button
                      type="button"
                      disabled={domainBusy}
                      onClick={() => void handleCheckDomain()}
                      className="px-4 py-2 rounded-lg text-xs font-semibold text-[#087FE8] border border-[#087FE8]/40 hover:bg-blue-50 disabled:opacity-60 cursor-pointer"
                    >
                      Check DNS Verification
                    </button>
                  )}
                </div>
              )}
              <p className="text-[11px] text-slate-500">
                Ownership is only marked Verified after a live DNS TXT lookup matches your unique token.
              </p>
            </div>
          </div>

          {/* Role Permissions & Entitlements */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h2 className="text-base font-semibold text-[#09172D] flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#087FE8]" />
                <span>Team Publishing Permissions</span>
              </h2>
              <p className="text-xs text-slate-500">
                Owners and Administrators always retain edit and publish access.
              </p>
              {([
                { key: 'allowManagersPublish', label: 'Allow Managers to publish/unpublish website' },
                { key: 'allowTechniciansEdit', label: 'Allow Technicians to edit draft content' },
                { key: 'allowTechniciansPublish', label: 'Allow Technicians to publish/unpublish website' },
              ] as const).map((perm) => (
                <label
                  key={perm.key}
                  className="flex items-center justify-between gap-4 py-2 border-t border-slate-100 text-xs text-slate-800"
                >
                  <span>{perm.label}</span>
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={Boolean(activeSite.permissions?.[perm.key])}
                    onChange={(e) => void handleTogglePermission(perm.key, e.target.checked)}
                  />
                </label>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h2 className="text-base font-semibold text-[#09172D] flex items-center gap-2">
                <LayoutTemplate className="w-4 h-4 text-[#087FE8]" />
                <span>Plan Entitlement Readiness</span>
              </h2>
              <p className="text-xs text-slate-500">
                Configurable entitlements only — no live billing or charges are triggered.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 font-medium">Entitlement</th>
                      <th className="py-2 font-medium">Starter</th>
                      <th className="py-2 font-medium">Growth</th>
                      <th className="py-2 font-medium">Enterprise</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    <tr>
                      <td className="py-2 text-slate-700">Published sites</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Starter.maxPublishedWebsites}</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Growth.maxPublishedWebsites}</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Enterprise.maxPublishedWebsites}</td>
                    </tr>
                    <tr>
                      <td className="py-2 text-slate-700">Templates</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Starter.allowedTemplates.length}</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Growth.allowedTemplates.length}</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Enterprise.allowedTemplates.length}</td>
                    </tr>
                    <tr>
                      <td className="py-2 text-slate-700">AI drafts / mo</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Starter.monthlyAiDraftLimit}</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Growth.monthlyAiDraftLimit}</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Enterprise.monthlyAiDraftLimit}</td>
                    </tr>
                    <tr>
                      <td className="py-2 text-slate-700">Custom domain</td>
                      <td>No</td>
                      <td>Yes</td>
                      <td>Yes</td>
                    </tr>
                    <tr>
                      <td className="py-2 text-slate-700">Analytics days</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Starter.analyticsRetentionDays}</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Growth.analyticsRetentionDays}</td>
                      <td>{PLAN_WEBSITE_ENTITLEMENTS.Enterprise.analyticsRetentionDays}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Audit Logs */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-[#09172D]">Website Audit Log</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Immutable history of publishing, configuration, domain, AI review, and lead sync actions.
              </p>
            </div>
            {siteLogs.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No audit entries recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-2.5 font-medium">When</th>
                      <th className="px-4 py-2.5 font-medium">Actor</th>
                      <th className="px-4 py-2.5 font-medium">Action</th>
                      <th className="px-6 py-2.5 font-medium">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {siteLogs.slice(0, 25).map((log) => (
                      <tr key={log.id}>
                        <td className="px-6 py-2.5 text-slate-500 tabular-nums whitespace-nowrap">
                          {log.createdAtIso.slice(0, 16).replace('T', ' ')}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                          {log.actorName} ({log.actorRole})
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{log.action}</td>
                        <td className="px-6 py-2.5 text-slate-700">{log.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Website Wizard Modal */}
      <Modal
        open={wizardOpen}
        title="Create new contractor website"
        subtitle="Starts as a private draft isolated to your organization"
        onClose={() => {
          if (!creating) setWizardOpen(false);
        }}
        maxWidth="max-w-4xl"
      >
        {renderWizardBody()}
      </Modal>
    </div>
  );
}
