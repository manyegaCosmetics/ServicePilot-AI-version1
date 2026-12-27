import React, { useMemo, useState } from 'react';
import {
  ArrowRightCircle,
  CalendarClock,
  LayoutGrid,
  List,
  MessageSquarePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatCurrency, formatDateString, formatTimestamp, makeSafeId } from '../../lib/format';
import type {
  JobPriority,
  Lead,
  LeadActivityNote,
  LeadStatus,
  Membership,
  Organization,
} from '../../types/domain';
import { ConfirmDialog, EmptyState, Modal, StatusText } from '../BrandUI';

const LEAD_STATUSES: LeadStatus[] = [
  'New',
  'Contacted',
  'Qualified',
  'Estimate Sent',
  'Converted',
  'Lost',
];

const PRIORITIES: JobPriority[] = ['Low', 'Medium', 'High', 'Emergency'];

const LEAD_SOURCES = [
  'Website',
  'Website Form',
  'Phone Call',
  'Google Search',
  'Referral',
  'Repeat Customer',
  'Social Media',
  'Commercial Bid',
  'Other',
];

export function LeadsView({
  org,
  leads,
  members,
  actorName,
  canEdit,
  canDelete,
  onSave,
  onDelete,
  onConvert,
}: {
  org: Organization;
  leads: Lead[];
  members: Membership[];
  actorName: string;
  canEdit: boolean;
  canDelete: boolean;
  onSave: (
    data: Omit<Lead, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    editingId?: string
  ) => Promise<void>;
  onDelete: (l: Lead) => Promise<void>;
  onConvert: (l: Lead, createLinkedJob: boolean) => Promise<void>;
}) {
  const [viewMode, setViewMode] = useState<'board' | 'table'>('board');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | LeadStatus>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | JobPriority>('All');
  const [assigneeFilter, setAssigneeFilter] = useState('All');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newNoteText, setNewNoteText] = useState('');
  const [addingNote, setAddingNote] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Lead | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<Lead | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [pendingConvert, setPendingConvert] = useState<Lead | null>(null);
  const [createLinkedJob, setCreateLinkedJob] = useState(true);
  const [converting, setConverting] = useState(false);
  const [convertError, setConvertError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [source, setSource] = useState('Website Form');
  const [serviceType, setServiceType] = useState('');
  const [enquirySummary, setEnquirySummary] = useState('');
  const [priority, setPriority] = useState<JobPriority>('Medium');
  const [followUpDate, setFollowUpDate] = useState('');
  const [status, setStatus] = useState<LeadStatus>('New');
  const [assignedToName, setAssignedToName] = useState(members[0]?.displayName || '');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [notes, setNotes] = useState('');

  const selected = useMemo(
    () => (selectedId ? leads.find((l) => l.id === selectedId) || null : null),
    [leads, selectedId]
  );

  const assigneeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const m of members) {
      if (m.displayName) set.add(m.displayName);
    }
    for (const l of leads) {
      if (l.assignedToName) set.add(l.assignedToName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [members, leads]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (statusFilter !== 'All' && l.status !== statusFilter) return false;
      if (priorityFilter !== 'All' && (l.priority || 'Medium') !== priorityFilter) return false;
      if (assigneeFilter === '__unassigned__' && l.assignedToName) return false;
      if (
        assigneeFilter !== 'All' &&
        assigneeFilter !== '__unassigned__' &&
        l.assignedToName !== assigneeFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        (l.company || '').toLowerCase().includes(q) ||
        (l.email || '').toLowerCase().includes(q) ||
        (l.phone || '').toLowerCase().includes(q) ||
        (l.serviceType || '').toLowerCase().includes(q) ||
        (l.source || '').toLowerCase().includes(q) ||
        (l.address || '').toLowerCase().includes(q) ||
        (l.enquirySummary || '').toLowerCase().includes(q)
      );
    });
  }, [leads, search, statusFilter, priorityFilter, assigneeFilter]);

  function openCreate() {
    setEditing(null);
    setName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setAddress('');
    setSource('Website Form');
    setServiceType('');
    setEnquirySummary('');
    setPriority('Medium');
    setFollowUpDate('');
    setStatus('New');
    setAssignedToName(members[0]?.displayName || actorName || '');
    setEstimatedValue('');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(l: Lead) {
    setEditing(l);
    setName(l.name);
    setCompany(l.company || '');
    setEmail(l.email || '');
    setPhone(l.phone || '');
    setAddress(l.address || '');
    setSource(l.source || 'Website Form');
    setServiceType(l.serviceType || '');
    setEnquirySummary(l.enquirySummary || '');
    setPriority(l.priority || 'Medium');
    setFollowUpDate(l.followUpDate || '');
    setStatus(l.status);
    setAssignedToName(l.assignedToName || '');
    setEstimatedValue(l.estimatedValue != null ? String(l.estimatedValue) : '');
    setNotes(l.notes || '');
    setFormError(null);
    setModalOpen(true);
  }

  function openConvert(l: Lead) {
    setConvertError(null);
    setCreateLinkedJob(true);
    setPendingConvert(l);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Lead contact name is required.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Please enter a valid email address or leave it blank.');
      return;
    }
    const parsedValue = estimatedValue ? Number(estimatedValue) : 0;
    if (Number.isNaN(parsedValue) || parsedValue < 0) {
      setFormError('Estimated value must be a non-negative number.');
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          company: company.trim(),
          email: email.trim(),
          phone: phone.trim(),
          address: address.trim(),
          source: source.trim(),
          serviceType: serviceType.trim(),
          enquirySummary: enquirySummary.trim(),
          priority,
          followUpDate: followUpDate.trim(),
          status: editing?.status === 'Converted' ? 'Converted' : status,
          assignedToName: assignedToName.trim(),
          estimatedValue: parsedValue,
          notes: notes.trim(),
          activityNotes: editing?.activityNotes,
          convertedCustomerId: editing?.convertedCustomerId,
          convertedJobId: editing?.convertedJobId,
        },
        editing?.id
      );
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save lead.');
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(l: Lead, nextStatus: LeadStatus) {
    if (nextStatus === 'Converted') {
      openConvert(l);
      return;
    }
    await onSave(
      {
        name: l.name,
        company: l.company,
        email: l.email,
        phone: l.phone,
        address: l.address,
        source: l.source,
        serviceType: l.serviceType,
        enquirySummary: l.enquirySummary,
        priority: l.priority || 'Medium',
        followUpDate: l.followUpDate,
        status: nextStatus,
        assignedToName: l.assignedToName,
        estimatedValue: l.estimatedValue,
        notes: l.notes,
        activityNotes: l.activityNotes,
        convertedCustomerId: l.convertedCustomerId,
        convertedJobId: l.convertedJobId,
      },
      l.id
    );
  }

  async function handleAddActivityNote(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !newNoteText.trim()) return;
    setAddingNote(true);
    try {
      const entry: LeadActivityNote = {
        id: makeSafeId('note'),
        authorName: actorName,
        text: newNoteText.trim().slice(0, 500),
        createdAtIso: new Date().toISOString(),
      };
      const existingNotes = selected.activityNotes || [];
      const updatedNotes = [entry, ...existingNotes].slice(0, 40);
      await onSave(
        {
          name: selected.name,
          company: selected.company,
          email: selected.email,
          phone: selected.phone,
          address: selected.address,
          source: selected.source,
          serviceType: selected.serviceType,
          enquirySummary: selected.enquirySummary,
          priority: selected.priority || 'Medium',
          followUpDate: selected.followUpDate,
          status: selected.status,
          assignedToName: selected.assignedToName,
          estimatedValue: selected.estimatedValue,
          notes: selected.notes,
          activityNotes: updatedNotes,
          convertedCustomerId: selected.convertedCustomerId,
          convertedJobId: selected.convertedJobId,
        },
        selected.id
      );
      setNewNoteText('');
    } finally {
      setAddingNote(false);
    }
  }

  const canAppendNote = Boolean(
    selected && ((selected.status !== 'Converted' && canEdit) || (selected.status === 'Converted' && canDelete))
  );

  const visibleStatuses =
    statusFilter === 'All' ? LEAD_STATUSES : LEAD_STATUSES.filter((s) => s === statusFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">Lead Pipeline</h1>
          <p className="text-sm text-slate-600">
            {leads.length} total enquiries · Atomic server-side conversion prevents duplicate customers
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
            <button
              onClick={() => setViewMode('board')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1 cursor-pointer ${
                viewMode === 'board' ? 'bg-white text-[#09172D] shadow-sm' : 'text-slate-600'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Board
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1 cursor-pointer ${
                viewMode === 'table' ? 'bg-white text-[#09172D] shadow-sm' : 'text-slate-600'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Table
            </button>
          </div>
          {canEdit && (
            <button
              onClick={openCreate}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Lead
            </button>
          )}
        </div>
      </div>

      {/* Search & Multi-Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search leads by name, service, phone, email, source, or address..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#087FE8]"
          />
        </div>
        <div className="flex flex-wrap sm:flex-nowrap gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | LeadStatus)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            aria-label="Filter by lead status"
          >
            <option value="All">All stages</option>
            {LEAD_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | JobPriority)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            aria-label="Filter by priority"
          >
            <option value="All">All priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            aria-label="Filter by assigned employee"
          >
            <option value="All">All assignees</option>
            <option value="__unassigned__">Unassigned</option>
            {assigneeOptions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className={selected ? 'xl:col-span-8' : 'xl:col-span-12'}>
          {filtered.length === 0 ? (
            <EmptyState
              title={leads.length === 0 ? 'No leads recorded yet' : 'No matching leads found'}
              description={
                leads.length === 0
                  ? 'Capture inbound service enquiries, assign follow-up owners, add activity notes, and convert qualified leads directly into customers.'
                  : 'Try clearing or adjusting your search query or pipeline filters.'
              }
              actionLabel={canEdit && leads.length === 0 ? 'Create First Lead' : undefined}
              onAction={canEdit && leads.length === 0 ? openCreate : undefined}
            />
          ) : viewMode === 'board' ? (
            <div
              className={`grid grid-cols-1 md:grid-cols-2 ${
                selected ? 'xl:grid-cols-2' : 'xl:grid-cols-3'
              } gap-4`}
            >
              {visibleStatuses.map((col) => {
                const colLeads = filtered.filter((l) => l.status === col);
                return (
                  <div
                    key={col}
                    className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <span className="text-xs font-semibold text-[#09172D]">{col}</span>
                      <span className="text-xs text-slate-500 tabular-nums">{colLeads.length}</span>
                    </div>
                    {colLeads.length === 0 ? (
                      <p className="text-xs text-slate-400 py-4 text-center">No leads</p>
                    ) : (
                      colLeads.map((l) => (
                        <div
                          key={l.id}
                          onClick={() => setSelectedId(l.id)}
                          className={`rounded-lg p-3.5 space-y-2 cursor-pointer border transition-colors ${
                            selectedId === l.id
                              ? 'bg-[#087FE8]/5 border-[#087FE8]/40'
                              : 'bg-[#F4F7FB] border-transparent hover:border-slate-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#09172D] truncate">
                                {l.name}
                                {l.isDemo && (
                                  <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                                    Demo
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                {l.serviceType || l.source || 'Enquiry'}
                              </p>
                            </div>
                            {l.estimatedValue ? (
                              <span className="text-xs font-semibold text-[#09172D] tabular-nums shrink-0">
                                {formatCurrency(l.estimatedValue, org.currency)}
                              </span>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                            <StatusText status={l.priority || 'Medium'} />
                            {l.assignedToName && <span>{l.assignedToName}</span>}
                            {l.followUpDate && (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <CalendarClock className="w-3 h-3" />
                                {formatDateString(l.followUpDate, org.dateFormat)}
                              </span>
                            )}
                          </div>

                          {l.enquirySummary && (
                            <p className="text-xs text-slate-600 line-clamp-2">{l.enquirySummary}</p>
                          )}

                          {canEdit && (
                            <div
                              className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                value={l.status}
                                disabled={l.status === 'Converted'}
                                onChange={(e) =>
                                  void handleStatusChange(l, e.target.value as LeadStatus)
                                }
                                className="text-[11px] bg-white border border-slate-200 rounded px-2 py-1 disabled:opacity-60"
                              >
                                {LEAD_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                              <div className="flex items-center gap-1">
                                {l.status !== 'Converted' && l.status !== 'Lost' && (
                                  <button
                                    onClick={() => openConvert(l)}
                                    className="px-2 py-1 text-[11px] font-semibold text-[#087FE8] hover:bg-[#087FE8]/10 rounded inline-flex items-center gap-1 cursor-pointer"
                                    title="Convert to Customer"
                                  >
                                    <ArrowRightCircle className="w-3.5 h-3.5" />
                                    Convert
                                  </button>
                                )}
                                <button
                                  onClick={() => openEdit(l)}
                                  disabled={l.status === 'Converted' && !canDelete}
                                  className="p-1 text-slate-500 hover:text-[#087FE8] disabled:opacity-40 cursor-pointer"
                                  aria-label="Edit lead"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {canDelete && (
                                  <button
                                    onClick={() => setPendingDelete(l)}
                                    className="p-1 text-slate-500 hover:text-red-600 cursor-pointer"
                                    aria-label="Delete lead"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F4F7FB] text-xs font-semibold text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Lead</th>
                    <th className="px-4 py-3">Service / Source</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3 hidden md:table-cell">Assigned</th>
                    <th className="px-4 py-3 hidden lg:table-cell">Follow-Up</th>
                    <th className="px-4 py-3 text-right hidden sm:table-cell">Est. Value</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((l) => (
                    <tr
                      key={l.id}
                      onClick={() => setSelectedId(l.id)}
                      className={`hover:bg-[#F4F7FB]/70 cursor-pointer ${
                        selectedId === l.id ? 'bg-[#087FE8]/5' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#09172D]">{l.name}</p>
                        <p className="text-xs text-slate-500">{l.phone || l.email || '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <div>{l.serviceType || '—'}</div>
                        <div className="text-slate-400">{l.source || ''}</div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={l.priority || 'Medium'} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 hidden md:table-cell">
                        {l.assignedToName || 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums hidden lg:table-cell">
                        {l.followUpDate ? formatDateString(l.followUpDate, org.dateFormat) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-medium tabular-nums hidden sm:table-cell">
                        {l.estimatedValue ? formatCurrency(l.estimatedValue, org.currency) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText status={l.status} />
                      </td>
                      <td
                        className="px-4 py-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canEdit && l.status !== 'Converted' && l.status !== 'Lost' && (
                          <button
                            onClick={() => openConvert(l)}
                            className="text-xs font-semibold text-[#087FE8] hover:underline mr-3 cursor-pointer"
                          >
                            Convert
                          </button>
                        )}
                        {canEdit && (
                          <button
                            onClick={() => openEdit(l)}
                            disabled={l.status === 'Converted' && !canDelete}
                            className="p-1 text-slate-500 hover:text-[#087FE8] disabled:opacity-40 cursor-pointer"
                            aria-label="Edit lead"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            onClick={() => setPendingDelete(l)}
                            className="p-1 text-slate-500 hover:text-red-600 ml-1 cursor-pointer"
                            aria-label="Delete lead"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Lead Detail & Activity Notes Side Panel */}
        {selected && (
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5 self-start">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-[#09172D] truncate">{selected.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  <StatusText status={selected.status} /> ·{' '}
                  <StatusText status={selected.priority || 'Medium'} />
                  {selected.source ? ` · ${selected.source}` : ''}
                </p>
              </div>
              <button
                onClick={() => setSelectedId(null)}
                className="p-1 text-slate-400 hover:text-[#09172D] cursor-pointer"
                aria-label="Close lead details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-slate-400">Phone</p>
                <p className="text-[#09172D] font-medium mt-0.5">{selected.phone || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400">Email</p>
                <p className="text-[#09172D] font-medium mt-0.5 break-all">
                  {selected.email || '—'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Assigned Employee</p>
                <p className="text-[#09172D] font-medium mt-0.5">
                  {selected.assignedToName || 'Unassigned'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Follow-Up Date</p>
                <p className="text-[#09172D] font-medium mt-0.5 tabular-nums">
                  {selected.followUpDate
                    ? formatDateString(selected.followUpDate, org.dateFormat)
                    : 'Not scheduled'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Created</p>
                <p className="text-[#09172D] font-medium mt-0.5 tabular-nums">
                  {formatTimestamp(selected.createdAt, org.dateFormat, org.timeZone)}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Est. Value</p>
                <p className="text-[#09172D] font-medium mt-0.5 tabular-nums">
                  {selected.estimatedValue
                    ? formatCurrency(selected.estimatedValue, org.currency)
                    : '—'}
                </p>
              </div>
              {selected.address && (
                <div className="col-span-2">
                  <p className="text-slate-400">Service Address</p>
                  <p className="text-[#09172D] mt-0.5">{selected.address}</p>
                </div>
              )}
              {selected.serviceType && (
                <div className="col-span-2">
                  <p className="text-slate-400">Service Requested</p>
                  <p className="text-[#09172D] font-medium mt-0.5">{selected.serviceType}</p>
                </div>
              )}
              {selected.enquirySummary && (
                <div className="col-span-2">
                  <p className="text-slate-400">Description</p>
                  <p className="text-slate-700 mt-0.5 leading-relaxed">{selected.enquirySummary}</p>
                </div>
              )}
              {selected.notes && (
                <div className="col-span-2">
                  <p className="text-slate-400">Internal Notes</p>
                  <p className="text-slate-700 mt-0.5 leading-relaxed">{selected.notes}</p>
                </div>
              )}
            </div>

            {selected.status === 'Converted' ? (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                <p className="font-semibold">Converted to customer</p>
                {selected.convertedCustomerId && (
                  <p className="font-mono text-[11px] break-all">
                    Customer ID: {selected.convertedCustomerId}
                  </p>
                )}
                {selected.convertedJobId && (
                  <p className="font-mono text-[11px] break-all">
                    Linked Job ID: {selected.convertedJobId}
                  </p>
                )}
              </div>
            ) : (
              canEdit &&
              selected.status !== 'Lost' && (
                <button
                  onClick={() => openConvert(selected)}
                  className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowRightCircle className="w-4 h-4" />
                  Convert Lead to Customer
                </button>
              )
            )}

            {/* Activity Notes Timeline */}
            <div className="border-t border-slate-100 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#09172D]">
                  Activity Notes ({selected.activityNotes?.length || 0}/40)
                </h4>
              </div>

              {canAppendNote && (
                <form onSubmit={handleAddActivityNote} className="space-y-2">
                  <textarea
                    rows={2}
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    placeholder="Log a call summary, site visit observation, or follow-up update..."
                    maxLength={500}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:border-[#087FE8]"
                  />
                  <button
                    type="submit"
                    disabled={addingNote || !newNoteText.trim()}
                    className="px-3 py-1.5 text-xs font-semibold text-[#09172D] bg-[#F4F7FB] hover:bg-slate-200/80 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5 text-[#087FE8]" />
                    {addingNote ? 'Saving...' : 'Add Note'}
                  </button>
                </form>
              )}

              {!selected.activityNotes || selected.activityNotes.length === 0 ? (
                <p className="text-xs text-slate-400">No activity notes yet.</p>
              ) : (
                <ul className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                  {selected.activityNotes.map((note) => (
                    <li
                      key={note.id}
                      className="bg-[#F4F7FB] border border-slate-100 rounded-lg p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-[#09172D] truncate">
                          {note.authorName}
                        </span>
                        <span className="tabular-nums shrink-0">
                          {formatTimestamp(note.createdAtIso, org.dateFormat, org.timeZone)}
                        </span>
                      </div>
                      <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                        {note.text}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Lead Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Lead' : 'Create Lead'}
        subtitle={
          editing?.status === 'Converted'
            ? 'Converted lead identity fields are locked; Administrators can update internal notes.'
            : undefined
        }
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {formError}
            </div>
          )}
          <fieldset disabled={editing?.status === 'Converted'} className="space-y-4 disabled:opacity-65">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Customer Name *
              </label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Company</label>
              <input
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={status}
                disabled={editing?.status === 'Converted'}
                onChange={(e) => setStatus(e.target.value as LeadStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:opacity-60"
              >
                {LEAD_STATUSES.filter((st) => st !== 'Converted' || editing?.status === 'Converted').map(
                  (st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as JobPriority)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Follow-Up Date
              </label>
              <input
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lead Source</label>
              <input
                list="lead-sources-list"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <datalist id="lead-sources-list">
                {LEAD_SOURCES.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Est. Value ({org.currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={estimatedValue}
                onChange={(e) => setEstimatedValue(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Service Requested
              </label>
              <input
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                placeholder="e.g., AC Replacement Quote"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assigned Employee
              </label>
              <input
                list="team-members-list"
                value={assignedToName}
                onChange={(e) => setAssignedToName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <datalist id="team-members-list">
                {members.map((m) => (
                  <option key={m.id} value={m.displayName} />
                ))}
              </datalist>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Service Address
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={3}
              value={enquirySummary}
              onChange={(e) => setEnquirySummary(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          </fieldset>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Internal Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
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
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Lead'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Server-Side Lead Conversion Modal */}
      <Modal
        open={Boolean(pendingConvert)}
        title="Convert lead to customer"
        subtitle="Executes atomically on the server and blocks duplicate customer records"
        onClose={() => {
          if (!converting) setPendingConvert(null);
        }}
        maxWidth="max-w-md"
      >
        {pendingConvert && (
          <div className="space-y-4">
            {convertError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {convertError}
              </div>
            )}
            <div className="bg-[#F4F7FB] border border-slate-200 rounded-lg p-3.5 text-xs space-y-1">
              <p className="font-semibold text-[#09172D]">{pendingConvert.name}</p>
              {pendingConvert.serviceType && (
                <p className="text-slate-600">{pendingConvert.serviceType}</p>
              )}
              <p className="text-slate-500">
                {pendingConvert.company ? 'Commercial' : 'Residential'} account will be created
                under <strong className="text-[#09172D]">{org.name}</strong>.
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={createLinkedJob}
                onChange={(e) => setCreateLinkedJob(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                Also create a linked <strong>Pending</strong> job ticket for{' '}
                {pendingConvert.assignedToName || 'your team'}
              </span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={converting}
                onClick={() => setPendingConvert(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={converting}
                onClick={async () => {
                  setConvertError(null);
                  setConverting(true);
                  try {
                    await onConvert(pendingConvert, createLinkedJob);
                    setPendingConvert(null);
                  } catch (err) {
                    setConvertError(
                      err instanceof Error ? err.message : 'Unable to convert lead.'
                    );
                  } finally {
                    setConverting(false);
                  }
                }}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg cursor-pointer disabled:opacity-60"
              >
                {converting ? 'Converting...' : 'Confirm Conversion'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete lead?"
        message={`Are you sure you want to permanently remove "${pendingDelete?.name || ''}"? This cannot be undone.`}
        confirmLabel="Delete Lead"
        destructive
        loading={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          setDeleting(true);
          try {
            await onDelete(pendingDelete);
            if (selectedId === pendingDelete.id) setSelectedId(null);
            setPendingDelete(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
