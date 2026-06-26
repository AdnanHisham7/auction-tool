import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Shield, Users, Trophy, TrendingUp, Crown, Edit, Upload, Plus } from 'lucide-react';
import { teamApi, tournamentApi, statsApi } from '../../services/api';
import { RootState } from '../../store';
import { Button, Badge, Card, Skeleton, EmptyState, Modal, Input, Select, StatCard, ColorPicker } from '../../components/ui';
import { toast } from 'sonner';
import { clsx } from 'clsx';
import { format } from 'date-fns';
import { associationApi } from '@/services/api';

// ======================== Teams List Page ========================
export const TeamsPage: React.FC = () => {
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const { user } = useSelector((s: RootState) => s.auth);
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);
  const navigate = useNavigate();
  const isAdmin = user?.role === 'association' || user?.role === 'super_admin';

  const selectedTournament = activeTournament?._id || '';

  useEffect(() => {
    if (isAdmin) {
      tournamentApi.list({})
        .then(res => setTournaments(res.data.data || []))
        .catch(() => toast.error('Failed to load tournaments list context'));
    } else if (activeTournament) {
      setTournaments([activeTournament]);
    }
  }, [isAdmin, activeTournament]);

  const load = useCallback(async () => {
    if (!selectedTournament) return;
    setLoading(true);
    try {
      const res = await teamApi.listByTournament(selectedTournament);
      setTeams(res.data.data);
    } catch { toast.error('Failed to load teams'); }
    finally { setLoading(false); }
  }, [selectedTournament]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between">
        <div>
          <p className="section-title mb-1">Management</p>
          <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">Teams</h1>
          <p className="text-sm text-slate-500 mt-0.5">{teams.length} teams</p>
        </div>
        {(user?.role === 'manager' || isAdmin) && (
          <Button icon={<Plus className="w-4 h-4" />} onClick={() => setShowCreate(true)}>Create Team</Button>
        )}
      </div>

      {/* Active Tournament Banner */}
      {!activeTournament ? (
        <div className="bg-amber-400/10 border border-amber-400/20 rounded-xl px-4 py-3 flex items-center gap-3">
          <span className="text-amber-400 text-sm">⚠️</span>
          <p className="text-sm text-amber-400">No tournament selected. Go to <a href="/app/tournaments" className="underline font-bold">Tournaments</a> and click <strong>"Set Active"</strong> to view teams.</p>
        </div>
      ) : (
        <div className="bg-volt-400/10 border border-volt-400/20 rounded-xl px-4 py-2.5 flex items-center gap-3">
          <span className="text-volt-400 text-sm font-bold">🛡️</span>
          <p className="text-sm text-volt-400">Showing teams for: <strong>{activeTournament.name}</strong></p>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <Skeleton className="h-48" count={6} />
        </div>
      ) : teams.length === 0 ? (
        <EmptyState icon="🛡️" title="No teams yet" description="Teams are created when managers register for a tournament" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.map(team => (
            <TeamCard key={team._id} team={team} onClick={() => navigate(`/app/teams/${team._id}`)} />
          ))}
        </div>
      )}

      {showCreate && (
        <CreateTeamModal
          isOpen={showCreate}
          onClose={() => setShowCreate(false)}
          tournaments={tournaments}
          onCreated={load}
          defaultTournamentId={selectedTournament}
        />
      )}
    </div>
  );
};

