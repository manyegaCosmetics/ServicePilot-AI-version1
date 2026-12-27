import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity as ActivityIcon,
  BarChart3,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  GitBranch,
  Globe,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Plus,
  Receipt,
  Rocket,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  TrendingUp,
  UserCog,
  Users,
  Wrench,
  X,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { extractFriendlyError } from '../../lib/firebase';
import { makeSafeId } from '../../lib/format';
import { clearTechOfflineStorage } from '../../lib/technicianEngine';
import {
  addOrgMemberRecord,
  convertLeadOnServer,
  createAppointmentOnServer,
  createCustomer,
  createEstimateApprovalLinkOnServer,
  createEstimateOnServer,
  createInvoiceFromEstimateOnServer,
  createInvoiceFromJobOnServer,
  createInvoiceOnServer,
  createJobFromEstimateOnServer,
  createJobOnServer,
  createLead,
  deleteAppointment,
  deleteCustomer,
  deleteEstimate,
  deleteInvoice,
  deleteJob,
  deleteLead,
  duplicateEstimateOnServer,
  fetchAllOrgData,
  fetchIsPlatformAdmin,
  fetchOrganization,
  issueInvoiceOnServer,
  loadTexasDemoData,
  logActivity,
  recordInvoicePaymentOnServer,
  removeMember,
  scheduleJobOnServer,
  sendEstimateEmailOnServer,
  sendInvoiceEmailOnServer,
  syncEstimateApprovalOnServer,
  syncWebsiteLeadsOnServer,
  updateAppointmentOnServer,
  updateCustomer,
  updateEstimateOnServer,
  updateInvoiceOnServer,
  updateJobOnServer,
  updateLead,
  updateMemberProfile,
  updateMemberRole,
  updateOrganization,
  updateSubscription,
  voidInvoiceOnServer,
} from '../../services/firestoreService';
import type {
  Activity,
  Appointment,
  AppSection,
  Customer,
  DateFormatOption,
  Estimate,
  Invoice,
  Job,
  Lead,
  Membership,
  OrgRole,
  Subscription,
  SupportedCurrency,
} from '../../types/domain';
import { Modal, ServicePilotMark, ToastStack, type ToastItem } from '../BrandUI';
import { AiAssistantView } from './AiAssistantView';
import { AppointmentsView } from './AppointmentsView';
import { CustomersView } from './CustomersView';
import { CustomerPortalAdminView } from './CustomerPortalAdminView';
import { DashboardOverview } from './DashboardOverview';
import { EstimatesView } from './EstimatesView';
import { InvoicesView } from './InvoicesView';
import { JobsView } from './JobsView';
import { LeadsView } from './LeadsView';
import { ReportsView } from './ReportsView';
import { SettingsView } from './SettingsView';
import { TeamView } from './TeamView';
import { WebsiteBuilderView } from './WebsiteBuilderView';
import { MarketingView } from './MarketingView';
import { InventoryView } from './InventoryView';
import { BillingView } from './BillingView';
import { SaasAdminView } from './SaasAdminView';
import { AnalyticsView } from './AnalyticsView';
import { TechnicianMobileWorkspace } from './TechnicianMobileWorkspace';
import { ProductionReadinessView } from './ProductionReadinessView';
import { PilotView } from './PilotView';

