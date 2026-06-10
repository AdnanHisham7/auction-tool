import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Calendar, MapPin, Clock, ChevronRight, Plus, Zap, Filter } from 'lucide-react';
import { fixtureApi, tournamentApi, playerApi, teamApi } from '../../services/api';
import { Match, Tournament } from '../../types';
import { RootState } from '../../store';
import { Button, Badge, Card, Skeleton, EmptyState, Modal, Input, Select, StatCard } from '../../components/ui';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format, isPast, isFuture, isToday } from 'date-fns';
import { toast } from 'sonner';
import { clsx } from 'clsx';

const statusColor: Record<string, any> = {
  scheduled: 'blue', live: 'red', completed: 'green', postponed: 'yellow', cancelled: 'gray', walkover: 'gray',
};

const stageLabel: Record<string, string> = {
  group_stage: 'Group Stage', league: 'League', round_of_32: 'Round of 32',
  round_of_16: 'Round of 16', quarter_final: 'Quarter Final',
  semi_final: 'Semi Final', third_place: '3rd Place', final: 'Final',
};

// ======================== Match Card ========================
const MatchCard: React.FC<{ match: Match; isAdmin?: boolean; onUpdate?: () => void }> = ({ match, isAdmin, onUpdate }) => {
  const [showResultModal, setShowResultModal] = useState(false);
  const home = match.homeTeamId as any;
  const away = match.awayTeamId as any;
  const isLive = match.status === 'live';
  const isCompleted = match.status === 'completed';

  return (
    <>
      <Card className={clsx('overflow-hidden transition-all', isLive && 'border-ember-400/30 shadow-lg shadow-ember-400/10')}>
        {isLive && (
          <div className="bg-ember-400 px-4 py-1 flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            <span className="text-xs font-black text-white uppercase tracking-wider">Live</span>
          </div>
        )}
        <div className="p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Badge variant={statusColor[match.status] || 'gray'} size="sm">{stageLabel[match.stage] || match.stage}</Badge>
              {match.matchday && <span className="text-[10px] text-slate-600">MD {match.matchday}</span>}
              {match.groupName && <span className="text-[10px] text-slate-600">{match.groupName}</span>}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Clock className="w-3 h-3" />
              {format(new Date(match.scheduledAt), 'HH:mm')}
            </div>
          </div>

          {/* Match teams and score */}
          <div className="flex items-center gap-4">
            <div className="flex-1 text-right">
              <p className="font-bold text-white text-base">{home?.name}</p>
              <div className="flex items-center justify-end gap-1.5 mt-0.5">
                {home?.logo ? <img src={home.logo} className="w-4 h-4 rounded object-contain" /> : <div className="w-4 h-4 rounded" style={{ backgroundColor: home?.primaryColor || '#666' }} />}
                <p className="text-xs text-slate-500">{home?.shortName}</p>
              </div>
            </div>

            <div className="flex-shrink-0 text-center min-w-20">
              {isCompleted ? (
                <div>
                  <p className="font-display font-black text-2xl text-white">
                    {match.result?.homeScore} - {match.result?.awayScore}
                  </p>
                  {match.result?.penaltyShootout && (
                    <p className="text-[10px] text-slate-500">({match.result.homePenaltyScore}-{match.result.awayPenaltyScore} pens)</p>
                  )}
                </div>
              ) : isLive ? (
                <div className="bg-ember-400/10 border border-ember-400/30 rounded-xl px-4 py-1">
                  <p className="font-display font-black text-2xl text-ember-400">LIVE</p>
                </div>
              ) : (
                <div>
                  <p className="font-display font-black text-xl text-slate-600">VS</p>
                  <p className="text-[10px] text-volt-400">{format(new Date(match.scheduledAt), 'MMM d')}</p>
                </div>
              )}
            </div>

            <div className="flex-1">
              <p className="font-bold text-white text-base">{away?.name}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                {away?.logo ? <img src={away.logo} className="w-4 h-4 rounded object-contain" /> : <div className="w-4 h-4 rounded" style={{ backgroundColor: away?.primaryColor || '#666' }} />}
                <p className="text-xs text-slate-500">{away?.shortName}</p>
              </div>
            </div>
          </div>

          {/* Match events preview */}
          {isCompleted && match.events?.length > 0 && (
            <div className="mt-3 pt-3 border-t border-white/5 flex flex-wrap gap-1.5">
              {match.events.filter(e => e.type === 'goal' || e.type === 'penalty_goal').slice(0, 5).map((e, i) => (
                <span key={i} className="text-[10px] text-slate-400 bg-pitch-800 px-2 py-0.5 rounded-full">
                  ⚽ {e.playerName} {e.minute}'
                </span>
              ))}
              {match.events.filter(e => e.type === 'yellow_card').slice(0, 3).map((e, i) => (
                <span key={i} className="text-[10px] text-volt-400 bg-pitch-800 px-2 py-0.5 rounded-full">
                  🟨 {e.playerName} {e.minute}'
                </span>
              ))}
            </div>
          )}

          {/* Venue */}
          {match.venue && (
            <div className="flex items-center gap-1.5 mt-2 text-[10px] text-slate-600">
              <MapPin className="w-3 h-3" />
              {match.venue}
            </div>
          )}

          {/* Admin actions */}
          {isAdmin && (
            <div className="mt-3 pt-3 border-t border-white/5 flex gap-2">
              {match.status === 'scheduled' && (
                <Button size="xs" variant="secondary" onClick={async () => {
                  try {
                    await fixtureApi.setLive(match._id);
                    toast.success('Match set to live');
                    onUpdate?.();
                  } catch (err: any) {
                    toast.error(err.response?.data?.message || 'Failed');
                  }
                }}>
                  Start Match
                </Button>
              )}
              {(match.status === 'live' || match.status === 'scheduled') && (
                <Button size="xs" onClick={() => setShowResultModal(true)}>Enter Result</Button>
              )}
            </div>
          )}
        </div>
      </Card>

      <EnterResultModal
        isOpen={showResultModal}
        onClose={() => setShowResultModal(false)}
        match={match}
        onSaved={() => { setShowResultModal(false); onUpdate?.(); }}
      />
    </>
  );
};