// ======================== Team Card ========================
const TeamCard: React.FC<{ team: any; onClick: () => void }> = ({ team, onClick }) => {
  const manager = team.managerId as any;
  const gd = team.stats.goalsFor - team.stats.goalsAgainst;

  return (
    <Card className="overflow-hidden cursor-pointer group" hover glow onClick={onClick}>
      {/* Color bar */}
      <div className="h-1.5" style={{ background: `linear-gradient(90deg, ${team.primaryColor}, ${team.secondaryColor})` }} />

      <div className="p-5">
        <div className="flex items-start justify-between mb-4">
          <div className="flex items-center gap-3">
            {team.logo ? (
              <img src={team.logo} className="w-12 h-12 rounded-xl object-contain bg-white/5 p-1" />
            ) : (
              <div className="w-12 h-12 rounded-xl flex items-center justify-center text-sm font-display font-black" style={{ backgroundColor: team.primaryColor + '20', color: team.primaryColor }}>
                {team.shortName}
              </div>
            )}
            <div>
              <h3 className="font-display font-black text-white text-lg uppercase leading-tight group-hover:text-volt-400 transition-colors">{team.name}</h3>
              {team.groupName && <p className="text-xs text-slate-500">{team.groupName}</p>}
            </div>
          </div>
          {team.isConfirmed && <Badge variant="green" size="sm">Confirmed</Badge>}
        </div>

        {/* Manager */}
        {manager && (
          <div className="flex items-center gap-2 mb-4 bg-pitch-800 rounded-xl p-2">
            <div className="w-7 h-7 rounded-lg bg-pitch-600 flex items-center justify-center text-xs font-bold text-volt-400">
              {manager.firstName?.[0]}{manager.lastName?.[0]}
            </div>
            <div>
              <p className="text-xs font-semibold text-white">{manager.firstName} {manager.lastName}</p>
              <p className="text-[10px] text-slate-500">Manager</p>
            </div>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="bg-pitch-800 rounded-lg p-2">
            <p className="font-display text-field-400 text-lg leading-none">{team.stats.wins}</p>
            <p className="text-[9px] text-slate-600 uppercase">W</p>
          </div>
          <div className="bg-pitch-800 rounded-lg p-2">
            <p className="font-display text-volt-400 text-lg leading-none">{team.stats.draws}</p>
            <p className="text-[9px] text-slate-600 uppercase">D</p>
          </div>
          <div className="bg-pitch-800 rounded-lg p-2">
            <p className="font-display text-ember-400 text-lg leading-none">{team.stats.losses}</p>
            <p className="text-[9px] text-slate-600 uppercase">L</p>
          </div>
          <div className="bg-pitch-800 rounded-lg p-2">
            <p className={clsx('font-display text-lg leading-none', team.stats.points >= 9 ? 'text-volt-400' : 'text-slate-300')}>{team.stats.points}</p>
            <p className="text-[9px] text-slate-600 uppercase">Pts</p>
          </div>
        </div>

        {/* Squad size & budget */}
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-white/5 text-xs">
          <span className="text-slate-500 flex items-center gap-1"><Users className="w-3 h-3" />{team.squadSize} players</span>
          {team.budget.initial > 0 && (
            <span className="text-field-400 font-mono font-bold">₹{team.budget.remaining?.toLocaleString()} left</span>
          )}
        </div>
      </div>
    </Card>
  );
};

// ======================== Create Team Modal ========================
// ======================== Create Team Modal ========================
const CreateTeamModal: React.FC<{
  isOpen: boolean; onClose: () => void; tournaments: any[];
  onCreated: () => void; defaultTournamentId?: string;
}> = ({ isOpen, onClose, tournaments, onCreated, defaultTournamentId }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [managers, setManagers] = useState<any[]>([]);
  
  const { user } = useSelector((s: RootState) => s.auth);
  const isAdmin = user?.role === 'association' || user?.role === 'super_admin';

  const [form, setForm] = useState({
    name: '', 
    shortName: '', 
    tournamentId: defaultTournamentId || '',
    primaryColor: '#ccff00', 
    secondaryColor: '#1a1a2e',
    homeVenue: '', 
    associationId: '',
    // Manager assignment states
    managerId: '',
    isNewManager: false,
    newManager: {
      email: '',
      firstName: '',
      lastName: '',
    }
  });

  // Fetch managers dynamically if current user is an admin profile
  useEffect(() => {
    if (isAdmin) {
      associationApi.getManagers() 
        .then((res: any) => setManagers(res.data.data))
        .catch(() => toast.error('Failed to load active managers list'));
    }
  }, [isAdmin]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.shortName || !form.tournamentId) {
      toast.error('Fill in required fields');
      return;
    }

    if (isAdmin) {
      if (!form.isNewManager && !form.managerId) {
        toast.error('Please assign an existing manager or construct a new profile');
        return;
      }
      if (form.isNewManager && (!form.newManager.email || !form.newManager.firstName || !form.newManager.lastName)) {
        toast.error('Please complete all fields for the new manager profile');
        return;
      }
    }

    const tournament = tournaments.find(t => t._id === form.tournamentId);
    setIsLoading(true);
    
    try {
      const rawAssoc = tournament?.associationId;
      const associationId: string | undefined = typeof rawAssoc === 'string' ? rawAssoc : (rawAssoc as any)?._id;

      const payload = {
        ...form,
        associationId,
      };

      await teamApi.create(payload);
      toast.success('Team created successfully!');
      onCreated();
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to complete team generation context');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Create Team" size="md">
      <form onSubmit={handleSubmit} className="space-y-4 max-h-[80vh] overflow-y-auto pr-1">
        <Select
          label="Tournament"
          options={tournaments.map(t => ({ value: t._id, label: t.name }))}
          value={form.tournamentId}
          onChange={(e: any) => setForm(f => ({ ...f, tournamentId: e.target.value }))}
          placeholder="Select tournament"
        />
        
        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Team Name" placeholder="FC Champions"
            value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
          />
          <Input
            label="Short Name (max 5)" placeholder="FCC" maxLength={5}
            value={form.shortName} onChange={(e) => setForm(f => ({ ...f, shortName: e.target.value.toUpperCase() }))}
          />
        </div>

        <Input
          label="Home Venue" placeholder="City Stadium"
          value={form.homeVenue} onChange={(e) => setForm(f => ({ ...f, homeVenue: e.target.value }))}
        />

        {/* ================= Exclusive Association Manager UI Segment ================= */}
        {isAdmin && (
          <div className="border border-white/5 bg-pitch-900 rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Manager Setup</label>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-1.5 text-xs text-white cursor-pointer select-none">
                  <input 
                    type="radio" 
                    name="managerType" 
                    checked={!form.isNewManager} 
                    onChange={() => setForm(f => ({ ...f, isNewManager: false }))}
                    className="accent-volt-400"
                  />
                  Existing
                </label>
                <label className="flex items-center gap-1.5 text-xs text-white cursor-pointer select-none">
                  <input 
                    type="radio" 
                    name="managerType" 
                    checked={form.isNewManager} 
                    onChange={() => setForm(f => ({ ...f, isNewManager: true }))}
                    className="accent-volt-400"
                  />
                  New Profile
                </label>
              </div>
            </div>

            {!form.isNewManager ? (
              <Select
                label="Assign Manager"
                options={managers.map(m => ({ value: m._id, label: `${m.firstName} ${m.lastName} (${m.email})` }))}
                value={form.managerId}
                onChange={(e: any) => setForm(f => ({ ...f, managerId: e.target.value }))}
                placeholder="Choose from existing managers"
              />
            ) : (
              <div className="space-y-3 pt-1 border-t border-white/5 animate-fade-in">
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="First Name" placeholder="John"
                    value={form.newManager.firstName} 
                    onChange={(e) => setForm(f => ({ ...f, newManager: { ...f.newManager, firstName: e.target.value } }))}
                  />
                  <Input
                    label="Last Name" placeholder="Doe"
                    value={form.newManager.lastName} 
                    onChange={(e) => setForm(f => ({ ...f, newManager: { ...f.newManager, lastName: e.target.value } }))}
                  />
                </div>
                <Input
                  label="Email Address" type="email" placeholder="manager@domain.com"
                  value={form.newManager.email} 
                  onChange={(e) => setForm(f => ({ ...f, newManager: { ...f.newManager, email: e.target.value } }))}
                />
                <p className="text-[11px] text-slate-500 italic">
                  * System will auto-assign password credentials to default value: <strong className="text-volt-400 font-mono">manager@123</strong>
                </p>
              </div>
            )}
          </div>
        )}
        {/* ========================================================================= */}

        <ColorPicker
          label="Primary Color"
          value={form.primaryColor}
          onChange={(c) => setForm(f => ({ ...f, primaryColor: c }))}
        />
        <ColorPicker
          label="Secondary Color"
          value={form.secondaryColor}
          onChange={(c) => setForm(f => ({ ...f, secondaryColor: c }))}
          presets={['#1a1a2e', '#0d1117', '#1e3a8a', '#7f1d1d', '#065f46', '#3b0764']}
        />
        <div className="flex gap-3 pt-2">
          <Button type="submit" isLoading={isLoading} className="flex-1">Create Team</Button>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
};

// ======================== Team Detail Page ========================
export const TeamDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [team, setTeam] = useState<any>(null);
  const [teamStats, setTeamStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [editingCaptain, setEditingCaptain] = useState(false);
  const [captainId, setCaptainId] = useState('');
  const { user } = useSelector((s: RootState) => s.auth);
  const navigate = useNavigate();
  const fileRef = React.useRef<HTMLInputElement>(null);

  const isManager = user?.role === 'manager';
  const isAdmin = user?.role === 'association' || user?.role === 'super_admin';

  useEffect(() => {
    if (!id) return;
    Promise.all([
      teamApi.getById(id),
      statsApi.getTeamStats(id),
    ]).then(([tRes, sRes]) => {
      const teamData = tRes.data.data;
      setTeam(teamData);
      setTeamStats(sRes.data.data);

      // Extract the string ID from the populated object safely
      const capId = typeof teamData.captainId === 'object' ? teamData.captainId?._id : teamData.captainId;
      setCaptainId(capId || '');
    }).catch(() => toast.error('Failed to load team')).finally(() => setLoading(false));
  }, [id]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    setUploadingLogo(true);
    try {
      const res = await teamApi.uploadLogo(id, file);
      setTeam((t: any) => ({ ...t, logo: res.data.data.url }));
      toast.success('Logo updated!');
    } catch { toast.error('Failed to upload logo'); }
    finally { setUploadingLogo(false); }
  };

  const handleSetCaptain = async () => {
    if (!id || !captainId) return;
    try {
      await teamApi.update(id, { captainId });
      setTeam((t: any) => ({ ...t, captainId }));
      setEditingCaptain(false);
      toast.success('Captain updated!');
    } catch { toast.error('Failed to update captain'); }
  };

  if (loading) return <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  if (!team) return <EmptyState icon="❌" title="Team not found" />;

  const manager = team.managerId as any;
  const players = team.players as any[];
  const isOwner = isAdmin || (isManager && manager?._id === user?._id);

  return (
    <div className="space-y-6 animate-fade-in">
      <button onClick={() => navigate(-1)} className="text-slate-500 hover:text-white text-sm flex items-center gap-2 transition-colors">← Back</button>

      {/* Header card */}
      <Card className="overflow-hidden">
        <div className="h-2" style={{ background: `linear-gradient(90deg, ${team.primaryColor}, ${team.secondaryColor})` }} />
        <div className="p-6">
          <div className="flex items-start gap-5">
            {/* Logo */}
            <div className="relative flex-shrink-0">
              {team.logo ? (
                <img src={team.logo} className="w-20 h-20 rounded-2xl object-contain bg-white/5 p-1.5 border border-white/10" />
              ) : (
                <div className="w-20 h-20 rounded-2xl flex items-center justify-center text-xl font-display font-black border border-white/10" style={{ backgroundColor: team.primaryColor + '20', color: team.primaryColor }}>
                  {team.shortName}
                </div>
              )}
              {isOwner && (
                <button
                  onClick={() => fileRef.current?.click()}
                  className="absolute -bottom-1 -right-1 w-7 h-7 bg-pitch-700 border border-white/20 rounded-full flex items-center justify-center hover:bg-pitch-600 transition-colors"
                >
                  <Upload className="w-3 h-3 text-slate-400" />
                </button>
              )}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            </div>

            <div className="flex-1">
              <div className="flex items-start justify-between">
                <div>
                  <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">{team.name}</h1>
                  <p className="text-slate-500 mt-0.5">{team.shortName} · {team.groupName || 'No group assigned'}</p>
                  {team.homeVenue && <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1">📍 {team.homeVenue}</p>}
                </div>
                {team.isConfirmed && <Badge variant="green">Confirmed</Badge>}
              </div>

              {/* Manager */}
              {manager && (
                <div className="flex items-center gap-2 mt-3 bg-pitch-800 rounded-xl p-2.5 max-w-xs">
                  <div className="w-8 h-8 rounded-lg bg-pitch-600 flex items-center justify-center text-xs font-bold text-volt-400">
                    {manager.firstName?.[0]}{manager.lastName?.[0]}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">{manager.firstName} {manager.lastName}</p>
                    <p className="text-[10px] text-slate-500">Team Manager</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
        {[
          { label: 'Played', value: team.stats.matchesPlayed, color: 'text-ice-400' },
          { label: 'Won', value: team.stats.wins, color: 'text-field-400' },
          { label: 'Drawn', value: team.stats.draws, color: 'text-volt-400' },
          { label: 'Lost', value: team.stats.losses, color: 'text-ember-400' },
          { label: 'GF', value: team.stats.goalsFor, color: 'text-field-400' },
          { label: 'GA', value: team.stats.goalsAgainst, color: 'text-ember-400' },
          { label: 'GD', value: `${team.stats.goalsFor - team.stats.goalsAgainst > 0 ? '+' : ''}${team.stats.goalsFor - team.stats.goalsAgainst}`, color: team.stats.goalsFor >= team.stats.goalsAgainst ? 'text-field-400' : 'text-ember-400' },
          { label: 'Points', value: team.stats.points, color: 'text-volt-400' },
        ].map(({ label, value, color }) => (
          <Card key={label} className="p-3 text-center">
            <p className={clsx('font-display font-black text-2xl leading-none', color)}>{value}</p>
            <p className="text-[10px] text-slate-500 uppercase mt-1">{label}</p>
          </Card>
        ))}
      </div>

      {/* Budget */}
      {team.budget.initial > 0 && (
        <Card className="p-5">
          <h3 className="font-bold text-white mb-3">Budget</h3>
          <div className="grid grid-cols-3 gap-4 mb-3">
            {[
              { label: 'Initial', value: team.budget.initial, color: 'text-slate-300' },
              { label: 'Spent', value: team.budget.spent, color: 'text-ember-400' },
              { label: 'Remaining', value: team.budget.remaining, color: 'text-field-400' },
            ].map(({ label, value, color }) => (
              <div key={label} className="text-center bg-pitch-800 rounded-xl p-3">
                <p className={clsx('font-mono font-bold text-lg', color)}>₹{value?.toLocaleString()}</p>
                <p className="text-[10px] text-slate-500 uppercase">{label}</p>
              </div>
            ))}
          </div>
          <div className="h-2 bg-pitch-800 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-ember-400 to-volt-400 transition-all duration-500"
              style={{ width: `${Math.min(100, (team.budget.spent / team.budget.initial) * 100)}%` }}
            />
          </div>
        </Card>
      )}

      {/* Squad */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-white">Squad ({players?.length || 0} players)</h3>
          {isOwner && players?.length > 0 && (
            <Button variant="secondary" size="sm" icon={<Crown className="w-4 h-4" />} onClick={() => setEditingCaptain(true)}>Set Captain</Button>
          )}
        </div>

        {!players || players.length === 0 ? (
          <EmptyState icon="👤" title="No players in squad" description="Players are assigned after auction completion" />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {players.map((p: any) => (
              <div
                key={p._id}
                onClick={() => navigate(`/players/${p._id}`)}
                className="bg-pitch-800 border border-white/5 rounded-xl p-3 cursor-pointer hover:border-white/15 transition-all group"
              >
                <div className="flex items-center gap-2 mb-2">
                  {p.photo
                    ? <img src={p.photo} className="w-9 h-9 rounded-lg object-cover object-top flex-shrink-0" />
                    : <div className="w-9 h-9 rounded-lg bg-pitch-600 flex items-center justify-center text-xs font-bold text-volt-400 flex-shrink-0">{p.jerseyNumber || '?'}</div>
                  }
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate group-hover:text-volt-400 transition-colors">{p.firstName} {p.lastName}</p>
                    <p className="text-[10px] text-slate-500">{p.position}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-field-400">₹{(p.soldPrice || p.basePrice)}</span>
                  {/* Check if captainId exists as an object and match its _id field */}
                  {(team.captainId?._id === p._id || team.captainId === p._id) && (
                    <Crown className="w-3 h-3 text-gold-400" />
                  )}
                  <span className={clsx('font-display font-black text-sm', p.skills?.overall >= 80 ? 'text-volt-400' : 'text-slate-400')}>{p.skills?.overall}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent matches */}
      {teamStats?.recentMatches?.length > 0 && (
        <div>
          <h3 className="font-bold text-white mb-3">Recent Matches</h3>
          <div className="space-y-2">
            {teamStats.recentMatches.map((m: any) => {
              // 1. Map directly to flat response metrics from target team's view
              const opponent = m.opponent;
              const myScore = m.goalsFor ?? 0;
              const oppScore = m.goalsAgainst ?? 0;
              
              const won = myScore > oppScore;
              const lost = myScore < oppScore;

              return (
                <Card key={m.matchId} className="p-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className={clsx('w-2 h-6 rounded-full', won ? 'bg-field-400' : lost ? 'bg-ember-400' : 'bg-volt-400')} />
                    <div>
                      {/* 2. Safely output opponent parameters */}
                      <p className="text-sm font-semibold text-white">
                        vs {opponent?.name || 'Unknown Opponent'}
                      </p>
                      {/* Fallback to Match or group metadata text if stage field isn't present in payload */}
                      <p className="text-[10px] text-slate-500">
                        {m.stage ? m.stage.replace(/_/g, ' ') : 'Tournament Match'}
                      </p>
                    </div>
                  </div>
                  
                  <div className="text-right">
                    <p className="font-display font-black text-lg text-white">{myScore} - {oppScore}</p>
                    <p className="text-[10px] text-slate-500">
                      {/* 3. Point explicitly to the real 'date' key string */}
                      {m.date && !isNaN(Date.parse(m.date)) 
                        ? format(new Date(m.date), 'MMM d') 
                        : 'TBD'}
                    </p>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Captain select modal */}
      <Modal isOpen={editingCaptain} onClose={() => setEditingCaptain(false)} title="Set Captain" size="sm">
        <div className="space-y-3">
          <p className="text-sm text-slate-400">Select the team captain</p>
          <select className="input w-full" value={captainId} onChange={(e) => setCaptainId(e.target.value)}>
            <option value="">Select player</option>
            {players?.map((p: any) => (
              <option key={p._id} value={p._id}>{p.firstName} {p.lastName} ({p.position})</option>
            ))}
          </select>
          <div className="flex gap-3">
            <Button className="flex-1" onClick={handleSetCaptain}>Set Captain</Button>
            <Button variant="secondary" onClick={() => setEditingCaptain(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};