import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  Trash2,
} from 'lucide-react';
import { formatDateString } from '../../lib/format';
import {
  findScheduleConflicts,
  formatTimeInTimeZone,
  JOB_STATUSES,
  localDateTimeToUtcIso,
  todayInTimeZone,
  utcIsoToLocalParts,
  type SchedulableItem,
  type ScheduleConflict,
} from '../../lib/scheduling';
import {
  ScheduleConflictError,
  type ServerAppointmentPayload,
} from '../../services/firestoreService';
import type {
  Appointment,
  AppointmentStatus,
  Customer,
  Job,
  JobPriority,
  Membership,
  Organization,
} from '../../types/domain';
import { ConfirmDialog, EmptyState, Modal, StatusText } from '../BrandUI';

const APPT_STATUSES: AppointmentStatus[] = [
  'Scheduled',
  'Confirmed',
  'En Route',
  'Completed',
  'Cancelled',
];
const PRIORITIES: JobPriority[] = ['Low', 'Medium', 'High', 'Emergency'];

type CalendarMode = 'day' | 'week' | 'month';

interface CalendarEntry {
  key: string;
  id: string;
  kind: 'appointment' | 'job';
  title: string;
  customerName: string;
  date: string; // YYYY-MM-DD in org TZ
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  startIso?: string;
  endIso?: string;
  status: string;
  priority: JobPriority;
  assignedTechIds: string[];
  assignedTechLabel: string;
  location?: string;
  jobId?: string;
  rawAppointment?: Appointment;
  rawJob?: Job;
}

function addDaysIso(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function getWeekDates(anchorIso: string): string[] {
  const [y, m, d] = anchorIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0=Sun
  const start = addDaysIso(anchorIso, -dow);
  return Array.from({ length: 7 }, (_, i) => addDaysIso(start, i));
}

function getMonthGrid(anchorIso: string): { date: string; inMonth: boolean }[] {
  const [y, m] = anchorIso.split('-').map(Number);
  const firstOfMonth = new Date(Date.UTC(y, m - 1, 1));
  const startDow = firstOfMonth.getUTCDay();
  const gridStart = addDaysIso(`${y}-${String(m).padStart(2, '0')}-01`, -startDow);
  return Array.from({ length: 42 }, (_, i) => {
    const date = addDaysIso(gridStart, i);
    return {
      date,
      inMonth: Number(date.slice(5, 7)) === m,
    };
  });
}

function shortWeekday(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  });
}