// ======================== Enter Result Modal ========================
const resultSchema = z.object({
  homeScore: z.number().min(0),
  awayScore: z.number().min(0),
  extraTime: z.boolean().optional(),
  penaltyShootout: z.boolean().optional(),
  homePenaltyScore: z.number().min(0).optional(),
  awayPenaltyScore: z.number().min(0).optional(),
  referee: z.string().optional(),
  attendance: z.number().min(0).optional(),
});

type ResultForm = z.infer<typeof resultSchema>;

const EnterResultModal: React.FC<{ isOpen: boolean; onClose: () => void; match: Match; onSaved: () => void }> = ({
  isOpen, onClose, match, onSaved,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [events, setEvents] = useState<Array<{ type: string; minute: number; teamId: string; playerName: string; secondaryPlayerName?: string }>>([]);
  const { register, handleSubmit, watch, formState: { errors } } = useForm<ResultForm>({
    resolver: zodResolver(resultSchema),
    defaultValues: { homeScore: 0, awayScore: 0 },
  });
  const penaltyShootout = watch('penaltyShootout');
  const home = match.homeTeamId as any;
  const away = match.awayTeamId as any;

  const onSubmit = async (data: ResultForm) => {
    setIsLoading(true);
    try {
      await fixtureApi.updateResult(match._id, { ...data, events });
      toast.success('Result saved!');
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save result');
    } finally {
      setIsLoading(false);
    }
  };

  const addEvent = () => {
    setEvents(prev => [...prev, { type: 'goal', minute: 45, teamId: home?._id || '', playerName: '' }]);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Enter Match Result" size="lg">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="bg-pitch-900 rounded-xl p-4">
          <div className="flex items-center justify-around">
            <div className="text-center">
              <p className="font-bold text-white">{home?.name}</p>
              <Input type="number" min={0} className="w-20 text-center text-2xl font-display" error={errors.homeScore?.message} {...register('homeScore', { valueAsNumber: true })} />
            </div>
            <span className="text-slate-500 text-2xl font-mono">-</span>
            <div className="text-center">
              <p className="font-bold text-white">{away?.name}</p>
              <Input type="number" min={0} className="w-20 text-center text-2xl font-display" error={errors.awayScore?.message} {...register('awayScore', { valueAsNumber: true })} />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" {...register('extraTime')} className="rounded" />
            <span className="text-sm text-slate-300">Extra Time</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" {...register('penaltyShootout')} className="rounded" />
            <span className="text-sm text-slate-300">Penalty Shootout</span>
          </label>
        </div>

        {penaltyShootout && (
          <div className="grid grid-cols-2 gap-4">
            <Input label={`${home?.name} Penalties`} type="number" min={0} {...register('homePenaltyScore', { valueAsNumber: true })} />
            <Input label={`${away?.name} Penalties`} type="number" min={0} {...register('awayPenaltyScore', { valueAsNumber: true })} />
          </div>
        )}

        {/* Match events */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <p className="section-title">Match Events</p>
            <Button type="button" size="xs" variant="secondary" onClick={addEvent} icon={<Plus className="w-3 h-3" />}>Add Event</Button>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {events.map((event, i) => (
              <div key={i} className="grid grid-cols-4 gap-2 bg-pitch-800 p-2 rounded-xl">
                <select className="input text-xs" value={event.type} onChange={(e) => {
                  const updated = [...events]; updated[i].type = e.target.value; setEvents(updated);
                }}>
                  <option value="goal">⚽ Goal</option>
                  <option value="penalty_goal">🎯 Penalty Goal</option>
                  <option value="own_goal">🙈 Own Goal</option>
                  <option value="yellow_card">🟨 Yellow Card</option>
                  <option value="red_card">🟥 Red Card</option>
                </select>
                <input type="number" className="input text-xs" placeholder="Min" value={event.minute} onChange={(e) => {
                  const updated = [...events]; updated[i].minute = Number(e.target.value); setEvents(updated);
                }} />
                <select className="input text-xs" value={event.teamId} onChange={(e) => {
                  const updated = [...events]; updated[i].teamId = e.target.value; setEvents(updated);
                }}>
                  <option value={home?._id}>{home?.shortName}</option>
                  <option value={away?._id}>{away?.shortName}</option>
                </select>
                <input className="input text-xs" placeholder="Player name" value={event.playerName} onChange={(e) => {
                  const updated = [...events]; updated[i].playerName = e.target.value; setEvents(updated);
                }} />
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input label="Referee" placeholder="Referee name" {...register('referee')} />
          <Input label="Attendance" type="number" min={0} placeholder="0" {...register('attendance', { valueAsNumber: true })} />
        </div>

        <div className="flex gap-3 pt-2">
          <Button type="submit" isLoading={isLoading} className="flex-1">Save Result</Button>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
};

// ======================== Fixtures Page ========================
export const FixturesPage: React.FC = () => {
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [selectedTournament, setSelectedTournament] = useState('');
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterStage, setFilterStage] = useState('');
  const [showGenModal, setShowGenModal] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const { user } = useSelector((s: RootState) => s.auth);
  const isAdmin = user?.role === 'association' || user?.role === 'super_admin';

  useEffect(() => {
    const fn = isAdmin ? tournamentApi.list : tournamentApi.listPublic;
    fn({ limit: 100 }).then(r => {
      setTournaments(r.data.data);
      if (r.data.data[0]) setSelectedTournament(r.data.data[0]._id);
    }).catch(() => {});
  }, [isAdmin]);

  const load = useCallback(async () => {
    if (!selectedTournament) return;
    setLoading(true);
    try {
      const res = await fixtureApi.listByTournament(selectedTournament, { status: filterStatus, stage: filterStage, page, limit: 20 });
      setMatches(res.data.data);
      setTotal(res.data.meta?.total || 0);
    } catch { toast.error('Failed to load fixtures'); }
    finally { setLoading(false); }
  }, [selectedTournament, filterStatus, filterStage, page]);

  useEffect(() => { load(); }, [load]);

  // Group matches by date
  const grouped = matches.reduce((acc: Record<string, Match[]>, m) => {
    const dateKey = format(new Date(m.scheduledAt), 'yyyy-MM-dd');
    if (!acc[dateKey]) acc[dateKey] = [];
    acc[dateKey].push(m);
    return acc;
  }, {});

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <p className="section-title mb-1">Schedule</p>
          <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">Fixtures</h1>
          <p className="text-sm text-slate-500 mt-0.5">{total} matches scheduled</p>
        </div>
        {isAdmin && (
          <Button icon={<Plus className="w-4 h-4" />} onClick={() => setShowGenModal(true)}>Generate Fixtures</Button>
        )}
      </div>

      {/* Filters */}
      <Card className="p-4 flex flex-wrap gap-3">
        {tournaments.length > 0 && (
          <select className="input min-w-56" value={selectedTournament} onChange={e => { setSelectedTournament(e.target.value); setPage(1); }}>
            <option value="">Select Tournament</option>
            {tournaments.map(t => <option key={t._id} value={t._id}>{t.name}</option>)}
          </select>
        )}
        <select className="input min-w-36" value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(1); }}>
          <option value="">All Statuses</option>
          {['scheduled','live','completed','postponed','cancelled'].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="input min-w-40" value={filterStage} onChange={e => { setFilterStage(e.target.value); setPage(1); }}>
          <option value="">All Stages</option>
          {Object.entries(stageLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Card>

      {/* Live matches banner */}
      {matches.some(m => m.status === 'live') && (
        <div className="bg-ember-400/10 border border-ember-400/30 rounded-2xl p-3 flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-ember-400 animate-pulse" />
          <span className="text-sm text-ember-400 font-semibold">{matches.filter(m => m.status === 'live').length} match(es) live right now</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3"><Skeleton className="h-32" count={5} /></div>
      ) : matches.length === 0 ? (
        <EmptyState icon="📅" title="No fixtures found" description={selectedTournament ? "No matches for selected filters" : "Select a tournament"} action={isAdmin && selectedTournament ? <Button onClick={() => setShowGenModal(true)}>Generate Fixtures</Button> : undefined} />
      ) : (
        <div className="space-y-6">
          {Object.entries(grouped).sort(([a], [b]) => new Date(a).getTime() - new Date(b).getTime()).map(([date, dayMatches]) => (
            <div key={date}>
              <div className="flex items-center gap-3 mb-3">
                <div className={clsx('px-3 py-1 rounded-full text-xs font-bold', isToday(new Date(date)) ? 'bg-volt-400 text-pitch-900' : isPast(new Date(date)) ? 'bg-pitch-700 text-slate-400' : 'bg-pitch-700 text-slate-300')}>
                  {isToday(new Date(date)) ? 'TODAY' : format(new Date(date), 'EEE, MMM d')}
                </div>
                <div className="flex-1 h-px bg-white/5" />
                <span className="text-xs text-slate-600">{dayMatches.length} match{dayMatches.length !== 1 ? 'es' : ''}</span>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {dayMatches.map(m => <MatchCard key={m._id} match={m} isAdmin={isAdmin} onUpdate={load} />)}
              </div>
            </div>
          ))}
        </div>
      )}

      {total > 20 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>← Prev</Button>
          <span className="text-sm text-slate-400">Page {page} of {Math.ceil(total / 20)}</span>
          <Button variant="secondary" size="sm" disabled={page >= Math.ceil(total / 20)} onClick={() => setPage(p => p + 1)}>Next →</Button>
        </div>
      )}

      {/* Generate fixtures modal */}
      <GenerateFixturesModal isOpen={showGenModal} onClose={() => setShowGenModal(false)} tournaments={tournaments} selectedTournamentId={selectedTournament} onGenerated={load} />
    </div>
  );
};

const GenerateFixturesModal: React.FC<{ isOpen: boolean; onClose: () => void; tournaments: any[]; selectedTournamentId: string; onGenerated: () => void }> = ({
  isOpen, onClose, tournaments, selectedTournamentId, onGenerated,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [tournamentId, setTournamentId] = useState(selectedTournamentId);
  const [startDate, setStartDate] = useState('');
  const [venue, setVenue] = useState('');
  const [genType, setGenType] = useState<'group-stage' | 'league'>('group-stage');
  const [teams, setTeams] = useState<any[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(false);

  useEffect(() => {
    setTournamentId(selectedTournamentId);
  }, [selectedTournamentId]);

  // Load teams when tournament changes
  useEffect(() => {
    if (!tournamentId) { setTeams([]); return; }
    setTeamsLoading(true);
    teamApi.listByTournament(tournamentId)
      .then((r: any) => setTeams(r.data.data || []))
      .catch(() => setTeams([]))
      .finally(() => setTeamsLoading(false));
  }, [tournamentId]);

  const confirmedTeams = teams.filter((t: any) => t.isConfirmed);
  const effectiveTeams = confirmedTeams.length >= 2 ? confirmedTeams : teams;

 const handleGenerate = async () => {
  if (!tournamentId || !startDate) { toast.error('Fill in all required fields'); return; }
  if (effectiveTeams.length < 2) { toast.error('Need at least 2 teams to generate fixtures'); return; }
  
  // Find the selected tournament object to check its formatting structure
  const currentTournament = tournaments.find(t => t._id === tournamentId);
  const isLeagueFormat = currentTournament?.format === 'franchise_league' || currentTournament?.leagueConfig;

  setIsLoading(true);
  try {
    // Dynamically choose correct routing path
    // const fn = isLeagueFormat ? fixtureApi.generateLeague : fixtureApi.generateGroupStage;
    const fn = fixtureApi.generateGroupStage;
    
    const res = await fn({ tournamentId, startDate: new Date(startDate).toISOString(), defaultVenue: venue });
    toast.success(`${res.data.data.length} fixtures generated!`);
    onGenerated();
    onClose();
  } catch (err: any) {
    toast.error(err.response?.data?.message || 'Failed to generate fixtures');
  } finally {
    setIsLoading(false);
  }
};

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Generate Fixtures" size="md">
      <div className="space-y-4">
        <Select label="Tournament" options={tournaments.map(t => ({ value: t._id, label: t.name }))} value={tournamentId} onChange={(e: any) => setTournamentId(e.target.value)} />
        <div className="flex gap-3">
          {(['group-stage', 'league'] as const).map(type => (
            <button key={type} onClick={() => setGenType(type)}
              className={clsx('flex-1 py-3 rounded-xl border text-sm font-semibold transition-all',
                genType === type ? 'border-volt-400/50 bg-volt-400/10 text-volt-400' : 'border-white/10 text-slate-400 hover:border-white/20'
              )}>
              {type === 'group-stage' ? '⊞ Group Stage' : '◉ League'}
            </button>
          ))}
        </div>

        {/* Teams preview */}
        {tournamentId && (
          <div className="bg-pitch-800 rounded-xl p-3">
            <p className="text-xs font-semibold text-slate-400 mb-2">
              Teams to be included {teamsLoading ? '(loading...)' : `(${effectiveTeams.length})`}
            </p>
            {teamsLoading ? (
              <div className="h-8 animate-pulse bg-pitch-700 rounded" />
            ) : effectiveTeams.length === 0 ? (
              <p className="text-xs text-ember-400">No teams found for this tournament. Register teams first.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {effectiveTeams.map((t: any) => (
                  <span key={t._id} className="text-[10px] font-semibold bg-pitch-700 text-slate-300 px-2 py-0.5 rounded-full border border-white/10">
                    {t.name}
                  </span>
                ))}
              </div>
            )}
            {confirmedTeams.length === 0 && teams.length > 0 && (
              <p className="text-[10px] text-amber-400 mt-1.5">Note: No confirmed teams found — using all {teams.length} registered teams.</p>
            )}
          </div>
        )}

        <Input label="Start Date" type="date" value={startDate} onChange={(e: any) => setStartDate(e.target.value)} />
        <Input label="Default Venue" placeholder="Stadium name" value={venue} onChange={(e: any) => setVenue(e.target.value)} />
        <div className="flex gap-3 pt-2">
          <Button className="flex-1" isLoading={isLoading} onClick={handleGenerate} disabled={effectiveTeams.length < 2}>
            Generate {effectiveTeams.length >= 2 ? `(${effectiveTeams.length} teams)` : ''}
          </Button>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </Modal>
  );
};

// ======================== Public QR Registration Page ========================
export const PublicRegistrationPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [regNumber, setRegNumber] = useState('');

  useEffect(() => {
    if (!slug) return;
    tournamentApi.getBySlug(slug).then(r => setTournament(r.data.data)).catch(() => {}).finally(() => setLoading(false));
  }, [slug]);

  const regSchema = z.object({
    firstName: z.string().min(2),
    lastName: z.string().min(2),
    dateOfBirth: z.string().min(1),
    position: z.enum(['GK','CB','RB','LB','RWB','LWB','DMF','CMF','AMF','RMF','LMF','CF','SS','RWF','LWF']),
    category: z.enum(['A','B','C','D','icon','emerging']).default('C'),
    basePrice: z.number().min(0),
    nationality: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
  });

  type RegForm = z.infer<typeof regSchema>;

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegForm>({
    resolver: zodResolver(regSchema),
    defaultValues: { category: 'C', basePrice: 10000 },
  });

  const onSubmit = async (data: RegForm) => {
    try {
      const res = await playerApi.registerViaQR(slug!, data as any);
      setRegNumber(res.data.data.registrationNumber);
      setSubmitted(true);
      toast.success('Registration successful!');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Registration failed');
    }
  };

  if (loading) return <div className="min-h-screen bg-pitch-900 flex items-center justify-center"><div className="w-8 h-8 border-2 border-volt-400/30 border-t-volt-400 rounded-full animate-spin" /></div>;

  if (!tournament) return (
    <div className="min-h-screen bg-pitch-900 flex items-center justify-center p-4">
      <div className="text-center"><p className="text-xl text-white">Tournament not found</p></div>
    </div>
  );

  return (
    <div className="min-h-screen bg-pitch-900 py-8 px-4">
      <div className="max-w-lg mx-auto">
        {/* Tournament header */}
        <div className="text-center mb-8">
          {tournament.logo && <img src={tournament.logo} className="w-20 h-20 rounded-2xl mx-auto mb-4 object-contain bg-white/5 p-2" />}
          <p className="text-slate-500 text-sm uppercase tracking-widest mb-1">Player Registration</p>
          <h1 className="font-display font-black text-white text-3xl uppercase">{tournament.name}</h1>
          <div className="flex items-center justify-center gap-3 mt-2">
            <Badge variant="blue">{tournament.format.replace('_', ' ')}</Badge>
            <span className="text-xs text-slate-500">Reg. deadline: {format(new Date(tournament.registrationDeadline), 'MMM d, yyyy')}</span>
          </div>
        </div>

        {submitted ? (
          <Card className="p-8 text-center">
            <div className="w-16 h-16 bg-field-400/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <span className="text-3xl">✅</span>
            </div>
            <h2 className="font-display font-black text-white text-2xl uppercase mb-2">Registered!</h2>
            <p className="text-slate-400 mb-4">Your registration number:</p>
            <div className="bg-pitch-800 border border-white/10 rounded-xl px-6 py-4 font-mono text-lg text-volt-400 font-bold mb-4">{regNumber}</div>
            <p className="text-xs text-slate-500">Save this number — you'll need it for check-ins and identification</p>
          </Card>
        ) : (
          <Card className="p-6">
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <Input label="First Name" placeholder="John" error={errors.firstName?.message} {...register('firstName')} />
                <Input label="Last Name" placeholder="Doe" error={errors.lastName?.message} {...register('lastName')} />
              </div>
              <Input label="Date of Birth" type="date" error={errors.dateOfBirth?.message} {...register('dateOfBirth')} />
              <div className="grid grid-cols-2 gap-4">
                <Select
                  label="Position"
                  options={[
                    { value: 'GK', label: 'Goalkeeper (GK)' },
                    { value: 'CB', label: 'Centre Back (CB)' },
                    { value: 'RB', label: 'Right Back (RB)' },
                    { value: 'LB', label: 'Left Back (LB)' },
                    { value: 'DMF', label: 'Def. Mid (DMF)' },
                    { value: 'CMF', label: 'Central Mid (CMF)' },
                    { value: 'AMF', label: 'Attack. Mid (AMF)' },
                    { value: 'RWF', label: 'Right Wing (RWF)' },
                    { value: 'LWF', label: 'Left Wing (LWF)' },
                    { value: 'CF', label: 'Centre Fwd (CF)' },
                  ]}
                  error={errors.position?.message}
                  {...register('position')}
                />
                <Select
                  label="Category"
                  options={[
                    { value: 'icon', label: 'Icon' },
                    { value: 'A', label: 'Category A' },
                    { value: 'B', label: 'Category B' },
                    { value: 'C', label: 'Category C' },
                    { value: 'D', label: 'Category D' },
                    { value: 'emerging', label: 'Emerging' },
                  ]}
                  {...register('category')}
                />
              </div>
              <Input label="Base Price (₹)" type="number" min={0} error={errors.basePrice?.message} {...register('basePrice', { valueAsNumber: true })} />
              <Input label="Nationality" placeholder="e.g. Indian" {...register('nationality')} />
              <Input label="Email (for confirmation)" type="email" placeholder="you@email.com" {...register('email')} />
              <Input label="Phone" type="tel" placeholder="+91 9876543210" {...register('phone')} />
              <Button type="submit" className="w-full" size="lg" isLoading={isSubmitting}>Complete Registration</Button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
};
