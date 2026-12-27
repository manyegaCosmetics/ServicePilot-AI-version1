import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { calculateBalanceDue, fromCents, isInvoiceOverdue, toCents } from '../../lib/finance';
import { formatCurrency, formatDateString } from '../../lib/format';
import { todayInTimeZone } from '../../lib/scheduling';
import type {
  Customer,
  CustomerStatus,
  CustomerType,
  Estimate,
  Invoice,
  Job,
  Lead,
  Organization,
} from '../../types/domain';
import { ConfirmDialog, EmptyState, Modal, StatusText } from '../BrandUI';

const PAGE_SIZE = 10;

export function CustomersView({
  org,
  customers,
  leads,
  jobs,
  estimates,
  invoices,
  canEdit,
  canDelete,
  onSave,
  onDelete,
}: {
  org: Organization;
  customers: Customer[];
  leads: Lead[];
  jobs: Job[];
  estimates: Estimate[];
  invoices: Invoice[];
  canEdit: boolean;
  canDelete: boolean;
  onSave: (data: Omit<Customer, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'>, editingId?: string) => Promise<void>;
  onDelete: (c: Customer) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | CustomerType>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | CustomerStatus>('All');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [type, setType] = useState<CustomerType>('Residential');
  const [status, setStatus] = useState<CustomerStatus>('Active');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState(org.city || '');
  const [state, setState] = useState(org.state || 'Texas');
  const [postalCode, setPostalCode] = useState('');
  const [equipmentSummary, setEquipmentSummary] = useState('');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (typeFilter !== 'All' && c.type !== typeFilter) return false;
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.company || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q)
      );
    });
  }, [customers, search, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  function openCreate() {
    setEditing(null);
    setName('');
    setCompany('');
    setType('Residential');
    setStatus('Active');
    setEmail('');
    setPhone('');
    setAddress('');
    setCity(org.city || '');
    setState(org.state || 'Texas');
    setPostalCode('');
    setEquipmentSummary('');
    setNotes('');
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(c: Customer) {
    setEditing(c);
    setName(c.name);
    setCompany(c.company || '');
    setType(c.type);
    setStatus(c.status);
    setEmail(c.email || '');
    setPhone(c.phone || '');
    setAddress(c.address || '');
    setCity(c.city || '');
    setState(c.state || '');
    setPostalCode(c.postalCode || '');
    setEquipmentSummary(c.equipmentSummary || '');
    setNotes(c.notes || '');
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Customer name is required.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Please enter a valid email address or leave it blank.');
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          company: company.trim(),
          type,
          status,
          email: email.trim(),
          phone: phone.trim(),
          address: address.trim(),
          city: city.trim(),
          state: state.trim(),
          postalCode: postalCode.trim(),
          equipmentSummary: equipmentSummary.trim(),
          notes: notes.trim(),
        },
        editing?.id
      );
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save customer.');
    } finally {
      setSaving(false);
    }
  }

  const relatedLeads = selected
    ? leads.filter(
        (l) =>
          l.convertedCustomerId === selected.id ||
          (selected.sourceLeadId && l.id === selected.sourceLeadId) ||
          (selected.email && l.email && l.email.toLowerCase() === selected.email.toLowerCase())
      )
    : [];
  const relatedJobs = selected ? jobs.filter((j) => j.customerId === selected.id) : [];
  const relatedEstimates = selected ? estimates.filter((e) => e.customerId === selected.id) : [];
  const relatedInvoices = selected ? invoices.filter((i) => i.customerId === selected.id) : [];

  const todayTz = todayInTimeZone(org.timeZone || 'America/Chicago');
  const activeRelatedInvoices = relatedInvoices.filter((i) => i.status !== 'Void');
  const approvedEstCount = relatedEstimates.filter(
    (e) => e.status === 'Approved' || e.status === 'Converted'
  ).length;
  const rejectedEstCount = relatedEstimates.filter(
    (e) => e.status === 'Rejected' || e.status === 'Declined'
  ).length;
  const totalInvoicedCustomer = fromCents(
    activeRelatedInvoices.reduce((s, i) => s + toCents(i.total), 0)
  );
  const totalPaidCustomer = fromCents(
    activeRelatedInvoices.reduce((s, i) => s + toCents(i.amountPaid), 0)
  );
  const outstandingCustomer = fromCents(
    activeRelatedInvoices.reduce((s, i) => s + toCents(calculateBalanceDue(i.total, i.amountPaid)), 0)
  );
  const recordedPaymentTimeline = activeRelatedInvoices
    .flatMap((inv) =>
      (inv.payments || []).map((p) => ({
        ...p,
        invoiceNumber: inv.invoiceNumber,
        currency: inv.currency || org.currency,
      }))
    )
    .sort((a, b) => `${b.date} ${b.recordedAtIso}`.localeCompare(`${a.date} ${a.recordedAtIso}`));

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">Customers</h1>
          <p className="text-sm text-slate-600">
            {customers.length} total accounts · Linked leads, jobs, estimates, and invoices per customer
          </p>
        </div>
        {canEdit && (
          <button
            onClick={openCreate}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-1.5 self-start whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Customer
          </button>
        )}
      </div>

      {/* Search & Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search customers by name, email, phone, address, or city..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:border-[#087FE8]"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as 'All' | CustomerType);
            setPage(1);
          }}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="All">All types</option>
          <option value="Residential">Residential</option>
          <option value="Commercial">Commercial</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'All' | CustomerStatus);
            setPage(1);
          }}
          className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="All">All statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={selected ? 'lg:col-span-7 space-y-3' : 'lg:col-span-12 space-y-3'}>
          {filtered.length === 0 ? (
            <EmptyState
              title="No customers found"
              description={
                customers.length === 0
                  ? 'Add your first residential or commercial customer to begin tracking leads, jobs, estimates, and invoices.'
                  : 'Try adjusting your search query or filters.'
              }
              actionLabel={canEdit && customers.length === 0 ? 'Add First Customer' : undefined}
              onAction={canEdit && customers.length === 0 ? openCreate : undefined}
            />
          ) : (
            <>
              <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F4F7FB] text-xs font-semibold text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3 hidden sm:table-cell">Contact</th>
                      <th className="px-4 py-3 hidden md:table-cell">Location</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paged.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => setSelected(c)}
                        className={`hover:bg-[#F4F7FB]/70 cursor-pointer transition-colors ${
                          selected?.id === c.id ? 'bg-[#087FE8]/5' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#09172D]">
                            {c.name}
                            {c.isDemo && (
                              <span className="ml-2 text-[11px] font-normal text-slate-400">Demo</span>
                            )}
                          </p>
                          {c.company && <p className="text-xs text-slate-500">{c.company}</p>}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">{c.type}</td>
                        <td className="px-4 py-3 text-xs text-slate-600 hidden sm:table-cell">
                          <div>{c.phone || '—'}</div>
                          <div className="text-slate-400 truncate max-w-[180px]">{c.email || ''}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 hidden md:table-cell">
                          {[c.city, c.state].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <StatusText status={c.status} />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {canEdit && (
                            <button
                              onClick={() => openEdit(c)}
                              className="p-1.5 text-slate-500 hover:text-[#087FE8] rounded cursor-pointer"
                              aria-label="Edit customer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              onClick={() => setPendingDelete(c)}
                              className="p-1.5 text-slate-500 hover:text-red-600 rounded cursor-pointer ml-1"
                              aria-label="Delete customer"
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

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between text-xs text-slate-600 px-1">
                  <span className="tabular-nums">
                    Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filtered.length)} of{' '}
                    {filtered.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={safePage === 1}
                      className="px-2.5 py-1.5 border border-slate-200 bg-white rounded-lg inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </button>
                    <span className="px-2 tabular-nums font-medium">
                      {safePage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={safePage === totalPages}
                      className="px-2.5 py-1.5 border border-slate-200 bg-white rounded-lg inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Customer Profile Detail */}
        {selected && (
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5 self-start">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-bold text-[#09172D]">{selected.name}</h3>
                <p className="text-xs text-slate-500">
                  {selected.type} · <StatusText status={selected.status} />
                  {selected.sourceLeadId ? ' · Converted from Lead' : ''}
                </p>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="p-1 text-slate-400 hover:text-[#09172D] cursor-pointer"
                aria-label="Close customer profile"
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
                <p className="text-[#09172D] font-medium mt-0.5 break-all">{selected.email || '—'}</p>
              </div>
              <div className="col-span-2">
                <p className="text-slate-400">Service Address</p>
                <p className="text-[#09172D] font-medium mt-0.5">
                  {[selected.address, selected.city, selected.state, selected.postalCode]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </p>
              </div>
              {selected.equipmentSummary && (
                <div className="col-span-2">
                  <p className="text-slate-400">Equipment Summary</p>
                  <p className="text-[#09172D] mt-0.5">{selected.equipmentSummary}</p>
                </div>
              )}
              {selected.notes && (
                <div className="col-span-2">
                  <p className="text-slate-400">Customer Notes</p>
                  <p className="text-slate-700 mt-0.5 leading-relaxed">{selected.notes}</p>
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-2.5">
              <h4 className="text-xs font-semibold text-[#09172D]">
                Related Leads ({relatedLeads.length})
              </h4>
              {relatedLeads.length === 0 ? (
                <p className="text-xs text-slate-500">No linked leads.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {relatedLeads.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-2 bg-[#F4F7FB] px-3 py-2 rounded-lg">
                      <span className="truncate font-medium text-[#09172D]">
                        {l.serviceType || l.name}
                      </span>
                      <StatusText status={l.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-2.5">
              <h4 className="text-xs font-semibold text-[#09172D]">
                Job History ({relatedJobs.length})
              </h4>
              {relatedJobs.length === 0 ? (
                <p className="text-xs text-slate-500">No jobs recorded for this customer yet.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {relatedJobs.map((j) => (
                    <li key={j.id} className="flex items-center justify-between gap-2 bg-[#F4F7FB] px-3 py-2 rounded-lg">
                      <span className="truncate font-medium text-[#09172D]">
                        <span className="font-mono text-slate-500 mr-1.5">{j.jobNumber}</span>
                        {j.title}
                      </span>
                      <StatusText status={j.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-3">
              <h4 className="text-xs font-semibold text-[#09172D]">Financial Summary</h4>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="bg-[#F4F7FB] rounded-lg p-3">
                  <p className="text-slate-500">Estimates</p>
                  <p className="text-sm font-bold text-[#09172D] mt-0.5 tabular-nums">
                    {relatedEstimates.length}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {approvedEstCount} approved · {rejectedEstCount} rejected
                  </p>
                </div>
                <div className="bg-[#F4F7FB] rounded-lg p-3">
                  <p className="text-slate-500">Invoiced (excl. Void)</p>
                  <p className="text-sm font-bold text-[#09172D] mt-0.5 tabular-nums">
                    {formatCurrency(totalInvoicedCustomer, org.currency)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {activeRelatedInvoices.length} active invoice{activeRelatedInvoices.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="bg-[#F4F7FB] rounded-lg p-3">
                  <p className="text-slate-500">Recorded Payments</p>
                  <p className="text-sm font-bold text-emerald-700 mt-0.5 tabular-nums">
                    {formatCurrency(totalPaidCustomer, org.currency)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {recordedPaymentTimeline.length} manual entr{recordedPaymentTimeline.length === 1 ? 'y' : 'ies'}
                  </p>
                </div>
                <div className="bg-[#F4F7FB] rounded-lg p-3">
                  <p className="text-slate-500">Outstanding Balance</p>
                  <p className={`text-sm font-bold mt-0.5 tabular-nums ${outstandingCustomer > 0 ? 'text-amber-700' : 'text-[#09172D]'}`}>
                    {formatCurrency(outstandingCustomer, org.currency)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {activeRelatedInvoices.filter((i) => isInvoiceOverdue(i, todayTz)).length} overdue
                  </p>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-2.5">
              <h4 className="text-xs font-semibold text-[#09172D]">
                Estimates ({relatedEstimates.length}) & Invoices ({relatedInvoices.length})
              </h4>
              {relatedEstimates.length === 0 && relatedInvoices.length === 0 ? (
                <p className="text-xs text-slate-500">No quotes or invoices linked yet.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {relatedEstimates.map((e) => (
                    <li key={e.id} className="bg-[#F4F7FB] px-3 py-2 rounded-lg space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          <span className="font-mono text-slate-500 mr-1.5">{e.estimateNumber}</span>
                          <span className="tabular-nums font-medium">{formatCurrency(e.total, e.currency || org.currency)}</span>
                        </span>
                        <StatusText status={e.status} />
                      </div>
                      {e.customerComment && (
                        <p className="text-[11px] text-slate-600 italic">
                          &ldquo;{e.customerComment}&rdquo;{e.respondedByName ? ` — ${e.respondedByName}` : ''}
                        </p>
                      )}
                    </li>
                  ))}
                  {relatedInvoices.map((i) => {
                    const overdue = isInvoiceOverdue(i, todayTz);
                    const bal = i.status === 'Void' ? 0 : calculateBalanceDue(i.total, i.amountPaid);
                    return (
                      <li key={i.id} className="bg-[#F4F7FB] px-3 py-2 rounded-lg space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate">
                            <span className="font-mono text-slate-500 mr-1.5">{i.invoiceNumber}</span>
                            <span className="tabular-nums font-medium">{formatCurrency(i.total, i.currency || org.currency)}</span>
                          </span>
                          <StatusText status={overdue ? 'Overdue' : i.status} />
                        </div>
                        <div className="text-[11px] text-slate-500 flex justify-between gap-2">
                          <span>
                            {i.dueDate ? `Due ${formatDateString(i.dueDate, org.dateFormat)}` : 'No due date'}
                          </span>
                          <span className="tabular-nums">
                            {i.status === 'Void'
                              ? 'Voided'
                              : `Paid ${formatCurrency(i.amountPaid || 0, i.currency || org.currency)} · Bal ${formatCurrency(bal, i.currency || org.currency)}`}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {recordedPaymentTimeline.length > 0 && (
              <div className="border-t border-slate-100 pt-4 space-y-2">
                <h4 className="text-xs font-semibold text-[#09172D]">
                  Recorded Payments ({recordedPaymentTimeline.length})
                </h4>
                <ul className="space-y-1.5 text-xs">
                  {recordedPaymentTimeline.slice(0, 6).map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 bg-[#F4F7FB] px-3 py-2 rounded-lg">
                      <div className="min-w-0">
                        <p className="font-medium text-[#09172D] truncate">
                          {p.invoiceNumber} · {p.method}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {formatDateString(p.date, org.dateFormat)}
                          {p.reference ? ` · #${p.reference}` : ''}
                        </p>
                      </div>
                      <span className="font-semibold text-emerald-700 tabular-nums shrink-0">
                        {formatCurrency(p.amount, p.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        title={editing ? 'Edit Customer' : 'Add Customer'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
              <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Company (optional)</label>
              <input value={company} onChange={(e) => setCompany(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
              <select value={type} onChange={(e) => setType(e.target.value as CustomerType)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="Residential">Residential</option>
                <option value="Commercial">Commercial</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as CustomerStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Service Street Address</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input value={city} onChange={(e) => setCity(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">State / Region</label>
              <input value={state} onChange={(e) => setState(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Postal Code</label>
              <input value={postalCode} onChange={(e) => setPostalCode(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Equipment Summary</label>
            <input value={equipmentSummary} onChange={(e) => setEquipmentSummary(e.target.value)} placeholder="e.g., 3.5-Ton Heat Pump, Smart Thermostat" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
            <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer">
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Customer'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete customer?"
        message={`Are you sure you want to permanently remove "${pendingDelete?.name || ''}"? Historical job and invoice records referencing this ID will remain unchanged.`}
        confirmLabel="Delete Customer"
        destructive
        loading={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          setDeleting(true);
          try {
            await onDelete(pendingDelete);
            if (selected?.id === pendingDelete.id) setSelected(null);
            setPendingDelete(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
