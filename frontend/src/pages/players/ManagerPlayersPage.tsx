import React, { useEffect, useState, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom'; // Added for navigation routing
import { Plus, Trash2, Users, Search, LayoutGrid, List } from 'lucide-react';
import { managerTeamApi, tournamentApi } from '../../services/api';
import { RootState } from '../../store';
import { Button, Badge, Card, Skeleton, EmptyState, Modal, Input, Select } from '../../components/ui';
import { toast } from 'sonner';
import { clsx } from 'clsx';

type ViewMode = 'grid' | 'list';

const POSITIONS = ['goalkeeper', 'defender', 'midfielder', 'forward', 'all_rounder'];
const CATEGORIES = ['A', 'B', 'C', 'D', 'uncategorized'];

const positionColor: Record<string, string> = {
  goalkeeper: 'yellow',
  defender: 'blue',
  midfielder: 'green',
  forward: 'red',
  all_rounder: 'blue',
};

const AddPlayerModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  tournamentId: string;
  onAdded: () => void;
}> = ({ isOpen, onClose, tournamentId, onAdded }) => {
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    firstName: '', lastName: '', dateOfBirth: '',
    position: 'midfielder', category: 'C',
    nationality: '', jerseyNumber: '', basePrice: 0, bio: '',
  });

  const f = (k: keyof typeof form, v: string | number) =>
    setForm(p => ({ ...p, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.firstName || !form.dateOfBirth || !form.position) {
      toast.error('First name, date of birth, and position are required');
      return;
    }
    setLoading(true);
    try {
      await managerTeamApi.addPlayer({
        ...form,
        tournamentId,
        jerseyNumber: form.jerseyNumber ? Number(form.jerseyNumber) : undefined,
      });
      toast.success('Player added to your team');
      onAdded();
      onClose();
      setForm({ firstName: '', lastName: '', dateOfBirth: '', position: 'midfielder', category: 'C', nationality: '', jerseyNumber: '', basePrice: 0, bio: '' });
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to add player');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Player to My Team" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Input label="First Name *" value={form.firstName} onChange={e => f('firstName', e.target.value)} required />
          <Input label="Last Name" value={form.lastName} onChange={e => f('lastName', e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              Date of Birth *
            </label>
            <input
              type="date"
              className="input w-full"
              value={form.dateOfBirth}
              onChange={e => f('dateOfBirth', e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              Jersey No.
            </label>
            <input
              type="number"
              className="input w-full"
              value={form.jerseyNumber}
              min={1}
              max={99}
              onChange={e => f('jerseyNumber', e.target.value)}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Position *"
            value={form.position}
            onChange={e => f('position', e.target.value)}
            options={POSITIONS.map(p => ({
              value: p,
              label: p.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase()),
            }))}
          />
          <Select
            label="Category"
            value={form.category}
            onChange={e => f('category', e.target.value)}
            options={CATEGORIES.map(c => ({ value: c, label: c }))}
          />
        </div>
        <Input
          label="Nationality"
          value={form.nationality}
          onChange={e => f('nationality', e.target.value)}
        />
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">Cancel</Button>
          <Button type="submit" variant="primary" isLoading={loading} className="flex-1">Add Player</Button>
        </div>
      </form>
    </Modal>
  );
};

// Added onClick handler matching context routing requirements
const PlayerCard: React.FC<{ player: any; index: number; onClick: () => void }> = ({ player, index, onClick }) => {
  const overallRating = player.skills?.overall || 70;
  const skillColor = (v: number) => v >= 85 ? 'text-volt-400' : v >= 75 ? 'text-field-400' : v >= 65 ? 'text-ice-400' : 'text-slate-400';
  const displayJersey = player.jerseyNumber || index + 1;

  const statusVariant = player.registrationStatus === 'approved' ? 'green' : player.registrationStatus === 'pending' ? 'yellow' : 'red';

  return (
    <div 
      onClick={onClick}
      className="relative aspect-[2/3] rounded-2xl overflow-hidden border border-white/5 bg-black group cursor-pointer transition-all duration-300 hover:border-volt-400/30 hover:-translate-y-1 hover:shadow-2xl hover:shadow-volt-400/10"
    >
      {/* Background / photo placement */}
      <div className="absolute inset-0">
        {player.photo ? (
          <img src={player.photo} alt={`${player.firstName} ${player.lastName}`} className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105" />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-pitch-600 to-pitch-900 flex items-center justify-center">
            <span className="font-display font-black text-[90px] leading-none text-white/5 select-none">{displayJersey}</span>
          </div>
        )}
      </div>

      {/* Interface Gradient Overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-black/10 z-10" />

      {/* Top Details Panel */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-20 flex items-start justify-between">
        <div>
          <p className="text-[9px] uppercase tracking-[0.5px] text-white/50 font-semibold">{player.position?.replace('_', ' ')}</p>
          <h3 className="font-display font-black uppercase leading-none text-white text-base mt-1">
            {player.firstName}<br />{player.lastName}
          </h3>
        </div>
        <div className="text-right">
          <p className="text-[9px] text-white/40 uppercase tracking-wider">OVR</p>
          <div className={clsx('font-display text-3xl font-black leading-none', skillColor(overallRating))}>
            {overallRating}
          </div>
        </div>
      </div>

      {/* Backdropped Jersey Watermark */}
      <div className="absolute inset-0 flex items-center justify-center z-0 pointer-events-none">
        <span className="font-display font-black text-[100px] leading-none text-white/[0.04] select-none">{displayJersey}</span>
      </div>

      {/* Bottom Status Block */}
      <div className="absolute bottom-0 left-0 right-0 z-20 p-2.5">
        <div className="flex items-center justify-between">
          <Badge variant={statusVariant as any} size="sm">{player.registrationStatus}</Badge>
          <div className="text-right">
            <p className="text-[9px] text-white/40 uppercase">Reg No.</p>
            <p className="text-xs text-volt-400 font-mono font-bold">{player.registrationNumber || '—'}</p>
          </div>
        </div>
      </div>

      {/* Category Tag Header Flag */}
      <div className="absolute top-2.5 right-2.5 z-30">
        {player.category && (
          <span className="text-[9px] font-bold text-ice-400 bg-ice-400/10 border border-ice-400/20 px-1.5 py-0.5 rounded-full uppercase">
            {player.category}
          </span>
        )}
      </div>
    </div>
  );
};

export const ManagerPlayersPage: React.FC = () => {
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);
  const [team, setTeam] = useState<any>(null);
  const [players, setPlayers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>('');
  
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [search, setSearch] = useState('');
  
  const navigate = useNavigate(); // Hook registration handles routing pipelines

  // Load tournaments the manager is registered in
  useEffect(() => {
    tournamentApi.list({})
      .then((r: any) => {
        const list = Array.isArray(r.data?.data) ? r.data.data : [];
        setTournaments(list);
        if (activeTournament?._id && list.some((t: any) => t._id === activeTournament._id)) {
          setSelectedTournamentId(activeTournament._id);
        } else if (list.length > 0) {
          setSelectedTournamentId(list[0]._id);
        }
      })
      .catch(() => {});
  }, [activeTournament]);

  const load = useCallback(async () => {
    if (!selectedTournamentId) { setLoading(false); return; }
    setLoading(true);
    try {
      const r = await managerTeamApi.getMyTeamPlayers(selectedTournamentId);
      const d = (r as any).data.data;
      setTeam(d.team);
      setPlayers(d.players || []);
    } catch (err: any) {
      if (err.response?.status === 404) {
        setTeam(null);
        setPlayers([]);
      } else {
        toast.error('Failed to load team players');
      }
    } finally {
      setLoading(false);
    }
  }, [selectedTournamentId]);

  useEffect(() => { load(); }, [load]);

  const filteredPlayers = players.filter(p => {
    const term = search.toLowerCase();
    const firstName = p.firstName?.toLowerCase() || '';
    const lastName = p.lastName?.toLowerCase() || '';
    const regNum = p.registrationNumber?.toLowerCase() || '';
    return firstName.includes(term) || lastName.includes(term) || regNum.includes(term);
  });

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <p className="section-title mb-1">My Team</p>
          <h1 className="font-display font-black text-white text-3xl uppercase">My Players</h1>
          {team && (
            <p className="text-sm text-slate-400 mt-0.5">
              <span className="text-white font-semibold">{team.name}</span>
              {' · '}{players.length} player{players.length !== 1 ? 's' : ''}
            </p>
          )}
        </div>
        {team && (
          <Button variant="primary" onClick={() => setShowAdd(true)}>
            <Plus className="w-4 h-4 mr-2" />Add Player
          </Button>
        )}
      </div>

      <Card className="p-4 flex flex-wrap gap-3 items-end">
        {tournaments.length > 1 && (
          <div className="min-w-48 max-w-xs flex-1">
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
              Tournament
            </label>
            <select
              className="input w-full"
              value={selectedTournamentId}
              onChange={e => setSelectedTournamentId(e.target.value)}
            >
              {tournaments.map((t: any) => (
                <option key={t._id} value={t._id}>{t.name}</option>
              ))}
            </select>
          </div>
        )}

        {team && players.length > 0 && (
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input 
              className="input pl-10" 
              placeholder="Search team players..." 
              value={search} 
              onChange={(e) => setSearch(e.target.value)} 
            />
          </div>
        )}

        {team && players.length > 0 && (
          <div className="ml-auto flex items-center gap-1 bg-pitch-700 rounded-xl border border-white/10 overflow-hidden h-[42px] px-1">
            {(['grid', 'list'] as ViewMode[]).map(v => (
              <button 
                key={v} 
                onClick={() => setViewMode(v)}
                className={clsx(
                  'px-3 py-1.5 text-xs transition-colors rounded-lg', 
                  viewMode === v ? 'bg-volt-400 text-pitch-900 font-bold' : 'text-slate-400 hover:text-white'
                )}
              >
                {v === 'grid' ? (
                <span className="inline-flex items-center gap-1"><LayoutGrid className="w-3.5 h-3.5" /> Grid</span>
              ) : (
                <span className="inline-flex items-center gap-1"><List className="w-3.5 h-3.5" /> List</span>
              )}
              </button>
            ))}
          </div>
        )}
      </Card>

      {loading ? (
        viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            <Skeleton className="aspect-[2/3]" count={6} />
          </div>
        ) : (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16" />)}
          </div>
        )
      ) : !team ? (
        <EmptyState
          icon={<Users className="w-10 h-10" />}
          title="No team found"
          description={selectedTournamentId
            ? 'Your team registration may be pending approval, or you have not registered for this tournament yet.'
            : 'Select a tournament to view your team.'}
        />
      ) : players.length === 0 ? (
        <EmptyState
          icon={<Users className="w-10 h-10" />}
          title="No players yet"
          description="Start adding players to your team. Each player must have a valid date of birth and position."
          action={
            <Button variant="primary" onClick={() => setShowAdd(true)}>
              <Plus className="w-4 h-4 mr-2" />Add First Player
            </Button>
          }
        />
      ) : filteredPlayers.length === 0 ? (
        <EmptyState
          icon={<Search className="w-10 h-10" />}
          title="No matching players"
          description="Try adjusting your search query."
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          {filteredPlayers.map((p, index) => (
            <PlayerCard 
              key={p._id} 
              player={p} 
              index={index} 
              onClick={() => navigate(`/app/players/${p._id}`)} // Link Card to detail view
            />
          ))}
        </div>
      ) : (
        <div className="bg-pitch-800 border border-white/5 rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/5">
            <div className="flex items-center gap-3">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-black text-white"
                style={{ backgroundColor: team.primaryColor || '#3b82f6' }}
              >
                {team.shortName}
              </div>
              <div>
                <p className="font-bold text-white">{team.name}</p>
                <p className="text-xs text-slate-500">{filteredPlayers.length} / {team.squadSize || '?'} players display matches</p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-white/5">
                  {['#', 'Player', 'Position', 'Category', 'DoB', 'Status'].map(h => (
                    <th key={h} className="table-head px-4 py-3 text-left text-xs font-bold text-slate-400 uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredPlayers.map((p, i) => (
                  <tr 
                    key={p._id} 
                    onClick={() => navigate(`/app/players/${p._id}`)} // Link row item to detail view
                    className="border-b border-white/[0.02] last:border-0 hover:bg-white/[0.01] transition-colors cursor-pointer"
                  >
                    <td className="px-4 py-3 text-slate-500 text-sm">{p.jerseyNumber || i + 1}</td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white text-sm">{p.firstName} {p.lastName}</p>
                      <p className="text-xs text-slate-500">{p.registrationNumber}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={(positionColor[p.position] as any) || 'gray'} size="sm">
                        {p.position?.replace('_', ' ')}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <span className="badge badge-blue text-xs uppercase">{p.category}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-400 text-sm">
                      {p.dateOfBirth ? new Date(p.dateOfBirth).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={p.registrationStatus === 'approved' ? 'green' : p.registrationStatus === 'pending' ? 'yellow' : 'red' as any} size="sm">
                        {p.registrationStatus}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {team && (
        <AddPlayerModal
          isOpen={showAdd}
          onClose={() => setShowAdd(false)}
          tournamentId={selectedTournamentId}
          onAdded={load}
        />
      )}
    </div>
  );
};