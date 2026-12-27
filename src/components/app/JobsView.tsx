import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  GitBranch,
  MapPin,
  Pencil,
  Play,
  Plus,
  Receipt,
  Search,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { formatCurrency, formatDateString, formatTimestamp } from '../../lib/format';
import {
  durationMinutesBetween,
  findScheduleConflicts,
  formatDateTimeInTimeZone,
  formatDuration,
  formatTimeInTimeZone,
  isJobOverdue,
  JOB_STATUSES,
  localDateTimeToUtcIso,
  PRIORITY_ORDER,
  SERVICE_CATEGORIES,
  todayInTimeZone,
  utcIsoToLocalParts,
  type SchedulableItem,
  type ScheduleConflict,
} from '../../lib/scheduling';
import {
  ScheduleConflictError,
  type ServerJobPayload,
} from '../../services/firestoreService';
import type {
  Activity,
  Appointment,
  Customer,
  Estimate,
  Invoice,
  Job,
  JobPriority,
  JobStatus,
  Lead,
  Membership,
  Organization,
} from '../../types/domain';
import { ConfirmDialog, EmptyState, Modal, StatusText, type ToastItem } from '../BrandUI';
import { JobMaterialsPanel } from './JobMaterialsPanel';

const PRIORITIES: JobPriority[] = ['Low', 'Medium', 'High', 'Emergency'];

function priorityTextClass(p: JobPriority): string {
  if (p === 'Emergency') return 'text-red-700 font-semibold';
  if (p === 'High') return 'text-amber-700 font-semibold';
  if (p === 'Medium') return 'text-[#09172D] font-medium';
  return 'text-slate-500 font-medium';
}

function buildSchedulablePool(jobs: Job[], appointments: Appointment[]): SchedulableItem[] {
  const jobItems: SchedulableItem[] = jobs
    .filter((j) => j.scheduledStart && j.scheduledEnd)
    .map((j) => ({
      id: j.id,
      kind: 'job',
      label: `${j.jobNumber}: ${j.title}`,
      status: j.status,
      assignedTechIds: j.assignedTechIds || [],
      assignedTechNames:
        j.assignedTechNames && j.assignedTechNames.length > 0
          ? j.assignedTechNames
          : j.assignedTechName
            ? [j.assignedTechName]
            : [],
      startIso: j.scheduledStart,
      endIso: j.scheduledEnd,
      date: j.scheduledDate,
    }));

  const apptItems: SchedulableItem[] = appointments.map((a) => ({
    id: a.id,
    kind: 'appointment',
    label: a.title,
    status: a.status,
    assignedTechIds: a.assignedTechIds || [],
    assignedTechNames: a.assignedTechName ? [a.assignedTechName] : [],
    startIso: a.startAtUtc,
    endIso: a.endAtUtc,
    date: a.date,
    startTime: a.startTime,
    endTime: a.endTime,
  }));

  return [...jobItems, ...apptItems];
}

