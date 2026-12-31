import React, { useState } from 'react';
import { NavLink, useNavigate, Outlet, Navigate, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { clsx } from 'clsx';
import {
  LayoutDashboard, Trophy, Users, Calendar,
  BarChart2, Settings, LogOut, Bell, Menu, X, Shield,
  Building2, User, ChevronRight, Zap, ChevronLeft,
  ExternalLink, MessageSquare, CreditCard, Tag,
} from 'lucide-react';
import { RootState, AppDispatch } from '../../store';
import { logoutThunk } from '../../store/slices/authSlice';
import { setNotifications, clearNotifications } from '../../store/slices/notificationSlice';
import { clearActiveTournament, setActiveTournament } from '../../store/slices/activeTournamentSlice';
import { clearAuction } from '../../store/slices/auctionSlice';
import { resetTournaments } from '../../store/slices/tournamentSlice';
import { Avatar } from '../ui';
import { SignOutConfirmModal } from './SignOutConfirmModal';
import { motion, AnimatePresence } from 'framer-motion';
import { PageTransition, BRAND_EASE } from '../ui/Motion';
import { toast } from 'sonner';
import { useSocket } from '../../sockets';
import { notificationApi, tournamentApi } from '../../services/api';
import { SubscriptionExpiredPage } from '../../pages/subscription/SubscriptionExpiredPage';

interface NavItem {
  label: string;
  path: string;
  icon: React.ReactNode;
  roles?: string[];
  portalTypes?: string[];
  badge?: number;
}

const buildNav = (role: string | undefined, portalType: string | undefined): NavItem[] => {
  if (role === 'super_admin') {
    return [
      { label: 'Dashboard', path: '/app/dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      { label: 'Enquiries', path: '/app/enquiries', icon: <MessageSquare className="w-4 h-4" /> },
      { label: 'Associations', path: '/app/associations', icon: <Building2 className="w-4 h-4" /> },
      { label: 'Subscriptions', path: '/app/subscriptions', icon: <CreditCard className="w-4 h-4" /> },
      { label: 'Pricing Config', path: '/app/pricing', icon: <Tag className="w-4 h-4" /> },
      { label: 'Users', path: '/app/users', icon: <User className="w-4 h-4" /> },
      { label: 'Settings', path: '/app/settings', icon: <Settings className="w-4 h-4" /> },
    ];
  }

  if (role === 'manager') {
    return [
      { label: 'Dashboard', path: '/app/dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
      { label: 'My Team', path: '/app/my-team', icon: <Shield className="w-4 h-4" /> },
      { label: 'Fixtures', path: '/app/fixtures', icon: <Calendar className="w-4 h-4" /> },
      { label: 'Stats & Awards', path: '/app/stats', icon: <BarChart2 className="w-4 h-4" /> },
      { label: 'Settings', path: '/app/settings', icon: <Settings className="w-4 h-4" /> },
    ];
  }

  if (role === 'association') {
    const items: NavItem[] = [
      { label: 'Dashboard', path: '/app/dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    ];

    const isTournament = portalType === 'tournament_only' || portalType === 'auction_tournament';
    const isAuction = portalType === 'auction_only' || portalType === 'auction_tournament';

    if (isTournament) {
      items.push({ label: 'Tournaments', path: '/app/tournaments', icon: <Trophy className="w-4 h-4" /> });
    }
    if (isAuction) {
      items.push({ label: 'Auction Portals', path: '/app/auction-portals', icon: <Zap className="w-4 h-4" /> });
    }
    items.push({ label: 'Settings', path: '/app/settings', icon: <Settings className="w-4 h-4" /> });
    return items;
  }

  return [
    { label: 'Dashboard', path: '/app/dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { label: 'Fixtures', path: '/app/fixtures', icon: <Calendar className="w-4 h-4" /> },
    { label: 'Stats & Awards', path: '/app/stats', icon: <BarChart2 className="w-4 h-4" /> },
    { label: 'Settings', path: '/app/settings', icon: <Settings className="w-4 h-4" /> },
  ];
};

const TOURNAMENT_SUB_NAV: NavItem[] = [
  { label: 'Teams', path: '/app/teams', icon: <Shield className="w-3.5 h-3.5" /> },
  { label: 'Players', path: '/app/players', icon: <Users className="w-3.5 h-3.5" /> },
  { label: 'Auctions', path: '/app/auctions', icon: <Zap className="w-3.5 h-3.5" /> },
  { label: 'Fixtures', path: '/app/fixtures', icon: <Calendar className="w-3.5 h-3.5" /> },
  { label: 'Stats & Awards', path: '/app/stats', icon: <BarChart2 className="w-3.5 h-3.5" /> },
];

export const AppLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const mainScrollRef = React.useRef<HTMLElement>(null);
  const [managerTournaments, setManagerTournaments] = useState<any[]>([]);
  const { user, accessToken, subscriptionStatus } = useSelector((s: RootState) => s.auth);
  const { unreadCount } = useSelector((s: RootState) => s.notifications);
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();

  React.useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [location.pathname]);

  const isNonAdmin = user?.role !== 'super_admin';
  const isExpired = subscriptionStatus === 'expired' && isNonAdmin;

  const portalType = typeof user?.associationId === 'object'
    ? (user?.associationId as any)?.portalType
    : undefined;

  const isAssociation = user?.role === 'association';
  const isAuctionOnly = isAssociation && portalType === 'auction_only';
  const canUseTournaments = isAssociation && (portalType === 'tournament_only' || portalType === 'auction_tournament');

  useSocket(!isExpired);

  React.useEffect(() => {
    if (!accessToken || isExpired) return;
    notificationApi.list()
      .then(r => dispatch(setNotifications(r.data.data)))
      .catch(() => {});
  }, [accessToken, isExpired, dispatch]);

  // Defensively clear any stale tournament context for auction_only accounts
  React.useEffect(() => {
    if (isAuctionOnly && activeTournament) {
      dispatch(clearActiveTournament());
    }
  }, [isAuctionOnly, activeTournament, dispatch]);

  // Auto-load & sync activeTournament for managers (supports single & multi-tournament managers)
  React.useEffect(() => {
    if (!accessToken || isExpired || user?.role !== 'manager') return;
    tournamentApi.list()
      .then((res) => {
        const list: any[] = res.data?.data || [];
        setManagerTournaments(list);
        if (list.length > 0 && (!activeTournament || !list.some((t) => t._id === activeTournament._id))) {
          const t = list[0];
          dispatch(setActiveTournament({ _id: t._id, name: t.name, slug: t.slug, status: t.status, format: t.format, logo: t.logo }));
        } else if (list.length === 0 && activeTournament) {
          dispatch(clearActiveTournament());
        }
      })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken, isExpired, user?.role]);

  if (isExpired) {
    return <SubscriptionExpiredPage />;
  }

  const navItems = buildNav(user?.role, portalType);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await dispatch(logoutThunk());
      dispatch(clearActiveTournament());
      dispatch(clearAuction());
      dispatch(clearNotifications());
      dispatch(resetTournaments());
      setShowSignOutModal(false);
      toast.success('Logged out successfully');
      navigate('/login');
    } finally {
      setSigningOut(false);
    }
  };

  const requestSignOut = () => {
    setMobileMenuOpen(false);
    setSidebarOpen(false);
    setShowSignOutModal(true);
  };

  const roleBadge: Record<string, { label: string; color: string }> = {
    super_admin: { label: 'Super Admin', color: 'text-gold-400' },
    association: { label: 'Association', color: 'text-volt-400' },
    manager: { label: 'Manager', color: 'text-ice-400' },
    player: { label: 'Player', color: 'text-field-400' },
    scorer: { label: 'Scorer', color: 'text-ember-400' },
  };

  // ==================== Association Topbar-only Layout ====================
  if (isAssociation) {
    const showTournamentBar = canUseTournaments && Boolean(activeTournament);
    const hasAuctionAccess = portalType === 'auction_tournament';
    const visibleSubNav = TOURNAMENT_SUB_NAV.filter(
      (item) => item.path !== '/app/auctions' || hasAuctionAccess
    );
    const portalBadgeLabel =
      portalType === 'auction_only'
        ? 'Auction Portal'
        : portalType === 'auction_tournament'
        ? 'Auction + Tournament'
        : portalType === 'tournament_only'
        ? 'Tournament Portal'
        : 'Association';

    return (
      <div className="min-h-screen flex flex-col bg-pitch-900">
        {/* Primary Topbar */}
        <header className="sticky top-0 z-40 bg-pitch-800/95 backdrop-blur-md border-b border-white/5 flex-shrink-0">
          <div className="max-w-7xl mx-auto px-4 md:px-6 h-16 flex items-center gap-4">
            {/* Brand */}
            <button
              onClick={() => navigate('/app/dashboard')}
              className="flex items-center gap-2.5 flex-shrink-0 group"
            >
              <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0">
                <img src="/logo.png" alt="Logo" className="w-full h-full object-contain" />
              </div>
              <div className="text-left hidden sm:block">
                <p className="font-display font-black text-white text-base leading-none tracking-tight group-hover:text-volt-400 transition-colors">
                  NOXPHERE
                </p>
                <p className="text-[9px] text-slate-500 uppercase tracking-widest mt-0.5">{portalBadgeLabel}</p>
              </div>
            </button>

            {/* Primary Nav (Desktop) */}
            <nav className="hidden md:flex items-center gap-1 ml-4">
              {navItems.map((item) => {
                const isActive =
                  location.pathname === item.path ||
                  (item.path !== '/app/dashboard' && location.pathname.startsWith(item.path));
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    className={clsx(
                      'flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition-all duration-150 whitespace-nowrap',
                      isActive
                        ? 'bg-volt-400 text-pitch-900 font-semibold'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    )}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <div className="flex-1" />

            {/* Right Controls */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => navigate('/app/notifications')}
                className="relative p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 transition-all"
                title="Notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-4 h-4 bg-ember-400 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => navigate('/app/settings')}
                className="hidden sm:flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-xl hover:bg-white/5 transition-colors"
                title="Account Settings"
              >
                <Avatar name={`${user?.firstName} ${user?.lastName}`} src={user?.avatar} size="sm" />
                <div className="text-left hidden lg:block">
                  <p className="text-xs font-semibold text-white leading-none">{user?.firstName} {user?.lastName}</p>
                  <p className="text-[10px] text-volt-400 font-medium mt-0.5">{portalBadgeLabel}</p>
                </div>
              </button>

              <button
                onClick={requestSignOut}
                className="hidden md:flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-ember-400 hover:bg-ember-400/10 transition-colors"
                title="Sign out"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden lg:inline">Sign out</span>
              </button>

              <button
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="md:hidden p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
                aria-label="Toggle navigation menu"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Contextual Secondary Sub-bar — ONLY when a tournament is active (never for auction_only) */}
          {showTournamentBar && activeTournament && (
            <div className="border-t border-white/5 bg-pitch-900/80">
              <div className="max-w-7xl mx-auto px-4 md:px-6 py-2 flex items-center gap-3 overflow-x-auto scrollbar-none">
                <div className="flex items-center gap-2 bg-volt-400/10 border border-volt-400/20 rounded-lg px-2.5 py-1 flex-shrink-0">
                  <Trophy className="w-3.5 h-3.5 text-volt-400 flex-shrink-0" />
                  <span className="text-xs font-bold text-volt-400 max-w-[160px] truncate">{activeTournament.name}</span>
                  <span className="hidden sm:inline text-[10px] text-volt-400/60 capitalize">
                    · {activeTournament.status?.replace(/_/g, ' ')}
                  </span>
                </div>

                <div className="h-4 w-px bg-white/10 flex-shrink-0" />

                <nav className="flex items-center gap-1 flex-shrink-0">
                  {visibleSubNav.map((item) => {
                    const isActive =
                      location.pathname === item.path ||
                      location.pathname.startsWith(item.path + '/');
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        className={clsx(
                          'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap',
                          isActive
                            ? 'bg-white/10 text-volt-400 font-semibold border border-volt-400/30'
                            : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
                        )}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </NavLink>
                    );
                  })}
                </nav>

                <div className="flex-1 min-w-2" />

                <div className="flex items-center gap-2 flex-shrink-0">
                  {activeTournament.slug && (
                    <button
                      onClick={() => window.open(`/t/${activeTournament.slug}`, '_blank')}
                      className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-volt-400 px-2 py-1 rounded-lg hover:bg-white/5 transition-colors whitespace-nowrap"
                      title="Open Live Match Center"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span className="hidden sm:inline">Live Center</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      dispatch(clearActiveTournament());
                      toast.success('Tournament context cleared');
                      if (['/app/teams', '/app/players', '/app/auctions', '/app/fixtures', '/app/stats'].some((p) => location.pathname === p)) {
                        navigate('/app/tournaments');
                      }
                    }}
                    className="text-[11px] text-ember-400 hover:text-ember-300 px-2 py-1 rounded-lg hover:bg-ember-400/10 transition-colors whitespace-nowrap"
                  >
                    Clear
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Mobile Menu Drawer */}
          {mobileMenuOpen && (
            <div className="md:hidden border-t border-white/5 bg-pitch-800 px-4 py-3 space-y-2">
              <div className="space-y-1">
                {navItems.map((item) => {
                  const isActive =
                    location.pathname === item.path ||
                    (item.path !== '/app/dashboard' && location.pathname.startsWith(item.path));
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      onClick={() => setMobileMenuOpen(false)}
                      className={clsx(
                        'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all',
                        isActive
                          ? 'bg-volt-400 text-pitch-900 font-semibold'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      )}
                    >
                      {item.icon}
                      {item.label}
                    </NavLink>
                  );
                })}
              </div>

              {showTournamentBar && activeTournament && (
                <div className="pt-2 border-t border-white/5 space-y-1">
                  <p className="text-[10px] font-bold text-volt-400/80 uppercase tracking-widest px-3 py-1">
                    {activeTournament.name}
                  </p>
                  {visibleSubNav.map((item) => {
                    const isActive =
                      location.pathname === item.path ||
                      location.pathname.startsWith(item.path + '/');
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        onClick={() => setMobileMenuOpen(false)}
                        className={clsx(
                          'flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-all',
                          isActive
                            ? 'bg-white/10 text-volt-400'
                            : 'text-slate-400 hover:text-white hover:bg-white/5'
                        )}
                      >
                        {item.icon}
                        {item.label}
                      </NavLink>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 border-t border-white/5">
                <button
                  onClick={requestSignOut}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-ember-400 hover:bg-ember-400/10 transition-all"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>
            </div>
          )}
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto p-4 md:p-6">
          <Outlet />
        </main>

        <SignOutConfirmModal
          isOpen={showSignOutModal}
          onClose={() => setShowSignOutModal(false)}
          onConfirm={handleLogout}
          isLoading={signingOut}
        />
      </div>
    );
  }

  const SidebarContent = ({ forMobile = false }: { forMobile?: boolean }) => (
    <div className="flex flex-col h-full">
      <div className={clsx('border-b border-white/5 flex items-center', collapsed && !forMobile ? 'px-3 py-4 justify-center' : 'px-5 py-5 justify-between')}>
        {(!collapsed || forMobile) && (
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 select-none pointer-events-none">
              <img src="/logo.png" alt="Logo" className="w-full h-full object-contain" />
            </div>
            <div>
              <p className="font-display font-black text-white text-lg leading-none tracking-tight">NOXPHERE</p>
              <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-1">Management System</p>
            </div>
          </div>
        )}
        {collapsed && !forMobile && (
          <div className="w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0">
            <img src="/logo.png" alt="Logo" className="w-full h-full object-contain" />
          </div>
        )}
        {!forMobile && (
          <button
            onClick={() => setCollapsed(c => !c)}
            className="text-slate-500 hover:text-white transition-colors p-1 rounded-lg hover:bg-white/5 flex-shrink-0"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
        {forMobile && (
          <button onClick={() => setSidebarOpen(false)} className="text-slate-500 hover:text-white transition-colors p-1">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {user?.role !== 'manager' && activeTournament && (!collapsed || forMobile) && (
        <div className="mx-3 mt-3 bg-volt-400/10 border border-volt-400/20 rounded-xl px-3 py-2.5">
          <p className="text-[10px] text-volt-400/70 uppercase tracking-widest font-bold mb-0.5">Active Tournament</p>
          <p className="text-sm font-bold text-volt-400 truncate">{activeTournament.name}</p>
          <div className="flex items-center gap-2 mt-1.5">
            <span className="text-[10px] text-slate-500 capitalize">{activeTournament.status?.replace(/_/g, ' ')}</span>
              <button
                onClick={() => { dispatch(clearActiveTournament()); toast.success('Tournament context cleared'); }}
                className="text-[10px] text-ember-400 hover:underline ml-auto"
              >
                Clear
              </button>
          </div>
        </div>
      )}

      {activeTournament && collapsed && !forMobile && (
        <div className="mx-2 mt-3 w-9 h-9 rounded-xl bg-volt-400/20 border border-volt-400/30 flex items-center justify-center" title={activeTournament.name}>
          <Trophy className="w-4 h-4 text-volt-400" />
        </div>
      )}

      <nav className={clsx('flex-1 py-4 space-y-0.5 overflow-y-auto scrollbar-none', collapsed && !forMobile ? 'px-2' : 'px-3')}>
        {(!collapsed || forMobile) && <p className="section-title px-3 mb-3">Navigation</p>}
        {navItems.map((item) => {
          const isCustomActive = 
            location.pathname === item.path || 
            (item.path === '/app/my-team' && location.pathname.startsWith('/app/teams/'));

          return (
            <NavLink
              key={item.path}
              to={item.path}
              onClick={() => setSidebarOpen(false)}
              className={clsx(
                'flex items-center rounded-xl text-sm font-medium transition-all duration-150 group',
                collapsed && !forMobile ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5',
                isCustomActive
                  ? 'bg-volt-400 text-pitch-900'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              )}
              title={collapsed && !forMobile ? item.label : undefined}
            >
              <span className={clsx('flex items-center', collapsed && !forMobile ? '' : 'gap-3')}>
                {item.icon}
                {(!collapsed || forMobile) && item.label}
              </span>
              {item.badge && (!collapsed || forMobile) && (
                <span className="text-xs bg-ember-400 text-white rounded-full px-1.5 py-0.5 min-w-[20px] text-center">
                  {item.badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className={clsx('py-4 border-t border-white/5', collapsed && !forMobile ? 'px-2' : 'px-3')}>
        {collapsed && !forMobile ? (
          <>
            <div className="flex justify-center py-2 cursor-pointer" onClick={() => navigate('/app/settings')} title={`${user?.firstName} ${user?.lastName}`}>
              <Avatar name={`${user?.firstName} ${user?.lastName}`} src={user?.avatar} size="sm" />
            </div>
            <button
              onClick={requestSignOut}
              className="w-full flex items-center justify-center px-2 py-2.5 rounded-xl text-slate-500 hover:text-ember-400 hover:bg-ember-400/5 transition-all mt-1"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </>
        ) : (
          <>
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
              onClick={requestSignOut}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-slate-500 hover:text-ember-400 hover:bg-ember-400/5 transition-all mt-1"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-pitch-900 overflow-hidden">
      <aside className={clsx(
        'hidden lg:flex flex-col bg-pitch-800 border-r border-white/5 flex-shrink-0 transition-all duration-200',
        collapsed ? 'w-[60px]' : 'w-60'
      )}>
        <SidebarContent />
      </aside>

      <AnimatePresence>
        {sidebarOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setSidebarOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.26, ease: BRAND_EASE }}
              className="relative w-72 max-w-[85vw] bg-pitch-800 border-r border-white/5 z-10"
            >
              <SidebarContent forMobile />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="bg-pitch-800 border-b border-white/5 px-4 md:px-6 py-3 flex items-center gap-4 flex-shrink-0">
          <button
            onClick={() => setSidebarOpen(true)}
            className="lg:hidden text-slate-400 hover:text-white transition-colors p-1"
          >
            <Menu className="w-5 h-5" />
          </button>

          {user?.role === 'manager' && managerTournaments.length > 1 ? (
            <div className="flex items-center gap-2 bg-volt-400/10 border border-volt-400/20 rounded-xl px-2.5 py-1">
              <Trophy className="w-3.5 h-3.5 text-volt-400 flex-shrink-0" />
              <select
                value={activeTournament?._id || managerTournaments[0]?._id || ''}
                onChange={(e) => {
                  const picked = managerTournaments.find((t) => t._id === e.target.value);
                  if (picked) {
                    dispatch(setActiveTournament({
                      _id: picked._id,
                      name: picked.name,
                      slug: picked.slug,
                      status: picked.status,
                      format: picked.format,
                      logo: picked.logo,
                    }));
                    toast.success(`Switched to ${picked.name}`);
                  }
                }}
                className="bg-transparent text-sm font-bold text-volt-400 focus:outline-none max-w-[200px] truncate cursor-pointer"
                aria-label="Switch tournament"
              >
                {managerTournaments.map((t) => (
                  <option key={t._id} value={t._id} className="bg-pitch-800 text-white">
                    {t.name}
                  </option>
                ))}
              </select>
              {activeTournament?.slug && (
                <button
                  onClick={() => window.open(`/t/${activeTournament.slug}`, '_blank')}
                  className="text-slate-500 hover:text-volt-400 transition-colors"
                  title="Open Live Match Center"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : activeTournament && (
            <div className="hidden md:flex items-center gap-2 bg-volt-400/10 border border-volt-400/20 rounded-xl px-3 py-1.5">
              <Trophy className="w-3.5 h-3.5 text-volt-400 flex-shrink-0" />
              <span className="text-sm font-bold text-volt-400 max-w-[200px] truncate">{activeTournament.name}</span>
              <button
                onClick={() => window.open(`/t/${activeTournament.slug}`, '_blank')}
                className="text-slate-500 hover:text-volt-400 transition-colors"
                title="Open Live Match Center"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex-1" />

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

          <div className="flex items-center gap-2 cursor-pointer" onClick={() => navigate('/app/settings')}>
            <Avatar name={`${user?.firstName} ${user?.lastName}`} src={user?.avatar} size="sm" />
          </div>
        </header>

        <main ref={mainScrollRef} className="flex-1 overflow-y-auto p-4 md:p-6 scrollbar-none">
          <PageTransition routeKey={location.pathname}>
            <Outlet />
          </PageTransition>
        </main>
      </div>

      <SignOutConfirmModal
        isOpen={showSignOutModal}
        onClose={() => setShowSignOutModal(false)}
        onConfirm={handleLogout}
        isLoading={signingOut}
      />
    </div>
  );
};