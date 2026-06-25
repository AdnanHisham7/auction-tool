import React, { useState } from 'react';
import { NavLink, useNavigate, Outlet } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { clsx } from 'clsx';
import {
  LayoutDashboard, Trophy, Users, ShoppingBag, Calendar,
  BarChart2, Settings, LogOut, Bell, Menu, X, Shield,
  Building2, User, ChevronRight, Zap,
} from 'lucide-react';
import { RootState, AppDispatch } from '../../store';
import { logoutThunk } from '../../store/slices/authSlice';
import { setNotifications } from '../../store/slices/notificationSlice';
import { Avatar } from '../ui';
import { toast } from 'sonner';
import { useSocket } from '../../sockets';
import { notificationApi } from '../../services/api';

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
  roles?: string[];
  badge?: number;
}

const ALL_NAV: NavItem[] = [
  { label: 'Dashboard', path: '/app/dashboard', icon: <LayoutDashboard className="w-4 h-4" />, },
  { label: 'Tournaments', path: '/app/tournaments', icon: <Trophy className="w-4 h-4" />, roles: ['super_admin', 'association', 'manager', 'player'] },
  { label: 'Players', path: '/app/players', icon: <Users className="w-4 h-4" />, roles: ['super_admin', 'association'] },
  { label: 'Teams', path: '/app/teams', icon: <Shield className="w-4 h-4" />, roles: ['super_admin', 'association', 'manager'] },
  { label: 'Auctions', path: '/app/auctions', icon: <Zap className="w-4 h-4" />, roles: ['super_admin', 'association', 'manager'] },
  { label: 'Fixtures', path: '/app/fixtures', icon: <Calendar className="w-4 h-4" />, roles: ['super_admin', 'association', 'manager', 'player'] },
  { label: 'Stats & Awards', path: '/app/stats', icon: <BarChart2 className="w-4 h-4" /> },
  { label: 'Associations', path: '/app/associations', icon: <Building2 className="w-4 h-4" />, roles: ['super_admin'] },
  { label: 'Users', path: '/app/users', icon: <User className="w-4 h-4" />, roles: ['super_admin'] },
  { label: 'Settings', path: '/app/settings', icon: <Settings className="w-4 h-4" /> },
];

export const AppLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, accessToken } = useSelector((s: RootState) => s.auth);
  const { unreadCount } = useSelector((s: RootState) => s.notifications);
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();

  // Initialize global socket for real-time notifications
  useSocket();

  // Load notifications once the access token is confirmed in the store.
  // Gating on accessToken (not just user) prevents firing before the
  // token is written, which caused the 401 storm on first load.
  React.useEffect(() => {
    if (!accessToken) return;
    notificationApi.list()
      .then(r => dispatch(setNotifications(r.data.data)))
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  const navItems = ALL_NAV.filter(
    (item) => !item.roles || (user?.role && item.roles.includes(user.role))
  );

  const handleLogout = async () => {
    await dispatch(logoutThunk());
    toast.success('Logged out successfully');
    navigate('/login');
  };

  const roleBadge: Record<string, { label: string; color: string }> = {
    super_admin: { label: 'Super Admin', color: 'text-gold-400' },
    association: { label: 'Association', color: 'text-volt-400' },
    manager: { label: 'Manager', color: 'text-ice-400' },
    player: { label: 'Player', color: 'text-field-400' },
    scorer: { label: 'Scorer', color: 'text-ember-400' },
  };

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-white/5">
        <div className="flex items-center gap-3">
          {/* Compact Brand Logo Container */}
          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 select-none pointer-events-none">
            <img 
              src="/logo.png" 
              alt="Noxphere Logo" 
              className="w-full h-full object-contain filter drop-shadow-[0_2px_8px_rgba(255,255,255,0.05)]"
            />
          </div>
          
          {/* Brand Text Elements */}
          <div>
            <p className="font-display font-black text-white text-lg leading-none tracking-tight">
              NOXPHERE
            </p>
            <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-1">
              Management System
            </p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto scrollbar-none">
        <p className="section-title px-3 mb-3">Navigation</p>
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) => clsx(
              'flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 group',
              isActive
                ? 'bg-volt-400 text-pitch-900'
                : 'text-slate-400 hover:text-white hover:bg-white/5'
            )}
          >
            <span className="flex items-center gap-3">
              {item.icon}
              {item.label}
            </span>
            {item.badge && (
              <span className="text-xs bg-ember-400 text-white rounded-full px-1.5 py-0.5 min-w-[20px] text-center">
                {item.badge}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* User Profile */}
      <div className="px-3 py-4 border-t border-white/5">
        <div className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-white/5 transition-colors cursor-pointer" onClick={() => navigate('/app/settings')}>
          <Avatar name={`${user?.firstName} ${user?.lastName}`} src={user?.avatar} size="sm" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-white truncate">{user?.firstName} {user?.lastName}</p>
            <p className={clsx('text-xs font-medium', roleBadge[user?.role || 'player']?.color)}>
              {roleBadge[user?.role || 'player']?.label}
            </p>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-600" />
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-slate-500 hover:text-ember-400 hover:bg-ember-400/5 transition-all mt-1"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-pitch-900 overflow-hidden">
      {/* Sidebar - Desktop */}
      <aside className="hidden lg:flex flex-col w-60 bg-pitch-800 border-r border-white/5 flex-shrink-0">
        <SidebarContent />
      </aside>

      {/* Sidebar - Mobile overlay */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-72 bg-pitch-800 border-r border-white/5 z-10">
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top bar */}
        <header className="bg-pitch-800 border-b border-white/5 px-4 md:px-6 py-3 flex items-center gap-4 flex-shrink-0">
          <button
            onClick={() => setSidebarOpen(true)}
            className="lg:hidden text-slate-400 hover:text-white transition-colors p-1"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex-1" />

          {/* Notifications */}
          <button
            onClick={() => navigate('/app/notifications')}
            className="relative p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 transition-all"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 bg-ember-400 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {/* Avatar */}
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => navigate('/app/settings')}>
            <Avatar name={`${user?.firstName} ${user?.lastName}`} src={user?.avatar} size="sm" />
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6 scrollbar-none">
          <Outlet />
        </main>
      </div>
    </div>
  );
};