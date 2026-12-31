import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Shield, Users, Trophy, TrendingUp, Crown, Edit, Upload, Plus, Camera, X, AlertTriangle, XCircle, MapPin, User as UserIcon } from 'lucide-react';
import { teamApi, tournamentApi, statsApi, associationApi, playerApi, managerTeamApi } from '../../services/api';
import { RootState } from '../../store';
import { Button, Badge, Card, Skeleton, EmptyState, Modal, Input, Select, StatCard, ColorPicker } from '../../components/ui';
import { toast } from 'sonner';
import { clsx } from 'clsx';
import { format } from 'date-fns';

// ======================== Teams List Page ========================
export const TeamsPage: React.FC<{ embeddedTournamentId?: string }> = ({ embeddedTournamentId }) => {
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const { user } = useSelector((s: RootState) => s.auth);
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);
  const navigate = useNavigate();
  const isAdmin = user?.role === 'association' || user?.role === 'super_admin';

  const selectedTournament = embeddedTournamentId || activeTournament?._id || '';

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

  const unconfirmedCount = teams.filter((t: any) => !t.isConfirmed).length;

  const handleConfirmAll = async () => {
    if (!selectedTournament) return;
    setConfirmingAll(true);
    try {
      await teamApi.confirmAll(selectedTournament);
      toast.success('All teams confirmed');
      load();
    } catch { toast.error('Failed to confirm teams'); }
    finally { setConfirmingAll(false); }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        {embeddedTournamentId ? (
          <p className="text-sm text-slate-400 self-center">{teams.length} team{teams.length !== 1 ? 's' : ''}</p>
        ) : (
          <div>
            <p className="section-title mb-1">Management</p>
            <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">Teams</h1>
            <p className="text-sm text-slate-500 mt-0.5">{teams.length} teams</p>
          </div>
        )}
        {(user?.role === 'manager' || isAdmin) && selectedTournament && (
          <Button size={embeddedTournamentId ? 'sm' : 'md'} icon={<Plus className="w-4 h-4" />} onClick={() => setShowCreate(true)}>Create Team</Button>
        )}
      </div>

      {isAdmin && unconfirmedCount > 0 && (
        <div className="flex items-center justify-between gap-3 flex-wrap bg-amber-400/10 border border-amber-400/30 rounded-xl p-3">
          <div>
            <p className="text-sm font-semibold text-amber-400">{unconfirmedCount} team(s) not confirmed for fixtures</p>
            <p className="text-xs text-slate-400">Confirm teams so they appear in fixture generation.</p>
          </div>
          <Button size="sm" variant="secondary" isLoading={confirmingAll} onClick={handleConfirmAll}>
            Confirm All
          </Button>
        </div>
      )}

      {/* Prompt when opened standalone with no tournament context */}
      {!selectedTournament && (
        <div className="bg-amber-400/10 border border-amber-400/20 rounded-xl px-4 py-3 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <p className="text-sm text-amber-400">Open a tournament from <Link to="/app/tournaments" className="underline font-bold">Tournaments</Link> to view and manage its teams.</p>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <Skeleton className="h-48" count={6} />
        </div>
      ) : teams.length === 0 ? (
        <EmptyState icon={<Shield className="w-10 h-10 text-slate-500" />} title="No teams yet" description="Teams are created when managers register for a tournament" />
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

    setIsLoading(true);
    
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        shortName: form.shortName.trim(),
        tournamentId: form.tournamentId,
        primaryColor: form.primaryColor,
        secondaryColor: form.secondaryColor,
      };

      if (isAdmin) {
        if (form.isNewManager) {
          payload.isNewManager = true;
          payload.newManager = {
            email: form.newManager.email.trim(),
            firstName: form.newManager.firstName.trim(),
            lastName: form.newManager.lastName.trim() || undefined,
          };
        } else if (form.managerId) {
          payload.managerId = form.managerId;
        }
      }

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
                  * Manager will receive a secure one-time password setup link by email.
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

// ======================== Squad Player Card (Portrait Style) ========================
const SquadPlayerCard: React.FC<{ player: any; isCaptain?: boolean; onClick: () => void }> = ({
  player, isCaptain, onClick,
}) => {
  const overall = player.skills?.overall || 70;
  const ratingColor =
    overall >= 85 ? 'text-volt-400' : overall >= 75 ? 'text-field-400' : overall >= 65 ? 'text-ice-400' : 'text-slate-400';
  const displayJersey = player.jerseyNumber || '?';

  return (
    <div
      onClick={onClick}
      className="relative aspect-[2/3] rounded-2xl overflow-hidden border border-white/10 bg-black group cursor-pointer transition-all duration-300 hover:border-volt-400/40 hover:-translate-y-1 hover:shadow-2xl hover:shadow-volt-400/10"
    >
      {/* Background / photo */}
      <div className="absolute inset-0">
        {player.photo ? (
          <img
            src={player.photo}
            alt={`${player.firstName} ${player.lastName}`}
            className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-pitch-600 to-pitch-900 flex items-center justify-center">
            <span className="font-display font-black text-[84px] leading-none text-white/5 select-none">
              {displayJersey}
            </span>
          </div>
        )}
      </div>

      {/* Gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-black/15 z-10" />

      {/* Top info */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-20 flex items-start justify-between gap-1">
        <div className="min-w-0">
          <p className="text-[9px] uppercase tracking-[0.5px] text-white/60 font-semibold truncate">
            {String(player.position || '').replace(/_/g, ' ')}
          </p>
          <h4 className="font-display font-black uppercase leading-none text-white text-sm mt-1 truncate">
            {player.firstName}
          </h4>
          {player.lastName && (
            <h4 className="font-display font-black uppercase leading-none text-white/90 text-sm truncate">
              {player.lastName}
            </h4>
          )}
        </div>
        <div className="text-right flex-shrink-0">
          <p className="text-[8px] text-white/50 uppercase tracking-wider">OVR</p>
          <div className={clsx('font-display text-2xl font-black leading-none', ratingColor)}>
            {overall}
          </div>
        </div>
      </div>

      {/* Captain badge */}
      {isCaptain && (
        <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 bg-gold-400/20 border border-gold-400/50 text-gold-400 px-1.5 py-0.5 rounded-full text-[9px] font-bold">
          <Crown className="w-2.5 h-2.5" />
          C
        </div>
      )}

      {/* Watermark jersey */}
      <div className="absolute inset-0 flex items-center justify-center z-0 pointer-events-none">
        <span className="font-display font-black text-[96px] leading-none text-white/[0.04] select-none">
          {displayJersey}
        </span>
      </div>

      {/* Bottom info */}
      <div className="absolute bottom-0 left-0 right-0 z-20 p-2.5">
        <div className="flex items-end justify-between gap-1">
          {player.category ? (
            <span className="text-[9px] font-bold text-ice-400 bg-ice-400/15 border border-ice-400/30 px-1.5 py-0.5 rounded-full uppercase">
              {player.category}
            </span>
          ) : (
            <span />
          )}
          <div className="text-right">
            <p className="text-[8px] text-white/40 uppercase">{player.soldPrice ? 'Sold' : 'Base'}</p>
            <p className="text-[11px] text-field-400 font-mono font-bold leading-none">
              ₹{Number(player.soldPrice || player.basePrice || 0).toLocaleString()}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

// ======================== Add Squad Player Modal ========================
const POSITIONS = [
  { value: 'GK', label: 'GK - Goalkeeper' },
  { value: 'CB', label: 'CB - Centre Back' },
  { value: 'RB', label: 'RB - Right Back' },
  { value: 'LB', label: 'LB - Left Back' },
  { value: 'DMF', label: 'DMF - Defensive Mid' },
  { value: 'CMF', label: 'CMF - Central Mid' },
  { value: 'AMF', label: 'AMF - Attacking Mid' },
  { value: 'RWF', label: 'RWF - Right Wing' },
  { value: 'LWF', label: 'LWF - Left Wing' },
  { value: 'CF', label: 'CF - Centre Forward' },
  { value: 'SS', label: 'SS - Second Striker' },
  { value: 'goalkeeper', label: 'Goalkeeper' },
  { value: 'defender', label: 'Defender' },
  { value: 'midfielder', label: 'Midfielder' },
  { value: 'forward', label: 'Forward' },
  { value: 'all_rounder', label: 'All Rounder' },
];
const CATEGORIES = ['A', 'B', 'C', 'D', 'icon', 'emerging', 'uncategorized'];

const AddSquadPlayerModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  teamId: string;
  tournamentId: string;
  isManager: boolean;
  onAdded: () => void;
}> = ({ isOpen, onClose, teamId, tournamentId, isManager, onAdded }) => {
  const [loading, setLoading] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const photoInputRef = React.useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    dateOfBirth: '',
    position: 'CMF',
    category: 'C',
    nationality: '',
    jerseyNumber: '',
    basePrice: 0,
    overallRating: 70,
    bio: '',
  });

  const f = (k: keyof typeof form, v: string | number) =>
    setForm((p) => ({ ...p, [k]: v }));

  const resetAll = () => {
    setForm({
      firstName: '',
      lastName: '',
      dateOfBirth: '',
      position: 'CMF',
      category: 'C',
      nationality: '',
      jerseyNumber: '',
      basePrice: 0,
      overallRating: 70,
      bio: '',
    });
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview(null);
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Photo must be under 5 MB');
      return;
    }
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.firstName.trim() || !form.dateOfBirth || !form.position) {
      toast.error('First name, date of birth, and position are required');
      return;
    }
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        tournamentId,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim() || undefined,
        dateOfBirth: form.dateOfBirth,
        position: form.position,
        category: form.category,
        nationality: form.nationality.trim() || undefined,
        jerseyNumber: form.jerseyNumber ? Number(form.jerseyNumber) : undefined,
        basePrice: Number(form.basePrice) || 0,
        bio: form.bio.trim() || undefined,
        skills: { overall: Number(form.overallRating) || 70 },
      };

      const res = isManager
        ? await managerTeamApi.addPlayer(payload)
        : await playerApi.register({ ...payload, teamId });

      const createdId = res.data?.data?._id;
      if (photoFile && createdId) {
        try {
          await playerApi.uploadPhoto(createdId, photoFile);
        } catch {
          toast.warning('Player added, but photo upload failed');
        }
      }

      toast.success('Player added to squad!');
      resetAll();
      onAdded();
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to add player');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Player to Squad" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Photo Upload */}
        <div className="flex items-center gap-4 bg-pitch-900/60 border border-white/10 rounded-xl p-3">
          <div className="relative w-16 h-20 rounded-xl overflow-hidden bg-pitch-700 border border-white/10 flex items-center justify-center flex-shrink-0">
            {photoPreview ? (
              <img src={photoPreview} alt="Preview" className="w-full h-full object-cover object-top" />
            ) : (
              <Camera className="w-6 h-6 text-slate-500" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-white">Player Photo (optional)</p>
            <p className="text-[11px] text-slate-500 mt-0.5">JPG, PNG, or WebP · Max 5 MB</p>
            <div className="flex items-center gap-2 mt-2">
              <Button type="button" variant="secondary" size="xs" onClick={() => photoInputRef.current?.click()} icon={<Upload className="w-3 h-3" />}>
                {photoFile ? 'Change Photo' : 'Upload Photo'}
              </Button>
              {photoFile && (
                <button
                  type="button"
                  onClick={() => {
                    if (photoPreview) URL.revokeObjectURL(photoPreview);
                    setPhotoFile(null);
                    setPhotoPreview(null);
                  }}
                  className="text-xs text-ember-400 hover:underline flex items-center gap-1"
                >
                  <X className="w-3 h-3" /> Remove
                </button>
              )}
            </div>
            <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="First Name *" value={form.firstName} onChange={(e) => f('firstName', e.target.value)} required />
          <Input label="Last Name" value={form.lastName} onChange={(e) => f('lastName', e.target.value)} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              Date of Birth *
            </label>
            <input
              type="date"
              className="input w-full"
              value={form.dateOfBirth}
              onChange={(e) => f('dateOfBirth', e.target.value)}
              required
            />
          </div>
          <Input
            label="Jersey No."
            type="number"
            min={1}
            max={99}
            value={form.jerseyNumber}
            onChange={(e) => f('jerseyNumber', e.target.value)}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select label="Position *" value={form.position} onChange={(e) => f('position', e.target.value)} options={POSITIONS} />
          <Select
            label="Category"
            value={form.category}
            onChange={(e) => f('category', e.target.value)}
            options={CATEGORIES.map((c) => ({ value: c, label: c.toUpperCase() }))}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input label="Nationality" value={form.nationality} onChange={(e) => f('nationality', e.target.value)} placeholder="e.g. Indian" />
          <Input label="Overall Rating" type="number" min={1} max={100} value={form.overallRating} onChange={(e) => f('overallRating', Number(e.target.value))} />
          <Input label="Base Price (₹)" type="number" min={0} value={form.basePrice} onChange={(e) => f('basePrice', Number(e.target.value))} />
        </div>
        <Input label="Bio (optional)" value={form.bio} onChange={(e) => f('bio', e.target.value)} placeholder="Short player bio..." />

        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">Cancel</Button>
          <Button type="submit" variant="primary" isLoading={loading} className="flex-1">Add Player</Button>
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
  const [showAddPlayer, setShowAddPlayer] = useState(false);
  const [captainId, setCaptainId] = useState('');
  const { user } = useSelector((s: RootState) => s.auth);
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);
  const navigate = useNavigate();
  const fileRef = React.useRef<HTMLInputElement>(null);

  const isManager = user?.role === 'manager';
  const isAdmin = user?.role === 'association' || user?.role === 'super_admin';

  const loadTeam = useCallback(() => {
    if (!id) return;
    Promise.all([
      teamApi.getById(id),
      statsApi.getTeamStats(id),
    ]).then(([tRes, sRes]) => {
      const teamData = tRes.data.data;
      setTeam(teamData);
      setTeamStats(sRes.data.data);

      const capId = typeof teamData.captainId === 'object' ? teamData.captainId?._id : teamData.captainId;
      setCaptainId(capId || '');
    }).catch(() => toast.error('Failed to load team')).finally(() => setLoading(false));
  }, [id]);

  useEffect(() => { loadTeam(); }, [loadTeam]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    setUploadingLogo(true);
    try {
      const res = await teamApi.uploadLogo(id, file);
      setTeam((t: any) => ({ ...t, logo: res.data.data.url }));
      toast.success('Logo updated!');
    } catch { toast.error('Image is too large to upload.'); }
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
  if (!team) return <EmptyState icon={<XCircle className="w-10 h-10 text-ember-400" />} title="Team not found" />;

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
                  {team.homeVenue && <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1"><MapPin className="w-3 h-3" /> {team.homeVenue}</p>}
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
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <h3 className="font-bold text-white">Squad ({players?.length || 0} players)</h3>
          <div className="flex items-center gap-2">
            {isOwner && players?.length > 0 && (
              <Button variant="secondary" size="sm" icon={<Crown className="w-4 h-4" />} onClick={() => setEditingCaptain(true)}>Set Captain</Button>
            )}
            {isOwner && (() => {
              const tStatus = typeof team.tournamentId === 'object' ? team.tournamentId?.status : activeTournament?.status;
              const rosterLocked = isManager && tStatus === 'ongoing';
              if (rosterLocked) {
                return <Badge variant="gray" size="sm">Rosters Locked</Badge>;
              }
              return (
                <Button variant="primary" size="sm" icon={<Plus className="w-4 h-4" />} onClick={() => setShowAddPlayer(true)}>
                  Add Player
                </Button>
              );
            })()}
          </div>
        </div>

        {!players || players.length === 0 ? (
          <EmptyState
            icon={<UserIcon className="w-10 h-10 text-slate-500" />}
            title="No players in squad"
            description={isOwner ? 'Add your first player to build your squad.' : 'Players will appear here once added.'}
            action={isOwner ? <Button size="sm" icon={<Plus className="w-4 h-4" />} onClick={() => setShowAddPlayer(true)}>Add Player</Button> : undefined}
          />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {players.map((p: any) => (
              <SquadPlayerCard
                key={p._id}
                player={p}
                isCaptain={team.captainId?._id === p._id || team.captainId === p._id}
                onClick={() => navigate(`/app/players/${p._id}`)}
              />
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

      {/* Add Player modal */}
      <AddSquadPlayerModal
        isOpen={showAddPlayer}
        onClose={() => setShowAddPlayer(false)}
        teamId={team._id}
        tournamentId={typeof team.tournamentId === 'object' ? team.tournamentId?._id : team.tournamentId}
        isManager={isManager}
        onAdded={loadTeam}
      />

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