export function JobsView({
  org,
  jobs,
  appointments,
  customers,
  leads,
  estimates,
  invoices,
  activities,
  members,
  canCreateEdit,
  isTechnicianOnly,
  canDelete,
  initialJobId,
  onClearInitialJobId,
  onCreateJob,
  onUpdateJob,
  onDeleteJob,
  onCreateInvoiceFromJob,
  onOpenCalendar,
  getIdToken,
  onToast,
}: {
  org: Organization;
  jobs: Job[];
  appointments: Appointment[];
  customers: Customer[];
  leads: Lead[];
  estimates: Estimate[];
  invoices: Invoice[];
  activities: Activity[];
  members: Membership[];
  canCreateEdit: boolean;
  isTechnicianOnly: boolean;
  canDelete: boolean;
  initialJobId?: string | null;
  onClearInitialJobId?: () => void;
  onCreateJob: (payload: ServerJobPayload) => Promise<{ id: string; jobNumber: string }>;
  onUpdateJob: (jobId: string, payload: Partial<ServerJobPayload>) => Promise<void>;
  onDeleteJob: (j: Job) => Promise<void>;
  onCreateInvoiceFromJob: (j: Job) => Promise<void>;
  onOpenCalendar: () => void;
  getIdToken?: () => Promise<string | null>;
  onToast?: (tone: ToastItem['tone'], message: string) => void;
}) {
  const tz = org.timeZone || 'America/Chicago';
  const todayTz = todayInTimeZone(tz);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [priorityFilter, setPriorityFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [techFilter, setTechFilter] = useState<string>('All');
  const [scopeTab, setScopeTab] = useState<'all' | 'today' | 'overdue' | 'active'>('all');

  const [selectedJobId, setSelectedJobId] = useState<string | null>(initialJobId || null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Job | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Cancel & Delete dialogs
  const [cancelTarget, setCancelTarget] = useState<Job | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Job | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Job Details inline notes state
  const [detailInternalNote, setDetailInternalNote] = useState('');
  const [detailCompletionNote, setDetailCompletionNote] = useState('');
  const [detailSaving, setDetailSaving] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Form fields
  const [customerId, setCustomerId] = useState('');
  const [estimateId, setEstimateId] = useState('');
  const [title, setTitle] = useState('');
  const [serviceCategory, setServiceCategory] = useState<string>('AC Repair');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [priority, setPriority] = useState<JobPriority>('Medium');
  const [status, setStatus] = useState<JobStatus>('New');
  const [assignedTechIds, setAssignedTechIds] = useState<string[]>([]);
  const [scheduledDate, setScheduledDate] = useState(todayTz);
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [completionNotes, setCompletionNotes] = useState('');
  const [overrideConflict, setOverrideConflict] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [serverConflicts, setServerConflicts] = useState<ScheduleConflict[]>([]);

  useEffect(() => {
    if (initialJobId) {
      setSelectedJobId(initialJobId);
      onClearInitialJobId?.();
    }
  }, [initialJobId, onClearInitialJobId]);

  const selectedJob = useMemo(
    () => (selectedJobId ? jobs.find((j) => j.id === selectedJobId) || null : null),
    [jobs, selectedJobId]
  );

  useEffect(() => {
    if (selectedJob) {
      setDetailInternalNote(selectedJob.internalNotes || '');
      setDetailCompletionNote(selectedJob.completionNotes || '');
      setDetailError(null);
    }
  }, [selectedJob?.id, selectedJob?.internalNotes, selectedJob?.completionNotes]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status !== 'Suspended'),
    [members]
  );

  const schedulablePool = useMemo(
    () => buildSchedulablePool(jobs, appointments),
    [jobs, appointments]
  );

  const approvedEstimatesWithoutJob = useMemo(() => {
    const usedIds = new Set(jobs.map((j) => j.estimateId).filter(Boolean));
    return estimates.filter((e) => e.status === 'Approved' && !usedIds.has(e.id));
  }, [estimates, jobs]);

  // Live preview of conflicts in the Create/Edit modal
  const liveConflicts = useMemo<ScheduleConflict[]>(() => {
    if (!modalOpen || !scheduledDate || !startTime || !endTime) return [];
    if (assignedTechIds.length === 0) return [];
    if (status === 'Cancelled' || status === 'Completed') return [];
    const sIso = localDateTimeToUtcIso(scheduledDate, startTime, tz);
    const eIso = localDateTimeToUtcIso(scheduledDate, endTime, tz);
    if (!sIso || !eIso || new Date(eIso).getTime() <= new Date(sIso).getTime()) return [];
    const techNames = assignedTechIds
      .map((id) => activeMembers.find((m) => m.userId === id)?.displayName || '')
      .filter(Boolean);
    return findScheduleConflicts({
      candidateStartIso: sIso,
      candidateEndIso: eIso,
      candidateTechIds: assignedTechIds,
      candidateTechNames: techNames,
      existingItems: schedulablePool,
      excludeId: editing?.id,
      timeZone: tz,
    });
  }, [
    modalOpen,
    scheduledDate,
    startTime,
    endTime,
    assignedTechIds,
    status,
    tz,
    activeMembers,
    schedulablePool,
    editing?.id,
  ]);

  const displayedConflicts = serverConflicts.length > 0 ? serverConflicts : liveConflicts;

  const computedDurationMinutes = useMemo(() => {
    if (!scheduledDate || !startTime || !endTime) return 0;
    const sIso = localDateTimeToUtcIso(scheduledDate, startTime, tz);
    const eIso = localDateTimeToUtcIso(scheduledDate, endTime, tz);
    if (!sIso || !eIso) return 0;
    return durationMinutesBetween(sIso, eIso);
  }, [scheduledDate, startTime, endTime, tz]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...jobs]
      .filter((j) => {
        if (scopeTab === 'today' && j.scheduledDate !== todayTz) return false;
        if (scopeTab === 'overdue' && !isJobOverdue(j, tz)) return false;
        if (
          scopeTab === 'active' &&
          !['New', 'Pending', 'Scheduled', 'Dispatched', 'In Progress', 'On Hold'].includes(j.status)
        ) {
          return false;
        }
        if (statusFilter !== 'All' && j.status !== statusFilter) return false;
        if (priorityFilter !== 'All' && j.priority !== priorityFilter) return false;
        if (categoryFilter !== 'All' && (j.serviceCategory || '') !== categoryFilter) return false;
        if (techFilter !== 'All') {
          const ids = j.assignedTechIds || [];
          const matchById = ids.includes(techFilter);
          const memberName = members.find((m) => m.userId === techFilter)?.displayName?.toLowerCase();
          const matchByName =
            Boolean(memberName) && (j.assignedTechName || '').toLowerCase().includes(memberName!);
          if (!matchById && !matchByName) return false;
        }
        if (!q) return true;
        return [
          j.jobNumber,
          j.title,
          j.customerName,
          j.serviceCategory,
          j.assignedTechName,
          ...(j.assignedTechNames || []),
          j.location,
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      })
      .sort((a, b) => {
        const aOver = isJobOverdue(a, tz) ? 1 : 0;
        const bOver = isJobOverdue(b, tz) ? 1 : 0;
        if (aOver !== bOver) return bOver - aOver;
        const pDiff = (PRIORITY_ORDER[b.priority] || 0) - (PRIORITY_ORDER[a.priority] || 0);
        if (pDiff !== 0) return pDiff;
        return (b.jobNumber || '').localeCompare(a.jobNumber || '');
      });
  }, [jobs, search, scopeTab, todayTz, tz, statusFilter, priorityFilter, categoryFilter, techFilter, members]);

  function openCreate() {
    const firstCust = customers[0];
    setEditing(null);
    setCustomerId(firstCust?.id || '');
    setEstimateId('');
    setTitle('');
    setServiceCategory('AC Repair');
    setDescription('');
    setLocation(
      firstCust
        ? [firstCust.address, firstCust.city, firstCust.state].filter(Boolean).join(', ')
        : ''
    );
    setPriority('Medium');
    setStatus('New');
    setAssignedTechIds([]);
    setScheduledDate(todayTz);
    setStartTime('');
    setEndTime('');
    setInternalNotes('');
    setCompletionNotes('');
    setOverrideConflict(false);
    setOverrideReason('');
    setServerConflicts([]);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(j: Job) {
    setEditing(j);
    setCustomerId(j.customerId || '');
    setEstimateId(j.estimateId || '');
    setTitle(j.title);
    setServiceCategory(j.serviceCategory || 'AC Repair');
    setDescription(j.description || '');
    setLocation(j.location || '');
    setPriority(j.priority);
    setStatus(j.status === 'Pending' ? 'New' : j.status);
    setAssignedTechIds(j.assignedTechIds || []);
    const startParts = j.scheduledStart ? utcIsoToLocalParts(j.scheduledStart, tz) : null;
    const endParts = j.scheduledEnd ? utcIsoToLocalParts(j.scheduledEnd, tz) : null;
    setScheduledDate(startParts?.date || j.scheduledDate || todayTz);
    setStartTime(startParts?.time || '');
    setEndTime(endParts?.time || '');
    setInternalNotes(j.internalNotes || '');
    setCompletionNotes(j.completionNotes || '');
    setOverrideConflict(false);
    setOverrideReason('');
    setServerConflicts([]);
    setFormError(null);
    setModalOpen(true);
  }

  function toggleTechId(uid: string) {
    setServerConflicts([]);
    setAssignedTechIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError('Job title is required.');
      return;
    }
    if ((startTime && !endTime) || (!startTime && endTime)) {
      setFormError('Enter both a start time and an end time, or leave both blank.');
      return;
    }
    if (startTime && endTime && computedDurationMinutes <= 0) {
      setFormError('Scheduled end time must be after the start time.');
      return;
    }
    if (displayedConflicts.length > 0 && (!overrideConflict || overrideReason.trim().length < 3)) {
      setFormError(
        'Overlapping technician assignment detected. Change the time window or confirm an override with a brief reason.'
      );
      return;
    }

    const cust = customers.find((c) => c.id === customerId);
    const payload: ServerJobPayload = {
      orgId: org.id,
      customerId: customerId || undefined,
      customerName: cust?.name || editing?.customerName || 'Customer',
      estimateId: !editing && estimateId ? estimateId : undefined,
      title: title.trim(),
      serviceCategory,
      description: description.trim(),
      location: location.trim(),
      priority,
      status,
      assignedTechIds,
      scheduledDate: scheduledDate || undefined,
      startTime: startTime || undefined,
      endTime: endTime || undefined,
      internalNotes: internalNotes.trim(),
      completionNotes: completionNotes.trim(),
      overrideConflict: overrideConflict || undefined,
      overrideReason: overrideConflict ? overrideReason.trim() : undefined,
    };

    setSaving(true);
    try {
      if (editing) {
        await onUpdateJob(editing.id, payload);
      } else {
        const created = await onCreateJob(payload);
        setSelectedJobId(created.id);
      }
      setModalOpen(false);
    } catch (err) {
      if (err instanceof ScheduleConflictError) {
        setServerConflicts(err.conflicts);
        setFormError(err.message);
      } else {
        setFormError(err instanceof Error ? err.message : 'Unable to save job.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function quickStatusChange(job: Job, nextStatus: JobStatus, note?: string) {
    setDetailError(null);
    setDetailSaving(true);
    try {
      await onUpdateJob(job.id, {
        orgId: org.id,
        status: nextStatus,
        statusNote: note || `Status changed to ${nextStatus}.`,
        completionNotes: detailCompletionNote.trim(),
        internalNotes: detailInternalNote.trim(),
      });
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to update job status.');
    } finally {
      setDetailSaving(false);
    }
  }

  async function saveDetailNotes(job: Job) {
    setDetailError(null);
    setDetailSaving(true);
    try {
      await onUpdateJob(job.id, {
        orgId: org.id,
        internalNotes: detailInternalNote.trim(),
        completionNotes: detailCompletionNote.trim(),
      });
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Unable to save notes.');
    } finally {
      setDetailSaving(false);
    }
  }

  // Dedicated Full-Screen Job Details View
  if (selectedJob) {
    const customer = customers.find((c) => c.id === selectedJob.customerId);
    const linkedEstimate = selectedJob.estimateId
      ? estimates.find((e) => e.id === selectedJob.estimateId)
      : undefined;
    const linkedLead = selectedJob.leadId
      ? leads.find((l) => l.id === selectedJob.leadId)
      : undefined;
    const linkedInvoices = invoices.filter(
      (i) => i.jobId === selectedJob.id || i.jobReference === selectedJob.jobNumber
    );
    const linkedAppointments = appointments.filter((a) => a.jobId === selectedJob.id);
    const customerHistory = jobs.filter(
      (j) =>
        selectedJob.customerId &&
        selectedJob.customerId !== 'unlinked' &&
        j.customerId === selectedJob.customerId &&
        j.id !== selectedJob.id
    );
    const relatedActivities = activities.filter(
      (a) =>
        a.message.includes(selectedJob.jobNumber) ||
        a.message.includes(selectedJob.id)
    );
    const overdue = isJobOverdue(selectedJob, tz);
    const techNames =
      selectedJob.assignedTechNames && selectedJob.assignedTechNames.length > 0
        ? selectedJob.assignedTechNames
        : selectedJob.assignedTechName
          ? [selectedJob.assignedTechName]
          : [];
    const isLockedForTech =
      isTechnicianOnly && (selectedJob.status === 'Completed' || selectedJob.status === 'Cancelled');
    const isCancelled = selectedJob.status === 'Cancelled';

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <button
            onClick={() => setSelectedJobId(null)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#087FE8] hover:underline cursor-pointer self-start"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Jobs
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {canCreateEdit && !isCancelled && (
              <button
                onClick={() => openEdit(selectedJob)}
                className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-300 hover:border-[#087FE8] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit / Reschedule
              </button>
            )}
            {canCreateEdit && (
              <button
                onClick={() => void onCreateInvoiceFromJob(selectedJob)}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5" />
                Create Invoice
              </button>
            )}
            {canCreateEdit && !isCancelled && selectedJob.status !== 'Completed' && (
              <button
                onClick={() => setCancelTarget(selectedJob)}
                className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                Cancel Job
              </button>
            )}
            {canDelete && (
              <button
                onClick={() => setDeleteTarget(selectedJob)}
                className="p-2 text-slate-400 hover:text-red-600 rounded-lg border border-slate-200 bg-white cursor-pointer"
                title="Delete job"
                aria-label="Delete job"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Header Banner */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-sm font-bold text-[#087FE8]">
                  {selectedJob.jobNumber}
                </span>
                <StatusText status={selectedJob.status} />
                <span className={`text-xs ${priorityTextClass(selectedJob.priority)}`}>
                  {selectedJob.priority} Priority
                </span>
                {overdue && (
                  <span className="text-xs font-semibold text-red-700 inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Overdue
                  </span>
                )}
                {selectedJob.isDemo && (
                  <span className="text-xs text-slate-400">Demo Record</span>
                )}
              </div>
              <h1 className="text-2xl font-bold text-[#09172D] mt-1.5 tracking-tight">
                {selectedJob.title}
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                {selectedJob.serviceCategory || 'General Service'} · {selectedJob.customerName}
              </p>
            </div>

            <div className="text-sm md:text-right shrink-0 space-y-1">
              <p className="text-xs font-medium text-slate-500">Schedule ({tz})</p>
              {selectedJob.scheduledStart ? (
                <p className="font-semibold text-[#09172D] tabular-nums">
                  {formatDateTimeInTimeZone(selectedJob.scheduledStart, org.dateFormat, tz)}
                  {selectedJob.scheduledEnd
                    ? ` – ${formatTimeInTimeZone(selectedJob.scheduledEnd, tz)}`
                    : ''}
                </p>
              ) : selectedJob.scheduledDate ? (
                <p className="font-semibold text-[#09172D] tabular-nums">
                  {formatDateString(selectedJob.scheduledDate, org.dateFormat)} (time TBD)
                </p>
              ) : (
                <p className="text-slate-500">Unscheduled</p>
              )}
              {selectedJob.estimatedDurationMinutes ? (
                <p className="text-xs text-slate-500">
                  Est. duration: {formatDuration(selectedJob.estimatedDurationMinutes)}
                </p>
              ) : null}
              {selectedJob.actualCompletionDate && (
                <p className="text-xs text-emerald-700 font-medium">
                  Completed: {formatDateTimeInTimeZone(selectedJob.actualCompletionDate, org.dateFormat, tz)}
                </p>
              )}
            </div>
          </div>

          {selectedJob.conflictOverride && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <div>
                <p className="font-semibold">
                  Schedule conflict overridden by {selectedJob.conflictOverride.overriddenByName}
                </p>
                <p className="mt-0.5">
                  Reason: {selectedJob.conflictOverride.reason} ·{' '}
                  {formatDateTimeInTimeZone(selectedJob.conflictOverride.overriddenAtIso, org.dateFormat, tz)}
                </p>
              </div>
            </div>
          )}

          {/* Quick Status Workflow Buttons */}
          {!isLockedForTech && !isCancelled && (
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
              <span className="text-xs font-medium text-slate-500 mr-1">Quick status:</span>
              {canCreateEdit && selectedJob.status !== 'Scheduled' && (
                <button
                  disabled={detailSaving}
                  onClick={() => void quickStatusChange(selectedJob, 'Scheduled')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:border-[#087FE8] text-[#09172D] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <CalendarClock className="w-3.5 h-3.5 text-[#087FE8]" />
                  Schedule
                </button>
              )}
              {canCreateEdit && selectedJob.status !== 'Dispatched' && (
                <button
                  disabled={detailSaving}
                  onClick={() => void quickStatusChange(selectedJob, 'Dispatched')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:border-[#087FE8] text-[#09172D] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <UserCheck className="w-3.5 h-3.5 text-[#087FE8]" />
                  Dispatch
                </button>
              )}
              {selectedJob.status !== 'In Progress' && selectedJob.status !== 'Completed' && (
                <button
                  disabled={detailSaving}
                  onClick={() => void quickStatusChange(selectedJob, 'In Progress', 'Work started on site.')}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#087FE8] hover:bg-[#0669C2] text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  Start Work
                </button>
              )}
              {selectedJob.status !== 'On Hold' && selectedJob.status !== 'Completed' && (
                <button
                  disabled={detailSaving}
                  onClick={() => void quickStatusChange(selectedJob, 'On Hold')}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-amber-200 hover:bg-amber-50 text-amber-800 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Clock className="w-3.5 h-3.5" />
                  Put On Hold
                </button>
              )}
              {selectedJob.status !== 'Completed' && (
                <button
                  disabled={detailSaving}
                  onClick={() => void quickStatusChange(selectedJob, 'Completed', 'Job marked completed.')}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Mark Completed
                </button>
              )}
            </div>
          )}

          {detailError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {detailError}
            </div>
          )}
        </div>

        {/* Main 2-column detail grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left 2 cols */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-[#09172D]">Scope & Service Address</h2>
              <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                {selectedJob.description || 'No detailed description recorded yet.'}
              </p>
              <div className="pt-3 border-t border-slate-100 flex items-start gap-2 text-sm text-slate-700">
                <MapPin className="w-4 h-4 text-[#087FE8] shrink-0 mt-0.5" />
                <span>{selectedJob.location || customer?.address || 'No service address recorded'}</span>
              </div>
            </div>

            {/* Notes Editor */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#09172D]">Notes & Completion Summary</h2>
                {!isLockedForTech && !isCancelled && (
                  <button
                    disabled={detailSaving}
                    onClick={() => void saveDetailNotes(selectedJob)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#09172D] hover:bg-[#102746] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {detailSaving ? 'Saving...' : 'Save Notes'}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Internal Notes</label>
                  <textarea
                    rows={4}
                    value={detailInternalNote}
                    onChange={(e) => setDetailInternalNote(e.target.value)}
                    disabled={isLockedForTech || isCancelled}
                    placeholder="Access codes, equipment observations, parts needed..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Completion Notes</label>
                  <textarea
                    rows={4}
                    value={detailCompletionNote}
                    onChange={(e) => setDetailCompletionNote(e.target.value)}
                    disabled={isLockedForTech || isCancelled}
                    placeholder="Work performed, readings verified, customer sign-off..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                  />
                </div>
              </div>
            </div>

            {/* Job Materials Allocation & Usage (Phase 9) */}
            <JobMaterialsPanel
              orgId={org.id}
              currency={org.currency}
              jobId={selectedJob.id}
              jobNumber={selectedJob.jobNumber}
              role={isTechnicianOnly ? 'Technician' : canDelete ? 'Owner' : 'Manager'}
              getIdToken={getIdToken}
              onToast={onToast}
            />

            {/* Status History Timeline */}
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-base font-semibold text-[#09172D] mb-4">Status History</h2>
              {(!selectedJob.statusHistory || selectedJob.statusHistory.length === 0) ? (
                <p className="text-sm text-slate-500">
                  No status transitions logged yet. Changes will be recorded automatically with timestamp and user attribution.
                </p>
              ) : (
                <ol className="divide-y divide-slate-100">
                  {[...selectedJob.statusHistory].reverse().map((entry, idx) => (
                    <li key={`${entry.changedAtIso}-${idx}`} className="py-3 flex items-start justify-between gap-4 text-sm">
                      <div>
                        <StatusText status={entry.status} />
                        {entry.note && <p className="text-xs text-slate-600 mt-0.5">{entry.note}</p>}
                        <p className="text-[11px] text-slate-500 mt-0.5">By {entry.changedByName}</p>
                      </div>
                      <span className="text-xs text-slate-500 tabular-nums shrink-0">
                        {formatDateTimeInTimeZone(entry.changedAtIso, org.dateFormat, tz)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {/* Related Activity Log */}
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-base font-semibold text-[#09172D] mb-4">Activity Timeline</h2>
              {relatedActivities.length === 0 ? (
                <p className="text-sm text-slate-500">No activity entries matched this job number yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {relatedActivities.map((act) => (
                    <li key={act.id} className="py-2.5 text-sm">
                      <p className="text-[#09172D]">{act.message}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {act.actorName} · {formatTimestamp(act.createdAt, org.dateFormat, tz)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Right sidebar */}
          <div className="space-y-6">
            {/* Customer Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <h3 className="text-sm font-semibold text-[#09172D]">Customer</h3>
              <p className="text-sm font-semibold text-[#09172D]">{selectedJob.customerName}</p>
              {customer ? (
                <div className="text-xs text-slate-600 space-y-1">
                  <p>{customer.type} · {customer.status}</p>
                  {customer.phone && <p>{customer.phone}</p>}
                  {customer.email && <p>{customer.email}</p>}
                  {customer.equipmentSummary && (
                    <p className="pt-1 text-slate-500">Equipment: {customer.equipmentSummary}</p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Customer details unavailable or unlinked.</p>
              )}
            </div>

            {/* Assigned Technicians */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#09172D]">Assigned Technicians</h3>
                <button
                  onClick={onOpenCalendar}
                  className="text-xs font-medium text-[#087FE8] hover:underline cursor-pointer"
                >
                  Calendar
                </button>
              </div>
              {techNames.length === 0 ? (
                <p className="text-xs text-slate-500">No technicians assigned yet.</p>
              ) : (
                <ul className="space-y-2">
                  {techNames.map((name, idx) => {
                    const tid = selectedJob.assignedTechIds?.[idx];
                    const prof = tid ? members.find((m) => m.userId === tid) : undefined;
                    return (
                      <li key={`${name}-${idx}`} className="text-xs border-l-2 border-[#087FE8] pl-2.5">
                        <p className="font-semibold text-[#09172D]">{name}</p>
                        {prof && (
                          <p className="text-slate-500">
                            {prof.title || prof.role}
                            {prof.phone ? ` · ${prof.phone}` : ''}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Connected Records */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#09172D]">Connected Records</h3>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-slate-500 inline-flex items-center gap-1.5">
                    <GitBranch className="w-3.5 h-3.5" /> Originating Lead
                  </span>
                  <span className="font-medium text-[#09172D] text-right">
                    {linkedLead ? linkedLead.name : selectedJob.leadId ? selectedJob.leadId : '—'}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-slate-500 inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" /> Estimate
                  </span>
                  <span className="font-medium text-[#09172D] text-right">
                    {linkedEstimate
                      ? `${linkedEstimate.estimateNumber} (${formatCurrency(linkedEstimate.total, linkedEstimate.currency || org.currency)})`
                      : selectedJob.estimateId
                        ? selectedJob.estimateId
                        : '—'}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-slate-500 inline-flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5" /> Invoices
                  </span>
                  <span className="font-medium text-[#09172D] text-right">
                    {linkedInvoices.length > 0
                      ? linkedInvoices
                          .map((inv) => `${inv.invoiceNumber} (${inv.status})`)
                          .join(', ')
                      : 'None'}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-slate-500 inline-flex items-center gap-1.5">
                    <ClipboardList className="w-3.5 h-3.5" /> Appointments
                  </span>
                  <span className="font-medium text-[#09172D] text-right">
                    {linkedAppointments.length}
                  </span>
                </div>
              </div>
            </div>

            {/* Customer Service History */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[#09172D]">Customer Job History</h3>
              {customerHistory.length === 0 ? (
                <p className="text-xs text-slate-500">No other jobs recorded for this customer.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {customerHistory.slice(0, 6).map((h) => (
                    <li key={h.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <button
                        onClick={() => setSelectedJobId(h.id)}
                        className="text-left hover:text-[#087FE8] cursor-pointer truncate"
                      >
                        <span className="font-mono font-semibold text-[#087FE8]">{h.jobNumber}</span>{' '}
                        <span className="text-[#09172D]">{h.title}</span>
                      </button>
                      <StatusText status={h.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        <ConfirmDialog
          open={Boolean(cancelTarget)}
          title={`Cancel ${cancelTarget?.jobNumber || 'job'}?`}
          message="This will mark the job as Cancelled, remove it from active technician workload, and record the transition in status history."
          confirmLabel="Cancel Job"
          destructive
          loading={actionLoading}
          onCancel={() => setCancelTarget(null)}
          onConfirm={async () => {
            if (!cancelTarget) return;
            setActionLoading(true);
            try {
              await onUpdateJob(cancelTarget.id, {
                orgId: org.id,
                status: 'Cancelled',
                statusNote: 'Job cancelled via Job Details.',
              });
              setCancelTarget(null);
            } finally {
              setActionLoading(false);
            }
          }}
        />

        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title={`Delete ${deleteTarget?.jobNumber || 'job'}?`}
          message="Permanently delete this job record from Cloud Firestore? This cannot be undone."
          confirmLabel="Delete Job"
          destructive
          loading={actionLoading}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            if (!deleteTarget) return;
            setActionLoading(true);
            try {
              await onDeleteJob(deleteTarget);
              setDeleteTarget(null);
              setSelectedJobId(null);
            } finally {
              setActionLoading(false);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">Jobs</h1>
          <p className="text-sm text-slate-600">
            {isTechnicianOnly
              ? 'Showing jobs assigned to you'
              : `Track work orders, technician dispatch, and completion across ${tz}`}
          </p>
        </div>
        <div className="flex items-center gap-2.5 self-start">
          <button
            onClick={onOpenCalendar}
            className="px-3.5 py-2 text-xs font-semibold text-[#09172D] bg-white border border-slate-300 hover:border-[#087FE8] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <CalendarClock className="w-3.5 h-3.5 text-[#087FE8]" />
            Schedule Calendar
          </button>
          {canCreateEdit && (
            <button
              onClick={openCreate}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Job
            </button>
          )}
        </div>
      </div>

      {/* Scope tabs */}
      <div className="flex flex-wrap items-center gap-4 border-b border-slate-200 text-sm">
        {(
          [
            { id: 'all', label: `All (${jobs.length})` },
            { id: 'active', label: `Active (${jobs.filter((j) => !['Completed', 'Cancelled'].includes(j.status)).length})` },
            { id: 'today', label: `Scheduled Today (${jobs.filter((j) => j.scheduledDate === todayTz).length})` },
            { id: 'overdue', label: `Overdue (${jobs.filter((j) => isJobOverdue(j, tz)).length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setScopeTab(tab.id)}
            className={`pb-2.5 font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              scopeTab === tab.id
                ? 'border-[#087FE8] text-[#09172D]'
                : 'border-transparent text-slate-500 hover:text-[#09172D]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search job #, title, customer, address, technician..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
        >
          <option value="All">All Statuses</option>
          {JOB_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
        >
          <option value="All">All Priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
        <select
          value={techFilter}
          onChange={(e) => setTechFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
        >
          <option value="All">All Technicians</option>
          {activeMembers.map((m) => (
            <option key={m.userId} value={m.userId}>{m.displayName}</option>
          ))}
        </select>
      </div>

      {/* Category quick filter */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <span className="text-xs text-slate-500 shrink-0">Category:</span>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md"
        >
          <option value="All">All Categories</option>
          {SERVICE_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No jobs match your filters"
          description={
            isTechnicianOnly
              ? 'Jobs assigned to you by a Manager or Administrator will appear here.'
              : 'Create a work order from a customer, approved estimate, or converted lead.'
          }
          actionLabel={canCreateEdit ? 'Create Job' : undefined}
          onAction={canCreateEdit ? openCreate : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#F4F7FB] text-xs font-semibold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Job</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3 hidden md:table-cell">Assigned</th>
                <th className="px-4 py-3 hidden sm:table-cell">Schedule ({tz})</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((j) => {
                const overdue = isJobOverdue(j, tz);
                const techLabel =
                  j.assignedTechNames && j.assignedTechNames.length > 0
                    ? j.assignedTechNames.join(', ')
                    : j.assignedTechName || 'Unassigned';
                return (
                  <tr key={j.id} className="hover:bg-[#F4F7FB]/60">
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setSelectedJobId(j.id)}
                        className="text-left cursor-pointer group"
                      >
                        <p className="font-mono text-xs font-semibold text-[#087FE8] group-hover:underline">
                          {j.jobNumber}
                          {overdue && (
                            <span className="ml-2 font-sans text-[11px] font-semibold text-red-700">
                              Overdue
                            </span>
                          )}
                        </p>
                        <p className="text-xs font-medium text-[#09172D] truncate max-w-[230px]">
                          {j.title}
                          {j.isDemo && (
                            <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                              Demo
                            </span>
                          )}
                        </p>
                        {j.serviceCategory && (
                          <p className="text-[11px] text-slate-500">{j.serviceCategory}</p>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{j.customerName}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 hidden md:table-cell max-w-[170px] truncate">
                      {techLabel}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 tabular-nums hidden sm:table-cell whitespace-nowrap">
                      {j.scheduledStart
                        ? formatDateTimeInTimeZone(j.scheduledStart, org.dateFormat, tz)
                        : formatDateString(j.scheduledDate, org.dateFormat)}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className={priorityTextClass(j.priority)}>{j.priority}</span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusText status={j.status} />
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => setSelectedJobId(j.id)}
                        className="text-xs font-semibold text-[#087FE8] hover:underline mr-2 cursor-pointer"
                      >
                        Details
                      </button>
                      {canCreateEdit && j.status !== 'Cancelled' && (
                        <button
                          onClick={() => openEdit(j)}
                          className="p-1.5 text-slate-500 hover:text-[#087FE8] cursor-pointer"
                          aria-label="Edit job"
                          title="Edit / reschedule"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          onClick={() => setDeleteTarget(j)}
                          className="p-1.5 text-slate-500 hover:text-red-600 ml-0.5 cursor-pointer"
                          aria-label="Delete job"
                          title="Delete job"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit Job Modal */}
      <Modal
        open={modalOpen}
        title={editing ? `Edit ${editing.jobNumber}` : 'Create Job'}
        subtitle={`Unique job number generated server-side · Times interpreted in ${tz}`}
        maxWidth="max-w-2xl"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {formError}
            </div>
          )}

          {!editing && approvedEstimatesWithoutJob.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Link Approved Estimate (optional)
              </label>
              <select
                value={estimateId}
                onChange={(e) => {
                  const eid = e.target.value;
                  setEstimateId(eid);
                  const est = approvedEstimatesWithoutJob.find((x) => x.id === eid);
                  if (est) {
                    setCustomerId(est.customerId);
                    setTitle(est.serviceTitle);
                    setDescription(est.serviceDescription || '');
                    setLocation(est.customerAddress || '');
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">None (standalone job)</option>
                {approvedEstimatesWithoutJob.map((est) => (
                  <option key={est.id} value={est.id}>
                    {est.estimateNumber} — {est.customerName} ({est.serviceTitle})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Customer</label>
              <select
                value={customerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setCustomerId(id);
                  const c = customers.find((item) => item.id === id);
                  if (c && !location) {
                    setLocation([c.address, c.city, c.state].filter(Boolean).join(', '));
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Service Category</label>
              <select
                value={serviceCategory}
                onChange={(e) => setServiceCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {SERVICE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Job Title *</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., 4-Ton Condenser Replacement & Startup"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Service Address</label>
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Street address, city, state"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as JobPriority)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as JobStatus)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {JOB_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Scheduled Date</label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => {
                  setScheduledDate(e.target.value);
                  setServerConflicts([]);
                }}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Time ({tz})</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => {
                  setStartTime(e.target.value);
                  setServerConflicts([]);
                }}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">End Time ({tz})</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => {
                  setEndTime(e.target.value);
                  setServerConflicts([]);
                }}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex flex-col justify-end">
              <div className="px-3 py-2 text-xs bg-[#F4F7FB] border border-slate-200 rounded-lg text-slate-600">
                Duration:{' '}
                <strong className="text-[#09172D]">
                  {computedDurationMinutes > 0 ? formatDuration(computedDurationMinutes) : '—'}
                </strong>
              </div>
            </div>
          </div>

          {/* Multi-select Technicians */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Assign Technicians ({assignedTechIds.length} selected)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2.5 bg-[#F4F7FB]/50">
              {activeMembers.length === 0 ? (
                <p className="text-xs text-slate-500">No active team members yet.</p>
              ) : (
                activeMembers.map((m) => (
                  <label
                    key={m.userId}
                    className="flex items-start gap-2 text-xs text-[#09172D] cursor-pointer py-1 px-1.5 rounded hover:bg-white"
                  >
                    <input
                      type="checkbox"
                      checked={assignedTechIds.includes(m.userId)}
                      onChange={() => toggleTechId(m.userId)}
                      className="mt-0.5 accent-[#087FE8]"
                    />
                    <span className="leading-tight">
                      <span className="font-medium block">{m.displayName}</span>
                      <span className="text-slate-500">
                        {m.role}
                        {m.skills && m.skills.length > 0 ? ` · ${m.skills.slice(0, 2).join(', ')}` : ''}
                      </span>
                    </span>
                  </label>
                ))
              )}
            </div>
          </div>

          {/* Conflict Warning + Override */}
          {displayedConflicts.length > 0 && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 space-y-2.5">
              <div className="flex items-start gap-2 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Schedule conflict detected ({displayedConflicts.length})
                  </p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {displayedConflicts.map((c) => (
                      <li key={`${c.itemId}-${c.techKey}`}>
                        <strong>{c.label}</strong> ({formatTimeInTimeZone(c.startIso, tz)} –{' '}
                        {formatTimeInTimeZone(c.endIso, tz)})
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-amber-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overrideConflict}
                  onChange={(e) => setOverrideConflict(e.target.checked)}
                  className="accent-amber-600"
                />
                Override this conflict and record an audit reason
              </label>
              {overrideConflict && (
                <input
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Required override reason (e.g., Emergency call approved by dispatcher)"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-amber-300 rounded-lg"
                />
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Job Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Internal Notes</label>
              <textarea
                rows={2}
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Completion Notes</label>
              <textarea
                rows={2}
                value={completionNotes}
                onChange={(e) => setCompletionNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Job'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.jobNumber || 'job'}?`}
        message="Permanently delete this job record from Cloud Firestore? This cannot be undone."
        confirmLabel="Delete Job"
        destructive
        loading={actionLoading}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setActionLoading(true);
          try {
            await onDeleteJob(deleteTarget);
            setDeleteTarget(null);
          } finally {
            setActionLoading(false);
          }
        }}
      />
    </div>
  );
}
