import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Plus, Search, Filter, Upload, Download, Edit, Trash2, Eye, Camera, X, AlertTriangle, LayoutGrid, List, User as UserIcon, Globe, XCircle } from 'lucide-react';
import { playerApi, tournamentApi, statsApi } from '../../services/api';
import { Player, Tournament } from '../../types';
import { RootState } from '../../store';
import { Button, Badge, Card, Skeleton, EmptyState, Modal, Input, Select, Avatar, Tabs } from '../../components/ui';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { clsx } from 'clsx';
import { format } from 'date-fns';

type ViewMode = 'grid' | 'list';

const positionColor: Record<string, string> = {
  GK: 'yellow', CB: 'blue', RB: 'blue', LB: 'blue', RWB: 'blue', LWB: 'blue',
  DMF: 'green', CMF: 'green', AMF: 'green', RMF: 'green', LMF: 'green',
  CF: 'red', SS: 'red', RWF: 'red', LWF: 'red',
};

const eligibilityColor: Record<string, any> = {
  eligible: 'blue', ineligible: 'gray', sold: 'green', unsold: 'red', withdrawn: 'gray',
};

const registerSchema = z.object({
  tournamentId: z.string().min(1, 'Required'),
  teamId: z.string().optional(),
  firstName: z.string().min(2),
  lastName: z.string().min(2),
  dateOfBirth: z.string().min(1, 'Required'),
  position: z.enum(['GK','CB','RB','LB','RWB','LWB','DMF','CMF','AMF','RMF','LMF','CF','SS','RWF','LWF']),
  category: z.enum(['A','B','C','D','icon','emerging']).default('C'),
  basePrice: z.number().min(0),
  jerseyNumber: z.number().min(1).max(99).optional(),
  nationality: z.string().optional(),
  bio: z.string().optional(),
  overallRating: z.number().min(1).max(100).default(70),
});

type RegisterForm = z.infer<typeof registerSchema>;