const NAV_ITEMS: { id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'technician', label: 'Field App', icon: Smartphone },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'leads', label: 'Leads', icon: GitBranch },
  { id: 'jobs', label: 'Jobs', icon: Wrench },
  { id: 'appointments', label: 'Appointments', icon: Calendar },
  { id: 'estimates', label: 'Estimates', icon: FileText },
  { id: 'invoices', label: 'Invoices', icon: Receipt },
  { id: 'inventory', label: 'Inventory', icon: Package },
  { id: 'website', label: 'Website Builder', icon: LayoutTemplate },
  { id: 'marketing', label: 'Marketing', icon: Megaphone },
  { id: 'ai', label: 'AI Assistant', icon: Sparkles },
  { id: 'portal', label: 'Customer Portal', icon: Globe },
  { id: 'analytics', label: 'Analytics', icon: TrendingUp },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'team', label: 'Team', icon: UserCog },
  { id: 'billing', label: 'Billing & Usage', icon: CreditCard },
  { id: 'admin', label: 'SaaS Admin', icon: ShieldCheck },
  { id: 'readiness', label: 'Readiness', icon: ActivityIcon },
  { id: 'pilot', label: 'Pilot & Setup', icon: Rocket },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function WorkspaceShell({ onBackHome }: { onBackHome: () => void }) {
  const {
    user,
    org,
    membership,
    memberships,
    logout,
    getIdToken,
    refreshUserAndOrg,
    switchOrg,
    createOrg,
  } = useAuth();
  const [section, setSection] = useState<AppSection>('dashboard');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [orgNames, setOrgNames] = useState<Record<string, string>>({});
  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgTrade, setNewOrgTrade] = useState('HVAC');
  const [newOrgCity, setNewOrgCity] = useState('Dallas');
  const [newOrgState, setNewOrgState] = useState('Texas');
  const [newOrgCountry, setNewOrgCountry] = useState('United States');
  const [newOrgCurrency, setNewOrgCurrency] = useState<SupportedCurrency>('USD');
  const [newOrgTimeZone, setNewOrgTimeZone] = useState('America/Chicago');
  const [newOrgDateFormat, setNewOrgDateFormat] = useState<DateFormatOption>('MM/DD/YYYY');
  const [creatingOrg, setCreatingOrg] = useState(false);
  const [createOrgError, setCreateOrgError] = useState<string | null>(null);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [estimates, setEstimates] = useState<Estimate[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [members, setMembers] = useState<Membership[]>([]);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [focusJobId, setFocusJobId] = useState<string | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [techLandingApplied, setTechLandingApplied] = useState(false);

  useEffect(() => {
    if (techLandingApplied || !membership?.role) return;
    if (membership.role === 'Technician') {
      setSection('technician');
    }
    setTechLandingApplied(true);
  }, [membership?.role, techLandingApplied]);

  const pushToast = useCallback((tone: ToastItem['tone'], message: string) => {
    const id = makeSafeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshData = useCallback(async () => {
    if (!org?.id || !user?.uid) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchAllOrgData(org.id, {
        role: membership?.role,
        uid: user.uid,
      });
      setCustomers(data.customers);
      setLeads(data.leads);
      setJobs(data.jobs);
      setAppointments(data.appointments);
      setEstimates(data.estimates);
      setInvoices(data.invoices);
      setActivities(data.activities);
      setMembers(data.members);
      setSubscription(data.subscription);
    } catch (err) {
      setLoadError(extractFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [org?.id, user?.uid, membership?.role]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  useEffect(() => {
    if (!user?.uid) {
      setIsPlatformAdmin(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;
        const res = await fetchIsPlatformAdmin(token);
        if (!cancelled) setIsPlatformAdmin(Boolean(res.isPlatformAdmin));
      } catch {
        if (!cancelled) setIsPlatformAdmin(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, getIdToken]);

  // Quietly sync any Sent/Viewed estimates that have an active customer approval link when opening Estimates
  useEffect(() => {
    if (section !== 'estimates' || !org?.id) return;
    const role = membership?.role;
    if (role !== 'Owner' && role !== 'Administrator' && role !== 'Manager') return;
    const pending = estimates.filter(
      (e) => Boolean(e.approvalTokenHash) && (e.status === 'Sent' || e.status === 'Viewed')
    );
    if (pending.length === 0) return;
    let cancelled = false;
    void (async () => {
      const token = await getIdToken();
      if (!token || cancelled) return;
      let anySynced = false;
      for (const est of pending.slice(0, 10)) {
        try {
          const res = await syncEstimateApprovalOnServer(token, est.id);
          if (res.synced) anySynced = true;
        } catch {
          // Best-effort sync; user can also trigger manually from preview
        }
      }
      if (anySynced && !cancelled) {
        await refreshData();
      }
    })();
    return () => {
      cancelled = true;
    };
    // Intentionally triggered when entering the estimates tab or switching org
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, org?.id]);

  // Quietly sync pending website lead submissions into CRM Leads on workspace load or entering Leads/Website tabs
  useEffect(() => {
    if (!org?.id) return;
    if (section !== 'leads' && section !== 'website' && section !== 'dashboard') return;
    const role = membership?.role;
    if (role !== 'Owner' && role !== 'Administrator' && role !== 'Manager') return;
    let cancelled = false;
    void (async () => {
      try {
        const token = await getIdToken();
        if (!token || cancelled) return;
        const res = await syncWebsiteLeadsOnServer(token, org.id);
        if (res.syncedCount > 0 && !cancelled) {
          await refreshData();
          pushToast(
            'success',
            `${res.syncedCount} new website lead${res.syncedCount === 1 ? '' : 's'} added to Leads.`
          );
        }
      } catch {
        // Best-effort sync; users can also trigger manually in Website Builder
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, org?.id]);

  useEffect(() => {
    const activeMemberships = memberships.filter((m) => m.status === 'Active');
    if (activeMemberships.length === 0) return;
    let cancelled = false;
    void (async () => {
      const updates: Record<string, string> = {};
      if (org?.id && org.name) updates[org.id] = org.name;
      await Promise.all(
        activeMemberships.map(async (m) => {
          if (updates[m.orgId]) return;
          try {
            const fetched = await fetchOrganization(m.orgId);
            if (fetched?.name) updates[m.orgId] = fetched.name;
          } catch {
            // fallback to orgId label
          }
        })
      );
      if (!cancelled) {
        setOrgNames((prev) => ({ ...prev, ...updates }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [memberships, org?.id, org?.name]);

  if (!org || !membership || !user) return null;

  const activeMemberships = memberships.filter((m) => m.status === 'Active');

  const role: OrgRole = membership.role;
  const isAdmin = role === 'Owner' || role === 'Administrator';
  const isManagerOrAbove = isAdmin || role === 'Manager';
  const isTechOnly = role === 'Technician';
  const actorName = membership.displayName || user.displayName || user.email || 'User';

  async function recordAct(category: Activity['category'], message: string) {
    if (!org || !user) return;
    await logActivity({ orgId: org.id, actorId: user.uid, actorName, category, message });
  }

  async function handleLoadDemo() {
    if (!org || !user) return;
    setDemoLoading(true);
    try {
      await loadTexasDemoData({
        orgId: org.id,
        actorId: user.uid,
        actorName,
        currency: org.currency,
      });
      await refreshUserAndOrg();
      await refreshData();
      pushToast('success', 'Loaded Texas HVAC demonstration records.');
    } catch (err) {
      pushToast('error', extractFriendlyError(err));
    } finally {
      setDemoLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-[#F4F7FB]">
      {/* Mobile Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#09172D]/60 lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Collapsible Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen bg-[#09172D] text-slate-300 flex flex-col border-r border-[#102746] transition-transform lg:transition-all duration-200 no-print ${
          mobileOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0'
        } ${collapsed ? 'lg:w-[76px]' : 'lg:w-64'}`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#102746] shrink-0">
          <button
            onClick={onBackHome}
            className="flex items-center gap-2.5 text-white font-bold text-base truncate cursor-pointer"
            title="View public site"
          >
            <ServicePilotMark className="w-7 h-7 shrink-0" light />
            {!collapsed && <span className="truncate">ServicePilot AI</span>}
          </button>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.filter((item) => {
            if (item.id === 'admin') return isPlatformAdmin;
            if (item.id === 'billing' || item.id === 'readiness') return isAdmin;
            if (item.id === 'portal' || item.id === 'marketing') return role !== 'Technician';
            return true;
          }).map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setSection(item.id);
                  setMobileOpen(false);
                }}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#087FE8] text-white'
                    : 'text-slate-300 hover:bg-[#102746] hover:text-white'
                } ${collapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#102746] space-y-1 shrink-0">
          <button
            onClick={() => setCollapsed((v) => !v)}
            className={`hidden lg:flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-[#102746] cursor-pointer ${
              collapsed ? 'justify-center' : ''
            }`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
          <button
            onClick={async () => {
              clearTechOfflineStorage();
              await logout();
              onBackHome();
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-[#102746] cursor-pointer ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#09172D] hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#09172D] truncate">
                {NAV_ITEMS.find((n) => n.id === section)?.label}
              </p>
              <p className="text-xs text-slate-500 truncate">{org.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 border border-slate-200 rounded-lg px-2 py-1 bg-[#F4F7FB]">
              <Building2 className="w-3.5 h-3.5 text-[#087FE8] shrink-0" />
              <select
                value={org.id}
                onChange={(e) => {
                  const nextId = e.target.value;
                  if (nextId === '__new_org__') {
                    setCreateOrgError(null);
                    setCreateOrgOpen(true);
                    return;
                  }
                  if (nextId !== org.id) {
                    void switchOrg(nextId);
                  }
                }}
                aria-label="Switch organization"
                className="text-xs font-medium text-[#09172D] bg-transparent max-w-[160px] focus:outline-none cursor-pointer"
              >
                {activeMemberships.map((m) => (
                  <option key={m.orgId} value={m.orgId}>
                    {orgNames[m.orgId] || (m.orgId === org.id ? org.name : m.orgId)} ({m.role})
                  </option>
                ))}
                <option value="__new_org__">+ Create organization...</option>
              </select>
            </div>
            <button
              onClick={() => {
                setCreateOrgError(null);
                setCreateOrgOpen(true);
              }}
              className="md:hidden p-2 rounded-lg text-slate-500 hover:text-[#087FE8] hover:bg-slate-100 transition-colors cursor-pointer"
              title="Create organization"
              aria-label="Create organization"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              onClick={() => void refreshData()}
              className="p-2 rounded-lg text-slate-500 hover:text-[#09172D] hover:bg-slate-100 transition-colors cursor-pointer"
              title="Refresh workspace data"
              aria-label="Refresh workspace data"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#087FE8]' : ''}`} />
            </button>
            <div className="hidden sm:block text-right">
              <p className="text-xs font-semibold text-[#09172D] leading-tight">{actorName}</p>
              <p className="text-[11px] text-slate-500 leading-tight">{role}</p>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loadError && (
            <div className="mb-5 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {loadError}
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="h-8 w-56 bg-slate-200/70 rounded-lg animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
                ))}
              </div>
              <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
              {section === 'dashboard' && (
                <DashboardOverview
                  org={org}
                  customers={customers}
                  leads={leads}
                  jobs={jobs}
                  appointments={appointments}
                  estimates={estimates}
                  invoices={invoices}
                  activities={activities}
                  members={members}
                  canLoadDemo={isAdmin}
                  demoLoading={demoLoading}
                  onLoadDemo={() => void handleLoadDemo()}
                  onNavigate={setSection}
                />
              )}

              {section === 'technician' && (
                <TechnicianMobileWorkspace
                  org={org}
                  role={role}
                  userId={user.uid}
                  actorName={actorName}
                  getIdToken={getIdToken}
                  onToast={pushToast}
                  onSwitchToStandardWorkspace={() => setSection('dashboard')}
                />
              )}

              {section === 'customers' && (
                <CustomersView
                  org={org}
                  customers={customers}
                  leads={leads}
                  jobs={jobs}
                  estimates={estimates}
                  invoices={invoices}
                  canEdit={isManagerOrAbove}
                  canDelete={isAdmin}
                  onSave={async (data, editingId) => {
                    if (editingId) {
                      await updateCustomer(editingId, data);
                      await recordAct('customer', `Updated customer "${data.name}".`);
                      pushToast('success', 'Customer updated.');
                    } else {
                      await createCustomer({ ...data, orgId: org.id, createdBy: user.uid });
                      await recordAct('customer', `Added customer "${data.name}".`);
                      pushToast('success', 'Customer created.');
                    }
                    await refreshData();
                  }}
                  onDelete={async (c) => {
                    await deleteCustomer(c.id);
                    await recordAct('customer', `Deleted customer "${c.name}".`);
                    pushToast('info', 'Customer deleted.');
                    await refreshData();
                  }}
                />
              )}

              {section === 'leads' && (
                <LeadsView
                  org={org}
                  leads={leads}
                  members={members}
                  actorName={actorName}
                  canEdit={isManagerOrAbove}
                  canDelete={isAdmin}
                  onSave={async (data, editingId) => {
                    if (editingId) {
                      const prev = leads.find((item) => item.id === editingId);
                      const patch =
                        prev?.status === 'Converted'
                          ? { notes: data.notes, activityNotes: data.activityNotes }
                          : data;
                      await updateLead(editingId, patch);
                      await recordAct(
                        'lead',
                        prev?.status === 'Converted'
                          ? `Updated notes on converted lead "${prev.name}".`
                          : `Updated lead "${data.name}" (${data.status}).`
                      );
                      pushToast('success', 'Lead updated.');
                    } else {
                      await createLead({ ...data, orgId: org.id, createdBy: user.uid });
                      await recordAct('lead', `Created lead "${data.name}".`);
                      pushToast('success', 'Lead created.');
                    }
                    await refreshData();
                  }}
                  onDelete={async (l) => {
                    await deleteLead(l.id);
                    await recordAct('lead', `Deleted lead "${l.name}".`);
                    pushToast('info', 'Lead deleted.');
                    await refreshData();
                  }}
                  onConvert={async (l, createLinkedJob) => {
                    const token = await getIdToken();
                    if (!token) {
                      throw new Error('Authentication session expired. Please sign in again.');
                    }
                    const result = await convertLeadOnServer({
                      leadId: l.id,
                      orgId: org.id,
                      token,
                      createLinkedJob,
                    });
                    pushToast(
                      'success',
                      result.jobNumber
                        ? `Converted "${l.name}" into customer and job ${result.jobNumber}.`
                        : `Converted "${l.name}" into a customer.`
                    );
                    await refreshData();
                  }}
                />
              )}

              {section === 'jobs' && (
                <JobsView
                  org={org}
                  jobs={jobs}
                  appointments={appointments}
                  customers={customers}
                  leads={leads}
                  estimates={estimates}
                  invoices={invoices}
                  activities={activities}
                  members={members}
                  canCreateEdit={isManagerOrAbove}
                  isTechnicianOnly={isTechOnly}
                  canDelete={isAdmin}
                  initialJobId={focusJobId}
                  onClearInitialJobId={() => setFocusJobId(null)}
                  onCreateJob={async (payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const created = await createJobOnServer(token, payload);
                    pushToast(
                      'success',
                      created.conflictOverridden
                        ? `Created ${created.jobNumber} (conflict overridden & logged).`
                        : `Created job ${created.jobNumber}.`
                    );
                    await refreshData();
                    return { id: created.id, jobNumber: created.jobNumber };
                  }}
                  onUpdateJob={async (jobId, payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const updated = await updateJobOnServer(token, jobId, payload);
                    pushToast(
                      'success',
                      updated.conflictOverridden
                        ? 'Job updated (schedule conflict overridden & logged).'
                        : 'Job updated.'
                    );
                    await refreshData();
                  }}
                  onDeleteJob={async (j) => {
                    await deleteJob(j.id);
                    await recordAct('job', `Deleted job ${j.jobNumber}.`);
                    pushToast('info', 'Job deleted.');
                    await refreshData();
                  }}
                  onCreateInvoiceFromJob={async (j) => {
                    try {
                      const token = await getIdToken();
                      if (!token) throw new Error('Authentication session expired. Please sign in again.');
                      const created = await createInvoiceFromJobOnServer(token, j.id, {
                        orgId: org.id,
                      });
                      pushToast('success', `Created draft invoice ${created.invoiceNumber} from ${j.jobNumber}.`);
                      await refreshData();
                      setSection('invoices');
                    } catch (err) {
                      pushToast('error', extractFriendlyError(err));
                    }
                  }}
                  onOpenCalendar={() => setSection('appointments')}
                  getIdToken={getIdToken}
                  onToast={pushToast}
                />
              )}

              {section === 'appointments' && (
                <AppointmentsView
                  org={org}
                  appointments={appointments}
                  customers={customers}
                  jobs={jobs}
                  members={members}
                  canCreateEdit={isManagerOrAbove}
                  isTechnicianOnly={isTechOnly}
                  canDelete={isAdmin}
                  onCreateAppointment={async (payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const res = await createAppointmentOnServer(token, payload);
                    pushToast(
                      'success',
                      res.conflictOverridden
                        ? 'Appointment scheduled (conflict overridden & logged).'
                        : 'Appointment scheduled.'
                    );
                    await refreshData();
                  }}
                  onUpdateAppointment={async (id, payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const res = await updateAppointmentOnServer(token, id, payload);
                    pushToast(
                      'success',
                      res.conflictOverridden
                        ? 'Appointment updated (conflict overridden & logged).'
                        : 'Appointment updated.'
                    );
                    await refreshData();
                  }}
                  onDeleteAppointment={async (a) => {
                    await deleteAppointment(a.id);
                    await recordAct('appointment', `Deleted appointment "${a.title}".`);
                    pushToast('info', 'Appointment deleted.');
                    await refreshData();
                  }}
                  onRescheduleJob={async (jobId, payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const res = await scheduleJobOnServer(token, jobId, payload);
                    pushToast(
                      'success',
                      res.conflictOverridden
                        ? 'Job rescheduled (conflict overridden & logged).'
                        : 'Job rescheduled.'
                    );
                    await refreshData();
                  }}
                  onOpenJob={(jobId) => {
                    setFocusJobId(jobId);
                    setSection('jobs');
                  }}
                />
              )}

              {section === 'estimates' && (
                <EstimatesView
                  org={org}
                  estimates={estimates}
                  customers={customers}
                  jobs={jobs}
                  canEdit={isManagerOrAbove}
                  canDelete={isAdmin}
                  getIdToken={getIdToken}
                  onCreate={async (payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const created = await createEstimateOnServer(token, payload);
                    pushToast('success', `Created estimate ${created.estimateNumber}.`);
                    await refreshData();
                  }}
                  onUpdate={async (estimateId, payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    await updateEstimateOnServer(token, estimateId, payload);
                    pushToast('success', 'Estimate updated.');
                    await refreshData();
                  }}
                  onDuplicate={async (est) => {
                    try {
                      const token = await getIdToken();
                      if (!token) throw new Error('Authentication session expired. Please sign in again.');
                      const dup = await duplicateEstimateOnServer(token, est.id);
                      pushToast('success', `Duplicated as draft ${dup.estimateNumber}.`);
                      await refreshData();
                    } catch (err) {
                      pushToast('error', extractFriendlyError(err));
                    }
                  }}
                  onDelete={async (e) => {
                    await deleteEstimate(e.id);
                    await recordAct('estimate', `Deleted estimate ${e.estimateNumber}.`);
                    pushToast('info', 'Estimate deleted.');
                    await refreshData();
                  }}
                  onCreateApprovalLink={async (est, expiresInDays) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const res = await createEstimateApprovalLinkOnServer(token, est.id, expiresInDays);
                    pushToast('success', `Generated approval link for ${est.estimateNumber}.`);
                    await refreshData();
                    return res;
                  }}
                  onSyncApproval={async (est) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const res = await syncEstimateApprovalOnServer(token, est.id);
                    pushToast(
                      res.synced ? 'success' : 'info',
                      res.synced
                        ? `Estimate updated to ${res.status} from customer response.`
                        : `No new response yet (status: ${res.status}).`
                    );
                    if (res.synced) await refreshData();
                    return res;
                  }}
                  onSendEmail={async (est, payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const res = await sendEstimateEmailOnServer(token, est.id, payload);
                    if (res.sent) {
                      pushToast('success', `Sent ${est.estimateNumber} via ${res.provider}.`);
                      await refreshData();
                    }
                    return res;
                  }}
                  onConvertToInvoice={async (est) => {
                    try {
                      const token = await getIdToken();
                      if (!token) throw new Error('Authentication session expired. Please sign in again.');
                      const created = await createInvoiceFromEstimateOnServer(token, est.id, {
                        orgId: org.id,
                      });
                      pushToast('success', `Created draft invoice ${created.invoiceNumber} from ${est.estimateNumber}.`);
                      await refreshData();
                      setSection('invoices');
                    } catch (err) {
                      pushToast('error', extractFriendlyError(err));
                    }
                  }}
                  onCreateJobFromEstimate={async (est) => {
                    try {
                      const token = await getIdToken();
                      if (!token) throw new Error('Authentication session expired. Please sign in again.');
                      const created = await createJobFromEstimateOnServer(token, est.id, {
                        orgId: org.id,
                        title: est.serviceTitle,
                        description: est.serviceDescription || '',
                        location: est.customerAddress || '',
                        customerId: est.customerId,
                        customerName: est.customerName,
                      });
                      pushToast('success', `Created job ${created.jobNumber} and converted ${est.estimateNumber}.`);
                      await refreshData();
                      setFocusJobId(created.id);
                      setSection('jobs');
                    } catch (err) {
                      pushToast('error', extractFriendlyError(err));
                    }
                  }}
                  onOpenJob={(jobId) => {
                    setFocusJobId(jobId);
                    setSection('jobs');
                  }}
                />
              )}

              {section === 'invoices' && (
                <InvoicesView
                  org={org}
                  invoices={invoices}
                  customers={customers}
                  jobs={jobs}
                  estimates={estimates}
                  canEdit={isManagerOrAbove}
                  isAdmin={isAdmin}
                  onCreateStandalone={async (payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const created = await createInvoiceOnServer(token, payload);
                    pushToast('success', `Created draft invoice ${created.invoiceNumber}.`);
                    await refreshData();
                  }}
                  onCreateFromJob={async (jobId, payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const created = await createInvoiceFromJobOnServer(token, jobId, payload);
                    pushToast('success', `Created draft invoice ${created.invoiceNumber}.`);
                    await refreshData();
                  }}
                  onCreateFromEstimate={async (estimateId, payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const created = await createInvoiceFromEstimateOnServer(token, estimateId, payload);
                    pushToast('success', `Created draft invoice ${created.invoiceNumber}.`);
                    await refreshData();
                  }}
                  onUpdateDraft={async (invoiceId, payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    await updateInvoiceOnServer(token, invoiceId, payload);
                    pushToast('success', 'Draft invoice updated.');
                    await refreshData();
                  }}
                  onIssue={async (inv) => {
                    try {
                      const token = await getIdToken();
                      if (!token) throw new Error('Authentication session expired. Please sign in again.');
                      await issueInvoiceOnServer(token, inv.id);
                      pushToast('success', `Issued and locked ${inv.invoiceNumber}.`);
                      await refreshData();
                    } catch (err) {
                      pushToast('error', extractFriendlyError(err));
                    }
                  }}
                  onRecordPayment={async (inv, payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const res = await recordInvoicePaymentOnServer(token, inv.id, payload);
                    pushToast('success', `Recorded payment on ${inv.invoiceNumber} (status: ${res.status}).`);
                    await refreshData();
                  }}
                  onVoid={async (inv, reason) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    await voidInvoiceOnServer(token, inv.id, reason);
                    pushToast('info', `Voided ${inv.invoiceNumber}.`);
                    await refreshData();
                  }}
                  onSendEmail={async (inv, payload) => {
                    const token = await getIdToken();
                    if (!token) throw new Error('Authentication session expired. Please sign in again.');
                    const res = await sendInvoiceEmailOnServer(token, inv.id, payload);
                    if (res.sent) {
                      pushToast('success', `Sent ${inv.invoiceNumber} via ${res.provider}.`);
                      await refreshData();
                    }
                    return res;
                  }}
                  onDeleteDraft={async (i) => {
                    await deleteInvoice(i.id);
                    await recordAct('invoice', `Deleted draft invoice ${i.invoiceNumber}.`);
                    pushToast('info', 'Draft invoice deleted.');
                    await refreshData();
                  }}
                />
              )}

              {section === 'ai' && (
                <AiAssistantView
                  org={org}
                  userId={user.uid}
                  role={role}
                  customers={customers}
                  leads={leads}
                  jobs={jobs}
                  appointments={appointments}
                  estimates={estimates}
                  invoices={invoices}
                  getIdToken={getIdToken}
                  refreshData={refreshData}
                  onNavigate={setSection}
                />
              )}

              {section === 'website' && (
                <WebsiteBuilderView
                  org={org}
                  role={role}
                  getIdToken={getIdToken}
                  onToast={pushToast}
                  onLeadsSynced={refreshData}
                />
              )}

              {section === 'inventory' && (
                <InventoryView
                  org={org}
                  role={role}
                  jobs={jobs}
                  getIdToken={getIdToken}
                  onToast={pushToast}
                  onActivityCreated={refreshData}
                />
              )}

              {section === 'marketing' && (
                <MarketingView
                  org={org}
                  role={role}
                  customers={customers}
                  leads={leads}
                  getIdToken={getIdToken}
                  onToast={pushToast}
                />
              )}

              {section === 'portal' && (
                <CustomerPortalAdminView
                  customers={customers}
                  jobs={jobs}
                  onToast={pushToast}
                />
              )}

              {section === 'analytics' && (
                <AnalyticsView
                  org={org}
                  role={role}
                  getIdToken={getIdToken}
                  onToast={pushToast}
                />
              )}

              {section === 'reports' && (
                <ReportsView
                  org={org}
                  leads={leads}
                  jobs={jobs}
                  estimates={estimates}
                  invoices={invoices}
                />
              )}

              {section === 'team' && (
                <TeamView
                  members={members}
                  currentUserId={user.uid}
                  currentUserRole={role}
                  orgId={org.id}
                  onInvite={async (data) => {
                    await addOrgMemberRecord({ orgId: org.id, ...data });
                    await recordAct('team', `Added ${data.displayName} as ${data.role}.`);
                    pushToast('success', `${data.displayName} added to team roster.`);
                    await refreshData();
                  }}
                  onUpdateProfile={async (id, patch, isOwnerSelf) => {
                    await updateMemberProfile(id, patch, isOwnerSelf);
                    await recordAct('team', `Updated profile for ${patch.displayName}.`);
                    pushToast('success', 'Team profile saved.');
                    await refreshData();
                  }}
                  onUpdateRole={async (id, nextRole, status) => {
                    await updateMemberRole(id, nextRole, status);
                    await recordAct('team', `Updated member role to ${nextRole}.`);
                    pushToast('success', 'Member role updated.');
                    await refreshData();
                  }}
                  onRemove={async (id) => {
                    await removeMember(id);
                    await recordAct('team', 'Removed team member from roster.');
                    pushToast('info', 'Member removed.');
                    await refreshData();
                  }}
                />
              )}

              {section === 'billing' && (
                <BillingView
                  org={org}
                  role={role}
                  getIdToken={getIdToken}
                  onToast={pushToast}
                  onSubscriptionChanged={refreshData}
                />
              )}

              {section === 'admin' && isPlatformAdmin && (
                <SaasAdminView
                  getIdToken={getIdToken}
                  onToast={pushToast}
                />
              )}

              {section === 'readiness' && isAdmin && (
                <ProductionReadinessView
                  org={org}
                  role={role}
                  getIdToken={getIdToken}
                  onToast={pushToast}
                />
              )}

              {section === 'pilot' && (
                <PilotView
                  org={org}
                  role={role}
                  isPlatformAdmin={isPlatformAdmin}
                  getIdToken={getIdToken}
                  onToast={pushToast}
                />
              )}

              {section === 'settings' && (
                <SettingsView
                  org={org}
                  subscription={subscription}
                  role={role}
                  onOpenBilling={isAdmin ? () => setSection('billing') : undefined}
                  onSaveOrg={async (patch) => {
                    await updateOrganization(org.id, patch);
                    await recordAct('settings', 'Updated organization settings and localization.');
                    await refreshUserAndOrg();
                    pushToast('success', 'Settings saved.');
                  }}
                  onSavePlan={async (plan, billingCycle) => {
                    await updateSubscription(org.id, { plan, billingCycle, currency: org.currency });
                    await recordAct('settings', `Changed preview plan to ${plan}.`);
                    await refreshData();
                    pushToast('success', `Preview subscription updated to ${plan}.`);
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      <Modal
        open={createOrgOpen}
        title="Create new organization"
        subtitle="Each organization has strictly isolated customers, leads, jobs, estimates, and invoices"
        onClose={() => {
          if (!creatingOrg) setCreateOrgOpen(false);
        }}
        maxWidth="max-w-lg"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setCreateOrgError(null);
            if (newOrgName.trim().length < 2) {
              setCreateOrgError('Company name must be at least 2 characters.');
              return;
            }
            setCreatingOrg(true);
            try {
              await createOrg({
                orgName: newOrgName.trim(),
                trade: newOrgTrade,
                city: newOrgCity.trim(),
                state: newOrgState.trim() || 'Texas',
                country: newOrgCountry.trim() || 'United States',
                currency: newOrgCurrency,
                timeZone: newOrgTimeZone,
                dateFormat: newOrgDateFormat,
              });
              setCreateOrgOpen(false);
              setNewOrgName('');
              setSection('dashboard');
              pushToast('success', 'New organization workspace created and activated.');
            } catch (err) {
              setCreateOrgError(extractFriendlyError(err));
            } finally {
              setCreatingOrg(false);
            }
          }}
          className="space-y-4"
        >
          {createOrgError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {createOrgError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Company Name *</label>
              <input
                value={newOrgName}
                onChange={(e) => setNewOrgName(e.target.value)}
                placeholder="North Texas Mechanical"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Business Type</label>
              <select
                value={newOrgTrade}
                onChange={(e) => setNewOrgTrade(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="HVAC">HVAC</option>
                <option value="Plumbing">Plumbing</option>
                <option value="Electrical">Electrical</option>
                <option value="Roofing">Roofing</option>
                <option value="General Contracting">General Contracting</option>
                <option value="Multi-Trade">Multi-Trade</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                value={newOrgCity}
                onChange={(e) => setNewOrgCity(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">State / Region</label>
              <input
                value={newOrgState}
                onChange={(e) => setNewOrgState(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
              <input
                value={newOrgCountry}
                onChange={(e) => setNewOrgCountry(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Currency</label>
              <select
                value={newOrgCurrency}
                onChange={(e) => setNewOrgCurrency(e.target.value as SupportedCurrency)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="USD">USD</option>
                <option value="CAD">CAD</option>
                <option value="GBP">GBP</option>
                <option value="EUR">EUR</option>
                <option value="AUD">AUD</option>
                <option value="KES">KES</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Time Zone</label>
              <select
                value={newOrgTimeZone}
                onChange={(e) => setNewOrgTimeZone(e.target.value)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="America/Chicago">America/Chicago</option>
                <option value="America/New_York">America/New_York</option>
                <option value="America/Denver">America/Denver</option>
                <option value="America/Los_Angeles">America/Los_Angeles</option>
                <option value="Europe/London">Europe/London</option>
                <option value="Africa/Nairobi">Africa/Nairobi</option>
                <option value="Australia/Sydney">Australia/Sydney</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date Format</label>
              <select
                value={newOrgDateFormat}
                onChange={(e) => setNewOrgDateFormat(e.target.value as DateFormatOption)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={creatingOrg}
              onClick={() => setCreateOrgOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingOrg}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer"
            >
              {creatingOrg ? 'Creating...' : 'Create Workspace'}
            </button>
          </div>
        </form>
      </Modal>

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
