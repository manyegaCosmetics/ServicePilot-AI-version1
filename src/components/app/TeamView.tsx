import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { SERVICE_CATEGORIES } from '../../lib/scheduling';
import type { Membership, OrgRole } from '../../types/domain';
import { ConfirmDialog, Modal } from '../BrandUI';

const ASSIGNABLE_ROLES: Exclude<OrgRole, 'Owner'>[] = ['Administrator', 'Manager', 'Technician'];
const MEMBER_STATUSES: Array<'Active' | 'Invited' | 'Suspended'> = ['Active', 'Invited', 'Suspended'];

export function TeamView({
  members,
  currentUserId,
  currentUserRole,
  orgId,
  onInvite,
  onUpdateProfile,
  onUpdateRole,
  onRemove,
}: {
  members: Membership[];
  currentUserId: string;
  currentUserRole: OrgRole;
  orgId: string;
  onInvite: (data: {
    displayName: string;
    email: string;
    phone?: string;
    role: Exclude<OrgRole, 'Owner'>;
    title: string;
    skills?: string[];
    availability?: string;
  }) => Promise<void>;
  onUpdateProfile: (
    membershipId: string,
    patch: {
      displayName: string;
      phone?: string;
      title?: string;
      skills?: string[];
      availability?: string;
      role?: Exclude<OrgRole, 'Owner'>;
      status?: 'Active' | 'Invited' | 'Suspended';
    },
    isOwnerSelf: boolean
  ) => Promise<void>;
  onUpdateRole: (
    membershipId: string,
    role: Exclude<OrgRole, 'Owner'>,
    status: 'Active' | 'Invited' | 'Suspended'
  ) => Promise<void>;
  onRemove: (membershipId: string) => Promise<void>;
}) {
  const isAdmin = currentUserRole === 'Owner' || currentUserRole === 'Administrator';
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Membership | null>(null);
  const [removeTarget, setRemoveTarget] = useState<Membership | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<Exclude<OrgRole, 'Owner'>>('Technician');
  const [status, setStatus] = useState<'Active' | 'Invited' | 'Suspended'>('Invited');
  const [title, setTitle] = useState('Field Technician');
  const [availability, setAvailability] = useState('Mon–Fri, 08:00–17:00');
  const [skills, setSkills] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter !== 'All' && m.role !== roleFilter) return false;
      if (!q) return true;
      return [m.displayName, m.email, m.phone, m.title, ...(m.skills || [])]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [members, search, roleFilter]);

  function openCreate() {
    setEditing(null);
    setDisplayName('');
    setEmail('');
    setPhone('');
    setRole('Technician');
    setStatus('Invited');
    setTitle('Field Technician');
    setAvailability('Mon–Fri, 08:00–17:00');
    setSkills([]);
    setError(null);
    setModalOpen(true);
  }

  function openEdit(m: Membership) {
    setEditing(m);
    setDisplayName(m.displayName);
    setEmail(m.email);
    setPhone(m.phone || '');
    setRole(m.role === 'Owner' ? 'Administrator' : m.role);
    setStatus(m.status);
    setTitle(m.title || m.role);
    setAvailability(m.availability || '');
    setSkills(m.skills || []);
    setError(null);
    setModalOpen(true);
  }

  function toggleSkill(skill: string) {
    setSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!displayName.trim()) {
      setError('Full name is required.');
      return;
    }
    if (!editing && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const isOwnerSelf = editing.role === 'Owner';
        await onUpdateProfile(
          editing.id,
          {
            displayName: displayName.trim(),
            phone: phone.trim(),
            title: title.trim(),
            availability: availability.trim(),
            skills,
            role: isOwnerSelf ? undefined : role,
            status: isOwnerSelf ? undefined : status,
          },
          isOwnerSelf
        );
      } else {
        await onInvite({
          displayName: displayName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          role,
          title: title.trim() || role,
          availability: availability.trim(),
          skills,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save team member.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">Team &amp; Technicians</h1>
          <p className="text-sm text-slate-600">
            Organization ID: <span className="font-mono text-xs">{orgId}</span> · Your role:{' '}
            <strong className="text-[#09172D]">{currentUserRole}</strong>
          </p>
        </div>
        {isAdmin && (
          <button
            onClick={openCreate}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg inline-flex items-center gap-1.5 self-start cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Team Member
          </button>
        )}
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone, skill..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
        >
          <option value="All">All Roles</option>
          <option value="Owner">Owner</option>
          {ASSIGNABLE_ROLES.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#F4F7FB] text-xs font-semibold text-slate-600 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Member &amp; Skills</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3 hidden lg:table-cell">Availability</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((m) => {
              const canEditRow =
                (isAdmin && m.role !== 'Owner') ||
                (m.role === 'Owner' && m.userId === currentUserId);
              return (
                <tr key={m.id} className="hover:bg-[#F4F7FB]/50">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#09172D]">{m.displayName}</p>
                    <p className="text-xs text-slate-500">{m.title || m.role}</p>
                    {m.skills && m.skills.length > 0 && (
                      <p className="text-[11px] text-[#087FE8] mt-0.5 max-w-[260px] truncate">
                        {m.skills.join(' · ')}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <p>{m.email}</p>
                    {m.phone && <p className="text-slate-500 mt-0.5">{m.phone}</p>}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 hidden lg:table-cell">
                    {m.availability || '—'}
                  </td>
                  <td className="px-4 py-3">
                    {isAdmin && m.role !== 'Owner' ? (
                      <select
                        value={m.role}
                        onChange={(e) =>
                          void onUpdateRole(m.id, e.target.value as Exclude<OrgRole, 'Owner'>, m.status)
                        }
                        className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                      >
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs font-semibold text-[#09172D]">{m.role}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-medium ${
                        m.status === 'Active'
                          ? 'text-emerald-700'
                          : m.status === 'Suspended'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {m.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {canEditRow && (
                      <button
                        onClick={() => openEdit(m)}
                        className="p-1.5 text-slate-500 hover:text-[#087FE8] cursor-pointer"
                        aria-label="Edit profile"
                        title="Edit profile"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                    {isAdmin && m.role !== 'Owner' && (
                      <button
                        onClick={() => setRemoveTarget(m)}
                        className="p-1.5 text-slate-400 hover:text-red-600 ml-1 cursor-pointer"
                        aria-label="Remove member"
                        title="Remove member"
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

      {/* Role Permission Reference */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-[#09172D] mb-4">Organization Role Permissions</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          {[
            { role: 'Owner', desc: 'Full organization control, settings, billing preview, member profiles/roles, and deletions.' },
            { role: 'Administrator', desc: 'Manage technicians/members (except Owner), settings, all jobs, scheduling, and deletions.' },
            { role: 'Manager', desc: 'Create, assign, schedule jobs (with audited conflict overrides), customers, leads, estimates, and invoices.' },
            { role: 'Technician', desc: 'View org calendar and only jobs assigned to them; update status, internal notes, and completion notes.' },
          ].map((item) => (
            <div key={item.role} className="bg-[#F4F7FB] rounded-lg p-4">
              <p className="font-semibold text-[#09172D]">{item.role}</p>
              <p className="text-slate-600 mt-1 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500 mt-4">
          Development note: Adding a team member creates an Invited roster profile in Firestore. No external invitation emails are dispatched during development preview.
        </p>
      </div>

      <Modal
        open={modalOpen}
        title={editing ? `Edit ${editing.displayName}` : 'Add Team Member'}
        subtitle="Skills and availability help dispatchers assign the right technician."
        maxWidth="max-w-lg"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="555-010-0100" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>

          {!editing && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email *</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" required />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Job Title</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            {editing?.role !== 'Owner' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                  <select value={role} onChange={(e) => setRole(e.target.value as Exclude<OrgRole, 'Owner'>)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value as 'Active' | 'Invited' | 'Suspended')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                    {MEMBER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Availability</label>
            <input
              value={availability}
              onChange={(e) => setAvailability(e.target.value)}
              placeholder="e.g., Mon–Fri 08:00–17:00, On-call Sat"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Skills &amp; Service Categories ({skills.length})
            </label>
            <div className="grid grid-cols-2 gap-1.5 border border-slate-200 rounded-lg p-2.5 bg-[#F4F7FB]/50">
              {SERVICE_CATEGORIES.map((cat) => (
                <label key={cat} className="flex items-center gap-2 text-xs text-[#09172D] cursor-pointer py-0.5">
                  <input
                    type="checkbox"
                    checked={skills.includes(cat)}
                    onChange={() => toggleSkill(cat)}
                    className="accent-[#087FE8]"
                  />
                  <span>{cat}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer">
              {saving ? 'Saving...' : editing ? 'Save Profile' : 'Add Member'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={`Remove ${removeTarget?.displayName || 'member'}?`}
        message="This will remove the member from your organization roster and revoke their workspace access."
        confirmLabel="Remove Member"
        destructive
        onCancel={() => setRemoveTarget(null)}
        onConfirm={async () => {
          if (!removeTarget) return;
          await onRemove(removeTarget.id);
          setRemoveTarget(null);
        }}
      />
    </div>
  );
}
