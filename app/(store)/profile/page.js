'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Info,
  Loader2,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/ui/ToastProvider';
import { Badge } from '@/components/ui/Feedback';
import { ConfirmDialog } from '@/components/ui/Modal';
import { shouldShowRoleBadge } from '@/lib/permissions';
import { getCloudinaryAvatarUrl, validateAvatarFile } from '@/lib/cloudinary';

/**
 * Returns up to two Unicode grapheme-safe initials.
 * Handles single-word names, Sinhala, Tamil, and other non-Latin scripts cleanly.
 */
function getInitials(name) {
  const cleaned = String(name || '').trim();
  if (!cleaned) return 'U';

  const firstGrapheme = (word) => {
    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
      const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      const first = seg.segment(word)[Symbol.iterator]().next();
      return first?.value?.segment || '';
    }
    return Array.from(word)[0] || '';
  };

  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return firstGrapheme(parts[0]).toLocaleUpperCase();
  }
  const a = firstGrapheme(parts[0]);
  const b = firstGrapheme(parts[parts.length - 1]);
  return `${a}${b}`.toLocaleUpperCase();
}

export default function ProfilePage() {
  const { user, loading, refresh, setUser } = useAuth();
  const toast = useToast();
  const fileInputRef = useRef(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Avatar state
  const [avatarPreview, setAvatarPreview] = useState(null); // local blob URL during upload
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [removeDialogOpen, setRemoveDialogOpen] = useState(false);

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

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0];
    // Allow choosing the exact same file again
    e.target.value = '';
    if (!file) return;

    setAvatarError('');
    const validationError = validateAvatarFile(file);
    if (validationError) {
      setAvatarError(validationError);
      toast.error('Invalid photo', validationError);
      return;
    }

    const previousAvatar = user?.AvatarUrl || null;
    const localUrl = URL.createObjectURL(file);
    setAvatarPreview(localUrl);
    setAvatarBusy(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/profile/avatar', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        // Restore previous photo on failure
        URL.revokeObjectURL(localUrl);
        setAvatarPreview(null);
        setUser((prev) => (prev ? { ...prev, AvatarUrl: previousAvatar } : prev));
        const msg = data.error || 'Failed to upload profile photo.';
        setAvatarError(msg);
        toast.error('Upload failed', msg);
        return;
      }

      setUser((prev) => (prev ? { ...prev, AvatarUrl: data.avatarUrl } : prev));
      URL.revokeObjectURL(localUrl);
      setAvatarPreview(null);
      await refresh();
      toast.success('Profile photo updated');
    } catch {
      URL.revokeObjectURL(localUrl);
      setAvatarPreview(null);
      setUser((prev) => (prev ? { ...prev, AvatarUrl: previousAvatar } : prev));
      setAvatarError('Network error while uploading photo.');
      toast.error('Network error');
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleConfirmRemoveAvatar() {
    setAvatarBusy(true);
    setAvatarError('');
    try {
      const res = await fetch('/api/profile/avatar', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        toast.error('Remove failed', data.error || 'Could not remove photo.');
        return;
      }
      setUser((prev) => (prev ? { ...prev, AvatarUrl: null } : prev));
      setRemoveDialogOpen(false);
      await refresh();
      toast.success('Profile photo removed');
    } catch {
      toast.error('Network error');
    } finally {
      setAvatarBusy(false);
    }
  }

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

  const displayedAvatarUrl =
    avatarPreview || (user.AvatarUrl ? getCloudinaryAvatarUrl(user.AvatarUrl, 192) : '');
  const hasSavedAvatar = Boolean(user.AvatarUrl);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linen pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">
            Account
          </p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-obsidian">
            Profile &amp; Security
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

          {/* Profile Photo Section */}
          <div className="mt-5 flex flex-col items-start gap-4 border-b border-linen pb-5 sm:flex-row sm:items-center">
            <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-full border-2 border-linen bg-sand">
              {displayedAvatarUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={displayedAvatarUrl}
                  alt={`${user.FullName} profile photo`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  aria-label={`${user.FullName} initials`}
                  className="flex h-full w-full items-center justify-center bg-obsidian font-serif text-2xl font-semibold tracking-wider text-bone select-none"
                >
                  {getInitials(user.FullName)}
                </div>
              )}

              {avatarBusy && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                  <Loader2 className="h-6 w-6 animate-spin text-white" />
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-2">
              <div>
                <p className="text-sm font-semibold text-obsidian">Profile Photo</p>
                <p className="text-xs text-ink-muted">
                  Optional · JPG, PNG, or WebP · Max 2 MB
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={handleAvatarChange}
                  disabled={avatarBusy}
                />
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-linen bg-bone px-3.5 py-2 text-xs font-semibold text-obsidian transition-colors hover:bg-sand disabled:opacity-50"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Change Photo
                </button>
                {hasSavedAvatar && (
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => setRemoveDialogOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>
              {avatarError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {avatarError}
                </p>
              )}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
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

      <ConfirmDialog
        open={removeDialogOpen}
        title="Remove profile photo?"
        description="Your profile photo will be deleted and your initials will be displayed instead."
        confirmLabel="Remove Photo"
        loading={avatarBusy}
        onConfirm={handleConfirmRemoveAvatar}
        onCancel={() => setRemoveDialogOpen(false)}
      />
    </div>
  );
}
