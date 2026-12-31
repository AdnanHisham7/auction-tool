import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Provider, useSelector, useDispatch } from 'react-redux';
import { MotionConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import { store, RootState, AppDispatch } from './store';
import { fetchMeThunk, logout } from './store/slices/authSlice';
import { setActiveTournament } from './store/slices/activeTournamentSlice';
import { tournamentApi } from './services/api';
import { AppLayout } from './components/layout/AppLayout';
import { LoginPage, RegisterPage } from './pages/auth/AuthPages';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { TournamentsPage, TournamentDetailPage, TournamentEditPage } from './pages/tournaments/TournamentsPage';
import { LandingPage } from './pages/landing/LandingPage';
import { ContactPricingPage } from './pages/landing/ContactPricingPage';
import { PublicTournamentDetailPage } from './pages/landing/TournamentDetailPage';
import { PlayersPage, PlayerDetailPage } from './pages/players/PlayersPage';
import { AuctionRoomPage, AuctionsPage } from './pages/auctions/AuctionPage';
import { AuctionPortalsPage, AuctionPortalDetailPage } from './pages/auctions/AuctionPortalsPage';
import { AuctionQRRegisterPage } from './pages/auctions/AuctionQRRegisterPage';
import { FixturesPage, PublicRegistrationPage } from './pages/fixtures/FixturesPage';
import { PublicTournamentPage } from './pages/public/PublicTournamentPage';
import { PublicMatchDetailPage } from './pages/public/PublicMatchDetailPage';
import { BroadcastScreenPage } from './pages/public/BroadcastScreenPage';
import { StatsPage } from './pages/stats/StatsPage';
import { SettingsPage, NotificationsPage } from './pages/settings/SettingsPage';
import { TeamsPage, TeamDetailPage } from './pages/teams/TeamsPage';
import { Spinner, Modal, Button } from './components/ui';
import { Search, ArrowUp, ArrowDown, ArrowUpDown, CheckCircle2, XCircle, Mail, Building2, Plus } from 'lucide-react';
import { auctionApi, auctionPortalApi, associationApi, teamApi, userApi } from './services/api';
import { EnquiriesPage } from './pages/admin/EnquiriesPage';
import { SubscriptionManagementPage } from './pages/admin/SubscriptionManagementPage';
import { PricingConfigPage } from './pages/admin/PricingConfigPage';
import { SubscriptionExpiredPage } from './pages/subscription/SubscriptionExpiredPage';

// ======================== Manager My Team Redirect ========================
// Redirects manager directly to /app/teams/:teamId using their activeTournament
const ManagerMyTeamRedirect: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useSelector((s: RootState) => s.auth);
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    // 2. Remove the require line entirely
    if (!activeTournament?._id) { 
      navigate('/app/dashboard'); 
      return; 
    }

    teamApi.listByTournament(activeTournament._id)
      .then((res: any) => {
        const teams: any[] = res.data?.data || [];
        const myTeam = teams.find((t: any) => {
          const mid = typeof t.managerId === 'object' ? t.managerId?._id : t.managerId;
          return mid === user?._id;
        });
        
        if (myTeam) {
          navigate(`/app/teams/${myTeam._id}`, { replace: true });
        } else {
          navigate('/app/dashboard');
        }
      })
      .catch(() => navigate('/app/dashboard'))
      .finally(() => setLoading(false));
  }, [activeTournament, user, navigate]);

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <Spinner size="lg" />
    </div>
  );
  
  return null;
};

// ======================== Portal Guards ========================
// Blocks `auction_only` association accounts from tournament-scoped pages
const TournamentPortalGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useSelector((s: RootState) => s.auth);
  if (user?.role === 'association') {
    const portalType = typeof user.associationId === 'object'
      ? (user.associationId as any)?.portalType
      : undefined;
    if (portalType === 'auction_only') {
      return <Navigate to="/app/dashboard" replace />;
    }
  }
  return <>{children}</>;
};

// Blocks `tournament_only` association accounts from auction pages
const AuctionPortalGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useSelector((s: RootState) => s.auth);
  if (user?.role === 'association') {
    const portalType = typeof user.associationId === 'object'
      ? (user.associationId as any)?.portalType
      : undefined;
    if (portalType === 'tournament_only') {
      return <Navigate to="/app/dashboard" replace />;
    }
  }
  return <>{children}</>;
};

// ======================== Protected Route ========================
const ProtectedRoute: React.FC<{ children: React.ReactNode; roles?: string[] }> = ({ children, roles }) => {
  const { isAuthenticated, user } = useSelector((s: RootState) => s.auth);
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (roles && user && !roles.includes(user.role)) {
    return <Navigate to="/app/dashboard" replace />;
  }

  return <>{children}</>;
};

// ======================== Auth Guard ========================
const AuthGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useSelector((s: RootState) => s.auth);
  if (isAuthenticated) return <Navigate to="/app/dashboard" replace />;
  return <>{children}</>;
};

