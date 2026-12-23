'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Ban, Loader2 } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { Badge } from '@/components/ui/Feedback';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { formatDate } from '@/lib/format';

export default function UsersPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState(null);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    roleId: '',
    password: '',
    isActive: true,
  });

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = roleFilter ? `?role=${encodeURIComponent(roleFilter)}` : '';
      const res = await fetch(`/api/users${qs}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Admin access required.');
      setUsers(data.users || []);
      setRoles(data.roles || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [roleFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  function openCreate() {
    setEditing(null);
    setForm({
      fullName: '',
      email: '',
      phone: '',
      roleId: roles.find((r) => r.RoleName === 'Cashier')?.RoleID?.toString() || '',
      password: '',
      isActive: true,
    });
    setModalOpen(true);
  }

  function openEdit(u) {
    setEditing(u);
    setForm({
      fullName: u.FullName || '',
      email: u.Email || '',
      phone: u.Phone || '',
      roleId: String(u.RoleID),
      password: '',
      isActive: Boolean(u.IsActive),
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing ? `/api/users/${editing.UserID}` : '/api/users';
      const body = editing
        ? {
            fullName: form.fullName,
            phone: form.phone,
            roleId: Number(form.roleId),
            isActive: form.isActive,
            newPassword: form.password || undefined,
          }
        : {
            fullName: form.fullName,
            email: form.email,
            phone: form.phone,
            roleId: Number(form.roleId),
            password: form.password,
            mustChangePassword: true,
          };

      const res = await fetch(url, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Save failed', data.error);
        return;
      }
      toast.success(editing ? 'User updated' : 'User created');
      setModalOpen(false);
      loadUsers();
    } catch {
      toast.error('Network error');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeactivate() {
    if (!deactivateTarget) return;
    const res = await fetch(`/api/users/${deactivateTarget.UserID}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) toast.error('Failed', data.error);
    else {
      toast.success('User deactivated');
      loadUsers();
    }
    setDeactivateTarget(null);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-obsidian">
            Users & Roles
          </h1>
          <p className="text-xs text-ink-muted">
            Admin-only staff accounts, role assignments, and account status controls.
          </p>
        </div>
        {!error && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-obsidian px-4 py-2 text-xs font-semibold text-bone"
          >
            <Plus className="h-4 w-4" />
            Add Staff / User
          </button>
        )}
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {['', ...roles.map((r) => r.RoleName)].map((rName) => (
              <button
                key={rName || 'all'}
                type="button"
                onClick={() => setRoleFilter(rName)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  roleFilter === rName
                    ? 'border-obsidian bg-obsidian text-bone'
                    : 'border-linen bg-white text-obsidian'
                }`}
              >
                {rName || 'All Roles'}
              </button>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-linen bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-sand/60 uppercase tracking-wider text-ink-muted">
                  <tr>
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-linen/70">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-ink-muted">
                        Loading users…
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.UserID} className="hover:bg-bone/50">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-obsidian">{u.FullName}</p>
                          <p className="text-[11px] text-ink-muted">{u.Email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={u.RoleName === 'Admin' ? 'accent' : 'neutral'}>
                            {u.RoleName}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{u.Phone || '—'}</td>
                        <td className="px-4 py-3 text-ink-muted">{formatDate(u.CreatedAt)}</td>
                        <td className="px-4 py-3">
                          <Badge tone={u.IsActive ? 'success' : 'danger'}>
                            {u.IsActive ? 'Active' : 'Inactive'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(u)}
                              className="rounded-md p-1.5 hover:bg-sand"
                              aria-label="Edit user"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {u.IsActive && u.UserID !== currentUser?.UserID && (
                              <button
                                type="button"
                                onClick={() => setDeactivateTarget(u)}
                                className="rounded-md p-1.5 text-red-700 hover:bg-red-50"
                                aria-label="Deactivate user"
                              >
                                <Ban className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit User: ${editing.Email}` : 'Create Staff / User Account'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-obsidian">Full Name *</label>
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
            />
          </div>
          {!editing && (
            <div>
              <label className="block text-xs font-semibold text-obsidian">Email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              />
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-obsidian">Phone</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-obsidian">Role *</label>
              <select
                required
                value={form.roleId}
                onChange={(e) => setForm({ ...form, roleId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
              >
                {roles.map((r) => (
                  <option key={r.RoleID} value={r.RoleID}>
                    {r.RoleName}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-obsidian">
              {editing ? 'Reset Password (optional)' : 'Temporary Password *'}
            </label>
            <input
              type="password"
              required={!editing}
              minLength={6}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder={editing ? 'Leave blank to keep current password' : 'Min 6 characters'}
              className="mt-1 w-full rounded-lg border border-linen bg-white px-3 py-2 text-sm"
            />
          </div>
          {editing && (
            <label className="inline-flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              />
              Account is active
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-linen bg-white px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-5 py-2 text-xs font-semibold text-bone disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save User
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title={`Deactivate ${deactivateTarget?.FullName}?`}
        description="They will be immediately blocked from signing in and accessing API routes, while preserving order history."
        confirmLabel="Deactivate"
        onConfirm={confirmDeactivate}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
}
