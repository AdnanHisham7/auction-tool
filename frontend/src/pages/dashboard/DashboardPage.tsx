import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { Trophy, Users, Shield, Activity, Zap, User as UserIcon, ClipboardList } from 'lucide-react';
import { FootballIcon } from '../../components/match/MatchEventIcon';
import { RootState, AppDispatch } from '../../store';
import { setActiveTournament } from '../../store/slices/activeTournamentSlice';
// Imported dashboardApi to fix the undefined api errors
import { tournamentApi, dashboardApi } from '../../services/api'; 
import { Tournament } from '../../types';
import { StatCard, Card, Badge, Skeleton, EmptyState, Button } from '../../components/ui';
import { StaggerGrid, StaggerItem, FadeIn } from '../../components/ui/Motion';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { AdminDashboardStats } from '../admin/AdminDashboardStats';

const statusColor: Record<string, 'green' | 'blue' | 'yellow' | 'red' | 'gray'> = {
  ongoing: 'green', registration_open: 'blue', auction_active: 'yellow',
  draft: 'gray', completed: 'gray', cancelled: 'red',
};

const statusLabel: Record<string, string> = {
  ongoing: 'Ongoing', registration_open: 'Registration Open', auction_active: 'Auction Live',
  draft: 'Draft', completed: 'Completed', cancelled: 'Cancelled',
  fixture_generation: 'Generating Fixtures', auction_pending: 'Auction Pending',
  registration_closed: 'Reg. Closed',
};

// ======================== Super Admin Dashboard ========================
const SuperAdminDashboard: React.FC = () => {
  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <p className="section-title mb-1">Platform Overview</p>
        <h1 className="font-display font-black text-white text-3xl uppercase">Dashboard</h1>
      </div>
      <AdminDashboardStats />
    </div>
  );
};

