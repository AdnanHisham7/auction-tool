import React, { useEffect, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { Camera, Bell, Lock, User, Building2, Check, Zap, Trophy, Shield } from 'lucide-react';
import { FootballIcon } from '../../components/match/MatchEventIcon';
import { RootState, AppDispatch } from '../../store';
import { fetchMeThunk } from '../../store/slices/authSlice';
import { markAllRead, markRead, setNotifications } from '../../store/slices/notificationSlice';
import { api, notificationApi } from '../../services/api';
import { Button, Input, Card, Avatar, Tabs, Badge, Spinner } from '../../components/ui';
import { toast } from 'sonner';
import { clsx } from 'clsx';
import { format, formatDistanceToNow } from 'date-fns';

// ======================== Settings Page ========================
export const SettingsPage: React.FC = () => {
  const { user } = useSelector((s: RootState) => s.auth);
  const dispatch = useDispatch<AppDispatch>();
  const [activeTab, setActiveTab] = useState('profile');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const [profile, setProfile] = useState({
    firstName: user?.firstName || '',
    lastName: user?.lastName || '',
    phone: user?.phone || '',
  });

  useEffect(() => {
    if (user) {
      setProfile({
        firstName: user.firstName || '',
        lastName: user.lastName || '',
        phone: user.phone || '',
      });
    }
  }, [user]);

  const [passwords, setPasswords] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      const { authApi } = await import('../../services/api');
      await authApi.updateMe(profile);
      await dispatch(fetchMeThunk());
      toast.success('Profile updated!');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (passwords.newPassword !== passwords.confirmPassword) {
      toast.error("Passwords don't match");
      return;
    }
    if (passwords.newPassword.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    setSavingPassword(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword: passwords.currentPassword,
        newPassword: passwords.newPassword,
      });
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
      toast.success('Password changed!');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to change password');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const form = new FormData();
      form.append('file', file);
      await api.post('/auth/avatar', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      await dispatch(fetchMeThunk());
      toast.success('Avatar updated!');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to upload avatar.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const tabs = [
    { id: 'profile', label: 'Profile', icon: <User className="w-4 h-4" /> },
    { id: 'security', label: 'Security', icon: <Lock className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-6 animate-fade-in max-w-2xl">
      <div>
        <p className="section-title mb-1">Account</p>
        <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">Settings</h1>
      </div>

      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      {activeTab === 'profile' && (
        <div className="space-y-4">
          {/* Avatar */}
          <Card className="p-6">
            <h3 className="font-bold text-white mb-4">Profile Photo</h3>
            <div className="flex items-center gap-5">
              <div className="relative">
                <Avatar name={`${user?.firstName} ${user?.lastName}`} src={user?.avatar} size="xl" />
                {uploadingAvatar && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-full">
                    <Spinner size="sm" />
                  </div>
                )}
              </div>
              <div>
                <p className="font-semibold text-white">{user?.firstName} {user?.lastName}</p>
                <p className="text-sm text-slate-500 mb-3">{user?.email}</p>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
                <Button variant="secondary" size="sm" icon={<Camera className="w-4 h-4" />} onClick={() => fileRef.current?.click()}>
                  Change Photo
                </Button>
              </div>
            </div>
          </Card>

          {/* Profile info */}
          <Card className="p-6">
            <h3 className="font-bold text-white mb-4">Personal Information</h3>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="First Name"
                  value={profile.firstName}
                  onChange={(e) => setProfile(p => ({ ...p, firstName: e.target.value }))}
                />
                <Input
                  label="Last Name"
                  value={profile.lastName}
                  onChange={(e) => setProfile(p => ({ ...p, lastName: e.target.value }))}
                />
              </div>
              <Input
                label="Email"
                type="email"
                value={user?.email}
                disabled
                hint="Email cannot be changed"
              />
              <Input
                label="Phone"
                type="tel"
                value={profile.phone}
                onChange={(e) => setProfile(p => ({ ...p, phone: e.target.value }))}
                placeholder="+91 9876543210"
              />
              <div className="flex items-center justify-between pt-2">
                <div>
                  <p className="text-sm text-slate-400">Email Verification</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    {user?.isEmailVerified
                      ? <><Check className="w-4 h-4 text-field-400" /><span className="text-xs text-field-400">Verified</span></>
                      : <><span className="text-xs text-ember-400">Not verified</span></>
                    }
                  </div>
                </div>
                <Button isLoading={savingProfile} onClick={handleSaveProfile}>Save Changes</Button>
              </div>
            </div>
          </Card>

          {/* Role & Account info */}
          <Card className="p-6">
            <h3 className="font-bold text-white mb-4">Account Details</h3>
            <div className="space-y-3">
              {[
                ['Role', user?.role?.replace('_', ' ')?.toUpperCase()],
                ['Account ID', user?._id],
                ['Member Since', user?.createdAt ? format(new Date(user.createdAt), 'MMMM d, yyyy') : '-'],
                ['Last Login', user?.lastLogin ? formatDistanceToNow(new Date(user.lastLogin), { addSuffix: true }) : 'First login'],
              ].map(([k, v]) => (
                <div key={k as string} className="flex items-center justify-between py-2 border-b border-white/5 last:border-0">
                  <span className="text-xs text-slate-500">{k}</span>
                  <span className="text-sm font-semibold text-white font-mono">{v}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'security' && (
        <Card className="p-6">
          <h3 className="font-bold text-white mb-4">Change Password</h3>
          <div className="space-y-4 max-w-sm">
            <Input
              label="Current Password"
              type="password"
              value={passwords.currentPassword}
              onChange={(e) => setPasswords(p => ({ ...p, currentPassword: e.target.value }))}
              placeholder="Enter current password"
            />
            <Input
              label="New Password"
              type="password"
              value={passwords.newPassword}
              onChange={(e) => setPasswords(p => ({ ...p, newPassword: e.target.value }))}
              placeholder="Min 8 characters"
              hint="Must include uppercase, lowercase and number"
            />
            <Input
              label="Confirm New Password"
              type="password"
              value={passwords.confirmPassword}
              onChange={(e) => setPasswords(p => ({ ...p, confirmPassword: e.target.value }))}
              placeholder="Repeat new password"
            />
            <Button
              isLoading={savingPassword}
              onClick={handleChangePassword}
              disabled={!passwords.currentPassword || !passwords.newPassword || !passwords.confirmPassword}
              icon={<Lock className="w-4 h-4" />}
            >
              Change Password
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
};

// ======================== Notifications Page ========================
export const NotificationsPage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const { notifications, unreadCount } = useSelector((s: RootState) => s.notifications);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    notificationApi.list()
      .then(r => {
        dispatch(setNotifications(r.data.data));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [dispatch]);

  const handleMarkRead = async (id: string) => {
    dispatch(markRead(id));
    try { await notificationApi.markRead(id); } catch {}
  };

  const handleMarkAllRead = async () => {
    dispatch(markAllRead());
    try { await notificationApi.markAllRead(); } catch {}
  };

  const notifIcon: Record<string, React.ReactNode> = {
    auction: <Zap className="w-5 h-5 text-volt-400" />,
    match: <FootballIcon className="w-5 h-5 text-field-400" />,
    tournament: <Trophy className="w-5 h-5 text-gold-400" />,
    team: <Shield className="w-5 h-5 text-ice-400" />,
    player: <User className="w-5 h-5 text-slate-300" />,
    system: <Bell className="w-5 h-5 text-slate-300" />,
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-2xl">
      <div className="flex items-start justify-between">
        <div>
          <p className="section-title mb-1">Inbox</p>
          <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">Notifications</h1>
          {unreadCount > 0 && <p className="text-sm text-slate-500 mt-0.5">{unreadCount} unread</p>}
        </div>
        {unreadCount > 0 && (
          <Button variant="secondary" size="sm" icon={<Check className="w-4 h-4" />} onClick={handleMarkAllRead}>Mark all read</Button>
        )}
      </div>

      {loading ? (
        <div className="space-y-2"><div className="animate-pulse space-y-2">{Array.from({length: 5}).map((_, i) => <div key={i} className="h-16 bg-pitch-700 rounded-xl" />)}</div></div>
      ) : notifications.length === 0 ? (
        <Card className="p-8 text-center">
          <Bell className="w-12 h-12 text-slate-700 mx-auto mb-3" />
          <p className="font-bold text-slate-400">No notifications</p>
          <p className="text-sm text-slate-600 mt-1">You're all caught up!</p>
        </Card>
      ) : (
        <div className="space-y-1.5">
          {notifications.map(n => (
            <div
              key={n._id}
              onClick={() => !n.isRead && handleMarkRead(n._id)}
              className={clsx(
                'flex items-start gap-4 p-4 rounded-xl border transition-all cursor-pointer',
                n.isRead ? 'bg-pitch-800/40 border-white/5' : 'bg-pitch-700 border-white/10 hover:border-white/20'
              )}
            >
              <div className={clsx('w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0', n.isRead ? 'bg-pitch-700' : 'bg-volt-400/10')}>
                {notifIcon[n.type] || <Bell className="w-5 h-5 text-slate-400" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className={clsx('text-sm font-semibold', n.isRead ? 'text-slate-400' : 'text-white')}>{n.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">{n.message}</p>
                <p className="text-[10px] text-slate-600 mt-1">{formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}</p>
              </div>
              {!n.isRead && <div className="w-2 h-2 rounded-full bg-volt-400 flex-shrink-0 mt-1.5" />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
