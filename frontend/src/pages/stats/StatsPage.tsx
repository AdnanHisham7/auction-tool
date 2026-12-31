import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Target, Zap, Shield, AlertTriangle, BarChart3, Award } from 'lucide-react';
import { FootballIcon } from '../../components/match/MatchEventIcon';
import { toast } from 'sonner';
import { statsApi } from '../../services/api';
import { RootState } from '../../store';
import { Card, Skeleton, EmptyState, Tabs } from '../../components/ui';
import { clsx } from 'clsx';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';

const AwardCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  playerName?: string;
  photo?: string;
  jerseyNumber?: number;
  teamName?: string;
  position?: string;
  value: string | number;
  unit: string;
  colorClass: string;
  bgClass: string;
}> = ({ icon, title, playerName, photo, jerseyNumber, teamName, position, value, unit, colorClass, bgClass }) => (
  <Card className="p-5 flex flex-col gap-4">
    <div className="flex items-center justify-between">
      <p className="section-title">{title}</p>
      <div className={clsx('p-2 rounded-xl', bgClass, colorClass)}>{icon}</div>
    </div>
    {playerName ? (
      <div className="flex items-center gap-4">
        <div className="relative">
          {photo ? (
            <img src={photo} alt={playerName} className="w-16 h-16 rounded-2xl object-cover object-top border border-white/10" />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-pitch-600 flex items-center justify-center">
              <span className="font-display text-2xl text-slate-400">{jerseyNumber || '?'}</span>
            </div>
          )}
        </div>
        <div>
          <p className="font-bold text-white">{playerName}</p>
          <p className="text-xs text-slate-500">{teamName || '—'}{position ? ` · ${position}` : ''}</p>
          <p className={clsx('font-display font-black text-3xl leading-none mt-1', colorClass)}>
            {value} <span className="text-sm font-body font-normal text-slate-500">{unit}</span>
          </p>
        </div>
      </div>
    ) : (
      <div className="flex items-center gap-3 text-slate-600">
        <div className="w-16 h-16 rounded-2xl bg-pitch-700 border border-white/5" />
        <p className="text-sm">No data yet</p>
      </div>
    )}
  </Card>
);

const getDisplayName = (row: any) =>
  row?.playerName ||
  `${row?.player?.firstName || ''} ${row?.player?.lastName || ''}`.trim() ||
  'Unknown Player';

