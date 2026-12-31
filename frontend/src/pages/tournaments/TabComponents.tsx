// Tab components with proper imports (no require())
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { playerApi, teamApi, fixtureApi } from '../../services/api';
import { Badge, Card, Skeleton, EmptyState, Button } from '../../components/ui';
import { format } from 'date-fns';
import { Shield, Calendar, User as UserIcon, BarChart3, Zap } from 'lucide-react';
import { clsx } from 'clsx';

const statusColor: Record<string, any> = {
  scheduled: 'blue', live: 'red', completed: 'green', postponed: 'yellow', cancelled: 'gray',
};

const stageLabel: Record<string, string> = {
  group_stage: 'Group Stage', league: 'League', round_of_32: 'Round of 32',
  round_of_16: 'Round of 16', quarter_final: 'Quarter Final',
  semi_final: 'Semi Final', third_place: '3rd Place', final: 'Final',
};

export const PlayersTab: React.FC<{ tournamentId: string }> = ({ tournamentId }) => {
  const [players, setPlayers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    playerApi.listByTournament(tournamentId, { limit: 50 })
      .then((r: any) => setPlayers(r.data.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [tournamentId]);

  if (loading) return <Skeleton className="h-40" />;
  if (!players.length) return <EmptyState icon={<UserIcon className="w-10 h-10 text-slate-500" />} title="No players registered" />;

  return (
    <Card className="overflow-hidden">
      <table className="w-full">
        <thead>
          <tr className="border-b border-white/5">
            {['Player', 'Position', 'Category', 'Base Price', 'Status'].map(h => (
              <th key={h} className="table-head">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {players.map((p: any) => (
            <tr key={p._id} className="table-row cursor-pointer" onClick={() => navigate(`/app/players/${p._id}`)}>
              <td className="table-cell">
                <div className="flex items-center gap-3">
                  {p.photo
                    ? <img src={p.photo} className="w-8 h-8 rounded-lg object-cover" alt="" />
                    : <div className="w-8 h-8 rounded-lg bg-pitch-600 flex items-center justify-center text-xs text-volt-400 font-bold">{p.jerseyNumber || '?'}</div>
                  }
                  <span className="font-semibold text-white">{p.firstName} {p.lastName}</span>
                </div>
              </td>
              <td className="table-cell"><Badge variant="gray" size="sm">{p.position}</Badge></td>
              <td className="table-cell"><Badge variant="blue" size="sm">{p.category}</Badge></td>
              <td className="table-cell text-volt-400 font-mono">₹{p.basePrice?.toLocaleString()}</td>
              <td className="table-cell">
                <Badge
                  variant={p.auctionEligibility === 'sold' ? 'green' : p.auctionEligibility === 'eligible' ? 'blue' : 'gray'}
                  size="sm"
                >
                  {p.auctionEligibility}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
};

export const TeamsTab: React.FC<{ tournamentId: string; isAdmin?: boolean }> = ({ tournamentId, isAdmin }) => {
  const [teams, setTeams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const navigate = useNavigate();

  const load = () => {
    teamApi.listByTournament(tournamentId)
      .then((r: any) => setTeams(r.data.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [tournamentId]);

  const handleConfirmAll = async () => {
    setConfirmingAll(true);
    try {
      await teamApi.confirmAll(tournamentId);
      load();
    } catch {}
    finally { setConfirmingAll(false); }
  };

  if (loading) return <Skeleton className="h-40" />;
  if (!teams.length) return <EmptyState icon={<Shield className="w-10 h-10 text-slate-500" />} title="No teams registered" />;

  const unconfirmedCount = teams.filter((t: any) => !t.isConfirmed).length;

  return (
    <div className="space-y-4">
      {isAdmin && unconfirmedCount > 0 && (
        <div className="flex items-center justify-between bg-amber-400/10 border border-amber-400/30 rounded-xl p-3">
          <div>
            <p className="text-sm font-semibold text-amber-400">{unconfirmedCount} team(s) not confirmed for fixtures</p>
            <p className="text-xs text-slate-400">Confirm teams so they appear in fixture generation.</p>
          </div>
          <Button size="sm" variant="secondary" isLoading={confirmingAll} onClick={handleConfirmAll}>
            Confirm All
          </Button>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {teams.map((t: any) => (
          <Card key={t._id} className="p-4 cursor-pointer relative" hover onClick={() => navigate(`/app/teams/${t._id}`)}>
            {t.isConfirmed && (
              <div className="absolute top-3 right-3 w-2 h-2 rounded-full bg-field-400" title="Confirmed for fixtures" />
            )}
            <div className="flex items-center gap-3 mb-3">
              {t.logo
                ? <img src={t.logo} className="w-10 h-10 rounded-xl object-contain bg-white/5 p-1" alt="" />
                : <div className="w-10 h-10 rounded-xl text-sm font-bold flex items-center justify-center" style={{ backgroundColor: t.primaryColor + '20', color: t.primaryColor }}>{t.shortName}</div>
              }
              <div>
                <p className="font-bold text-white">{t.name}</p>
                <p className="text-xs text-slate-500">{(t.managerId as any)?.firstName} {(t.managerId as any)?.lastName}</p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div><p className="font-display text-field-400">{t.stats.wins}</p><p className="text-[10px] text-slate-500">W</p></div>
              <div><p className="font-display text-volt-400">{t.stats.draws}</p><p className="text-[10px] text-slate-500">D</p></div>
              <div><p className="font-display text-ember-400">{t.stats.losses}</p><p className="text-[10px] text-slate-500">L</p></div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
};

export const FixturesTab: React.FC<{ tournamentId: string; isAdmin: boolean }> = ({ tournamentId, isAdmin }) => {
  const [matches, setMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate()

  useEffect(() => {
    fixtureApi.listByTournament(tournamentId, { limit: 30 })
      .then((r: any) => {
        const d = r.data?.data;
        setMatches(Array.isArray(d) ? d : (d?.matches || []));
      })
      .catch(() => setMatches([]))
      .finally(() => setLoading(false));
  }, [tournamentId]);

  if (loading) return <Skeleton className="h-40" />;
  if (!matches.length) return (
    <EmptyState
      icon={<Calendar className="w-10 h-10 text-slate-500" />}
      title="No fixtures generated"
      description={isAdmin ? 'Use the Fixtures page to generate the schedule for this tournament' : 'Fixtures will appear here when generated'}
      action={isAdmin ? (
        <Button onClick={() => navigate('/app/fixtures')}>Go to Fixture Generator</Button>
      ) : undefined}
    />
  );

  return (
    <div className="space-y-2">
      {matches.map((m: any) => (
        <Card key={m._id} className="p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="text-right min-w-24"><p className="font-bold text-white">{m.homeTeamId?.name}</p></div>
              <div className="text-center">
                {m.status === 'completed' ? (
                  <p className="font-display text-volt-400 text-xl">{m.result?.homeScore} - {m.result?.awayScore}</p>
                ) : (
                  <p className="text-slate-500 text-sm font-mono">VS</p>
                )}
                <Badge variant={statusColor[m.status] || 'gray'} size="sm">{m.status}</Badge>
              </div>
              <div className="min-w-24"><p className="font-bold text-white">{m.awayTeamId?.name}</p></div>
            </div>
            <div className="text-right">
              <p className="text-xs text-volt-400">{format(new Date(m.scheduledAt), 'MMM d')}</p>
              <p className="text-[10px] text-slate-500">{format(new Date(m.scheduledAt), 'HH:mm')}</p>
              <p className="text-[10px] text-slate-600 mt-0.5">{stageLabel[m.stage] || m.stage}</p>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
};

export const StandingsTab: React.FC<{ tournamentId: string }> = ({ tournamentId }) => {
  const [standings, setStandings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fixtureApi.getStandings(tournamentId)
      .then((r: any) => setStandings(r.data.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [tournamentId]);

  if (loading) return <Skeleton className="h-40" />;
  if (!standings.length) return <EmptyState icon={<BarChart3 className="w-10 h-10 text-slate-500" />} title="No standings yet" />;

  // 1. Check if the tournament uses a group configuration based on the records
  const hasGroups = standings.some((s: any) => s.groupId);

  // Helper function to render a standalone standings table matrix
  const renderTable = (tableData: any[]) => (
    <Card className="overflow-hidden">
      <table className="w-full">
        <thead>
          <tr className="border-b border-white/5">
            {['#', 'Team', 'P', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts'].map(h => (
              <th key={h} className="table-head text-center first:text-left">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tableData.map((s: any, i: number) => (
            <tr key={s.teamId} className="table-row">
              <td className="table-cell font-bold text-slate-500">{i + 1}</td>
              <td className="table-cell">
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 rounded" style={{ backgroundColor: s.primaryColor }} />
                  <span className="font-semibold text-white">{s.teamName}</span>
                </div>
              </td>
              <td className="table-cell text-center">{s.played}</td>
              <td className="table-cell text-center text-field-400 font-semibold">{s.won}</td>
              <td className="table-cell text-center text-volt-400">{s.drawn}</td>
              <td className="table-cell text-center text-ember-400">{s.lost}</td>
              <td className="table-cell text-center">{s.goalsFor}</td>
              <td className="table-cell text-center">{s.goalsAgainst}</td>
              <td className={clsx('table-cell text-center font-semibold', s.goalDifference > 0 ? 'text-field-400' : s.goalDifference < 0 ? 'text-ember-400' : 'text-slate-400')}>
                {s.goalDifference > 0 ? '+' : ''}{s.goalDifference}
              </td>
              <td className="table-cell text-center">
                <span className="font-display text-xl text-volt-400">{s.points}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );

  // 2. Render multi-table configuration if groups are present
  if (hasGroups) {
    // Group items by groupName (or custom fallback string)
    const groupedStandings = standings.reduce((acc: Record<string, any[]>, item: any) => {
      const groupName = item.groupName || 'Unassigned Group';
      if (!acc[groupName]) acc[groupName] = [];
      acc[groupName].push(item);
      return acc;
    }, {});

    return (
      <div className="space-y-8">
        {Object.entries(groupedStandings).map(([groupLabel, groupTeams]) => (
          <div key={groupLabel} className="space-y-3">
            <h3 className="font-display font-black text-white text-xl uppercase tracking-wider pl-1 border-l-2 border-volt-400">
              {groupLabel}
            </h3>
            {renderTable(groupTeams)}
          </div>
        ))}
      </div>
    );
  }

  // 3. Fallback layout if it's a standard single-bracket league format
  return renderTable(standings);
};

// ======================== Auction Tab ========================
export const AuctionTab: React.FC<{ auctionId: string; isAdmin: boolean }> = ({ auctionId, isAdmin }) => {
  const navigate = useNavigate();
  const [auction, setAuction] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);

  useEffect(() => {
    import('../../services/api').then(({ auctionApi }) => {
      auctionApi.getById(auctionId)
        .then((r: any) => setAuction(r.data.data))
        .catch(() => {})
        .finally(() => setLoading(false));
    });
  }, [auctionId]);

  if (loading) return <Card className="p-8"><div className="h-32 animate-pulse bg-pitch-700 rounded-xl" /></Card>;
  if (!auction) return <Card className="p-8 text-center text-slate-400">Auction not found</Card>;

  const soldCount = auction.playerSlots?.filter((s: any) => s.status === 'sold').length || 0;
  const totalSlots = auction.playerSlots?.length || 0;
  const statusColors: Record<string, string> = {
    pending: 'text-volt-400 bg-volt-400/10 border border-volt-400/20',
    active: 'text-field-400 bg-field-400/10 border border-field-400/20',
    paused: 'text-ember-400 bg-ember-400/10 border border-ember-400/20',
    completed: 'text-slate-400 bg-slate-400/10 border border-slate-400/20',
  };

  return (
    <div className="space-y-4">
      {/* Auction Overview Card */}
      <Card className="p-6">
        <div className="flex items-start justify-between mb-6">
          <div>
            <h3 className="font-display font-black text-white text-2xl uppercase">{auction.name}</h3>
            <p className="text-xs text-slate-500 mt-1 font-mono">Room: #{auction.roomCode}</p>
          </div>
          <span className={`text-xs font-bold px-3 py-1.5 rounded-xl ${statusColors[auction.status]}`}>
            {auction.status.toUpperCase()}
          </span>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          {[
            ['Players', totalSlots, 'text-volt-400'],
            ['Sold', soldCount, 'text-field-400'],
            ['Managers', auction.managerWallets?.length || 0, 'text-ice-400'],
            ['Total Bids', auction.totalBids || 0, 'text-ember-400'],
          ].map(([label, value, color]) => (
            <div key={label as string} className="text-center bg-pitch-700/50 rounded-xl p-3">
              <p className={`font-display font-black text-2xl ${color}`}>{value}</p>
              <p className="text-[10px] text-slate-500 uppercase mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        {/* Progress */}
        {totalSlots > 0 && (
          <div className="mb-6">
            <div className="flex justify-between text-xs text-slate-500 mb-1.5">
              <span>Auction Progress</span>
              <span className="text-field-400 font-semibold">{soldCount}/{totalSlots} sold</span>
            </div>
            <div className="h-2 bg-pitch-700 rounded-full overflow-hidden">
              <div className="h-full bg-field-400 rounded-full transition-all duration-500" style={{ width: `${(soldCount / totalSlots) * 100}%` }} />
            </div>
          </div>
        )}

        {/* Action Button */}
        <div className="flex gap-3">
          {auction.status === 'completed' ? (
            <Button className="flex-1" onClick={() => navigate(`/app/auctions/${auctionId}/results`)}>
              View Auction Results
            </Button>
          ) : (
            <Button className="flex-1" onClick={() => navigate(`/app/auctions/${auctionId}`)}>
              {auction.status === 'active' ? (
                <span className="inline-flex items-center gap-1.5"><Zap className="w-4 h-4" /> Join Live Auction Room</span>
              ) : auction.status === 'paused' ? 'Rejoin Auction Room' : 'Open Auction Room'}
            </Button>
          )}
        </div>
      </Card>

      {/* Manager Wallets */}
      {auction.managerWallets?.length > 0 && (
        <Card className="p-5">
          <h4 className="font-bold text-white mb-4">Manager Budgets</h4>
          <div className="space-y-2">
            {auction.managerWallets.map((w: any, i: number) => {
              const manager = w.managerId;
              const team = w.teamId;
              const usedPct = w.initialBudget > 0 ? (w.amountSpent / w.initialBudget) * 100 : 0;
              return (
                <div key={i} className="flex items-center gap-4 bg-pitch-700/30 rounded-xl p-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-white text-sm truncate">{team?.name || 'Unknown Team'}</p>
                    <p className="text-xs text-slate-500">{manager?.firstName} {manager?.lastName}</p>
                  </div>
                  <div className="text-right min-w-[120px]">
                    <p className="text-xs text-slate-500 mb-1">₹{w.remainingBudget?.toLocaleString()} left</p>
                    <div className="h-1.5 bg-pitch-600 rounded-full overflow-hidden w-24 ml-auto">
                      <div className="h-full bg-volt-400 rounded-full" style={{ width: `${100 - usedPct}%` }} />
                    </div>
                  </div>
                  <div className="text-right w-12">
                    <p className="text-xs font-bold text-ice-400">{w.playersAcquired}</p>
                    <p className="text-[10px] text-slate-600">players</p>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
};
