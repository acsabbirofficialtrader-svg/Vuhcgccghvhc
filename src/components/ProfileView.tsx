import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  KeyRound,
  LogOut,
  Menu,
  Shield,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { apiFetch, formatUserTimestamp, uploadFile } from '../lib/api';
import { getHonorificOptionLabels } from '../lib/honorific';
import type { HonorificStyle, PublicUser, SessionItem, UserGender, UserSettings } from '../types';

interface ProfileViewProps {
  user: PublicUser;
  settings: UserSettings;
  onUserUpdated: (user: PublicUser) => void;
  onUpdateSettings: (next: UserSettings) => Promise<void>;
  onLogout: () => Promise<void>;
  onAccountDeleted: () => void;
  onOpenMobileSidebar: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  settings,
  onUserUpdated,
  onUpdateSettings,
  onLogout,
  onAccountDeleted,
  onOpenMobileSidebar,
}) => {
  const isBn = settings.general.language !== 'en';
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [userGender, setUserGender] = useState<UserGender>(settings.general.userGender || 'auto');
  const [honorificStyle, setHonorificStyle] = useState<HonorificStyle>(
    settings.general.honorificStyle || 'friendly'
  );
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');

  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteErr, setDeleteErr] = useState('');

  const loadSessions = () => {
    apiFetch<{ sessions: SessionItem[] }>('/api/sessions')
      .then((res) => setSessions(res.sessions))
      .catch(() => {});
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const handleAvatarUpload = async (file?: File) => {
    if (!file) return;
    setProfileErr('');
    try {
      const uploaded = await uploadFile(file, 'image');
      setAvatarUrl(uploaded.url);
      const res = await apiFetch<{ user: PublicUser }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ avatarUrl: uploaded.url }),
      });
      onUserUpdated(res.user);
      setProfileMsg('Profile picture updated');
      setTimeout(() => setProfileMsg(''), 2000);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Unable to upload avatar.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErr('');
    setProfileMsg('');
    try {
      const res = await apiFetch<{ user: PublicUser }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name, email, avatarUrl }),
      });
      onUserUpdated(res.user);
      if (
        userGender !== (settings.general.userGender || 'auto') ||
        honorificStyle !== (settings.general.honorificStyle || 'friendly')
      ) {
        await onUpdateSettings({
          ...settings,
          general: {
            ...settings.general,
            userGender,
            honorificStyle,
          },
        });
      }
      setProfileMsg(isBn ? 'প্রোফাইল সেভ হয়েছে' : 'Profile saved');
      setTimeout(() => setProfileMsg(''), 2000);
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Failed to update profile.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr('');
    setPwMsg('');
    try {
      await apiFetch('/api/profile/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newPassword,
          revokeOtherSessions: revokeOthers,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg('Password updated successfully');
      loadSessions();
      setTimeout(() => setPwMsg(''), 2500);
    } catch (err) {
      setPwErr(err instanceof Error ? err.message : 'Unable to change password.');
    }
  };

  const handleRevokeSession = async (id: string) => {
    const res = await apiFetch<{ revokedCurrent: boolean }>(`/api/sessions/${id}`, {
      method: 'DELETE',
    });
    if (res.revokedCurrent) {
      await onLogout();
    } else {
      setSessions((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteErr('');
    try {
      await apiFetch('/api/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePassword }),
      });
      onAccountDeleted();
    } catch (err) {
      setDeleteErr(err instanceof Error ? err.message : 'Unable to delete account.');
    }
  };

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-white text-[#0D0D0D] dark:bg-[#212121] dark:text-[#ECECEC]">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-black/8 px-3 sm:px-4 dark:border-white/8">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            className="flex h-11 w-11 items-center justify-center rounded-2xl bg-black/[0.04] hover:bg-black/8 active:scale-95 md:hidden dark:bg-white/[0.06] dark:hover:bg-white/12"
            aria-label="Open menu"
          >
            <Menu className="h-5.5 w-5.5 icon-bold" />
          </button>
          <UserIcon className="h-5.5 w-5.5 text-[#10A37F] icon-bold" />
          <h1 className="font-display text-base font-bold">
            {isBn ? 'প্রোফাইল ও অ্যাকাউন্ট' : 'Profile & Account'}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => void onLogout()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-black/12 px-3 py-1.5 text-xs font-medium hover:bg-black/4 dark:border-white/15 dark:hover:bg-white/6"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>{isBn ? 'লগআউট' : 'Sign out'}</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {/* Profile Card */}
          <section className="rounded-2xl border border-black/10 bg-[#F9F9F9] p-5 dark:border-white/10 dark:bg-[#171717]">
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <div className="relative">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="h-20 w-20 rounded-full object-cover border border-black/10 dark:border-white/15"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#0D0D0D] text-2xl font-semibold text-white dark:bg-[#ECECEC] dark:text-[#0D0D0D]">
                    {user.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <label className="absolute -bottom-1 -right-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/15 bg-white shadow-sm hover:bg-neutral-50 dark:border-white/15 dark:bg-[#2A2A2A]">
                  <Camera className="h-4 w-4" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
                  />
                </label>
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold">{user.name}</h2>
                <p className="text-xs text-neutral-500">{user.email}</p>
                <p className="mt-1 text-[11px] text-neutral-400">
                  {isBn ? 'সদস্য হয়েছেন' : 'Member since'} {formatUserTimestamp(user.createdAt, settings)} ·{' '}
                  {isBn ? 'নিবন্ধিত অ্যাকাউন্ট' : 'Registered Account'}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">
                  {isBn ? 'প্রদর্শন নাম' : 'Display Name'}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-black/12 bg-white px-3 py-2 text-sm outline-none focus:border-[#10A37F] dark:border-white/15 dark:bg-[#242424]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">
                  {isBn ? 'ইমেইল ঠিকানা' : 'Email Address'}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-black/12 bg-white px-3 py-2 text-sm outline-none focus:border-[#10A37F] dark:border-white/15 dark:bg-[#242424]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">
                  {isBn ? 'পরিচয় (ছেলে / মেয়ে)' : 'Gender'}
                </label>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-black/12 bg-white p-1 text-xs font-medium dark:border-white/15 dark:bg-[#242424]">
                  {(
                    [
                      { id: 'male', label: isBn ? 'ছেলে' : 'Male' },
                      { id: 'female', label: isBn ? 'মেয়ে' : 'Female' },
                      { id: 'auto', label: isBn ? 'স্বয়ংক্রিয়' : 'Auto' },
                    ] as const
                  ).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setUserGender(g.id)}
                      className={`rounded-lg py-1.5 transition ${
                        userGender === g.id
                          ? 'bg-[#10A37F] font-semibold text-white'
                          : 'text-neutral-600 hover:bg-black/5 dark:text-neutral-300 dark:hover:bg-white/8'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">
                  {isBn ? 'সম্মানসূচক ডাক (সম্বোধন)' : 'Address Title'}
                </label>
                {(() => {
                  const labels = getHonorificOptionLabels(userGender, isBn);
                  return (
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-black/12 bg-white p-1 text-xs font-medium dark:border-white/15 dark:bg-[#242424]">
                      <button
                        type="button"
                        onClick={() => setHonorificStyle('friendly')}
                        className={`rounded-lg px-2 py-1.5 transition ${
                          honorificStyle === 'friendly'
                            ? 'bg-[#10A37F] font-semibold text-white'
                            : 'text-neutral-600 hover:bg-black/5 dark:text-neutral-300 dark:hover:bg-white/8'
                        }`}
                      >
                        {labels.friendlyLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => setHonorificStyle('formal')}
                        className={`rounded-lg px-2 py-1.5 transition ${
                          honorificStyle === 'formal'
                            ? 'bg-[#10A37F] font-semibold text-white'
                            : 'text-neutral-600 hover:bg-black/5 dark:text-neutral-300 dark:hover:bg-white/8'
                        }`}
                      >
                        {labels.formalLabel}
                      </button>
                    </div>
                  );
                })()}
              </div>

              <div className="flex items-center gap-3 sm:col-span-2">
                <button
                  type="submit"
                  className="rounded-xl bg-[#0D0D0D] px-4 py-2 text-xs font-semibold text-white dark:bg-[#ECECEC] dark:text-[#0D0D0D]"
                >
                  {isBn ? 'প্রোফাইল সেভ করুন' : 'Save Profile'}
                </button>
                {profileMsg && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#10A37F]">
                    <Check className="h-3.5 w-3.5" /> {profileMsg}
                  </span>
                )}
                {profileErr && <span className="text-xs text-red-600">{profileErr}</span>}
              </div>
            </form>
          </section>

          {/* Change Password */}
          <section className="rounded-2xl border border-black/10 bg-[#F9F9F9] p-5 dark:border-white/10 dark:bg-[#171717]">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <KeyRound className="h-4 w-4 text-[#10A37F]" />
              <span>{isBn ? 'পাসওয়ার্ড পরিবর্তন করুন' : 'Change Password'}</span>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-3">
              {!user.isGuest && (
                <div>
                  <label className="mb-1 block text-xs font-medium">
                    {isBn ? 'বর্তমান পাসওয়ার্ড' : 'Current Password'}
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full rounded-xl border border-black/12 bg-white px-3 py-2 text-sm outline-none dark:border-white/15 dark:bg-[#242424]"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium">
                  {isBn ? 'নতুন পাসওয়ার্ড' : 'New Password'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={isBn ? 'কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড' : 'Minimum 6 characters'}
                  className="w-full rounded-xl border border-black/12 bg-white px-3 py-2 text-sm outline-none dark:border-white/15 dark:bg-[#242424]"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                <input
                  type="checkbox"
                  checked={revokeOthers}
                  onChange={(e) => setRevokeOthers(e.target.checked)}
                />
                <span>
                  {isBn
                    ? 'পাসওয়ার্ড বদলানোর পর অন্য সেশনগুলো লগআউট করুন'
                    : 'Sign out other active sessions after password change'}
                </span>
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  className="rounded-xl bg-[#0D0D0D] px-4 py-2 text-xs font-semibold text-white dark:bg-[#ECECEC] dark:text-[#0D0D0D]"
                >
                  {isBn ? 'পাসওয়ার্ড আপডেট করুন' : 'Update Password'}
                </button>
                {pwMsg && <span className="text-xs text-[#10A37F]">{pwMsg}</span>}
                {pwErr && <span className="text-xs text-red-600">{pwErr}</span>}
              </div>
            </form>
          </section>

          {/* Active Sessions */}
          <section className="rounded-2xl border border-black/10 bg-[#F9F9F9] p-5 dark:border-white/10 dark:bg-[#171717]">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <Shield className="h-4 w-4 text-[#10A37F]" />
              <span>
                {isBn ? `সক্রিয় সেশন (${sessions.length})` : `Active Sessions (${sessions.length})`}
              </span>
            </div>
            <div className="space-y-2">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl border border-black/8 bg-white px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-[#242424]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      {s.userAgent.slice(0, 65)} {s.isCurrent ? (isBn ? '· বর্তমান সেশন' : '· Current Session') : ''}
                    </div>
                    <div className="text-[11px] text-neutral-400 tabular-nums">
                      IP: {s.ipAddress} · {isBn ? 'শেষ সক্রিয়' : 'Last active'}{' '}
                      {formatUserTimestamp(s.lastActiveAt, settings)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevokeSession(s.id)}
                    className="ml-3 shrink-0 rounded-lg border border-red-500/30 px-2.5 py-1 text-red-600 hover:bg-red-500/10 dark:text-red-400"
                  >
                    {s.isCurrent ? (isBn ? 'লগআউট' : 'Sign out') : isBn ? 'বাতিল' : 'Revoke'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Delete Account */}
          <section className="rounded-2xl border border-red-500/25 bg-red-500/5 p-5">
            <h3 className="text-sm font-semibold text-red-600 dark:text-red-400">
              {isBn ? 'অ্যাকাউন্ট ডিলিট জোন' : 'Danger Zone'}
            </h3>
            <p className="mt-1 text-xs text-neutral-500">
              {isBn
                ? 'অ্যাকাউন্ট ডিলিট করলে আপনার সব কথোপকথন, সেটিংস ও স্টুডিও ফাইল স্থায়ীভাবে মুছে যাবে।'
                : 'Deleting your account permanently removes all conversations, settings, and studio files.'}
            </p>
            <form onSubmit={handleDeleteAccount} className="mt-3 flex flex-wrap items-center gap-2">
              {!user.isGuest && (
                <input
                  type="password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder={isBn ? 'নিশ্চিত করতে পাসওয়ার্ড লিখুন' : 'Enter password to confirm'}
                  className="rounded-xl border border-black/12 bg-white px-3 py-1.5 text-xs outline-none dark:border-white/15 dark:bg-[#242424]"
                />
              )}
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500"
              >
                <Trash2 className="h-3.5 w-3.5" /> {isBn ? 'অ্যাকাউন্ট মুছুন' : 'Delete Account'}
              </button>
              {deleteErr && <span className="text-xs text-red-600">{deleteErr}</span>}
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};
