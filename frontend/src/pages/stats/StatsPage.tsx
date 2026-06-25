import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Award, Target, Zap, Shield, Star, BarChart2, TrendingUp } from 'lucide-react';
import { statsApi } from '../../services/api';
import { RootState } from '../../store';
import { Card, Badge, Skeleton, EmptyState, Tabs } from '../../components/ui';
import { clsx } from 'clsx';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, RadarChart, Radar, PolarGrid, PolarAngleAxis, Cell } from 'recharts';

const AwardCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  player: any;
  value: string | number;
  unit: string;
  color: string;
}> = ({ icon, title, player, value, unit, color }) => (
  <Card className="p-5 flex flex-col gap-4">
    <div className="flex items-center justify-between">
      <p className="section-title">{title}</p>
      <div className={clsx('p-2 rounded-xl', `bg-${color}-400/10 text-${color}-400`)}>{icon}</div>
    </div>
    {player ? (
      <div className="flex items-center gap-4">
        <div className="relative">
          {player.playerId?.photo ? (
            <img src={player.playerId.photo} className="w-16 h-16 rounded-2xl object-cover object-top border border-white/10" />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-pitch-600 flex items-center justify-center">
              <span className="font-display text-2xl text-slate-400">{player.playerId?.jerseyNumber || '?'}</span>
            </div>
          )}
          <div className={clsx('absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center text-xs',  `bg-${color}-400 text-pitch-900`)}>
            {icon}
          </div>
        </div>
        <div>
          <p className="font-bold text-white">{player.playerId?.firstName} {player.playerId?.lastName}</p>
          <p className="text-xs text-slate-500">{player.teamId?.name} · {player.playerId?.position}</p>
          <p className={clsx('font-display font-black text-3xl leading-none mt-1', `text-${color}-400`)}>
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

const TopScorerRow: React.FC<{ stat: any; rank: number }> = ({ stat, rank }) => (
  <div className={clsx(
    'flex items-center gap-4 px-4 py-3 rounded-xl transition-all',
    rank === 1 ? 'bg-gold-400/5 border border-gold-400/20' : 'border border-white/5 bg-pitch-800/40'
  )}>
    <span className={clsx('text-sm font-bold w-6 text-center', rank === 1 ? 'text-gold-400' : rank <= 3 ? 'text-volt-400' : 'text-slate-500')}>
      {rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : rank}
    </span>
    {stat.playerId?.photo ? (
      <img src={stat.playerId.photo} className="w-9 h-9 rounded-xl object-cover object-top flex-shrink-0" />
    ) : (
      <div className="w-9 h-9 rounded-xl bg-pitch-600 flex items-center justify-center text-xs text-slate-400 flex-shrink-0">
        {stat.playerId?.jerseyNumber || '?'}
      </div>
    )}
    <div className="flex-1 min-w-0">
      <p className="text-sm font-bold text-white truncate">{stat.playerId?.firstName} {stat.playerId?.lastName}</p>
      <p className="text-xs text-slate-500 truncate">{stat.teamId?.name} · {stat.playerId?.position}</p>
    </div>
    <div className="flex items-center gap-3 flex-shrink-0">
      <div className="text-center min-w-12">
        <p className="font-display font-black text-2xl text-ember-400 leading-none">{stat.stats?.goals}</p>
        <p className="text-[9px] text-slate-600 uppercase">Goals</p>
      </div>
      <div className="text-center min-w-12">
        <p className="font-display font-black text-xl text-field-400 leading-none">{stat.stats?.assists}</p>
        <p className="text-[9px] text-slate-600 uppercase">Assists</p>
      </div>
      <div className="text-center min-w-12">
        <p className="font-display font-black text-lg text-slate-400 leading-none">{stat.stats?.matchesPlayed}</p>
        <p className="text-[9px] text-slate-600 uppercase">Apps</p>
      </div>
    </div>
  </div>
);

export const StatsPage: React.FC = () => {
  const [topScorers, setTopScorers] = useState<any[]>([]);
  const [topAssists, setTopAssists] = useState<any[]>([]);
  const [awards, setAwards] = useState<any>(null);
  const [overview, setOverview] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('awards');
  const { user } = useSelector((s: RootState) => s.auth);
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);

  const selectedTournament = activeTournament?._id || '';

  useEffect(() => {
    if (!selectedTournament) return;
    setLoading(true);
    Promise.all([
      statsApi.getTopScorers(selectedTournament, 15),
      statsApi.getTopAssists(selectedTournament, 10),
      statsApi.getAwards(selectedTournament),
      statsApi.getOverview(selectedTournament),
    ]).then(([sc, as, aw, ov]) => {
      setTopScorers(sc.data.data);
      setTopAssists(as.data.data);
      setAwards(aw.data.data);
      setOverview(ov.data.data);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [selectedTournament]);

  const tabs = [
    { id: 'awards', label: 'Awards' },
    { id: 'scorers', label: 'Top Scorers' },
    { id: 'assists', label: 'Assists' },
    { id: 'overview', label: 'Overview' },
  ];

  const scorerChartData = topScorers.slice(0, 10).map(s => ({
    name: `${s.playerId?.firstName?.[0]}. ${s.playerId?.lastName}`,
    goals: s.stats?.goals,
    assists: s.stats?.assists,
  }));

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <p className="section-title mb-1">Performance</p>
          <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">Stats & Awards</h1>
        </div>
      </div>

      {!activeTournament ? (
        <div className="bg-amber-400/10 border border-amber-400/20 rounded-xl px-4 py-3 flex items-center gap-3">
          <span className="text-amber-400 text-sm">⚠️</span>
          <p className="text-sm text-amber-400">No tournament selected. Go to <a href="/app/tournaments" className="underline font-bold">Tournaments</a> and click <strong>"Set Active"</strong> to view stats.</p>
        </div>
      ) : (
        <div className="bg-volt-400/10 border border-volt-400/20 rounded-xl px-4 py-2.5 flex items-center gap-3">
          <span className="text-volt-400 text-sm font-bold">📊</span>
          <p className="text-sm text-volt-400">Showing stats for: <strong>{activeTournament.name}</strong></p>
        </div>
      )}

      {!selectedTournament ? (
        <EmptyState icon="📊" title="Set an active tournament" description="Go to Tournaments and click 'Set Active' to view statistics and awards" />
      ) : loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4"><Skeleton className="h-40" count={4} /></div>
      ) : (
        <>
          {/* Overview mini stats */}
          {overview && (
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {[
                { label: 'Matches', value: overview.totalMatches, color: 'text-ice-400' },
                { label: 'Completed', value: overview.completedMatches, color: 'text-field-400' },
                { label: 'Total Goals', value: overview.totalGoals, color: 'text-ember-400' },
                { label: 'Avg Goals/Match', value: overview.averageGoalsPerMatch, color: 'text-volt-400' },
                { label: 'Cards', value: overview.totalCards, color: 'text-gold-400' },
                { label: 'Players', value: overview.totalPlayers, color: 'text-ice-400' },
              ].map(({ label, value, color }) => (
                <Card key={label} className="p-4 text-center">
                  <p className={clsx('font-display font-black text-2xl leading-none', color)}>{value}</p>
                  <p className="text-[10px] text-slate-500 uppercase mt-1">{label}</p>
                </Card>
              ))}
            </div>
          )}

          <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

          {/* Awards Tab */}
          {activeTab === 'awards' && awards && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <AwardCard icon={<Target className="w-4 h-4" />} title="Golden Boot" player={awards.goldenBoot} value={awards.goldenBoot?.stats?.goals || 0} unit="goals" color="gold" />
              <AwardCard icon={<Zap className="w-4 h-4" />} title="Best Playmaker" player={awards.topAssist} value={awards.topAssist?.stats?.assists || 0} unit="assists" color="field" />
              <AwardCard icon={<Shield className="w-4 h-4" />} title="Golden Glove" player={awards.cleanSheetLeader} value={awards.cleanSheetLeader?.stats?.cleanSheets || 0} unit="clean sheets" color="ice" />
              <AwardCard icon={<Star className="w-4 h-4" />} title="Man of Matches" player={awards.manOfMatchLeader} value={awards.manOfMatchLeader?.stats?.manOfMatchAwards || 0} unit="awards" color="gold" />
              {awards.bestTeam && (
                <Card className="p-5 md:col-span-2">
                  <p className="section-title mb-3">Best Team</p>
                  <div className="flex items-center gap-4">
                    {awards.bestTeam.logo ? (
                      <img src={awards.bestTeam.logo} className="w-16 h-16 rounded-2xl object-contain bg-white/5 p-1" />
                    ) : (
                      <div className="w-16 h-16 rounded-2xl flex items-center justify-center text-lg font-bold" style={{ backgroundColor: awards.bestTeam.primaryColor + '20', color: awards.bestTeam.primaryColor }}>
                        {awards.bestTeam.shortName}
                      </div>
                    )}
                    <div className="flex-1">
                      <p className="font-bold text-white text-xl">{awards.bestTeam.name}</p>
                      <div className="flex items-center gap-4 mt-1">
                        <span className="text-xs text-slate-500">{awards.bestTeam.stats?.wins}W {awards.bestTeam.stats?.draws}D {awards.bestTeam.stats?.losses}L</span>
                        <span className="text-xs text-field-400 font-bold">{awards.bestTeam.stats?.goalsFor} goals</span>
                        <span className="text-xs text-volt-400 font-bold">{awards.bestTeam.stats?.points} pts</span>
                      </div>
                    </div>
                  </div>
                </Card>
              )}
            </div>
          )}

          {/* Top Scorers Tab */}
          {activeTab === 'scorers' && (
            <div className="space-y-4">
              <Card className="p-4">
                <h3 className="font-bold text-white mb-4">Goals & Assists Chart</h3>
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={scorerChartData} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
                    <XAxis dataKey="name" tick={{ fill: '#64748b', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#161b22', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff' }}
                    />
                    <Bar dataKey="goals" fill="#ff6b35" radius={[4, 4, 0, 0]} name="Goals" />
                    <Bar dataKey="assists" fill="#00ff88" radius={[4, 4, 0, 0]} name="Assists" />
                  </BarChart>
                </ResponsiveContainer>
              </Card>
              <div className="space-y-2">
                {topScorers.length === 0
                  ? <EmptyState icon="⚽" title="No goals scored yet" />
                  : topScorers.map((s, i) => <TopScorerRow key={s._id} stat={s} rank={i + 1} />)
                }
              </div>
            </div>
          )}

          {/* Assists Tab */}
          {activeTab === 'assists' && (
            <div className="space-y-2">
              {topAssists.length === 0
                ? <EmptyState icon="🎯" title="No assists recorded yet" />
                : topAssists.map((s, i) => (
                  <div key={s._id} className={clsx(
                    'flex items-center gap-4 px-4 py-3 rounded-xl border',
                    i === 0 ? 'bg-field-400/5 border-field-400/20' : 'border-white/5 bg-pitch-800/40'
                  )}>
                    <span className={clsx('text-sm font-bold w-6 text-center', i === 0 ? 'text-gold-400' : 'text-slate-500')}>
                      {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}
                    </span>
                    {s.playerId?.photo ? <img src={s.playerId.photo} className="w-9 h-9 rounded-xl object-cover" /> : <div className="w-9 h-9 rounded-xl bg-pitch-600 flex items-center justify-center text-xs text-slate-400">{s.playerId?.jerseyNumber || '?'}</div>}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-white truncate">{s.playerId?.firstName} {s.playerId?.lastName}</p>
                      <p className="text-xs text-slate-500">{s.teamId?.name}</p>
                    </div>
                    <div className="text-center min-w-16">
                      <p className="font-display font-black text-2xl text-field-400">{s.stats?.assists}</p>
                      <p className="text-[9px] text-slate-600 uppercase">Assists</p>
                    </div>
                    <div className="text-center min-w-16">
                      <p className="font-display font-black text-xl text-ember-400">{s.stats?.goals}</p>
                      <p className="text-[9px] text-slate-600 uppercase">Goals</p>
                    </div>
                  </div>
                ))
              }
            </div>
          )}
        </>
      )}
    </div>
  );
};