// ======================== App Initializer ========================
const AppInitializer: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const dispatch = useDispatch<AppDispatch>();
  const { isAuthenticated, accessToken } = useSelector((s: RootState) => s.auth);
  const [initializing, setInitializing] = React.useState(true);
  const hasInitialized = React.useRef(false);

  useEffect(() => {
    if (hasInitialized.current) return;
    hasInitialized.current = true;

    if (isAuthenticated && accessToken) {
      dispatch(fetchMeThunk())
        .unwrap()
        .then(async (user: any) => {
          // Auto-set activeTournament for managers (managers are tied to a single tournament)
          if (user?.role === 'manager') {
            try {
              const res = await tournamentApi.list();
              const tournaments = res.data?.data || [];
              if (tournaments.length > 0) {
                const t = tournaments[0];
                dispatch(setActiveTournament({ _id: t._id, name: t.name, slug: t.slug, status: t.status, format: t.format, logo: t.logo }));
              }
            } catch { /* non-critical */ }
          }
        })
        .catch(() => { dispatch(logout()); })
        .finally(() => setInitializing(false));
    } else {
      setInitializing(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (initializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-pitch-900">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 bg-volt-400 rounded-2xl flex items-center justify-center mx-auto">
            <span className="font-display font-black text-pitch-900 text-xl">FP</span>
          </div>
          <Spinner size="md" />
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

// ======================== Scroll To Top on Route Change ========================
const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [pathname]);
  return null;
};

// ======================== Router ========================
const AppRouter: React.FC = () => {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <AppInitializer>
        <Routes>
          {/* ─── Landing page (public, no auth) ─── */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/get-started" element={<ContactPricingPage />} />
          <Route path="/contact-pricing" element={<Navigate to="/get-started" replace />} />
          <Route path="/tournaments" element={<PublicTournamentsListPage />} />
          <Route path="/tournaments/:slug" element={<PublicTournamentDetailPage />} />

          {/* ─── Fully public routes (no auth required) ─── */}
          <Route path="/login" element={<AuthGuard><LoginPage /></AuthGuard>} />
          <Route path="/register" element={<AuthGuard><RegisterPage /></AuthGuard>} />
          <Route path="/register/:slug" element={<PublicRegistrationPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/*
           * PUBLIC TOURNAMENT PAGE
           * Accessible at: /t/:slug
           * No authentication required — anyone with the link can view this.
           * Shows: tournament info, all fixtures (by stage), group standings,
           *        knockout bracket (with TBD slots), top scorers & assists,
           *        full match events timeline.
           */}
          <Route path="/t/:slug" element={<PublicTournamentPage />} />
          <Route path="/t/:slug/match/:matchId" element={<PublicMatchDetailPage />} />
          <Route path="/broadcast/:matchId" element={<BroadcastScreenPage />} />
          <Route path="/auction-register/:roomCode" element={<AuctionQRRegisterPage />} />

          {/* ─── Protected app routes ─── */}
          <Route path="/app" element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
            <Route index element={<Navigate to="/app/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />

            <Route path="tournaments" element={<ProtectedRoute roles={['association', 'super_admin', 'manager']}><TournamentPortalGuard><TournamentsPage /></TournamentPortalGuard></ProtectedRoute>} />
            <Route path="tournaments/:id" element={<ProtectedRoute roles={['association', 'super_admin', 'manager']}><TournamentPortalGuard><TournamentDetailPage /></TournamentPortalGuard></ProtectedRoute>} />
            <Route path="tournaments/:id/edit" element={<ProtectedRoute roles={['association', 'super_admin']}><TournamentPortalGuard><TournamentEditPage /></TournamentPortalGuard></ProtectedRoute>} />

            <Route path="players" element={<ProtectedRoute roles={['association', 'super_admin', 'manager']}><TournamentPortalGuard><PlayersPage /></TournamentPortalGuard></ProtectedRoute>} />
            <Route path="players/:id" element={<ProtectedRoute roles={['association', 'super_admin', 'manager', 'player']}><TournamentPortalGuard><PlayerDetailPage /></TournamentPortalGuard></ProtectedRoute>} />

            <Route path="teams" element={<ProtectedRoute roles={['association', 'super_admin', 'manager']}><TournamentPortalGuard><TeamsPage /></TournamentPortalGuard></ProtectedRoute>} />
            <Route path="teams/:id" element={<ProtectedRoute roles={['association', 'super_admin', 'manager']}><TournamentPortalGuard><TeamDetailPage /></TournamentPortalGuard></ProtectedRoute>} />

            <Route path="auctions" element={<ProtectedRoute roles={['association', 'super_admin', 'manager']}><TournamentPortalGuard><AuctionPortalGuard><AuctionsPage /></AuctionPortalGuard></TournamentPortalGuard></ProtectedRoute>} />
            <Route path="auctions/:id" element={<ProtectedRoute roles={['association', 'super_admin', 'manager']}><AuctionPortalGuard><AuctionRoomPage /></AuctionPortalGuard></ProtectedRoute>} />
            <Route path="auctions/:id/results" element={<ProtectedRoute roles={['association', 'super_admin', 'manager']}><TournamentPortalGuard><AuctionPortalGuard><AuctionResultsPage /></AuctionPortalGuard></TournamentPortalGuard></ProtectedRoute>} />

            {/* Standalone Auction Portals (no tournament required) */}
            <Route path="auction-portals" element={<ProtectedRoute roles={['association', 'super_admin']}><AuctionPortalGuard><AuctionPortalsPage /></AuctionPortalGuard></ProtectedRoute>} />
            <Route path="auction-portals/:id" element={<ProtectedRoute roles={['association', 'super_admin']}><AuctionPortalGuard><AuctionPortalDetailPage /></AuctionPortalGuard></ProtectedRoute>} />
            <Route path="auction-portals/:id/results" element={<ProtectedRoute roles={['association', 'super_admin', 'manager']}><AuctionPortalGuard><AuctionPortalResultsPage /></AuctionPortalGuard></ProtectedRoute>} />

            {/* Manager: redirect legacy /my-players to unified My Team / Squad Details page */}
            <Route path="my-players" element={<Navigate to="/app/my-team" replace />} />
            {/* Manager: My Team redirects to their team detail page */}
            <Route path="my-team" element={<ProtectedRoute roles={['manager']}><ManagerMyTeamRedirect /></ProtectedRoute>} />

            <Route path="fixtures" element={<TournamentPortalGuard><FixturesPage /></TournamentPortalGuard>} />

            <Route path="stats" element={<TournamentPortalGuard><StatsPage /></TournamentPortalGuard>} />

            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="settings" element={<SettingsPage />} />

            <Route path="associations" element={<ProtectedRoute roles={['super_admin']}><AssociationsPage /></ProtectedRoute>} />
            <Route path="users" element={<ProtectedRoute roles={['super_admin']}><UsersPage /></ProtectedRoute>} />
            <Route path="enquiries" element={<ProtectedRoute roles={['super_admin']}><EnquiriesPage /></ProtectedRoute>} />
            <Route path="subscriptions" element={<ProtectedRoute roles={['super_admin']}><SubscriptionManagementPage /></ProtectedRoute>} />
            <Route path="pricing" element={<ProtectedRoute roles={['super_admin']}><PricingConfigPage /></ProtectedRoute>} />
            <Route path="subscription-expired" element={<SubscriptionExpiredPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AppInitializer>
    </BrowserRouter>
  );
};

// ======================== Stub pages ========================

const VerifyEmailPage: React.FC = () => {
  const [status, setStatus] = React.useState<'loading' | 'success' | 'error'>('loading');
  const location = useLocation();

  useEffect(() => {
    const token = new URLSearchParams(location.search).get('token');
    if (!token) { setStatus('error'); return; }
    import('./services/api').then(({ authApi }) => {
      authApi.verifyEmail(token).then(() => setStatus('success')).catch(() => setStatus('error'));
    });
  }, [location.search]);

  return (
    <div className="min-h-screen bg-pitch-900 flex items-center justify-center p-4">
      <div className="text-center max-w-sm">
        {status === 'loading' && <Spinner size="lg" className="mx-auto" />}
        {status === 'success' && (
          <>
            <div className="w-16 h-16 rounded-2xl bg-field-400/10 border border-field-400/20 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-8 h-8 text-field-400" />
            </div>
            <h1 className="font-display font-black text-white text-2xl uppercase mb-2">Email Verified!</h1>
            <p className="text-slate-400 mb-6">Your account is now active.</p>
            <Link to="/login" className="btn-primary px-6 py-3 rounded-xl text-sm font-bold inline-block">Sign In</Link>
          </>
        )}
        {status === 'error' && (
          <>
            <div className="w-16 h-16 rounded-2xl bg-ember-400/10 border border-ember-400/20 flex items-center justify-center mx-auto mb-4">
              <XCircle className="w-8 h-8 text-ember-400" />
            </div>
            <h1 className="font-display font-black text-white text-2xl uppercase mb-2">Invalid Link</h1>
            <p className="text-slate-400 mb-6">The verification link is invalid or expired.</p>
            <Link to="/login" className="btn-primary px-6 py-3 rounded-xl text-sm font-bold inline-block">Back to Login</Link>
          </>
        )}
      </div>
    </div>
  );
};

const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = React.useState('');
  const [sent, setSent] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { authApi } = await import('./services/api');
      await authApi.forgotPassword(email);
      setSent(true);
    } catch {
      setSent(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-pitch-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-volt-400 rounded-2xl mb-4">
            <span className="font-display font-black text-pitch-900 text-xl">FP</span>
          </div>
          <h1 className="font-display font-black text-white text-2xl uppercase">Reset Password</h1>
        </div>
        <div className="bg-pitch-800 border border-white/5 rounded-2xl p-8">
          {sent ? (
            <div className="text-center">
              <div className="w-14 h-14 rounded-2xl bg-volt-400/10 border border-volt-400/20 flex items-center justify-center mx-auto mb-4">
                <Mail className="w-7 h-7 text-volt-400" />
              </div>
              <p className="text-white font-bold mb-2">Check your email</p>
              <p className="text-slate-400 text-sm">If that email exists, we've sent reset instructions.</p>
              <Link to="/login" className="text-volt-400 text-sm hover:underline mt-4 block">Back to login</Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-slate-400 text-sm mb-4">Enter your email address and we'll send you a link to reset your password.</p>
              <input type="email" className="input w-full" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
              <button type="submit" className="btn-primary w-full py-3 rounded-xl text-sm" disabled={loading}>
                {loading ? 'Sending...' : 'Send Reset Link'}
              </button>
              <Link to="/login" className="text-slate-500 text-sm hover:text-white text-center block transition-colors">← Back to login</Link>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

const ResetPasswordPage: React.FC = () => {
  const location = useLocation();
  const [password, setPassword] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const token = new URLSearchParams(location.search).get('token') || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirm) { toast.error("Passwords don't match"); return; }
    if (password.length < 8) { toast.error("Min 8 characters"); return; }
    setLoading(true);
    try {
      const { authApi } = await import('./services/api');
      await authApi.resetPassword(token, password);
      setDone(true);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-pitch-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-volt-400 rounded-2xl mb-4">
            <span className="font-display font-black text-pitch-900 text-xl">FP</span>
          </div>
          <h1 className="font-display font-black text-white text-2xl uppercase">New Password</h1>
        </div>
        <div className="bg-pitch-800 border border-white/5 rounded-2xl p-8">
          {done ? (
            <div className="text-center">
              <div className="w-14 h-14 rounded-2xl bg-field-400/10 border border-field-400/20 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-7 h-7 text-field-400" />
              </div>
              <p className="text-white font-bold mb-2">Password Reset!</p>
              <Link to="/login" className="btn-primary px-6 py-3 rounded-xl text-sm font-bold inline-block mt-4">Sign In</Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <input type="password" className="input w-full" placeholder="New password (min 8 chars)" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <input type="password" className="input w-full" placeholder="Confirm new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
              <button type="submit" className="btn-primary w-full py-3 rounded-xl text-sm" disabled={loading}>
                {loading ? 'Resetting...' : 'Reset Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

type SortKey = 'player' | 'position' | 'category' | 'basePrice' | 'soldPrice' | 'manager';
type SortDirection = 'asc' | 'desc' | null;

export const AuctionResultsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [results, setResults] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!id) return;
    auctionApi.getResults(id)
      .then((r: any) => setResults(r.data.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="flex items-center justify-center h-64"><Spinner /></div>;
  if (!results) return <div className="text-slate-400">Results not found</div>;

  const filteredSoldPlayers = results.soldPlayers?.filter((slot: any) => {
    const query = searchQuery.toLowerCase().trim();
    if (!query) return true;
    const firstName = slot.playerId?.firstName?.toLowerCase() || '';
    const lastName = slot.playerId?.lastName?.toLowerCase() || '';
    const position = slot.playerId?.position?.toLowerCase() || '';
    const managerFirst = slot.soldToManagerId?.firstName?.toLowerCase() || '';
    const managerLast = slot.soldToManagerId?.lastName?.toLowerCase() || '';
    return firstName.includes(query) || lastName.includes(query) ||
      `${firstName} ${lastName}`.includes(query) || position.includes(query) ||
      managerFirst.includes(query) || managerLast.includes(query) ||
      `${managerFirst} ${managerLast}`.includes(query);
  }) || [];

  const sortedAndFilteredPlayers = [...filteredSoldPlayers].sort((a: any, b: any) => {
    if (!sortKey || !sortDirection) return 0;
    let valueA: any = '', valueB: any = '';
    switch (sortKey) {
      case 'player': valueA = `${a.playerId?.firstName || ''} ${a.playerId?.lastName || ''}`.toLowerCase(); valueB = `${b.playerId?.firstName || ''} ${b.playerId?.lastName || ''}`.toLowerCase(); break;
      case 'position': valueA = (a.playerId?.position || '').toLowerCase(); valueB = (b.playerId?.position || '').toLowerCase(); break;
      case 'category': valueA = (a.playerId?.category || '').toLowerCase(); valueB = (b.playerId?.category || '').toLowerCase(); break;
      case 'basePrice': valueA = a.playerId?.basePrice || 0; valueB = b.playerId?.basePrice || 0; break;
      case 'soldPrice': valueA = a.soldPrice || 0; valueB = b.soldPrice || 0; break;
      case 'manager': valueA = `${a.soldToManagerId?.firstName || ''} ${a.soldToManagerId?.lastName || ''}`.toLowerCase(); valueB = `${b.soldToManagerId?.firstName || ''} ${b.soldToManagerId?.lastName || ''}`.toLowerCase(); break;
      default: return 0;
    }
    if (valueA < valueB) return sortDirection === 'asc' ? -1 : 1;
    if (valueA > valueB) return sortDirection === 'asc' ? 1 : -1;
    return 0;
  });

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      if (sortDirection === 'asc') setSortDirection('desc');
      else { setSortKey(null); setSortDirection(null); }
    } else { setSortKey(key); setSortDirection('asc'); }
  };

  const headers: { label: string; key: SortKey }[] = [
    { label: 'Player', key: 'player' }, { label: 'Position', key: 'position' },
    { label: 'Category', key: 'category' }, { label: 'Base Price', key: 'basePrice' },
    { label: 'Sold Price', key: 'soldPrice' }, { label: 'Manager', key: 'manager' },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="text-slate-500 hover:text-white text-sm transition-colors">← Back</button>
        <h1 className="font-display font-black text-white text-2xl uppercase">Auction Results</h1>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          ['Total Players', results.summary?.totalPlayers, 'text-ice-400'],
          ['Players Sold', results.summary?.soldPlayers, 'text-field-400'],
          ['Unsold', results.summary?.unsoldPlayers, 'text-ember-400'],
          ['Total Revenue', `₹${(results.summary?.totalRevenue / 1000)?.toFixed(0)}K`, 'text-volt-400'],
        ].map(([label, value, color]) => (
          <div key={label as string} className="bg-pitch-800 border border-white/5 rounded-2xl p-4 text-center">
            <p className={`font-display font-black text-3xl leading-none ${color}`}>{value}</p>
            <p className="text-xs text-slate-500 uppercase mt-1">{label}</p>
          </div>
        ))}
      </div>
      <div>
        <h3 className="font-bold text-white mb-3">Manager Budgets</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {results.auction?.managerWallets?.map((w: any, i: number) => (
            <div key={i} className="bg-pitch-800 border border-white/5 rounded-xl p-4">
              <p className="font-bold text-white">{w.teamId?.name}</p>
              <p className="text-xs text-slate-500 mb-3">{w.managerId?.firstName} {w.managerId?.lastName}</p>
              <div className="space-y-1.5">
                {[['Budget', w.initialBudget, 'text-white'], ['Spent', w.amountSpent, 'text-ember-400'], ['Remaining', w.remainingBudget, 'text-field-400'], ['Players', w.playersAcquired, 'text-volt-400']].map(([l, v, c]) => (
                  <div key={l as string} className="flex justify-between text-xs">
                    <span className="text-slate-500">{l}</span>
                    <span className={`font-mono font-bold ${c}`}>{typeof v === 'number' && (l as string) !== 'Players' ? `₹${(v as number).toLocaleString()}` : v}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <h3 className="font-bold text-white">
            Sold Players ({filteredSoldPlayers.length !== results.soldPlayers?.length
              ? `${filteredSoldPlayers.length} of ${results.soldPlayers?.length}`
              : results.summary?.soldPlayers})
          </h3>
          <div className="relative w-full sm:w-64">
            <span className="absolute inset-y-0 left-3 flex items-center pointer-events-none text-slate-500"><Search className="w-4 h-4" /></span>
            <input type="text" placeholder="Search players or managers..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 text-xs bg-pitch-800 text-white placeholder-slate-500 border border-white/5 focus:border-volt-400/40 rounded-xl transition-all outline-none" />
          </div>
        </div>
        <div className="bg-pitch-800 border border-white/5 rounded-2xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {headers.map(h => (
                  <th key={h.key} onClick={() => handleSort(h.key)}
                    className="table-head text-left px-4 py-3 text-xs font-bold text-slate-400 uppercase tracking-wider cursor-pointer select-none hover:bg-white/[0.02] hover:text-white transition-colors group">
                    <div className="flex items-center gap-1.5">
                      {h.label}
                      <span className="text-slate-500 group-hover:text-slate-300 transition-colors">
                        {sortKey === h.key
                          ? sortDirection === 'asc' ? <ArrowUp className="w-3.5 h-3.5 text-volt-400" /> : <ArrowDown className="w-3.5 h-3.5 text-volt-400" />
                          : <ArrowUpDown className="w-3 h-3 opacity-0 group-hover:opacity-60 ml-0.5" />}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedAndFilteredPlayers.length === 0 ? (
                <tr><td colSpan={6} className="text-center py-8 text-xs text-slate-500">No matching players found.</td></tr>
              ) : sortedAndFilteredPlayers.map((slot: any, i: number) => (
                <tr key={i} className="table-row border-b border-white/[0.02] last:border-0 hover:bg-white/[0.01] transition-colors">
                  <td className="table-cell px-4 py-3">
                    <div className="flex items-center gap-2">
                      {slot.playerId?.photo
                        ? <img src={slot.playerId.photo} className="w-8 h-8 rounded-lg object-cover" />
                        : <div className="w-8 h-8 rounded-lg bg-pitch-600 flex items-center justify-center text-xs text-slate-400">{slot.playerId?.jerseyNumber || '?'}</div>}
                      <span className="font-semibold text-white text-sm">{slot.playerId?.firstName} {slot.playerId?.lastName}</span>
                    </div>
                  </td>
                  <td className="table-cell px-4 py-3"><span className="badge badge-gray text-xs">{slot.playerId?.position}</span></td>
                  <td className="table-cell px-4 py-3"><span className="badge badge-blue text-xs">{slot.playerId?.category?.toUpperCase()}</span></td>
                  <td className="table-cell px-4 py-3 font-mono text-slate-400 text-sm">₹{slot.playerId?.basePrice?.toLocaleString()}</td>
                  <td className="table-cell px-4 py-3 font-mono font-bold text-volt-400">₹{slot.soldPrice?.toLocaleString()}</td>
                  <td className="table-cell px-4 py-3 text-slate-300 text-sm">{slot.soldToManagerId?.firstName} {slot.soldToManagerId?.lastName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const AssociationsPage: React.FC = () => {
  const [associations, setAssociations] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState('');
  const [total, setTotal] = React.useState(0);
  const [showAdd, setShowAdd] = React.useState(false);
  const [creating, setCreating] = React.useState(false);
  const [form, setForm] = React.useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    associationName: '',
    country: 'India',
    city: '',
    contactPhone: '',
    portalType: 'tournament_only' as 'tournament_only' | 'auction_only' | 'auction_tournament',
    subscriptionCycle: 'monthly' as 'monthly' | 'yearly',
    subscriptionStartDate: new Date().toISOString().split('T')[0],
    subscriptionAmount: '',
    registrationFee: '',
    registrationPaymentRef: '',
    markFirstPeriodPaid: true,
  });

  const load = React.useCallback(() => {
    setLoading(true);
    associationApi.list({ search, limit: 50 })
      .then((r: any) => {
        setAssociations(r.data.data || []);
        setTotal(r.data.meta?.total || 0);
      })
      .finally(() => setLoading(false));
  }, [search]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.firstName.trim() || !form.email.trim() || !form.password || !form.associationName.trim() || !form.country.trim()) {
      toast.error('Please fill in all required fields');
      return;
    }
    if (form.password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    setCreating(true);
    try {
      await associationApi.onboard({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim() || undefined,
        email: form.email.trim(),
        password: form.password,
        associationName: form.associationName.trim(),
        country: form.country.trim(),
        city: form.city.trim() || undefined,
        contactPhone: form.contactPhone.trim() || undefined,
        portalType: form.portalType,
        subscriptionCycle: form.subscriptionCycle,
        subscriptionStartDate: form.subscriptionStartDate,
        subscriptionAmount: form.subscriptionAmount ? Number(form.subscriptionAmount) : undefined,
        registrationFee: form.registrationFee ? Number(form.registrationFee) : undefined,
        registrationPaymentRef: form.registrationPaymentRef.trim() || undefined,
        markFirstPeriodPaid: form.markFirstPeriodPaid,
      });
      toast.success('Association added and onboarded!');
      setShowAdd(false);
      setForm({
        firstName: '', lastName: '', email: '', password: '',
        associationName: '', country: 'India', city: '', contactPhone: '',
        portalType: 'tournament_only', subscriptionCycle: 'monthly',
        subscriptionStartDate: new Date().toISOString().split('T')[0],
        subscriptionAmount: '', registrationFee: '', registrationPaymentRef: '',
        markFirstPeriodPaid: true,
      });
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to add association');
    } finally {
      setCreating(false);
    }
  };

  const portalLabel: Record<string, string> = {
    tournament_only: 'Tournament',
    auction_only: 'Auction',
    auction_tournament: 'Auction + Tournament',
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="section-title mb-1">Platform</p>
          <h1 className="font-display font-black text-white text-3xl uppercase">Associations</h1>
          <p className="text-sm text-slate-500 mt-0.5">{total} total</p>
        </div>
        <Button icon={<Plus className="w-4 h-4" />} onClick={() => setShowAdd(true)}>
          Add Association
        </Button>
      </div>
      <div className="flex gap-3">
        <input className="input flex-1" placeholder="Search associations..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {loading
        ? <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"><div className="skeleton-shimmer h-32 rounded-2xl" /><div className="skeleton-shimmer h-32 rounded-2xl" /><div className="skeleton-shimmer h-32 rounded-2xl" /></div>
        : associations.length === 0
          ? <div className="text-center py-12 text-slate-500">No associations found</div>
          : <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {associations.map((a: any) => (
              <div key={a._id} className="bg-pitch-800 border border-white/5 hover:border-white/10 rounded-2xl p-5 transition-colors">
                <div className="flex items-center gap-3 mb-3">
                  {a.logo ? <img src={a.logo} className="w-12 h-12 rounded-xl object-contain bg-white/5 p-1" /> : <div className="w-12 h-12 rounded-xl bg-pitch-700 flex items-center justify-center"><Building2 className="w-6 h-6 text-volt-400" /></div>}
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{a.name}</p>
                    <p className="text-xs text-slate-500">{a.country}{a.city ? ` · ${a.city}` : ''}</p>
                    {a.ownerId && <p className="text-xs text-slate-600 mt-0.5 truncate">{a.ownerId.firstName} {a.ownerId.lastName}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {a.portalType && <span className="badge badge-yellow text-xs">{portalLabel[a.portalType] || a.portalType}</span>}
                  {a.isVerified ? <span className="badge badge-green text-xs">Verified</span> : <span className="badge badge-gray text-xs">Unverified</span>}
                  {a.isActive ? <span className="badge badge-blue text-xs">Active</span> : <span className="badge badge-red text-xs">Inactive</span>}
                </div>
              </div>
            ))}
          </div>
      }

      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="Add Association" size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Owner First Name *</label>
              <input className="input" value={form.firstName} onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))} required />
            </div>
            <div>
              <label className="label">Owner Last Name</label>
              <input className="input" value={form.lastName} onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Owner Email *</label>
              <input type="email" className="input" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} required />
            </div>
            <div>
              <label className="label">Temporary Password *</label>
              <input type="password" className="input" placeholder="Min 8 characters" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} required />
            </div>
          </div>
          <div>
            <label className="label">Association Name *</label>
            <input className="input" value={form.associationName} onChange={(e) => setForm((f) => ({ ...f, associationName: e.target.value }))} required />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">Country *</label>
              <input className="input" value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))} required />
            </div>
            <div>
              <label className="label">City</label>
              <input className="input" value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} />
            </div>
            <div>
              <label className="label">Phone</label>
              <input className="input" value={form.contactPhone} onChange={(e) => setForm((f) => ({ ...f, contactPhone: e.target.value }))} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">Portal Type *</label>
              <select className="input" value={form.portalType} onChange={(e) => setForm((f) => ({ ...f, portalType: e.target.value as any }))}>
                <option value="tournament_only">Tournament Only</option>
                <option value="auction_only">Auction Only</option>
                <option value="auction_tournament">Auction + Tournament</option>
              </select>
            </div>
            <div>
              <label className="label">Billing Cycle *</label>
              <select className="input" value={form.subscriptionCycle} onChange={(e) => setForm((f) => ({ ...f, subscriptionCycle: e.target.value as any }))}>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
            <div>
              <label className="label">Start Date *</label>
              <input type="date" className="input" value={form.subscriptionStartDate} onChange={(e) => setForm((f) => ({ ...f, subscriptionStartDate: e.target.value }))} required />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">Sub Amount (₹)</label>
              <input type="number" className="input" placeholder="Auto from pricing" value={form.subscriptionAmount} onChange={(e) => setForm((f) => ({ ...f, subscriptionAmount: e.target.value }))} />
            </div>
            <div>
              <label className="label">Registration Fee (₹)</label>
              <input type="number" className="input" placeholder="0" value={form.registrationFee} onChange={(e) => setForm((f) => ({ ...f, registrationFee: e.target.value }))} />
            </div>
            <div>
              <label className="label">Payment Ref</label>
              <input className="input" placeholder="Optional" value={form.registrationPaymentRef} onChange={(e) => setForm((f) => ({ ...f, registrationPaymentRef: e.target.value }))} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" className="accent-volt-400" checked={form.markFirstPeriodPaid} onChange={(e) => setForm((f) => ({ ...f, markFirstPeriodPaid: e.target.checked }))} />
            Mark first subscription period as paid
          </label>
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button type="submit" className="flex-1" isLoading={creating}>Create Association</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

const UsersPage: React.FC = () => {
  const [users, setUsers] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState('');
  const [filterRole, setFilterRole] = React.useState('');

  const load = React.useCallback(() => {
    setLoading(true);
    import('./services/api').then(({ userApi }) => {
      userApi.list({ search, role: filterRole }).then((r: any) => setUsers(r.data.data || [])).finally(() => setLoading(false));
    }).catch(() => setLoading(false));
  }, [search, filterRole]);

  useEffect(() => { load(); }, [load]);

  const handleToggleUser = async (userId: string) => {
    try {
      const res = await userApi.toggleActive(userId);
      toast.success(res.data?.message || 'User status updated');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update user');
    }
  };

  const roleColor: Record<string, string> = { super_admin: 'badge-gold', association: 'badge-yellow', manager: 'badge-blue', player: 'badge-green', scorer: 'badge-gray' };

  return (
    <div className="space-y-6 animate-fade-in">
      <div><p className="section-title mb-1">Platform</p><h1 className="font-display font-black text-white text-3xl uppercase">Users</h1></div>
      <div className="flex gap-3">
        <input className="input flex-1" placeholder="Search users..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input min-w-36" value={filterRole} onChange={(e) => setFilterRole(e.target.value)}>
          <option value="">All Roles</option>
          {['super_admin', 'association', 'manager', 'player', 'scorer'].map(r => <option key={r} value={r}>{r}</option>)}
        </select>
      </div>
      {loading
        ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-14 bg-pitch-700 animate-pulse rounded-xl" />)}</div>
        : <div className="bg-pitch-800 border border-white/5 rounded-2xl overflow-hidden">
          <table className="w-full">
            <thead><tr className="border-b border-white/5">{['User', 'Role', 'Email', 'Status', 'Joined', 'Actions'].map(h => <th key={h} className="table-head">{h}</th>)}</tr></thead>
            <tbody>
              {users.map((u: any) => (
                <tr key={u._id} className="table-row">
                  <td className="table-cell">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-pitch-600 flex items-center justify-center text-xs font-bold text-volt-400">{u.firstName?.[0]}{u.lastName?.[0]}</div>
                      <span className="font-semibold text-white text-sm">{u.firstName} {u.lastName}</span>
                    </div>
                  </td>
                  <td className="table-cell"><span className={`badge text-xs ${roleColor[u.role] || 'badge-gray'}`}>{u.role}</span></td>
                  <td className="table-cell text-slate-400 text-sm">{u.email}</td>
                  <td className="table-cell"><span className={`badge text-xs ${u.isActive ? 'badge-green' : 'badge-red'}`}>{u.isActive ? 'Active' : 'Inactive'}</span></td>
                  <td className="table-cell text-slate-500 text-xs">{u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '-'}</td>
                  <td className="table-cell">
                    <button
                      onClick={() => handleToggleUser(u._id)}
                      className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-colors ${u.isActive ? 'border-ember-400/30 text-ember-400 hover:bg-ember-400/10' : 'border-field-400/30 text-field-400 hover:bg-field-400/10'}`}
                    >
                      {u.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      }
    </div>
  );
};

const PublicTournamentsListPage: React.FC = () => {
  const navigate = useNavigate();
  const [tournaments, setTournaments] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);

  useEffect(() => {
    import('./services/api').then(({ tournamentApi }) => {
      tournamentApi.listPublic()
        .then((r: any) => setTournaments(r.data.data || []))
        .finally(() => setLoading(false));
    });
  }, []);

  return (
    <div className="min-h-screen bg-pitch-900 text-white">
      <nav className="bg-pitch-800 border-b border-white/5 px-6 h-14 flex items-center justify-between">
        <button onClick={() => navigate('/')} className="text-slate-400 hover:text-white text-sm transition-colors">← Back</button>
        <span className="font-display font-bold text-white">Open Tournaments</span>
        <div />
      </nav>
      <div className="max-w-5xl mx-auto px-6 py-10">
        <h1 className="text-2xl font-display font-black text-white mb-6">Browse Tournaments</h1>
        {loading ? (
          <div className="grid md:grid-cols-2 gap-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-36 bg-pitch-800/60 rounded-2xl animate-pulse" />)}</div>
        ) : tournaments.length === 0 ? (
          <div className="text-center py-16 text-slate-500">No open tournaments at the moment.</div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {tournaments.map((t: any) => (
              <div key={t._id} onClick={() => navigate(`/tournaments/${t.slug}`)} className="bg-pitch-800/60 border border-white/10 rounded-2xl p-5 cursor-pointer hover:border-volt-400/30 transition-colors">
                <h3 className="font-bold text-white text-base">{t.name}</h3>
                <p className="text-sm text-slate-400 mt-1">{t.venue || 'Venue TBD'}</p>
                <div className="flex items-center gap-3 mt-3">
                  <span className="text-xs text-slate-500">{t.maxTeams} teams max</span>
                  {t.entryFee && <span className="text-xs text-volt-400">₹{t.entryFee} entry</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const AuctionPortalResultsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [results, setResults] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    auctionPortalApi.getResults(id)
      .then((r: any) => setResults(r.data.data))
      .catch(() => toast.error('Failed to load auction portal results'))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="flex items-center justify-center h-64"><Spinner /></div>;
  if (!results) return <div className="text-slate-400">Results not found</div>;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="text-slate-500 hover:text-white text-sm transition-colors">← Back</button>
        <h1 className="font-display font-black text-white text-2xl uppercase">
          {results.portal?.name || 'Auction Portal'} Results
        </h1>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          ['Total Players', results.summary?.totalPlayers ?? 0, 'text-ice-400'],
          ['Sold', results.summary?.soldPlayers ?? 0, 'text-field-400'],
          ['Unsold', results.summary?.unsoldPlayers ?? 0, 'text-ember-400'],
          ['Revenue', `₹${((results.summary?.totalRevenue || 0) / 1000).toFixed(0)}K`, 'text-volt-400'],
        ].map(([l, v, c]) => (
          <div key={l as string} className="bg-pitch-800 border border-white/5 rounded-2xl p-4 text-center">
            <p className={`font-display font-black text-3xl leading-none ${c}`}>{v}</p>
            <p className="text-xs text-slate-500 uppercase mt-1">{l}</p>
          </div>
        ))}
      </div>
      <div className="bg-pitch-800 border border-white/5 rounded-2xl overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/5">
              {['Player', 'Position', 'Category', 'Sold Price', 'Team'].map((h) => (
                <th key={h} className="table-head text-left px-4 py-3 text-xs">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(results.soldPlayers || []).length === 0 ? (
              <tr><td colSpan={5} className="text-center py-8 text-xs text-slate-500">No players sold yet.</td></tr>
            ) : (results.soldPlayers || []).map((p: any, i: number) => (
              <tr key={i} className="table-row">
                <td className="table-cell font-semibold text-white">{p.firstName} {p.lastName}</td>
                <td className="table-cell text-xs text-slate-400">{p.position}</td>
                <td className="table-cell text-xs text-ice-400">{p.category?.toUpperCase()}</td>
                <td className="table-cell font-mono font-bold text-volt-400">₹{Number(p.soldPrice || 0).toLocaleString()}</td>
                <td className="table-cell text-slate-300 text-sm">{p.soldToTeamName || p.soldToManagerName || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const NotFoundPage: React.FC = () => (
  <div className="min-h-screen bg-pitch-900 flex items-center justify-center p-4">
    <div className="text-center">
      <p className="font-display font-black text-volt-400 text-8xl">404</p>
      <h1 className="font-display font-black text-white text-3xl uppercase mt-2 mb-3">Page Not Found</h1>
      <p className="text-slate-500 mb-6">The page you're looking for doesn't exist.</p>
      <Link to="/app/dashboard" className="btn-primary px-6 py-3 rounded-xl text-sm font-bold inline-block">Go to Dashboard</Link>
    </div>
  </div>
);

// ======================== Main App ========================
const App: React.FC = () => {
  return (
    <Provider store={store}>
      <MotionConfig reducedMotion="user">
        <AppRouter />
      </MotionConfig>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: '#161b22',
            border: '1px solid rgba(255,255,255,0.1)',
            color: '#f1f5f9',
            fontSize: '14px',
          },
          classNames: {
            success: 'border-field-400/30',
            error: 'border-ember-400/30',
            warning: 'border-volt-400/30',
          },
        }}
      />
    </Provider>
  );
};

export default App;