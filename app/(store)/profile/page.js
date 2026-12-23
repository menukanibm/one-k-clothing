'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Info, Loader2, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { Badge } from '@/components/ui/Feedback';
import { shouldShowRoleBadge } from '@/lib/permissions';

export default function ProfilePage() {
  const { user, loading, refresh } = useAuth();
  const toast = useToast();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.FullName || '');
      setPhone(user.Phone || '');
    }
  }, [user]);

  async function handleSaveProfile(e) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: fullName.trim(), phone: phone.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Update failed', data.error);
        return;
      }
      await refresh();
      toast.success('Profile updated');
    } catch {
      toast.error('Network error');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('Password too short', 'New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Mismatch', 'New passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Password change failed', data.error);
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await refresh();
      toast.success('Password updated successfully');
    } catch {
      toast.error('Network error');
    } finally {
      setSavingPassword(false);
    }
  }

  if (loading || !user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-sm text-ink-muted">
        Loading profile…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linen pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
            Account
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-obsidian">
            Profile & Security
          </h1>
        </div>
        {shouldShowRoleBadge(user.RoleName) && (
          <Badge tone="accent">{user.RoleName}</Badge>
        )}
      </div>

      {user.MustChangePassword && (
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <p className="font-semibold">Action Required: Change your default password</p>
            <p className="mt-0.5 text-xs">
              For security, please set a strong personal password (8+ characters) before managing store operations.
            </p>
          </div>
        </div>
      )}

      <div className="mt-6 space-y-6">
        <form
          onSubmit={handleSaveProfile}
          className="rounded-xl border border-linen bg-white p-5 sm:p-6"
        >
          <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-obsidian">
            <User className="h-4 w-4 text-accent" />
            Personal Information
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-obsidian">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-obsidian">Phone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="077 123 4567"
                className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
              />
            </div>
          </div>
          <div className="mt-4">
            <label className="block text-xs font-semibold text-obsidian">Email</label>
            <input
              type="email"
              disabled
              value={user.Email}
              className="mt-1.5 w-full rounded-lg border border-linen bg-sand/70 px-3.5 py-2.5 text-sm text-ink-muted"
            />
          </div>
          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-5 py-2.5 text-xs font-semibold text-bone hover:bg-charcoal disabled:opacity-50"
            >
              {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Changes
            </button>
          </div>
        </form>

        {user.AuthProvider === 'google' ? (
          <div className="rounded-xl border border-linen bg-white p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-obsidian">
              <ShieldCheck className="h-4 w-4 text-accent" />
              Google Sign-In Security
            </h2>
            <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50/70 p-3.5 text-xs text-sky-950 leading-relaxed">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
              <p>
                You sign in with <strong>Google</strong>, so password login is disabled for this account and there is no ONE-K password to change. Manage your password and two-step verification directly inside your Google account settings.
              </p>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleChangePassword}
            className="rounded-xl border border-linen bg-white p-5 sm:p-6"
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-obsidian">
              <ShieldCheck className="h-4 w-4 text-accent" />
              Change Password
            </h2>
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-obsidian">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-obsidian">New Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 8 characters"
                    className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-obsidian">Confirm New Password</label>
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-linen bg-bone px-3.5 py-2.5 text-sm focus:border-obsidian focus:outline-none"
                  />
                </div>
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="submit"
                disabled={savingPassword}
                className="inline-flex items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
              >
                {savingPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Update Password
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