function monthLabel(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function priorityBorder(p: JobPriority): string {
  if (p === 'Emergency') return 'border-l-red-600';
  if (p === 'High') return 'border-l-amber-500';
  if (p === 'Medium') return 'border-l-[#087FE8]';
  return 'border-l-slate-300';
}

export function AppointmentsView({
  org,
  appointments,
  customers,
  jobs,
  members,
  canCreateEdit,
  isTechnicianOnly,
  canDelete,
  onCreateAppointment,
  onUpdateAppointment,
  onDeleteAppointment,
  onRescheduleJob,
  onOpenJob,
}: {
  org: Organization;
  appointments: Appointment[];
  customers: Customer[];
  jobs: Job[];
  members: Membership[];
  canCreateEdit: boolean;
  isTechnicianOnly: boolean;
  canDelete: boolean;
  onCreateAppointment: (payload: ServerAppointmentPayload) => Promise<void>;
  onUpdateAppointment: (id: string, payload: Partial<ServerAppointmentPayload>) => Promise<void>;
  onDeleteAppointment: (a: Appointment) => Promise<void>;
  onRescheduleJob: (
    jobId: string,
    payload: {
      scheduledDate: string;
      startTime: string;
      endTime: string;
      assignedTechIds?: string[];
      overrideConflict?: boolean;
      overrideReason?: string;
    }
  ) => Promise<void>;
  onOpenJob: (jobId: string) => void;
}) {
  const tz = org.timeZone || 'America/Chicago';
  const todayTz = todayInTimeZone(tz);

  const [mode, setMode] = useState<CalendarMode>('week');
  const [anchorDate, setAnchorDate] = useState(todayTz);
  const [techFilter, setTechFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [priorityFilter, setPriorityFilter] = useState<string>('All');

  // Appointment Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<Appointment | null>(null);
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Appointment | null>(null);

  const [title, setTitle] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [jobId, setJobId] = useState('');
  const [priority, setPriority] = useState<JobPriority>('Medium');
  const [assignedTechIds, setAssignedTechIds] = useState<string[]>([]);
  const [date, setDate] = useState(todayTz);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<AppointmentStatus>('Scheduled');
  const [notes, setNotes] = useState('');
  const [overrideConflict, setOverrideConflict] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [serverConflicts, setServerConflicts] = useState<ScheduleConflict[]>([]);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status !== 'Suspended'),
    [members]
  );

  // Unified calendar entries (appointments + scheduled jobs)
  const allEntries = useMemo<CalendarEntry[]>(() => {
    const apptEntries: CalendarEntry[] = appointments.map((a) => {
      const startParts = a.startAtUtc ? utcIsoToLocalParts(a.startAtUtc, tz) : null;
      const endParts = a.endAtUtc ? utcIsoToLocalParts(a.endAtUtc, tz) : null;
      return {
        key: `appt:${a.id}`,
        id: a.id,
        kind: 'appointment',
        title: a.title,
        customerName: a.customerName,
        date: startParts?.date || a.date,
        startTime: startParts?.time || a.startTime,
        endTime: endParts?.time || a.endTime,
        startIso: a.startAtUtc,
        endIso: a.endAtUtc,
        status: a.status,
        priority: a.priority || 'Medium',
        assignedTechIds: a.assignedTechIds || [],
        assignedTechLabel: a.assignedTechName || 'Unassigned',
        location: a.location,
        jobId: a.jobId,
        rawAppointment: a,
      };
    });

    const jobEntries: CalendarEntry[] = jobs
      .filter((j) => Boolean(j.scheduledDate || j.scheduledStart))
      .map((j) => {
        const startParts = j.scheduledStart ? utcIsoToLocalParts(j.scheduledStart, tz) : null;
        const endParts = j.scheduledEnd ? utcIsoToLocalParts(j.scheduledEnd, tz) : null;
        return {
          key: `job:${j.id}`,
          id: j.id,
          kind: 'job',
          title: `${j.jobNumber}: ${j.title}`,
          customerName: j.customerName,
          date: startParts?.date || j.scheduledDate || '',
          startTime: startParts?.time || '08:00',
          endTime: endParts?.time || '09:00',
          startIso: j.scheduledStart,
          endIso: j.scheduledEnd,
          status: j.status,
          priority: j.priority,
          assignedTechIds: j.assignedTechIds || [],
          assignedTechLabel:
            j.assignedTechNames && j.assignedTechNames.length > 0
              ? j.assignedTechNames.join(', ')
              : j.assignedTechName || 'Unassigned',
          location: j.location,
          jobId: j.id,
          rawJob: j,
        };
      });

    return [...apptEntries, ...jobEntries].sort((a, b) =>
      `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)
    );
  }, [appointments, jobs, tz]);

  const filteredEntries = useMemo(() => {
    return allEntries.filter((item) => {
      if (techFilter !== 'All') {
        const memberName = members.find((m) => m.userId === techFilter)?.displayName?.toLowerCase();
        const matchId = item.assignedTechIds.includes(techFilter);
        const matchName =
          Boolean(memberName) && item.assignedTechLabel.toLowerCase().includes(memberName!);
        if (!matchId && !matchName) return false;
      }
      if (statusFilter !== 'All' && item.status !== statusFilter) return false;
      if (priorityFilter !== 'All' && item.priority !== priorityFilter) return false;
      return true;
    });
  }, [allEntries, techFilter, statusFilter, priorityFilter, members]);

  const schedulablePool = useMemo<SchedulableItem[]>(() => {
    return allEntries.map((e) => ({
      id: e.id,
      kind: e.kind,
      label: e.title,
      status: e.status,
      assignedTechIds: e.assignedTechIds,
      assignedTechNames: e.assignedTechLabel !== 'Unassigned' ? [e.assignedTechLabel] : [],
      startIso: e.startIso,
      endIso: e.endIso,
      date: e.date,
      startTime: e.startTime,
      endTime: e.endTime,
    }));
  }, [allEntries]);

  const liveConflicts = useMemo<ScheduleConflict[]>(() => {
    if (!modalOpen || !date || !startTime || !endTime || assignedTechIds.length === 0) return [];
    if (!editingJob && (status === 'Completed' || status === 'Cancelled')) return [];
    const sIso = localDateTimeToUtcIso(date, startTime, tz);
    const eIso = localDateTimeToUtcIso(date, endTime, tz);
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
      excludeId: editingAppt?.id || editingJob?.id,
      timeZone: tz,
    });
  }, [
    modalOpen,
    date,
    startTime,
    endTime,
    assignedTechIds,
    status,
    tz,
    activeMembers,
    schedulablePool,
    editingAppt?.id,
    editingJob?.id,
  ]);

  const displayedConflicts = serverConflicts.length > 0 ? serverConflicts : liveConflicts;

  function openCreateAppt(prefillDate?: string) {
    const firstCust = customers[0];
    setEditingAppt(null);
    setEditingJob(null);
    setTitle('');
    setCustomerId(firstCust?.id || '');
    setCustomerName(firstCust?.name || '');
    setJobId('');
    setPriority('Medium');
    setAssignedTechIds([]);
    setDate(prefillDate || anchorDate || todayTz);
    setStartTime('09:00');
    setEndTime('11:00');
    setLocation(
      firstCust
        ? [firstCust.address, firstCust.city, firstCust.state].filter(Boolean).join(', ')
        : ''
    );
    setStatus('Scheduled');
    setNotes('');
    setOverrideConflict(false);
    setOverrideReason('');
    setServerConflicts([]);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditAppt(a: Appointment) {
    const startParts = a.startAtUtc ? utcIsoToLocalParts(a.startAtUtc, tz) : null;
    const endParts = a.endAtUtc ? utcIsoToLocalParts(a.endAtUtc, tz) : null;
    setEditingAppt(a);
    setEditingJob(null);
    setTitle(a.title);
    setCustomerId(a.customerId || '');
    setCustomerName(a.customerName);
    setJobId(a.jobId || '');
    setPriority(a.priority || 'Medium');
    setAssignedTechIds(a.assignedTechIds || []);
    setDate(startParts?.date || a.date);
    setStartTime(startParts?.time || a.startTime);
    setEndTime(endParts?.time || a.endTime);
    setLocation(a.location || '');
    setStatus(a.status);
    setNotes(a.notes || '');
    setOverrideConflict(false);
    setOverrideReason('');
    setServerConflicts([]);
    setFormError(null);
    setModalOpen(true);
  }

  function openRescheduleJob(j: Job) {
    const startParts = j.scheduledStart ? utcIsoToLocalParts(j.scheduledStart, tz) : null;
    const endParts = j.scheduledEnd ? utcIsoToLocalParts(j.scheduledEnd, tz) : null;
    setEditingAppt(null);
    setEditingJob(j);
    setTitle(`${j.jobNumber}: ${j.title}`);
    setCustomerName(j.customerName);
    setAssignedTechIds(j.assignedTechIds || []);
    setDate(startParts?.date || j.scheduledDate || todayTz);
    setStartTime(startParts?.time || '09:00');
    setEndTime(endParts?.time || '11:00');
    setLocation(j.location || '');
    setPriority(j.priority);
    setOverrideConflict(false);
    setOverrideReason('');
    setServerConflicts([]);
    setFormError(null);
    setModalOpen(true);
  }

  function stepCalendar(direction: -1 | 1) {
    if (mode === 'day') {
      setAnchorDate((d) => addDaysIso(d, direction));
    } else if (mode === 'week') {
      setAnchorDate((d) => addDaysIso(d, direction * 7));
    } else {
      const [y, m] = anchorDate.split('-').map(Number);
      const next = new Date(Date.UTC(y, m - 1 + direction, 1));
      setAnchorDate(next.toISOString().slice(0, 10));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!date || !startTime || !endTime || endTime <= startTime) {
      setFormError('Select a valid date and ensure end time is after start time.');
      return;
    }
    if (displayedConflicts.length > 0 && (!overrideConflict || overrideReason.trim().length < 3)) {
      setFormError('Overlapping technician assignment detected. Pick a new time or enter an override reason.');
      return;
    }
    setSaving(true);
    try {
      if (editingJob) {
        await onRescheduleJob(editingJob.id, {
          scheduledDate: date,
          startTime,
          endTime,
          assignedTechIds,
          overrideConflict: overrideConflict || undefined,
          overrideReason: overrideConflict ? overrideReason.trim() : undefined,
        });
      } else if (editingAppt) {
        await onUpdateAppointment(editingAppt.id, {
          orgId: org.id,
          title: title.trim(),
          customerId: customerId || undefined,
          customerName: customerName.trim() || 'Customer',
          jobId: jobId || undefined,
          priority,
          assignedTechIds: isTechnicianOnly ? undefined : assignedTechIds,
          date,
          startTime,
          endTime,
          location: location.trim(),
          status,
          notes: notes.trim(),
          overrideConflict: overrideConflict || undefined,
          overrideReason: overrideConflict ? overrideReason.trim() : undefined,
        });
      } else {
        if (!title.trim()) {
          setFormError('Appointment title is required.');
          setSaving(false);
          return;
        }
        await onCreateAppointment({
          orgId: org.id,
          title: title.trim(),
          customerId: customerId || undefined,
          customerName: customerName.trim() || 'Customer',
          jobId: jobId || undefined,
          priority,
          assignedTechIds,
          date,
          startTime,
          endTime,
          location: location.trim(),
          status,
          notes: notes.trim(),
          overrideConflict: overrideConflict || undefined,
          overrideReason: overrideConflict ? overrideReason.trim() : undefined,
        });
      }
      setModalOpen(false);
    } catch (err) {
      if (err instanceof ScheduleConflictError) {
        setServerConflicts(err.conflicts);
        setFormError(err.message);
      } else {
        setFormError(err instanceof Error ? err.message : 'Unable to save schedule entry.');
      }
    } finally {
      setSaving(false);
    }
  }

  const weekDates = useMemo(() => getWeekDates(anchorDate), [anchorDate]);
  const monthCells = useMemo(() => getMonthGrid(anchorDate), [anchorDate]);
  const dayEntries = useMemo(
    () => filteredEntries.filter((e) => e.date === anchorDate),
    [filteredEntries, anchorDate]
  );

  const allStatusOptions = useMemo(
    () => Array.from(new Set([...APPT_STATUSES, ...JOB_STATUSES])),
    []
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">Scheduling Calendar</h1>
          <p className="text-sm text-slate-600">
            Appointments &amp; scheduled jobs displayed in <strong>{tz}</strong> (stored in UTC)
          </p>
        </div>
        {canCreateEdit && (
          <button
            onClick={() => openCreateAppt(anchorDate)}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-1.5 self-start whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Appointment
          </button>
        )}
      </div>

      {/* Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
            {(['day', 'week', 'month'] as CalendarMode[]).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`px-3.5 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                  mode === m
                    ? 'bg-[#09172D] text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="inline-flex items-center gap-1 ml-1">
            <button
              onClick={() => stepCalendar(-1)}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
              aria-label="Previous period"
            >
              <ChevronLeft className="w-4 h-4 text-[#09172D]" />
            </button>
            <button
              onClick={() => setAnchorDate(todayTz)}
              className="px-3 py-1.5 text-xs font-semibold text-[#09172D] border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Today
            </button>
            <button
              onClick={() => stepCalendar(1)}
              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
              aria-label="Next period"
            >
              <ChevronRight className="w-4 h-4 text-[#09172D]" />
            </button>
          </div>
          <span className="text-sm font-semibold text-[#09172D] ml-2">
            {mode === 'day'
              ? formatDateString(anchorDate, org.dateFormat)
              : mode === 'week'
                ? `${formatDateString(weekDates[0], org.dateFormat)} – ${formatDateString(weekDates[6], org.dateFormat)}`
                : monthLabel(anchorDate)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={techFilter}
            onChange={(e) => setTechFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="All">All Technicians</option>
            {activeMembers.map((m) => (
              <option key={m.userId} value={m.userId}>{m.displayName}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="All">All Statuses</option>
            {allStatusOptions.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="All">All Priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>
      </div>

      {/* DAILY VIEW */}
      {mode === 'day' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          {dayEntries.length === 0 ? (
            <EmptyState
              title="Nothing scheduled for this day"
              description="Add an appointment or schedule a job onto this date."
              actionLabel={canCreateEdit ? 'Schedule Appointment' : undefined}
              onAction={canCreateEdit ? () => openCreateAppt(anchorDate) : undefined}
            />
          ) : (
            <div className="space-y-3">
              {dayEntries.map((item) => (
                <div
                  key={item.key}
                  className={`border border-slate-200 border-l-4 ${priorityBorder(item.priority)} rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-[#087FE8]">
                        {item.startIso ? formatTimeInTimeZone(item.startIso, tz) : item.startTime} –{' '}
                        {item.endIso ? formatTimeInTimeZone(item.endIso, tz) : item.endTime}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="uppercase tracking-wide text-[10px] font-semibold text-slate-500">
                        {item.kind}
                      </span>
                      <StatusText status={item.status} />
                      <span className="text-slate-500">{item.priority}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#09172D] mt-1">{item.title}</p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {item.customerName} · {item.assignedTechLabel}
                      {item.location ? ` · ${item.location}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.jobId && (
                      <button
                        onClick={() => onOpenJob(item.jobId!)}
                        className="px-3 py-1.5 text-xs font-semibold text-[#087FE8] border border-slate-200 hover:border-[#087FE8] rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Job Details
                      </button>
                    )}
                    {canCreateEdit && item.kind === 'job' && item.rawJob && (
                      <button
                        onClick={() => openRescheduleJob(item.rawJob!)}
                        className="px-3 py-1.5 text-xs font-medium text-[#09172D] border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        Reschedule
                      </button>
                    )}
                    {(canCreateEdit || isTechnicianOnly) && item.kind === 'appointment' && item.rawAppointment && (
                      <button
                        onClick={() => openEditAppt(item.rawAppointment!)}
                        className="px-3 py-1.5 text-xs font-medium text-[#09172D] border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        {isTechnicianOnly ? 'Update' : 'Edit'}
                      </button>
                    )}
                    {canDelete && item.kind === 'appointment' && item.rawAppointment && (
                      <button
                        onClick={() => setDeleteTarget(item.rawAppointment!)}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label="Delete appointment"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* WEEKLY VIEW */}
      {mode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDates.map((d) => {
            const isToday = d === todayTz;
            const items = filteredEntries.filter((e) => e.date === d);
            return (
              <div
                key={d}
                className={`bg-white border rounded-xl p-3 flex flex-col min-h-[220px] ${
                  isToday ? 'border-[#087FE8] ring-1 ring-[#087FE8]/20' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                  <button
                    onClick={() => {
                      setAnchorDate(d);
                      setMode('day');
                    }}
                    className="text-left cursor-pointer"
                  >
                    <p className="text-[11px] font-medium text-slate-500">{shortWeekday(d)}</p>
                    <p className={`text-sm font-bold tabular-nums ${isToday ? 'text-[#087FE8]' : 'text-[#09172D]'}`}>
                      {d.slice(8, 10)}
                    </p>
                  </button>
                  {canCreateEdit && (
                    <button
                      onClick={() => openCreateAppt(d)}
                      className="p-1 text-slate-400 hover:text-[#087FE8] cursor-pointer"
                      title={`Add on ${d}`}
                      aria-label={`Add appointment on ${d}`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="space-y-2 flex-1">
                  {items.length === 0 ? (
                    <p className="text-[11px] text-slate-400 pt-2">Open</p>
                  ) : (
                    items.map((item) => (
                      <button
                        key={item.key}
                        onClick={() => {
                          if (item.kind === 'job' && item.rawJob) {
                            if (canCreateEdit) openRescheduleJob(item.rawJob);
                            else onOpenJob(item.rawJob.id);
                          } else if (item.rawAppointment) {
                            openEditAppt(item.rawAppointment);
                          }
                        }}
                        className={`w-full text-left p-2 rounded-lg bg-[#F4F7FB] hover:bg-slate-100 border-l-[3px] ${priorityBorder(item.priority)} cursor-pointer`}
                      >
                        <p className="text-[11px] font-mono font-semibold text-[#087FE8]">
                          {item.startIso ? formatTimeInTimeZone(item.startIso, tz) : item.startTime}
                        </p>
                        <p className="text-xs font-semibold text-[#09172D] line-clamp-2 mt-0.5 leading-snug">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {item.assignedTechLabel}
                        </p>
                        <div className="mt-1">
                          <StatusText status={item.status} />
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MONTHLY VIEW */}
      {mode === 'month' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="grid grid-cols-7 bg-[#F4F7FB] border-b border-slate-200 text-center text-xs font-semibold text-slate-600">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-2.5">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {monthCells.map(({ date: d, inMonth }) => {
              const items = filteredEntries.filter((e) => e.date === d);
              const isToday = d === todayTz;
              return (
                <div
                  key={d}
                  className={`min-h-[96px] p-1.5 sm:p-2 ${inMonth ? 'bg-white' : 'bg-slate-50/70'}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <button
                      onClick={() => {
                        setAnchorDate(d);
                        setMode('day');
                      }}
                      className={`text-xs font-semibold tabular-nums cursor-pointer ${
                        isToday
                          ? 'text-[#087FE8] underline'
                          : inMonth
                            ? 'text-[#09172D]'
                            : 'text-slate-400'
                      }`}
                    >
                      {Number(d.slice(8, 10))}
                    </button>
                    {items.length > 0 && (
                      <span className="text-[10px] text-slate-400 tabular-nums">{items.length}</span>
                    )}
                  </div>
                  <div className="space-y-1">
                    {items.slice(0, 3).map((item) => (
                      <button
                        key={item.key}
                        onClick={() => {
                          if (item.jobId) onOpenJob(item.jobId);
                          else if (item.rawAppointment) openEditAppt(item.rawAppointment);
                        }}
                        className={`w-full text-left px-1.5 py-0.5 text-[11px] bg-[#F4F7FB] hover:bg-slate-100 rounded border-l-2 ${priorityBorder(item.priority)} truncate cursor-pointer text-[#09172D]`}
                        title={`${item.title} (${item.startTime})`}
                      >
                        {item.startTime} {item.title}
                      </button>
                    ))}
                    {items.length > 3 && (
                      <button
                        onClick={() => {
                          setAnchorDate(d);
                          setMode('day');
                        }}
                        className="text-[10px] font-medium text-[#087FE8] hover:underline cursor-pointer"
                      >
                        +{items.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal for Create/Edit Appointment OR Reschedule Job */}
      <Modal
        open={modalOpen}
        title={
          editingJob
            ? `Reschedule ${editingJob.jobNumber}`
            : editingAppt
              ? 'Update Appointment'
              : 'Schedule Appointment'
        }
        subtitle={`Times entered in ${tz} are converted and stored in UTC`}
        maxWidth="max-w-xl"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {formError}
            </div>
          )}

          {editingJob && (
            <div className="p-3 rounded-lg bg-[#F4F7FB] text-xs flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-[#09172D]">{editingJob.jobNumber}: {editingJob.title}</p>
                <p className="text-slate-500">{editingJob.customerName}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  onOpenJob(editingJob.id);
                }}
                className="text-[#087FE8] font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                Open Job <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          )}

          {!editingJob && !isTechnicianOnly && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Title *</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Customer</label>
                  <select
                    value={customerId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setCustomerId(id);
                      const c = customers.find((item) => item.id === id);
                      if (c) {
                        setCustomerName(c.name);
                        setLocation([c.address, c.city, c.state].filter(Boolean).join(', '));
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Select customer...</option>
                    {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Linked Job</label>
                  <select
                    value={jobId}
                    onChange={(e) => setJobId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">None</option>
                    {jobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.jobNumber} — {j.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as JobPriority)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {APPT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
            </>
          )}

          {!editingJob && isTechnicianOnly && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {APPT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          )}

          {(editingJob || !isTechnicianOnly) && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setServerConflicts([]);
                    }}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Start *</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => {
                      setStartTime(e.target.value);
                      setServerConflicts([]);
                    }}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">End *</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => {
                      setEndTime(e.target.value);
                      setServerConflicts([]);
                    }}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Assigned Technicians ({assignedTechIds.length})
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-32 overflow-y-auto border border-slate-200 rounded-lg p-2 bg-[#F4F7FB]/50">
                  {activeMembers.map((m) => (
                    <label key={m.userId} className="flex items-center gap-2 text-xs text-[#09172D] cursor-pointer py-1 px-1.5">
                      <input
                        type="checkbox"
                        checked={assignedTechIds.includes(m.userId)}
                        onChange={() => {
                          setServerConflicts([]);
                          setAssignedTechIds((prev) =>
                            prev.includes(m.userId)
                              ? prev.filter((id) => id !== m.userId)
                              : [...prev, m.userId]
                          );
                        }}
                        className="accent-[#087FE8]"
                      />
                      <span>{m.displayName}</span>
                    </label>
                  ))}
                </div>
              </div>

              {displayedConflicts.length > 0 && (
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 space-y-2">
                  <div className="flex items-start gap-2 text-xs text-amber-900">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <div>
                      <p className="font-semibold">
                        Overlapping assignment detected ({displayedConflicts.length})
                      </p>
                      <ul className="list-disc pl-4 mt-1 space-y-0.5">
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
                    Override conflict with logged audit reason
                  </label>
                  {overrideConflict && (
                    <input
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Reason for double-booking this technician..."
                      className="w-full px-3 py-1.5 text-xs bg-white border border-amber-300 rounded-lg"
                    />
                  )}
                </div>
              )}

              {!editingJob && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                  <input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              )}
            </>
          )}

          {!editingJob && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            <div>
              {canDelete && editingAppt && (
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setDeleteTarget(editingAppt);
                  }}
                  className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                >
                  Delete appointment
                </button>
              )}
            </div>
            <div className="flex gap-2.5">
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
                {saving ? 'Saving...' : editingJob ? 'Save Schedule' : 'Save Appointment'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete appointment?"
        message={`Remove "${deleteTarget?.title || ''}" from the schedule?`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await onDeleteAppointment(deleteTarget);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