const TopScorerRow: React.FC<{ stat: any; rank: number }> = ({ stat, rank }) => {
  const name = getDisplayName(stat);
  return (
    <div
      className={clsx(
        'flex items-center gap-4 px-4 py-3 rounded-xl transition-all',
        rank === 1 ? 'bg-gold-400/5 border border-gold-400/20' : 'border border-white/5 bg-pitch-800/40'
      )}
    >
      <span className={clsx('text-sm font-bold w-6 text-center flex items-center justify-center', rank === 1 ? 'text-gold-400' : rank === 2 ? 'text-slate-300' : rank === 3 ? 'text-amber-600' : 'text-slate-500')}>
        {rank <= 3 ? <Award className="w-4 h-4" /> : rank}
      </span>
      {stat.player?.photo ? (
        <img src={stat.player.photo} alt={name} className="w-9 h-9 rounded-xl object-cover object-top flex-shrink-0" />
      ) : (
        <div className="w-9 h-9 rounded-xl bg-pitch-600 flex items-center justify-center text-xs text-slate-400 flex-shrink-0">
          {stat.player?.jerseyNumber || '?'}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-white truncate">{name}</p>
        <p className="text-xs text-slate-500 truncate">
          {stat.teamName || stat.team?.name || '—'}
          {stat.player?.position ? ` · ${stat.player.position}` : ''}
        </p>
      </div>
      <div className="text-center min-w-14 flex-shrink-0">
        <p className="font-display font-black text-2xl text-ember-400 leading-none">{stat.goals ?? 0}</p>
        <p className="text-[9px] text-slate-600 uppercase">Goals</p>
      </div>
    </div>
  );
};

export const StatsPage: React.FC<{ embeddedTournamentId?: string }> = ({ embeddedTournamentId }) => {
  const [topScorers, setTopScorers] = useState<any[]>([]);
  const [topAssists, setTopAssists] = useState<any[]>([]);
  const [awards, setAwards] = useState<any>(null);
  const [overview, setOverview] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('awards');
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);

  const selectedTournament = embeddedTournamentId || activeTournament?._id || '';

  useEffect(() => {
    if (!selectedTournament) return;
    setLoading(true);
    Promise.all([
      statsApi.getTopScorers(selectedTournament, 15),
      statsApi.getTopAssists(selectedTournament, 10),
      statsApi.getAwards(selectedTournament),
      statsApi.getOverview(selectedTournament),
    ])
      .then(([sc, as, aw, ov]) => {
        setTopScorers(sc.data.data || []);
        setTopAssists(as.data.data || []);
        setAwards(aw.data.data || null);
        setOverview(ov.data.data || null);
      })
      .catch(() => toast.error('Failed to load tournament statistics'))
      .finally(() => setLoading(false));
  }, [selectedTournament]);

  const tabs = [
    { id: 'awards', label: 'Awards' },
    { id: 'scorers', label: 'Top Scorers' },
    { id: 'assists', label: 'Assists' },
    { id: 'overview', label: 'Overview' },
  ];

  const scorerChartData = topScorers.slice(0, 10).map((s) => ({
    name: getDisplayName(s).split(' ')[0],
    goals: s.goals ?? 0,
  }));

  const goldenBootName = awards?.goldenBoot
    ? getDisplayName(awards.goldenBoot)
    : undefined;
  const playmakerName = awards?.bestPlaymaker
    ? getDisplayName(awards.bestPlaymaker)
    : undefined;
  const gloveName = awards?.goldenGlove?.player
    ? `${awards.goldenGlove.player.firstName || ''} ${awards.goldenGlove.player.lastName || ''}`.trim()
    : undefined;

  return (
    <div className="space-y-6 animate-fade-in">
      {!embeddedTournamentId && (
        <div>
          <p className="section-title mb-1">Performance</p>
          <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">Stats & Awards</h1>
        </div>
      )}

      {!selectedTournament && (
        <div className="bg-amber-400/10 border border-amber-400/20 rounded-xl px-4 py-3 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <p className="text-sm text-amber-400">
            Open a tournament from{' '}
            <Link to="/app/tournaments" className="underline font-bold">Tournaments</Link>{' '}
            to view its stats and awards.
          </p>
        </div>
      )}

      {!selectedTournament ? (
        <EmptyState icon={<BarChart3 className="w-10 h-10 text-slate-500" />} title="No tournament selected" description="Open a tournament from Tournaments to view statistics and awards" />
      ) : loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4"><Skeleton className="h-40" count={4} /></div>
      ) : (
        <>
          {overview && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Matches', value: overview.matches?.total ?? 0, color: 'text-ice-400' },
                { label: 'Completed', value: overview.matches?.completed ?? 0, color: 'text-field-400' },
                { label: 'Total Goals', value: overview.goals?.total ?? 0, color: 'text-ember-400' },
                { label: 'Avg Goals/Match', value: overview.goals?.avgPerMatch ?? '0.00', color: 'text-volt-400' },
                { label: 'Cards', value: (overview.discipline?.yellowCards ?? 0) + (overview.discipline?.redCards ?? 0), color: 'text-gold-400' },
                { label: 'Players', value: overview.totalPlayers ?? 0, color: 'text-ice-400' },
              ].map(({ label, value, color }) => (
                <Card key={label} className="p-4 text-center">
                  <p className={clsx('font-display font-black text-2xl leading-none', color)}>{value}</p>
                  <p className="text-[10px] text-slate-500 uppercase mt-1">{label}</p>
                </Card>
              ))}
            </div>
          )}

          <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

          {activeTab === 'awards' && awards && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <AwardCard
                icon={<Target className="w-4 h-4" />}
                title="Golden Boot"
                playerName={goldenBootName}
                photo={awards.goldenBoot?.player?.photo}
                jerseyNumber={awards.goldenBoot?.player?.jerseyNumber}
                teamName={awards.goldenBoot?.team?.name}
                position={awards.goldenBoot?.player?.position}
                value={awards.goldenBoot?.goals ?? 0}
                unit="goals"
                colorClass="text-gold-400"
                bgClass="bg-gold-400/10"
              />
              <AwardCard
                icon={<Zap className="w-4 h-4" />}
                title="Best Playmaker"
                playerName={playmakerName}
                photo={awards.bestPlaymaker?.player?.photo}
                jerseyNumber={awards.bestPlaymaker?.player?.jerseyNumber}
                teamName={awards.bestPlaymaker?.team?.name}
                position={awards.bestPlaymaker?.player?.position}
                value={awards.bestPlaymaker?.assists ?? 0}
                unit="assists"
                colorClass="text-field-400"
                bgClass="bg-field-400/10"
              />
              <AwardCard
                icon={<Shield className="w-4 h-4" />}
                title="Golden Glove"
                playerName={gloveName}
                photo={awards.goldenGlove?.player?.photo}
                jerseyNumber={awards.goldenGlove?.player?.jerseyNumber}
                teamName={awards.goldenGlove?.team?.name}
                value={awards.goldenGlove?.cleanSheets ?? 0}
                unit="clean sheets"
                colorClass="text-ice-400"
                bgClass="bg-ice-400/10"
              />
              {awards.bestTeam && (
                <Card className="p-5 md:col-span-2 lg:col-span-3">
                  <p className="section-title mb-3">Best Team</p>
                  <div className="flex items-center gap-4">
                    {awards.bestTeam.logo ? (
                      <img src={awards.bestTeam.logo} alt={awards.bestTeam.name} className="w-16 h-16 rounded-2xl object-contain bg-white/5 p-1" />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-volt-400/10 text-volt-400 flex items-center justify-center text-lg font-bold">
                        {awards.bestTeam.name?.slice(0, 3).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <p className="font-bold text-white text-xl">{awards.bestTeam.name}</p>
                      <p className="text-xs text-slate-400 mt-1">
                        {awards.bestTeam.wins ?? 0} wins · {awards.bestTeam.points ?? 0} pts
                      </p>
                    </div>
                  </div>
                </Card>
              )}
            </div>
          )}

          {activeTab === 'scorers' && (
            <div className="space-y-4">
              {scorerChartData.length > 0 && (
                <Card className="p-4">
                  <h3 className="font-bold text-white mb-4">Top Goal Scorers</h3>
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart data={scorerChartData} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
                      <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 11 }} />
                      <YAxis tick={{ fill: '#64748b', fontSize: 11 }} allowDecimals={false} />
                      <Tooltip contentStyle={{ backgroundColor: '#161b22', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff' }} />
                      <Bar dataKey="goals" fill="#ff6b35" radius={[4, 4, 0, 0]} name="Goals" />
                    </BarChart>
                  </ResponsiveContainer>
                </Card>
              )}
              <div className="space-y-2">
                {topScorers.length === 0 ? (
                  <EmptyState icon={<FootballIcon className="w-10 h-10 text-slate-500" />} title="No goals scored yet" />
                ) : (
                  topScorers.map((s, i) => (
                    <TopScorerRow key={String(s.playerId || i)} stat={s} rank={i + 1} />
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'assists' && (
            <div className="space-y-2">
              {topAssists.length === 0 ? (
                <EmptyState icon={<Target className="w-10 h-10 text-slate-500" />} title="No assists recorded yet" />
              ) : (
                topAssists.map((s, i) => {
                  const name = getDisplayName(s);
                  return (
                    <div
                      key={String(s.playerId || i)}
                      className={clsx(
                        'flex items-center gap-4 px-4 py-3 rounded-xl border',
                        i === 0 ? 'bg-field-400/5 border-field-400/20' : 'border-white/5 bg-pitch-800/40'
                      )}
                    >
                      <span className={clsx('text-sm font-bold w-6 text-center flex items-center justify-center', i === 0 ? 'text-gold-400' : i === 1 ? 'text-slate-300' : i === 2 ? 'text-amber-600' : 'text-slate-500')}>
                        {i < 3 ? <Award className="w-4 h-4" /> : i + 1}
                      </span>
                      {s.player?.photo ? (
                        <img src={s.player.photo} alt={name} className="w-9 h-9 rounded-xl object-cover" />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-pitch-600 flex items-center justify-center text-xs text-slate-400">
                          {s.player?.jerseyNumber || '?'}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-white truncate">{name}</p>
                        <p className="text-xs text-slate-500">{s.teamName || s.team?.name || '—'}</p>
                      </div>
                      <div className="text-center min-w-16">
                        <p className="font-display font-black text-2xl text-field-400">{s.assists ?? 0}</p>
                        <p className="text-[9px] text-slate-600 uppercase">Assists</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'overview' && overview && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card className="p-5 space-y-3">
                <h3 className="font-bold text-white">Matches Breakdown</h3>
                {[
                  ['Total Scheduled', overview.matches?.total ?? 0],
                  ['Completed', overview.matches?.completed ?? 0],
                  ['Live Now', overview.matches?.live ?? 0],
                  ['Upcoming', overview.matches?.upcoming ?? 0],
                  ['Team Clean Sheets', overview.cleanSheets ?? 0],
                ].map(([l, v]) => (
                  <div key={l as string} className="flex justify-between text-sm border-b border-white/5 pb-2 last:border-0 last:pb-0">
                    <span className="text-slate-400">{l}</span>
                    <span className="font-mono font-bold text-white">{v}</span>
                  </div>
                ))}
              </Card>
              <Card className="p-5 space-y-3">
                <h3 className="font-bold text-white">Goals & Discipline</h3>
                {[
                  ['Total Goals', overview.goals?.total ?? 0],
                  ['Goals / Match', overview.goals?.avgPerMatch ?? '0.00'],
                  ['Penalties Scored / Taken', `${overview.goals?.penaltiesScored ?? 0} / ${overview.goals?.penalties ?? 0}`],
                  ['Yellow Cards', overview.discipline?.yellowCards ?? 0],
                  ['Red Cards', overview.discipline?.redCards ?? 0],
                ].map(([l, v]) => (
                  <div key={l as string} className="flex justify-between text-sm border-b border-white/5 pb-2 last:border-0 last:pb-0">
                    <span className="text-slate-400">{l}</span>
                    <span className="font-mono font-bold text-white">{v}</span>
                  </div>
                ))}
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
};