// ======================== Association Dashboard ========================
const AssociationDashboard: React.FC = () => {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    dashboardApi.getAssociation()
      .then((r) => setStats(r.data.data))
      .catch(() => toast.error('Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4"><Skeleton className="h-28" count={4} /></div>
      <Skeleton className="h-64" />
    </div>
  );

  const portalType = stats?.portalType || 'tournament_only';
  const isTournament = portalType === 'tournament_only' || portalType === 'auction_tournament';
  const isAuction = portalType === 'auction_only' || portalType === 'auction_tournament';

  return (
    <div className="space-y-6">
      {/* Stats grid — adapts to portal type */}
      <StaggerGrid stagger={0.055} className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {isTournament && (
          <>
            <StaggerItem><StatCard label="Tournaments" value={stats?.tournamentsTotal ?? '-'} icon={<Trophy className="w-5 h-5" />} color="volt" /></StaggerItem>
            <StaggerItem><StatCard label="Active" value={stats?.activeTournaments ?? '-'} icon={<Activity className="w-5 h-5" />} color="field" /></StaggerItem>
          </>
        )}
        {isAuction && (
          <>
            <StaggerItem><StatCard label="Auction Portals" value={stats?.auctionPortalsTotal ?? '-'} icon={<Activity className="w-5 h-5" />} color="volt" /></StaggerItem>
            <StaggerItem><StatCard label="Live Auctions" value={stats?.activeAuctionPortals ?? '-'} icon={<Activity className="w-5 h-5" />} color="ember" /></StaggerItem>
          </>
        )}
        <StaggerItem><StatCard label="Players" value={stats?.totalPlayers ?? '-'} icon={<Users className="w-5 h-5" />} color="ice" /></StaggerItem>
        <StaggerItem><StatCard label="Teams" value={stats?.totalTeams ?? '-'} icon={<Shield className="w-5 h-5" />} color="ember" /></StaggerItem>
      </StaggerGrid>

      {/* Recent Tournaments — only for tournament portals */}
      {isTournament && (
        <FadeIn delay={0.18} distance={14}>
        <Card className="p-0 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/5">
            <h3 className="font-bold text-white">Recent Tournaments</h3>
            <Button variant="ghost" size="sm" onClick={() => navigate('/app/tournaments')}>View all →</Button>
          </div>
          {stats?.recentTournaments?.length > 0 ? (
            <div className="divide-y divide-white/5">
              {stats.recentTournaments.map((t: Tournament) => (
                <div
                  key={t._id}
                  className="flex items-center justify-between px-5 py-3.5 hover:bg-white/[0.02] cursor-pointer transition-colors"
                  onClick={() => navigate(`/app/tournaments/${t._id}`)}
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{t.name}</p>
                    <p className="text-xs text-slate-500">
                      {t.format.replace('_', ' ')} · {format(new Date(t.startDate), 'MMM d, yyyy')}
                    </p>
                  </div>
                  <Badge variant={statusColor[t.status] || 'gray'} dot>
                    {statusLabel[t.status] || t.status}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={<Trophy className="w-10 h-10 text-volt-400/60" />} title="No tournaments yet" description="Create your first tournament" />
          )}
        </Card>
        </FadeIn>
      )}

      {/* Recent Auction Portals — for auction portals */}
      {isAuction && (
        <Card className="p-0 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/5">
            <h3 className="font-bold text-white">Recent Auction Portals</h3>
            <Button variant="ghost" size="sm" onClick={() => navigate('/app/auction-portals')}>View all →</Button>
          </div>
          {stats?.recentAuctionPortals?.length > 0 ? (
            <div className="divide-y divide-white/5">
              {stats.recentAuctionPortals.map((p: any) => (
                <div
                  key={p._id}
                  className="flex items-center justify-between px-5 py-3.5 hover:bg-white/[0.02] cursor-pointer transition-colors"
                  onClick={() => navigate(`/app/auction-portals/${p._id}`)}
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{p.name}</p>
                    <p className="text-xs text-slate-500">
                      {p.teams?.length || 0} teams · {p.players?.filter((pl: any) => pl.registrationStatus === 'approved').length || 0} players
                    </p>
                  </div>
                  <Badge variant={p.status === 'completed' ? 'green' : p.status === 'active' ? 'yellow' : 'gray'} dot>
                    {p.status}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Zap className="w-10 h-10 text-volt-400/60" />}
              title="No auction portals yet"
              description="Create your first standalone auction portal to start adding teams and players."
              action={<Button onClick={() => navigate('/app/auction-portals')}>Open Auction Portals</Button>}
            />
          )}
        </Card>
      )}
    </div>
  );
};

// ======================== Manager Dashboard ========================
const ManagerDashboard: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();

  useEffect(() => {
    dashboardApi.getManager()
      .then((r) => setData(r.data.data))
      .catch(() => toast.error('Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="grid grid-cols-1 md:grid-cols-2 gap-4"><Skeleton className="h-40" count={4} /></div>;

  const hasTeams = (data?.teams?.length ?? 0) > 0;
  const hasPortals = (data?.auctionPortals?.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      {hasPortals && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-white flex items-center gap-2">
              <Zap className="w-4 h-4 text-volt-400" />
              Assigned Auction Portals
            </h3>
            <span className="text-xs text-slate-500">{data.auctionPortals.length} portal(s)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.auctionPortals.map((portal: any) => {
              const isCompleted = portal.status === 'completed';
              const isLive = portal.status === 'active';
              const usedPct = portal.budget > 0 ? Math.min(100, (portal.amountSpent / portal.budget) * 100) : 0;
              return (
                <Card key={portal._id} className="p-5 flex flex-col gap-4 border border-white/10 hover:border-volt-400/30 transition-colors">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{portal.name}</p>
                      <p className="text-xs text-slate-400 truncate mt-0.5">{portal.teamName}</p>
                      <p className="text-[10px] text-slate-500 font-mono mt-0.5">Room #{portal.roomCode}</p>
                    </div>
                    <Badge variant={isLive ? 'yellow' : isCompleted ? 'green' : portal.status === 'open' ? 'blue' : 'gray'} dot>
                      {isLive ? 'LIVE' : portal.status}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-pitch-800 rounded-lg p-2">
                      <p className="font-display text-base text-field-400">₹{(portal.remainingBudget / 1000).toFixed(0)}K</p>
                      <p className="text-[10px] text-slate-500 uppercase">Left</p>
                    </div>
                    <div className="bg-pitch-800 rounded-lg p-2">
                      <p className="font-display text-base text-volt-400">{portal.playersAcquired}</p>
                      <p className="text-[10px] text-slate-500 uppercase">Bought</p>
                    </div>
                    <div className="bg-pitch-800 rounded-lg p-2">
                      <p className="font-display text-base text-ice-400">{portal.approvedPlayersCount}</p>
                      <p className="text-[10px] text-slate-500 uppercase">Pool</p>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-slate-500">Budget Used</span>
                      <span className="text-slate-300 font-mono">
                        ₹{Number(portal.amountSpent || 0).toLocaleString()} / ₹{Number(portal.budget || 0).toLocaleString()}
                      </span>
                    </div>
                    <div className="h-1.5 bg-pitch-800 rounded-full overflow-hidden">
                      <div className="h-full bg-volt-400 rounded-full" style={{ width: `${usedPct}%` }} />
                    </div>
                  </div>

                  <Button
                    size="sm"
                    variant={isLive ? 'primary' : 'secondary'}
                    className="w-full"
                    onClick={() =>
                      navigate(
                        isCompleted
                          ? `/app/auction-portals/${portal._id}/results`
                          : `/app/auctions/${portal._id}`
                      )
                    }
                  >
                    {isCompleted ? 'View Results' : isLive ? 'Enter Live Auction Room →' : 'Open Auction Room'}
                  </Button>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {hasTeams ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.teams.map((team: any) => (
              <Card
                key={team._id}
                className="p-5 cursor-pointer"
                hover
                onClick={() => {
                  const t = team.tournamentId as any;
                  if (t?._id) {
                    dispatch(setActiveTournament({
                      _id: t._id,
                      name: t.name,
                      slug: t.slug,
                      status: t.status,
                      format: t.format,
                      logo: t.logo,
                    }));
                  }
                  navigate(`/app/teams/${team._id}`);
                }}
              >
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold" style={{ backgroundColor: team.primaryColor + '20', color: team.primaryColor }}>
                    {team.shortName}
                  </div>
                  <div>
                    <p className="font-bold text-white">{team.name}</p>
                    <p className="text-xs text-slate-500">{(team.tournamentId as any)?.name}</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-pitch-800 rounded-lg p-2">
                    <p className="font-display text-lg text-field-400">{team.stats?.wins || 0}</p>
                    <p className="text-[10px] text-slate-500 uppercase">Wins</p>
                  </div>
                  <div className="bg-pitch-800 rounded-lg p-2">
                    <p className="font-display text-lg text-volt-400">{team.stats?.points || 0}</p>
                    <p className="text-[10px] text-slate-500 uppercase">Points</p>
                  </div>
                  <div className="bg-pitch-800 rounded-lg p-2">
                    <p className="font-display text-lg text-ice-400">{team.squadSize}</p>
                    <p className="text-[10px] text-slate-500 uppercase">Players</p>
                  </div>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-500">Budget Used</span>
                    <span className="text-slate-300">{team.budget.spent?.toLocaleString()} / {team.budget.initial?.toLocaleString()}</span>
                  </div>
                  <div className="h-1.5 bg-pitch-800 rounded-full overflow-hidden">
                    <div className="h-full bg-volt-400 rounded-full" style={{ width: `${Math.min(100, (team.budget.spent / team.budget.initial) * 100)}%` }} />
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {/* Upcoming Matches */}
          {data?.upcomingMatches?.length > 0 && (
            <Card className="p-0 overflow-hidden">
              <div className="px-5 py-4 border-b border-white/5">
                <h3 className="font-bold text-white">Upcoming Fixtures</h3>
              </div>
              <div className="divide-y divide-white/5">
                {data.upcomingMatches.map((match: any) => (
                  <div key={match._id} className="px-5 py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="text-center">
                        <p className="text-xs font-bold text-white">{match.homeTeamId?.shortName}</p>
                      </div>
                      <span className="text-slate-500 text-xs font-mono">VS</span>
                      <div className="text-center">
                        <p className="text-xs font-bold text-white">{match.awayTeamId?.shortName}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-semibold text-volt-400">{format(new Date(match.scheduledAt), 'MMM d')}</p>
                      <p className="text-[10px] text-slate-500">{format(new Date(match.scheduledAt), 'HH:mm')}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      ) : !hasPortals ? (
        <EmptyState
          icon={<FootballIcon className="w-10 h-10 text-slate-500" />}
          title="No teams yet"
          description="Register for a tournament to get started"
          action={<Button onClick={() => navigate('/')}>Browse Tournaments</Button>}
        />
      ) : null}
    </div>
  );
};

// ======================== Player Dashboard ========================
const PlayerDashboard: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    dashboardApi.getPlayer()
      .then((r) => setData(r.data.data))
      .catch(() => toast.error('Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Skeleton className="h-40" count={2} />;

  return (
    <div className="space-y-6">
      {data?.playerRecords?.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.playerRecords.map((p: any) => (
            <Card key={p._id} className="p-5">
              <div className="flex items-center gap-4 mb-4">
                {p.photo ? (
                  <img src={p.photo} alt={p.firstName} className="w-14 h-14 rounded-xl object-cover object-top" />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-pitch-600 flex items-center justify-center text-2xl font-display text-volt-400">
                    {p.jerseyNumber || '?'}
                  </div>
                )}
                <div>
                  <p className="font-bold text-white">{p.firstName} {p.lastName}</p>
                  <p className="text-xs text-slate-500">{p.position} · {p.category} category</p>
                  <Badge variant={p.auctionEligibility === 'sold' ? 'green' : p.auctionEligibility === 'eligible' ? 'blue' : 'gray'} size="sm" className="mt-1">
                    {p.auctionEligibility}
                  </Badge>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-pitch-800 rounded-lg p-2 text-center">
                  <p className="font-display text-lg text-volt-400">{p.skills?.overall || '-'}</p>
                  <p className="text-[10px] text-slate-500 uppercase">Overall</p>
                </div>
                <div className="bg-pitch-800 rounded-lg p-2 text-center">
                  <p className="font-display text-lg text-field-400">₹{(p.soldPrice || p.basePrice)?.toLocaleString()}</p>
                  <p className="text-[10px] text-slate-500 uppercase">{p.soldPrice ? 'Sold Price' : 'Base Price'}</p>
                </div>
              </div>
              {p.teamId && (
                <div className="mt-3 bg-pitch-800 rounded-lg p-3 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-volt-400" />
                  <div>
                    <p className="text-xs font-semibold text-white">{(p.teamId as any)?.name}</p>
                    <p className="text-[10px] text-slate-500">Assigned Team</p>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState icon={<UserIcon className="w-10 h-10 text-slate-500" />} title="No registrations" description="Scan a QR code to register for a tournament" />
      )}
    </div>
  );
};

// ======================== Scorer Dashboard ========================
const ScorerDashboard: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    dashboardApi.getScorer()
      .then((r) => setData(r.data.data))
      .catch(() => toast.error('Failed to load scorer dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Skeleton className="h-40" count={2} />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Live Matches" value={data?.liveMatches?.length ?? 0} icon={<Activity className="w-5 h-5" />} color="ember" />
        <StatCard label="Upcoming" value={data?.upcomingMatches?.length ?? 0} icon={<Trophy className="w-5 h-5" />} color="ice" />
        <StatCard label="Completed" value={data?.completedCount ?? 0} icon={<Shield className="w-5 h-5" />} color="field" />
      </div>
      <Card className="p-0 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/5">
          <h3 className="font-bold text-white">Matches to Score</h3>
          <Button variant="ghost" size="sm" onClick={() => navigate('/app/fixtures')}>Open Fixtures →</Button>
        </div>
        {[...(data?.liveMatches || []), ...(data?.upcomingMatches || [])].length === 0 ? (
          <EmptyState icon={<ClipboardList className="w-10 h-10 text-slate-500" />} title="No matches assigned yet" description="Live and scheduled matches for your association will appear here." />
        ) : (
          <div className="divide-y divide-white/5">
            {[...(data?.liveMatches || []), ...(data?.upcomingMatches || [])].map((m: any) => (
              <div key={m._id} className="px-5 py-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {m.homeTeamId?.name || 'TBD'} vs {m.awayTeamId?.name || 'TBD'}
                  </p>
                  <p className="text-xs text-slate-500">{m.tournamentId?.name || ''} · {format(new Date(m.scheduledAt), 'MMM d, HH:mm')}</p>
                </div>
                <Badge variant={m.status === 'live' ? 'red' : 'blue'}>{m.status}</Badge>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};

// ======================== Main Dashboard ========================
export const DashboardPage: React.FC = () => {
  const { user } = useSelector((s: RootState) => s.auth);

  const roleGreeting: Record<string, string> = {
    super_admin: 'Platform Overview',
    association: 'Association Dashboard',
    manager: 'Manager Dashboard',
    player: 'Player Profile',
    scorer: 'Scorer Dashboard',
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <p className="section-title mb-1">Welcome back</p>
        <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">
          {roleGreeting[user?.role || 'player']}
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {user?.firstName} {user?.lastName} · {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </p>
      </div>

      {user?.role === 'super_admin' && <SuperAdminDashboard />}
      {user?.role === 'association' && <AssociationDashboard />}
      {user?.role === 'manager' && <ManagerDashboard />}
      {user?.role === 'player' && <PlayerDashboard />}
      {user?.role === 'scorer' && <ScorerDashboard />}
    </div>
  );
};