const RegisterPlayerModal: React.FC<{
  isOpen: boolean; onClose: () => void; onCreated: () => void; tournaments: Tournament[];
}> = ({ isOpen, onClose, onCreated, tournaments }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [selectedTournamentId, setSelectedTournamentId] = useState('');
  const [teams, setTeams] = useState<any[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const photoInputRef = React.useRef<HTMLInputElement>(null);
  const { register, handleSubmit, formState: { errors }, reset, setValue } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { category: 'C', basePrice: 10000, overallRating: 70 },
  });

  // Load teams when tournament changes
  React.useEffect(() => {
    if (!selectedTournamentId) { setTeams([]); return; }
    setTeamsLoading(true);
    import('../../services/api').then(({ teamApi }) => {
      teamApi.listByTournament(selectedTournamentId)
        .then((r: any) => setTeams(r.data?.data || []))
        .catch(() => setTeams([]))
        .finally(() => setTeamsLoading(false));
    });
  }, [selectedTournamentId]);

  const onSubmit = async (data: RegisterForm) => {
    if (!selectedTournamentId) { toast.error('Please select a tournament'); return; }
    if (!(data as any).teamId) { toast.error('Please select a team — all players must belong to a team'); return; }
    setIsLoading(true);
    try {
      const { overallRating, jerseyNumber, nationality, bio, ...rest } = data;
      const res = await playerApi.register({
        ...rest,
        tournamentId: selectedTournamentId,
        jerseyNumber: Number.isFinite(jerseyNumber) ? jerseyNumber : undefined,
        nationality: nationality?.trim() || undefined,
        bio: bio?.trim() || undefined,
        skills: { overall: Number.isFinite(overallRating) ? overallRating : 70 },
      });
      const createdId = res.data?.data?._id;
      if (photoFile && createdId) {
        try {
          await playerApi.uploadPhoto(createdId, photoFile);
        } catch {
          toast.warning('Player registered, but photo upload failed');
        }
      }
      toast.success('Player registered!');
      reset();
      setSelectedTournamentId('');
      setTeams([]);
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      setPhotoFile(null);
      setPhotoPreview(null);
      onCreated();
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to register player');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Register Player" size="lg">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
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
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 5 * 1024 * 1024) { toast.error('Photo must be under 5 MB'); return; }
                if (photoPreview) URL.revokeObjectURL(photoPreview);
                setPhotoFile(file);
                setPhotoPreview(URL.createObjectURL(file));
              }}
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Tournament *</label>
          <select
            className="input w-full"
            value={selectedTournamentId}
            onChange={e => { setSelectedTournamentId(e.target.value); setValue('tournamentId' as any, e.target.value); }}
            required
          >
            <option value="">Select tournament</option>
            {tournaments.map(t => <option key={t._id} value={t._id}>{t.name}</option>)}
          </select>
        </div>
        {selectedTournamentId && (
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Assign to Team *</label>
            <select
              className="input w-full"
              {...register('teamId' as any)}
              required
              disabled={teamsLoading}
            >
              <option value="">{teamsLoading ? 'Loading teams...' : 'Select team'}</option>
              {teams.map((t: any) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </select>
            {teams.length === 0 && !teamsLoading && selectedTournamentId && (
              <p className="text-xs text-ember-400 mt-1 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                No approved teams yet. Approve manager registrations first.
              </p>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Input label="First Name" placeholder="John" error={errors.firstName?.message} {...register('firstName')} />
          <Input label="Last Name" placeholder="Doe" error={errors.lastName?.message} {...register('lastName')} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Input label="Date of Birth" type="date" error={errors.dateOfBirth?.message} {...register('dateOfBirth')} />
          <Input label="Nationality" placeholder="Indian" {...register('nationality')} />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <Select
            label="Position"
            error={errors.position?.message}
            options={[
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
            ]}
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
          <Input label="Jersey No." type="number" min={1} max={99} {...register('jerseyNumber', { valueAsNumber: true })} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Input label="Base Price (₹)" type="number" min={0} error={errors.basePrice?.message} {...register('basePrice', { valueAsNumber: true })} />
          <Input label="Overall Rating" type="number" min={1} max={100} error={errors.overallRating?.message} {...register('overallRating', { valueAsNumber: true })} />
        </div>
        <Input label="Bio (optional)" placeholder="Player description..." {...register('bio')} />
        <div className="flex gap-3 pt-2">
          <Button type="submit" isLoading={isLoading} className="flex-1">Register Player</Button>
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
};

// Player card (portrait-style, matching branding reference)
const PlayerCard: React.FC<{ player: Player; onClick: () => void }> = ({ player, onClick }) => {
  const skillColor = (v: number) => v >= 85 ? 'text-volt-400' : v >= 75 ? 'text-field-400' : v >= 65 ? 'text-ice-400' : 'text-slate-400';

  return (
    <div
      onClick={onClick}
      className="relative aspect-[2/3] rounded-2xl overflow-hidden border border-white/5 bg-black group cursor-pointer transition-all duration-300 hover:border-volt-400/30 hover:-translate-y-1 hover:shadow-2xl hover:shadow-volt-400/10"
    >
      {/* Background / photo */}
      <div className="absolute inset-0">
        {player.photo ? (
          <img src={player.photo} alt={`${player.firstName} ${player.lastName}`} className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105" />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-pitch-600 to-pitch-900 flex items-center justify-center">
            <span className="font-display font-black text-[90px] leading-none text-white/5 select-none">{player.jerseyNumber || '?'}</span>
          </div>
        )}
      </div>

      {/* Overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-black/10 z-10" />

      {/* Top info */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-20 flex items-start justify-between">
        <div>
          <p className="text-[9px] uppercase tracking-[0.5px] text-white/50 font-semibold">{player.position}</p>
          <h3 className="font-display font-black uppercase leading-none text-white text-base mt-1">
            {player.firstName}<br />{player.lastName}
          </h3>
        </div>
        <div className="text-right">
          <p className="text-[9px] text-white/40 uppercase tracking-wider">OVR</p>
          <div className={clsx('font-display text-3xl font-black leading-none', skillColor(player.skills?.overall || 0))}>
            {player.skills?.overall || '-'}
          </div>
        </div>
      </div>

      {/* Jersey watermark */}
      <div className="absolute inset-0 flex items-center justify-center z-0 pointer-events-none">
        <span className="font-display font-black text-[100px] leading-none text-white/[0.04] select-none">{player.jerseyNumber}</span>
      </div>

      {/* Bottom info */}
      <div className="absolute bottom-0 left-0 right-0 z-20 p-2.5">
        <div className="flex items-center justify-between">
          <Badge variant={eligibilityColor[player.auctionEligibility] || 'gray'} size="sm">{player.auctionEligibility}</Badge>
          <div className="text-right">
            <p className="text-[9px] text-white/40 uppercase">Base</p>
            <p className="text-xs text-volt-400 font-bold">₹{(player.basePrice / 1000).toFixed(0)}K</p>
          </div>
        </div>
      </div>

      {/* Category top-right */}
      <div className="absolute top-2.5 right-2.5 z-30">
        {player.category === 'icon' && <span className="text-[9px] font-bold text-gold-400 bg-gold-400/10 border border-gold-400/20 px-1.5 py-0.5 rounded-full">ICON</span>}
        {player.category === 'A' && <span className="text-[9px] font-bold text-ember-400 bg-ember-400/10 border border-ember-400/20 px-1.5 py-0.5 rounded-full">A</span>}
      </div>
    </div>
  );
};

export const PlayersPage: React.FC<{
  embeddedTournamentId?: string;
  embeddedTournamentSlug?: string;
}> = ({ embeddedTournamentId, embeddedTournamentSlug }) => {
  const [players, setPlayers] = useState<Player[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [showRegister, setShowRegister] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [search, setSearch] = useState('');
  const [filterPosition, setFilterPosition] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterEligibility, setFilterEligibility] = useState('');
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const { user } = useSelector((s: RootState) => s.auth);
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);
  const navigate = useNavigate();

  const isAdmin = user?.role === 'association' || user?.role === 'super_admin';
  const LIMIT = 24;

  const selectedTournament = embeddedTournamentId || activeTournament?._id || '';
  const selectedSlug = embeddedTournamentSlug || activeTournament?.slug || selectedTournament;

  useEffect(() => {
    if (isAdmin) {
      tournamentApi.list({ limit: 100 })
        .then(r => setTournaments(r.data.data))
        .catch(() => {});
    }
  }, [isAdmin]);

  const load = useCallback(async () => {
    if (!selectedTournament) { setLoading(false); return; }
    setLoading(true);
    try {
      const res = await playerApi.listByTournament(selectedTournament, {
        search, position: filterPosition, category: filterCategory,
        auctionEligibility: filterEligibility, page, limit: LIMIT,
      });
      setPlayers(res.data.data);
      setTotal(res.data.meta?.total || 0);
    } catch {
      toast.error('Failed to load players');
    } finally {
      setLoading(false);
    }
  }, [selectedTournament, search, filterPosition, filterCategory, filterEligibility, page]);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Delete this player?')) return;
    try {
      await playerApi.delete(id);
      toast.success('Player deleted');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete');
    }
  };

  const handleExport = async () => {
    if (!selectedTournament) {
      toast.error('Select an active tournament first');
      return;
    }
    try {
      const res = await playerApi.exportCsv(selectedTournament);
      const url = URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `players-${selectedSlug}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Players exported');
    } catch {
      toast.error('Failed to export players');
    }
  };

  const positions = ['goalkeeper','defender','midfielder','forward','all_rounder','GK','CB','RB','LB','DMF','CMF','AMF','RWF','LWF','CF','SS'];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        {embeddedTournamentId ? (
          <p className="text-sm text-slate-400 self-center">{total} player{total !== 1 ? 's' : ''} registered</p>
        ) : (
          <div>
            <p className="section-title mb-1">Management</p>
            <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">Players</h1>
            <p className="text-sm text-slate-500 mt-0.5">{total} players registered</p>
          </div>
        )}
        {isAdmin && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" icon={<Download className="w-4 h-4" />} onClick={handleExport}>Export</Button>
            <Button size={embeddedTournamentId ? 'sm' : 'md'} icon={<Plus className="w-4 h-4" />} onClick={() => setShowRegister(true)}>Register Player</Button>
          </div>
        )}
      </div>

      {/* Prompt when opened standalone with no tournament context */}
      {!selectedTournament && (
        <div className="bg-amber-400/10 border border-amber-400/20 rounded-xl px-4 py-3 flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
          <p className="text-sm text-amber-400">Open a tournament from <Link to="/app/tournaments" className="underline font-bold">Tournaments</Link> to manage its players.</p>
        </div>
      )}

      {/* Filters */}
      <Card className="p-4 flex flex-col sm:flex-row flex-wrap gap-3">
        <div className="relative w-full sm:flex-1 min-w-0 sm:min-w-48">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input 
            className="input pl-10 w-full" 
            placeholder="Search players..." 
            value={search} 
            onChange={(e) => { setSearch(e.target.value); setPage(1); }} 
          />
        </div>
        <select 
          className="input w-full sm:w-auto sm:min-w-32" 
          value={filterPosition} 
          onChange={(e) => { setFilterPosition(e.target.value); setPage(1); }}
        >
          <option value="">All Positions</option>
          {positions.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select 
          className="input w-full sm:w-auto sm:min-w-32" 
          value={filterCategory} 
          onChange={(e) => { setFilterCategory(e.target.value); setPage(1); }}
        >
          <option value="">All Categories</option>
          {['icon','A','B','C','D','emerging'].map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select 
          className="input w-full sm:w-auto sm:min-w-36" 
          value={filterEligibility} 
          onChange={(e) => { setFilterEligibility(e.target.value); setPage(1); }}
        >
          <option value="">All Eligibility</option>
          {['eligible','sold','unsold','withdrawn','ineligible'].map(e => <option key={e} value={e}>{e}</option>)}
        </select>

        <div className="w-full sm:w-auto sm:ml-auto flex items-center justify-center gap-1 bg-pitch-700 rounded-xl border border-white/10 overflow-hidden">
          {(([ 'grid', 'list' ] as ViewMode[])).map(v => (
            <button 
              key={v} 
              onClick={() => setViewMode(v)}
              className={clsx('px-3 py-3 text-xs transition-colors flex-1 sm:flex-none text-center', viewMode === v ? 'bg-volt-400 text-pitch-900 font-bold' : 'text-slate-400 hover:text-white')}
            >
              {v === 'grid' ? <LayoutGrid className="w-4 h-4" /> : <List className="w-4 h-4" />}
            </button>
          ))}
        </div>
      </Card>

      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-500">{players.length} of {total} players</p>
        {(search || filterPosition || filterCategory || filterEligibility) && (
          <button onClick={() => { setSearch(''); setFilterPosition(''); setFilterCategory(''); setFilterEligibility(''); }} className="text-xs text-volt-400 hover:underline">Clear filters</button>
        )}
      </div>

      {/* Content */}
      {loading ? (
        viewMode === 'grid'
          ? <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4"><Skeleton className="aspect-[2/3]" count={12} /></div>
          : <div className="space-y-2"><Skeleton className="h-16" count={8} /></div>
      ) : players.length === 0 ? (
        <EmptyState icon={<UserIcon className="w-10 h-10 text-slate-500" />} title="No players found" description={selectedTournament ? "Try adjusting your filters" : "Open a tournament to view and manage its players"}
          action={isAdmin && selectedTournament ? <Button onClick={() => setShowRegister(true)}>Register Player</Button> : undefined}
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {players.map(p => (
            <PlayerCard key={p._id} player={p} onClick={() => navigate(`/app/players/${p._id}`)} />
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                {['Player', 'Position', 'Category', 'Age', 'Base Price', 'Overall', 'Status', ''].map(h => (
                  <th key={h} className="table-head">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {players.map(p => (
                <tr key={p._id} className="table-row cursor-pointer" onClick={() => navigate(`/app/players/${p._id}`)}>
                  <td className="table-cell">
                    <div className="flex items-center gap-3">
                      {p.photo
                        ? <img src={p.photo} className="w-9 h-9 rounded-xl object-cover" />
                        : <div className="w-9 h-9 rounded-xl bg-pitch-600 flex items-center justify-center text-xs font-bold text-volt-400">{p.jerseyNumber || '?'}</div>}
                      <div>
                        <p className="text-sm font-semibold text-white">{p.firstName} {p.lastName}</p>
                        <p className="text-2xs text-slate-500">#{p.jerseyNumber} · {p.nationality || 'Unknown'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="table-cell"><Badge variant={(positionColor[p.position] as any) || 'gray'} size="sm">{p.position}</Badge></td>
                  <td className="table-cell"><Badge variant={p.category === 'icon' ? 'gold' : p.category === 'A' ? 'red' : 'blue'} size="sm">{p.category?.toUpperCase()}</Badge></td>
                  <td className="table-cell text-slate-400">{p.age}</td>
                  <td className="table-cell font-mono text-volt-400">₹{p.basePrice?.toLocaleString()}</td>
                  <td className="table-cell">
                    <span className={clsx('font-display text-xl font-black', p.skills?.overall >= 85 ? 'text-volt-400' : p.skills?.overall >= 75 ? 'text-field-400' : 'text-slate-400')}>
                      {p.skills?.overall}
                    </span>
                  </td>
                  <td className="table-cell"><Badge variant={eligibilityColor[p.auctionEligibility] || 'gray'} size="sm">{p.auctionEligibility}</Badge></td>
                  <td className="table-cell">
                    <div className="flex items-center gap-1">
                      <button onClick={(e) => { e.stopPropagation(); navigate(`/app/players/${p._id}`); }} className="p-1.5 rounded-lg hover:bg-white/5 text-slate-500 hover:text-white transition-colors" title="View / Edit"><Eye className="w-4 h-4" /></button>
                      {isAdmin && <button onClick={(e) => { e.stopPropagation(); navigate(`/app/players/${p._id}?edit=1`); }} className="p-1.5 rounded-lg hover:bg-volt-400/10 text-slate-500 hover:text-volt-400 transition-colors" title="Edit player"><Edit className="w-4 h-4" /></button>}
                      {isAdmin && <button onClick={(e) => handleDelete(p._id, e)} className="p-1.5 rounded-lg hover:bg-ember-400/10 text-slate-500 hover:text-ember-400 transition-colors" title="Delete player"><Trash2 className="w-4 h-4" /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Pagination */}
      {total > LIMIT && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>← Prev</Button>
          <span className="text-sm text-slate-400">Page {page} of {Math.ceil(total / LIMIT)}</span>
          <Button variant="secondary" size="sm" disabled={page >= Math.ceil(total / LIMIT)} onClick={() => setPage(p => p + 1)}>Next →</Button>
        </div>
      )}

      <RegisterPlayerModal isOpen={showRegister} onClose={() => setShowRegister(false)} onCreated={load} tournaments={tournaments} />
    </div>
  );
};

// ======================== Edit Player Modal ========================
const EDIT_POSITIONS = [
  { value: 'GK', label: 'GK - Goalkeeper' },
  { value: 'CB', label: 'CB - Centre Back' },
  { value: 'RB', label: 'RB - Right Back' },
  { value: 'LB', label: 'LB - Left Back' },
  { value: 'RWB', label: 'RWB - Right Wing Back' },
  { value: 'LWB', label: 'LWB - Left Wing Back' },
  { value: 'DMF', label: 'DMF - Defensive Mid' },
  { value: 'CMF', label: 'CMF - Central Mid' },
  { value: 'AMF', label: 'AMF - Attacking Mid' },
  { value: 'RMF', label: 'RMF - Right Mid' },
  { value: 'LMF', label: 'LMF - Left Mid' },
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

const EditPlayerModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  player: Player;
  onSaved: (updated: Player) => void;
}> = ({ isOpen, onClose, player, onSaved }) => {
  const isSold = player.auctionEligibility === 'sold';
  const [saving, setSaving] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const photoInputRef = React.useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    firstName: player.firstName || '',
    lastName: player.lastName || '',
    dateOfBirth: player.dateOfBirth ? String(player.dateOfBirth).slice(0, 10) : '',
    position: player.position || 'CMF',
    category: player.category || 'C',
    nationality: player.nationality || '',
    jerseyNumber: player.jerseyNumber != null ? String(player.jerseyNumber) : '',
    basePrice: player.basePrice ?? 0,
    bio: player.bio || '',
    overall: player.skills?.overall ?? 70,
    pace: player.skills?.pace ?? '',
    shooting: player.skills?.shooting ?? '',
    passing: player.skills?.passing ?? '',
    dribbling: player.skills?.dribbling ?? '',
    defending: player.skills?.defending ?? '',
    physical: player.skills?.physical ?? '',
  });

  useEffect(() => {
    if (!isOpen) return;
    setForm({
      firstName: player.firstName || '',
      lastName: player.lastName || '',
      dateOfBirth: player.dateOfBirth ? String(player.dateOfBirth).slice(0, 10) : '',
      position: player.position || 'CMF',
      category: player.category || 'C',
      nationality: player.nationality || '',
      jerseyNumber: player.jerseyNumber != null ? String(player.jerseyNumber) : '',
      basePrice: player.basePrice ?? 0,
      bio: player.bio || '',
      overall: player.skills?.overall ?? 70,
      pace: player.skills?.pace ?? '',
      shooting: player.skills?.shooting ?? '',
      passing: player.skills?.passing ?? '',
      dribbling: player.skills?.dribbling ?? '',
      defending: player.skills?.defending ?? '',
      physical: player.skills?.physical ?? '',
    });
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, player]);

  const f = (k: keyof typeof form, v: any) => setForm((p) => ({ ...p, [k]: v }));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSold && !form.firstName.trim()) {
      toast.error('First name is required');
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = isSold
        ? {
            jerseyNumber: form.jerseyNumber !== '' ? Number(form.jerseyNumber) : undefined,
            bio: form.bio.trim(),
          }
        : {
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            dateOfBirth: form.dateOfBirth || undefined,
            position: form.position,
            category: form.category,
            nationality: form.nationality.trim() || undefined,
            jerseyNumber: form.jerseyNumber !== '' ? Number(form.jerseyNumber) : undefined,
            basePrice: Number(form.basePrice) || 0,
            bio: form.bio.trim(),
            skills: {
              overall: Number(form.overall) || 70,
              ...(form.pace !== '' ? { pace: Number(form.pace) } : {}),
              ...(form.shooting !== '' ? { shooting: Number(form.shooting) } : {}),
              ...(form.passing !== '' ? { passing: Number(form.passing) } : {}),
              ...(form.dribbling !== '' ? { dribbling: Number(form.dribbling) } : {}),
              ...(form.defending !== '' ? { defending: Number(form.defending) } : {}),
              ...(form.physical !== '' ? { physical: Number(form.physical) } : {}),
            },
          };

      const res = await playerApi.update(player._id, payload);
      let updated: Player = res.data?.data || { ...player, ...payload };

      if (photoFile) {
        try {
          const pRes = await playerApi.uploadPhoto(player._id, photoFile);
          updated = { ...updated, photo: pRes.data.data.url };
        } catch {
          toast.warning('Details saved, but photo upload failed');
        }
      }

      toast.success('Player updated!');
      onSaved(updated);
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update player');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Edit Player" size="lg">
      <form onSubmit={handleSave} className="space-y-4">
        {isSold && (
          <div className="bg-amber-400/10 border border-amber-400/30 rounded-xl px-3 py-2 text-xs text-amber-300">
            This player has already been sold in an auction. Only <strong>Jersey Number</strong>, <strong>Bio</strong>, and <strong>Photo</strong> can be edited.
          </div>
        )}

        {/* Photo upload */}
        <div className="flex items-center gap-4 bg-pitch-900/60 border border-white/10 rounded-xl p-3">
          <div className="relative w-16 h-20 rounded-xl overflow-hidden bg-pitch-700 border border-white/10 flex items-center justify-center flex-shrink-0">
            {photoPreview || player.photo ? (
              <img src={photoPreview || player.photo} alt="Preview" className="w-full h-full object-cover object-top" />
            ) : (
              <Camera className="w-6 h-6 text-slate-500" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-white">Player Photo</p>
            <p className="text-[11px] text-slate-500 mt-0.5">JPG, PNG, or WebP · Max 5 MB</p>
            <div className="flex items-center gap-2 mt-2">
              <Button type="button" variant="secondary" size="xs" onClick={() => photoInputRef.current?.click()} icon={<Upload className="w-3 h-3" />}>
                {photoFile || player.photo ? 'Change Photo' : 'Upload Photo'}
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
                  <X className="w-3 h-3" /> Undo
                </button>
              )}
            </div>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 5 * 1024 * 1024) { toast.error('Photo must be under 5 MB'); return; }
                if (photoPreview) URL.revokeObjectURL(photoPreview);
                setPhotoFile(file);
                setPhotoPreview(URL.createObjectURL(file));
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label="First Name *" value={form.firstName} onChange={(e) => f('firstName', e.target.value)} disabled={isSold} required={!isSold} />
          <Input label="Last Name" value={form.lastName} onChange={(e) => f('lastName', e.target.value)} disabled={isSold} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input label="Date of Birth" type="date" value={form.dateOfBirth} onChange={(e) => f('dateOfBirth', e.target.value)} disabled={isSold} />
          <Input label="Nationality" value={form.nationality} onChange={(e) => f('nationality', e.target.value)} disabled={isSold} />
          <Input label="Jersey No." type="number" min={0} max={999} value={form.jerseyNumber} onChange={(e) => f('jerseyNumber', e.target.value)} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Select label="Position" value={form.position} onChange={(e) => f('position', e.target.value)} options={EDIT_POSITIONS} disabled={isSold} />
          <Select
            label="Category"
            value={form.category}
            onChange={(e) => f('category', e.target.value)}
            disabled={isSold}
            options={['icon', 'A', 'B', 'C', 'D', 'emerging', 'uncategorized'].map((c) => ({ value: c, label: c.toUpperCase() }))}
          />
          <Input label="Base Price (₹)" type="number" min={0} value={form.basePrice} onChange={(e) => f('basePrice', Number(e.target.value))} disabled={isSold} />
        </div>

        {!isSold && (
          <div className="border-t border-white/10 pt-3">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2.5">Skills (1–100)</p>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {([
                ['OVR', 'overall'],
                ['PAC', 'pace'],
                ['SHO', 'shooting'],
                ['PAS', 'passing'],
                ['DRI', 'dribbling'],
                ['DEF', 'defending'],
                ['PHY', 'physical'],
              ] as const).map(([label, key]) => (
                <Input
                  key={key}
                  label={label}
                  type="number"
                  min={1}
                  max={100}
                  value={form[key] as any}
                  onChange={(e) => f(key, e.target.value)}
                />
              ))}
            </div>
          </div>
        )}

        <Input label="Bio" value={form.bio} onChange={(e) => f('bio', e.target.value)} placeholder="Player description..." />

        <div className="flex gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} className="flex-1">Cancel</Button>
          <Button type="submit" variant="primary" isLoading={saving} className="flex-1">Save Changes</Button>
        </div>
      </form>
    </Modal>
  );
};

// ======================== Player Detail Page ========================
export const PlayerDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [player, setPlayer] = useState<Player | null>(null);
  const [playerStats, setPlayerStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const { user } = useSelector((s: RootState) => s.auth);
  const navigate = useNavigate();
  const isAdmin = user?.role === 'association' || user?.role === 'super_admin' || user?.role === 'manager';

  const autoOpenedEdit = React.useRef(false);
  useEffect(() => {
    if (!autoOpenedEdit.current && window.location.search.includes('edit=1') && isAdmin && player) {
      autoOpenedEdit.current = true;
      setShowEditModal(true);
    }
  }, [isAdmin, player]);

  useEffect(() => {
    if (!id) return;
    playerApi.getById(id).then(r => {
      const pData = r.data.data;
      setPlayer(pData);
      const tId = typeof pData.tournamentId === 'object' ? pData.tournamentId?._id : pData.tournamentId;
      if (tId) return statsApi.getPlayerStats(id, tId);
      return null;
    }).then(r => { if (r) setPlayerStats(r.data.data); }).catch(() => {}).finally(() => setLoading(false));
  }, [id]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    setUploadingPhoto(true);
    try {
      const res = await playerApi.uploadPhoto(id, file);
      setPlayer(p => p ? { ...p, photo: res.data.data.url } : p);
      toast.success('Photo updated!');
    } catch {
      toast.error('Image is too large to upload.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleEligibilityChange = async (eligibility: string) => {
    if (!id || !player) return;
    try {
      await playerApi.updateEligibility(id, eligibility);
      setPlayer(p => p ? { ...p, auctionEligibility: eligibility as any } : p);
      toast.success('Eligibility updated');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update');
    }
  };

  if (loading) return <div className="space-y-4"><Skeleton className="h-64" /><Skeleton className="h-40" /></div>;
  if (!player) return <EmptyState icon={<XCircle className="w-10 h-10 text-ember-400" />} title="Player not found" />;

  const team = player.teamId as any;
  const stats = playerStats?.stats;

  return (
    <div className="space-y-6 animate-fade-in">
      <button onClick={() => navigate(-1)} className="text-slate-500 hover:text-white text-sm flex items-center gap-2 transition-colors">
        ← Back
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Player card */}
        <div className="space-y-4">
          {/* Large player card */}
          <div className="relative aspect-[2/3] max-w-[240px] mx-auto rounded-2xl overflow-hidden border border-white/10 bg-black">
            {player.photo ? (
              <img src={player.photo} alt={`${player.firstName} ${player.lastName}`} className="w-full h-full object-cover object-top" />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-pitch-600 to-pitch-900 flex items-center justify-center">
                <span className="font-display text-[80px] text-white/5">{player.jerseyNumber || '?'}</span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
            <div className="absolute top-3 left-3 right-3 z-10 flex items-start justify-between">
              <div>
                <p className="text-[9px] text-white/50 uppercase">{player.position}</p>
                <h2 className="font-display font-black text-white text-xl uppercase leading-tight">{player.firstName}<br />{player.lastName}</h2>
              </div>
              <div className="text-right">
                <p className="font-display font-black text-4xl text-volt-400">{player.skills?.overall}</p>
              </div>
            </div>
            <div className="absolute bottom-3 left-3 right-3 z-10">
              <Badge variant={eligibilityColor[player.auctionEligibility] || 'gray'} size="sm">{player.auctionEligibility}</Badge>
            </div>
          </div>

          {/* Photo upload */}
          {isAdmin && (
            <>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
              <Button variant="secondary" size="sm" className="w-full" isLoading={uploadingPhoto} onClick={() => fileInputRef.current?.click()} icon={<Upload className="w-4 h-4" />}>
                {player.photo ? 'Change Photo' : 'Upload Photo'}
              </Button>
            </>
          )}

          {/* Eligibility control */}
          {(user?.role === 'association' || user?.role === 'super_admin') && (
            <Card className="p-4">
              <p className="section-title mb-3">Auction Eligibility</p>
              <div className="flex flex-col gap-2">
                {['eligible','ineligible','withdrawn'].map(e => (
                  <button
                    key={e}
                    onClick={() => handleEligibilityChange(e)}
                    className={clsx('px-3 py-2 rounded-xl text-xs font-semibold border transition-all text-left',
                      player.auctionEligibility === e ? 'border-volt-400/50 bg-volt-400/10 text-volt-400' : 'border-white/5 text-slate-400 hover:border-white/20'
                    )}
                  >
                    {e.charAt(0).toUpperCase() + e.slice(1)}
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Right: Details */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h1 className="font-display font-black text-white text-3xl uppercase">{player.firstName} {player.lastName}</h1>
              <div className="flex items-center gap-3 mt-1 flex-wrap">
                <Badge variant={(positionColor[player.position] as any) || 'gray'}>{player.position}</Badge>
                <Badge variant={player.category === 'icon' ? 'gold' : 'blue'}>{player.category?.toUpperCase()} Category</Badge>
                <span className="text-xs text-slate-500">#{player.jerseyNumber ?? '—'}</span>
                {player.nationality && (
                  <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                    <Globe className="w-3 h-3" /> {player.nationality}
                  </span>
                )}
              </div>
            </div>
            {isAdmin && (
              <Button variant="secondary" size="sm" icon={<Edit className="w-4 h-4" />} onClick={() => setShowEditModal(true)}>
                Edit Player
              </Button>
            )}
          </div>

          {/* Profile details */}
          <Card className="p-5">
            <h3 className="font-bold text-white mb-4">Profile</h3>
            <div className="grid grid-cols-2 gap-4">
              {[
                ['Age', `${player.age} years`],
                ['Date of Birth', format(new Date(player.dateOfBirth), 'MMM d, yyyy')],
                ['Registration No.', player.registrationNumber],
                ['Base Price', `₹${player.basePrice?.toLocaleString()}`],
                ...(player.soldPrice ? [['Sold Price', `₹${player.soldPrice?.toLocaleString()}`]] : []),
                ...(team ? [['Team', team.name]] : []),
              ].map(([k, v]) => (
                <div key={k as string}>
                  <p className="text-xs text-slate-500 mb-0.5">{k}</p>
                  <p className="text-sm font-semibold text-white">{v}</p>
                </div>
              ))}
            </div>
            {player.bio && <p className="text-sm text-slate-400 mt-4 pt-4 border-t border-white/5">{player.bio}</p>}
          </Card>

          {/* Skills radar */}
          <Card className="p-5">
            <h3 className="font-bold text-white mb-4">Skills</h3>
            <div className="grid grid-cols-3 gap-3">
              {[
                ['Overall', player.skills?.overall, 'text-volt-400'],
                ['Pace', player.skills?.pace, 'text-field-400'],
                ['Shooting', player.skills?.shooting, 'text-ember-400'],
                ['Passing', player.skills?.passing, 'text-ice-400'],
                ['Dribbling', player.skills?.dribbling, 'text-volt-400'],
                ['Defending', player.skills?.defending, 'text-ice-400'],
                ['Physical', player.skills?.physical, 'text-ember-400'],
              ].map(([k, v, color]) => v ? (
                <div key={k as string} className="bg-pitch-800 rounded-xl p-3 text-center">
                  <p className={clsx('font-display font-black text-2xl leading-none', color)}>{v}</p>
                  <p className="text-[10px] text-slate-500 uppercase mt-1">{k}</p>
                  <div className="h-1 bg-pitch-700 rounded-full mt-2 overflow-hidden">
                    <div className="h-full rounded-full bg-current opacity-60" style={{ width: `${v}%` }} />
                  </div>
                </div>
              ) : null)}
            </div>
          </Card>

          {/* Tournament Stats */}
          {stats && (
            <Card className="p-5">
              <h3 className="font-bold text-white mb-4">Tournament Statistics</h3>
              <div className="grid grid-cols-4 gap-3">
                {[
                  ['Goals', stats.goals, 'text-ember-400'],
                  ['Assists', stats.assists, 'text-field-400'],
                  ['Matches', stats.matchesPlayed, 'text-ice-400'],
                  ['Yellow', stats.yellowCards, 'text-volt-400'],
                  ['Red', stats.redCards, 'text-ember-400'],
                  ['MOM', stats.manOfMatchAwards, 'text-gold-400'],
                  ['Clean Sheets', stats.cleanSheets, 'text-field-400'],
                  ['Minutes', stats.minutesPlayed, 'text-slate-400'],
                ].map(([k, v, color]) => (
                  <div key={k as string} className="bg-pitch-800 rounded-xl p-3 text-center">
                    <p className={clsx('font-display font-black text-2xl leading-none', color)}>{v ?? 0}</p>
                    <p className="text-[10px] text-slate-500 uppercase mt-1">{k}</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      {isAdmin && player && (
        <EditPlayerModal
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
          player={player}
          onSaved={(updated) => setPlayer(updated)}
        />
      )}
    </div>
  );
};