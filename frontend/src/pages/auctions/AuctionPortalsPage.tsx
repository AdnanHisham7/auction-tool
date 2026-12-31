import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { Plus, Users, Settings, Play, QrCode, CheckCircle, XCircle, Eye, Trash2, ChevronRight, Zap, Trophy, Clock } from 'lucide-react';
import { auctionPortalApi } from '../../services/api';
import { AppDispatch } from '../../store';
import { fetchMeThunk } from '../../store/slices/authSlice';
import { Button, Badge, Card, Skeleton, EmptyState, Modal, Input, Select } from '../../components/ui';
import { toast } from 'sonner';
import { format } from 'date-fns';

// ─── Status helpers ───────────────────────────────────────────────────────────
const statusColor: Record<string, 'green' | 'blue' | 'yellow' | 'red' | 'gray'> = {
  config: 'gray', open: 'blue', active: 'yellow', paused: 'gray', completed: 'green', cancelled: 'red',
};
const statusLabel: Record<string, string> = {
  config: 'Configuration', open: 'Open (QR Active)', active: 'Auction Live', paused: 'Paused',
  completed: 'Completed', cancelled: 'Cancelled',
};

// ─── Create Portal Modal ─────────────────────────────────────────────────────
const CreatePortalModal: React.FC<{ isOpen: boolean; onClose: () => void; onCreated: () => void }> = ({ isOpen, onClose, onCreated }) => {
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    name: '', description: '',
    maxTeams: 8, maxPlayersTotal: 100, minPlayersToStart: 20,
    baseBidIncrement: 1000, countdownDuration: 30,
    maxPlayersPerManager: 15, minPlayersPerManager: 11,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { toast.error('Portal name is required'); return; }
    setLoading(true);
    try {
      await auctionPortalApi.create({
        name: form.name,
        description: form.description,
        config: {
          maxTeams: form.maxTeams, maxPlayersTotal: form.maxPlayersTotal,
          minPlayersToStart: form.minPlayersToStart, baseBidIncrement: form.baseBidIncrement,
          countdownDuration: form.countdownDuration, maxPlayersPerManager: form.maxPlayersPerManager,
          minPlayersPerManager: form.minPlayersPerManager,
        },
      });
      toast.success('Auction portal created');
      onCreated(); onClose();
    } catch (err: any) { toast.error(err.response?.data?.message || 'Failed to create portal');
    } finally { setLoading(false); }
  };

  const f = (k: keyof typeof form, v: any) => setForm(p => ({ ...p, [k]: v }));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Create Auction Portal" size="lg">
      <form onSubmit={handleSubmit} className="space-y-5">
        <Input label="Portal Name *" value={form.name} onChange={e => f('name', e.target.value)} placeholder="e.g. Summer Auction 2025" required />
        <div>
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Description</label>
          <textarea className="input w-full h-20 resize-none" value={form.description} onChange={e => f('description', e.target.value)} placeholder="Optional description..." />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Max Teams</label><input type="number" className="input w-full" value={form.maxTeams} min={2} onChange={e => f('maxTeams', +e.target.value)} /></div>
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Max Players Total</label><input type="number" className="input w-full" value={form.maxPlayersTotal} min={10} onChange={e => f('maxPlayersTotal', +e.target.value)} /></div>
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Min Players to Start</label><input type="number" className="input w-full" value={form.minPlayersToStart} min={5} onChange={e => f('minPlayersToStart', +e.target.value)} /></div>
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Bid Increment (₹)</label><input type="number" className="input w-full" value={form.baseBidIncrement} min={100} onChange={e => f('baseBidIncrement', +e.target.value)} /></div>
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Countdown (sec)</label><input type="number" className="input w-full" value={form.countdownDuration} min={10} max={120} onChange={e => f('countdownDuration', +e.target.value)} /></div>
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Max Players/Manager</label><input type="number" className="input w-full" value={form.maxPlayersPerManager} min={1} onChange={e => f('maxPlayersPerManager', +e.target.value)} /></div>
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Min Players/Manager</label><input type="number" className="input w-full" value={form.minPlayersPerManager} min={1} onChange={e => f('minPlayersPerManager', +e.target.value)} /></div>
        </div>
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">Cancel</Button>
          <Button type="submit" variant="primary" isLoading={loading} className="flex-1">Create Portal</Button>
        </div>
      </form>
    </Modal>
  );
};

// ─── Add Team Modal ───────────────────────────────────────────────────────────
const AddTeamModal: React.FC<{ isOpen: boolean; onClose: () => void; portalId: string; onAdded: () => void }> = ({ isOpen, onClose, portalId, onAdded }) => {
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ managerName: '', managerEmail: '', teamName: '', budget: 1000000 });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await auctionPortalApi.addTeam(portalId, {
        managerName: form.managerName.trim(),
        managerEmail: form.managerEmail.trim(),
        teamName: form.teamName.trim(),
        budget: Number(form.budget),
      });
      toast.success('Team added');
      onAdded(); onClose();
      setForm({ managerName: '', managerEmail: '', teamName: '', budget: 1000000 });
    } catch (err: any) { toast.error(err.response?.data?.message || 'Failed to add team');
    } finally { setLoading(false); }
  };

  const f = (k: keyof typeof form, v: any) => setForm(p => ({ ...p, [k]: v }));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Team / Manager">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input label="Team Name *" value={form.teamName} onChange={e => f('teamName', e.target.value)} required />
        <Input label="Manager Name *" value={form.managerName} onChange={e => f('managerName', e.target.value)} required />
        <Input label="Manager Email *" type="email" value={form.managerEmail} onChange={e => f('managerEmail', e.target.value)} required />
        <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Auction Budget (₹)</label><input type="number" className="input w-full" value={form.budget} min={0} onChange={e => f('budget', +e.target.value)} /></div>
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">Cancel</Button>
          <Button type="submit" variant="primary" isLoading={loading} className="flex-1">Add Team</Button>
        </div>
      </form>
    </Modal>
  );
};

// ─── Add Player Modal ─────────────────────────────────────────────────────────
const POSITIONS = ['goalkeeper','defender','midfielder','forward','all_rounder'];
const CATEGORIES = ['A','B','C','D','uncategorized'];

const AddPlayerModal: React.FC<{ isOpen: boolean; onClose: () => void; portalId: string; onAdded: () => void }> = ({ isOpen, onClose, portalId, onAdded }) => {
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ firstName: '', lastName: '', dateOfBirth: '', position: 'midfielder', category: 'C', nationality: '', jerseyNumber: '', basePrice: 10000, bio: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await auctionPortalApi.addPlayer(portalId, { ...form, jerseyNumber: form.jerseyNumber ? +form.jerseyNumber : undefined });
      toast.success('Player added to pool');
      onAdded(); onClose();
      setForm({ firstName: '', lastName: '', dateOfBirth: '', position: 'midfielder', category: 'C', nationality: '', jerseyNumber: '', basePrice: 10000, bio: '' });
    } catch (err: any) { toast.error(err.response?.data?.message || 'Failed to add player');
    } finally { setLoading(false); }
  };

  const f = (k: keyof typeof form, v: any) => setForm(p => ({ ...p, [k]: v }));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Player to Pool" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Input label="First Name *" value={form.firstName} onChange={e => f('firstName', e.target.value)} required />
          <Input label="Last Name" value={form.lastName} onChange={e => f('lastName', e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Date of Birth *</label><input type="date" className="input w-full" value={form.dateOfBirth} onChange={e => f('dateOfBirth', e.target.value)} required /></div>
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Jersey No.</label><input type="number" className="input w-full" value={form.jerseyNumber} min={1} max={99} onChange={e => f('jerseyNumber', e.target.value)} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Select label="Position *" value={form.position} onChange={e => f('position', e.target.value)} options={POSITIONS.map(p => ({ value: p, label: p.replace('_',' ').replace(/\b\w/g, c => c.toUpperCase()) }))} />
          <Select label="Category" value={form.category} onChange={e => f('category', e.target.value)} options={CATEGORIES.map(c => ({ value: c, label: c }))} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label="Nationality" value={form.nationality} onChange={e => f('nationality', e.target.value)} />
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Base Price (₹)</label><input type="number" className="input w-full" value={form.basePrice} min={0} onChange={e => f('basePrice', +e.target.value)} /></div>
        </div>
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">Cancel</Button>
          <Button type="submit" variant="primary" isLoading={loading} className="flex-1">Add Player</Button>
        </div>
      </form>
    </Modal>
  );
};

// ─── Convert to Tournament Modal ──────────────────────────────────────────────
const ConvertToTournamentModal: React.FC<{ isOpen: boolean; onClose: () => void; portalId: string; onConverted: () => void }> = ({ isOpen, onClose, portalId, onConverted }) => {
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ tournamentName: '', startDate: '', endDate: '', venue: '', paymentReference: '' });
  const f = (k: keyof typeof form, v: string) => setForm(p => ({ ...p, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.startDate || !form.endDate) { toast.error('Start and end dates are required'); return; }
    setLoading(true);
    try {
      await auctionPortalApi.convertToTournament(portalId, form);
      toast.success('Auction converted to tournament successfully! You now have access to the full tournament portal.');
      onConverted(); onClose();
    } catch (err: any) { toast.error(err.response?.data?.message || 'Conversion failed');
    } finally { setLoading(false); }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Convert to Tournament Portal">
      <div className="bg-volt-400/10 border border-volt-400/20 rounded-xl p-4 mb-4">
        <p className="text-sm font-bold text-volt-400 mb-1 flex items-center gap-1.5">
          <Trophy className="w-4 h-4" /> Upgrade to Tournament Portal
        </p>
        <p className="text-xs text-slate-400">All auction results (managers with their acquired players) will be transferred automatically into a new tournament. You'll gain full fixture, match, and stats management.</p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input label="Tournament Name" value={form.tournamentName} onChange={e => f('tournamentName', e.target.value)} placeholder="Leave blank to auto-generate" />
        <div className="grid grid-cols-2 gap-3">
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Start Date *</label><input type="date" className="input w-full" value={form.startDate} onChange={e => f('startDate', e.target.value)} required /></div>
          <div><label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">End Date *</label><input type="date" className="input w-full" value={form.endDate} onChange={e => f('endDate', e.target.value)} required /></div>
        </div>
        <Input label="Venue" value={form.venue} onChange={e => f('venue', e.target.value)} placeholder="Optional" />
        <Input label="Payment Reference" value={form.paymentReference} onChange={e => f('paymentReference', e.target.value)} placeholder="Upgrade payment reference" />
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">Cancel</Button>
          <Button type="submit" variant="primary" isLoading={loading} className="flex-1">Convert & Upgrade</Button>
        </div>
      </form>
    </Modal>
  );
};

// ─── Portal Detail Page ───────────────────────────────────────────────────────
export const AuctionPortalDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();
  const [portal, setPortal] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showAddTeam, setShowAddTeam] = useState(false);
  const [showAddPlayer, setShowAddPlayer] = useState(false);
  const [showConvert, setShowConvert] = useState(false);
  const [showEditConfig, setShowEditConfig] = useState(false);
  const [tab, setTab] = useState<'teams' | 'players' | 'settings'>('teams');

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const r = await auctionPortalApi.getById(id);
      setPortal((r as any).data.data);
    } catch { toast.error('Failed to load auction portal'); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const handleOpenReg = async () => {
    try { await auctionPortalApi.openRegistration(id!); toast.success('Registration opened — QR is now active'); load(); }
    catch (err: any) { toast.error(err.response?.data?.message || 'Failed'); }
  };

  const handleStart = async () => {
    if (!confirm('Start the auction? This cannot be undone.')) return;
    try {
      await auctionPortalApi.start(id!);
      toast.success('Auction started! Entering auction room...');
      // Navigate to the live auction room — AuctionPortal ID is used as the room ID
      navigate(`/app/auctions/${id}`);
    }
    catch (err: any) { toast.error(err.response?.data?.message || 'Failed to start auction'); }
  };

  const handleApprovePlayer = async (playerId: string) => {
    try { await auctionPortalApi.approvePlayer(id!, playerId); toast.success('Player approved'); load(); }
    catch { toast.error('Failed'); }
  };
  const handleRejectPlayer = async (playerId: string) => {
    try { await auctionPortalApi.rejectPlayer(id!, playerId); toast.success('Player rejected'); load(); }
    catch { toast.error('Failed'); }
  };
  const handleRemovePlayer = async (playerId: string) => {
    if (!confirm('Remove this player?')) return;
    try { await auctionPortalApi.removePlayer(id!, playerId); toast.success('Player removed'); load(); }
    catch { toast.error('Failed'); }
  };
  const handleRemoveTeam = async (teamId: string) => {
    if (!confirm('Remove this team?')) return;
    try { await auctionPortalApi.removeTeam(id!, teamId); toast.success('Team removed'); load(); }
    catch { toast.error('Failed'); }
  };

  if (loading) return <div className="space-y-4"><Skeleton className="h-32" /><Skeleton className="h-64" /></div>;
  if (!portal) return <div className="text-slate-400">Portal not found</div>;

  const canEdit = ['config', 'open'].includes(portal.status);
  const canStart = ['config', 'open'].includes(portal.status);
  const isCompleted = portal.status === 'completed';
  const approvedPlayers = portal.players?.filter((p: any) => p.registrationStatus === 'approved') || [];
  const pendingPlayers = portal.players?.filter((p: any) => p.registrationStatus === 'pending') || [];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={() => navigate('/app/auction-portals')} className="text-slate-500 hover:text-white text-sm transition-colors">← Back</button>
        <div className="flex-1">
          <h1 className="font-display font-black text-white text-2xl uppercase">{portal.name}</h1>
          <div className="flex items-center gap-2 mt-1">
            <Badge variant={statusColor[portal.status] || 'gray'}>{statusLabel[portal.status] || portal.status}</Badge>
            {portal.roomCode && <span className="text-xs text-slate-500 font-mono">Room: {portal.roomCode}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {portal.status === 'config' && (
            <Button variant="secondary" size="sm" onClick={handleOpenReg}><QrCode className="w-4 h-4 mr-1.5" />Open Registration</Button>
          )}
          {canStart && portal.teams?.length >= 2 && approvedPlayers.length >= (portal.config?.minPlayersToStart || 20) && (
            <Button variant="primary" size="sm" onClick={handleStart}><Play className="w-4 h-4 mr-1.5" />Start Auction</Button>
          )}
          {portal.status === 'active' && (
            <Button variant="primary" size="sm" onClick={() => navigate(`/app/auctions/${id}`)}><Zap className="w-4 h-4 mr-1.5" />Enter Live Room</Button>
          )}
          {isCompleted && !portal.convertedTournamentId && (
            <Button variant="primary" size="sm" onClick={() => setShowConvert(true)}>
              <Trophy className="w-4 h-4 mr-1.5" /> Convert to Tournament
            </Button>
          )}
          {isCompleted && (
            <Button variant="secondary" size="sm" onClick={() => navigate(`/app/auction-portals/${id}/results`)}><Eye className="w-4 h-4 mr-1.5" />Results</Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ['Teams', portal.teams?.length || 0, `/ ${portal.config?.maxTeams}`, 'text-volt-400'],
          ['Players (Approved)', approvedPlayers.length, `/ ${portal.config?.maxPlayersTotal}`, 'text-field-400'],
          ['Pending Review', pendingPlayers.length, 'players', 'text-ember-400'],
          ['Min to Start', portal.config?.minPlayersToStart || 20, 'players', 'text-ice-400'],
        ].map(([label, val, sub, color]) => (
          <div key={label as string} className="bg-pitch-800 border border-white/5 rounded-2xl p-4 text-center">
            <p className={`font-display font-black text-3xl leading-none ${color}`}>{val}</p>
            <p className="text-[10px] text-slate-500 mt-0.5">{sub}</p>
            <p className="text-xs text-slate-400 uppercase mt-1">{label}</p>
          </div>
        ))}
      </div>

      {portal.qrCodeUrl && portal.status === 'open' && (
        <div className="bg-pitch-800 border border-volt-400/20 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center gap-5">
          <img src={portal.qrCodeUrl} alt="QR Code" className="w-24 h-24 rounded-xl bg-white p-1 flex-shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-white mb-1">Player Self-Registration QR</p>
            <p className="text-sm text-slate-400 mb-2">Players can scan this QR code or open the link below to register themselves. Entries arrive as <strong className="text-ember-400">Pending</strong> for your approval.</p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono text-slate-400 bg-pitch-900 border border-white/10 px-2.5 py-1 rounded-lg">
                Room Code: {portal.roomCode}
              </span>
              <a
                href={`/auction-register/${portal.roomCode}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-volt-400 hover:underline font-medium break-all"
              >
                {`${window.location.origin}/auction-register/${portal.roomCode}`}
              </a>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`${window.location.origin}/auction-register/${portal.roomCode}`);
                  toast.success('Registration link copied');
                }}
                className="text-xs text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 px-2.5 py-1 rounded-lg transition-colors"
              >
                Copy Link
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex gap-1 border-b border-white/5">
        {(['teams', 'players', 'settings'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2.5 text-sm font-semibold transition-colors capitalize ${tab === t ? 'text-volt-400 border-b-2 border-volt-400' : 'text-slate-500 hover:text-white'}`}>
            {t === 'players' ? `Players (${approvedPlayers.length}${pendingPlayers.length ? ` + ${pendingPlayers.length} pending` : ''})` : t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'teams' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-white">Teams ({portal.teams?.length || 0})</h3>
            {canEdit && <Button variant="primary" size="sm" onClick={() => setShowAddTeam(true)}><Plus className="w-4 h-4 mr-1.5" />Add Team</Button>}
          </div>
          {portal.teams?.length === 0 ? (
            <EmptyState icon={<Users className="w-8 h-8" />} title="No teams yet" description="Add teams and their managers to get started." />
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {portal.teams?.map((team: any) => (
                <div key={team._id} className="bg-pitch-800 border border-white/5 rounded-2xl p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-bold text-white">{team.teamName}</p>
                      <p className="text-sm text-slate-400">{team.managerName}</p>
                      <p className="text-xs text-slate-500">{team.managerEmail}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-volt-400">₹{team.budget?.toLocaleString()}</p>
                      <p className="text-xs text-slate-500">Budget</p>
                      {canEdit && (
                        <button onClick={() => handleRemoveTeam(team._id)} className="text-ember-400 hover:text-ember-300 mt-2 transition-colors"><Trash2 className="w-4 h-4" /></button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'players' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-bold text-white">Player Pool</h3>
            {canEdit && <Button variant="primary" size="sm" onClick={() => setShowAddPlayer(true)}><Plus className="w-4 h-4 mr-1.5" />Add Player</Button>}
          </div>
          {pendingPlayers.length > 0 && (
            <div className="bg-ember-400/10 border border-ember-400/20 rounded-xl p-3">
              <p className="text-sm font-bold text-ember-400 mb-2 flex items-center gap-1.5">
                <Clock className="w-4 h-4" /> Pending QR Registrations ({pendingPlayers.length})
              </p>
              <div className="space-y-2">
                {pendingPlayers.map((p: any) => (
                  <div key={p._id} className="flex items-center justify-between bg-pitch-800 rounded-xl px-3 py-2">
                    <div>
                      <p className="text-sm font-semibold text-white">{p.firstName} {p.lastName}</p>
                      <p className="text-xs text-slate-500">{p.position} · {p.registrationNumber}</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => handleApprovePlayer(p._id)} className="text-field-400 hover:text-field-300 transition-colors" title="Approve"><CheckCircle className="w-5 h-5" /></button>
                      <button onClick={() => handleRejectPlayer(p._id)} className="text-ember-400 hover:text-ember-300 transition-colors" title="Reject"><XCircle className="w-5 h-5" /></button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {approvedPlayers.length === 0 ? (
            <EmptyState icon={<Users className="w-8 h-8" />} title="No approved players" description="Add players manually or open registration for QR self-registration." />
          ) : (
            <div className="bg-pitch-800 border border-white/5 rounded-2xl overflow-hidden">
              <table className="w-full">
                <thead><tr className="border-b border-white/5">{['Player', 'Position', 'Cat', 'Base Price', 'Status', ''].map(h => <th key={h} className="table-head text-left px-4 py-3 text-xs font-bold text-slate-400 uppercase tracking-wider">{h}</th>)}</tr></thead>
                <tbody>
                  {approvedPlayers.map((p: any) => (
                    <tr key={p._id} className="border-b border-white/[0.02] last:border-0 hover:bg-white/[0.01] transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-white text-sm">{p.firstName} {p.lastName}</p>
                        <p className="text-xs text-slate-500">{p.registrationNumber}</p>
                      </td>
                      <td className="px-4 py-3"><span className="badge badge-gray text-xs">{p.position}</span></td>
                      <td className="px-4 py-3"><span className="badge badge-blue text-xs">{p.category}</span></td>
                      <td className="px-4 py-3 font-mono text-slate-300 text-sm">₹{p.basePrice?.toLocaleString()}</td>
                      <td className="px-4 py-3">
                        <Badge variant={p.auctionStatus === 'sold' ? 'green' : p.auctionStatus === 'unsold' ? 'red' : 'gray'}>
                          {p.auctionStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canEdit && <button onClick={() => handleRemovePlayer(p._id)} className="text-slate-600 hover:text-ember-400 transition-colors"><Trash2 className="w-4 h-4" /></button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'settings' && (
        <div className="bg-pitch-800 border border-white/5 rounded-2xl p-5">
          <h3 className="font-bold text-white mb-4">Portal Configuration</h3>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {[
              ['Max Teams', portal.config?.maxTeams],
              ['Max Players Total', portal.config?.maxPlayersTotal],
              ['Min Players to Start', portal.config?.minPlayersToStart],
              ['Bid Increment', `₹${portal.config?.baseBidIncrement?.toLocaleString()}`],
              ['Countdown', `${portal.config?.countdownDuration}s`],
              ['Max Players/Manager', portal.config?.maxPlayersPerManager],
              ['Min Players/Manager', portal.config?.minPlayersPerManager],
            ].map(([label, val]) => (
              <div key={label as string} className="bg-pitch-700/50 rounded-xl p-3">
                <p className="text-xs text-slate-500 uppercase tracking-wider">{label}</p>
                <p className="text-lg font-bold text-white mt-1">{val}</p>
              </div>
            ))}
          </div>
          {canEdit && (
            <div className="mt-4">
              <Button variant="secondary" size="sm" onClick={() => setShowEditConfig(true)}>
                <Settings className="w-4 h-4 mr-1.5" />Edit Configuration
              </Button>
            </div>
          )}
        </div>
      )}

      <AddTeamModal isOpen={showAddTeam} onClose={() => setShowAddTeam(false)} portalId={id!} onAdded={load} />
      <AddPlayerModal isOpen={showAddPlayer} onClose={() => setShowAddPlayer(false)} portalId={id!} onAdded={load} />
      <ConvertToTournamentModal
        isOpen={showConvert}
        onClose={() => setShowConvert(false)}
        portalId={id!}
        onConverted={() => {
          dispatch(fetchMeThunk());
          load();
          navigate('/app/tournaments');
        }}
      />
      {showEditConfig && (
        <EditConfigModal
          portal={portal}
          onClose={() => setShowEditConfig(false)}
          onSaved={() => { setShowEditConfig(false); load(); }}
        />
      )}
    </div>
  );
};

// ─── Portals List Page ────────────────────────────────────────────────────────
export const AuctionPortalsPage: React.FC = () => {
  const navigate = useNavigate();
  const [portals, setPortals] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await auctionPortalApi.list();
      const data = (r as any).data;
      setPortals(data.data || []);
      setTotal(data.meta?.total || 0);
    } catch { toast.error('Failed to load auction portals'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <p className="section-title mb-1">Auction Portal</p>
          <h1 className="font-display font-black text-white text-3xl uppercase">Auction Portals</h1>
          <p className="text-sm text-slate-500 mt-0.5">{total} total · No tournament required</p>
        </div>
        <Button variant="primary" onClick={() => setShowCreate(true)}><Plus className="w-4 h-4 mr-2" />New Portal</Button>
      </div>

      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-44" />)}</div>
      ) : portals.length === 0 ? (
        <EmptyState
          icon={<Zap className="w-10 h-10" />}
          title="No Auction Portals"
          description="Create your first standalone auction portal. No tournament setup required — just configure teams, add players, and run your auction."
          action={<Button variant="primary" onClick={() => setShowCreate(true)}><Plus className="w-4 h-4 mr-2" />Create Portal</Button>}
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {portals.map((p) => (
            <div key={p._id} onClick={() => navigate(`/app/auction-portals/${p._id}`)}
              className="bg-pitch-800 border border-white/5 rounded-2xl p-5 cursor-pointer hover:border-volt-400/30 transition-all group">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="font-bold text-white group-hover:text-volt-400 transition-colors">{p.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{p.roomCode}</p>
                </div>
                <Badge variant={statusColor[p.status] || 'gray'}>{statusLabel[p.status] || p.status}</Badge>
              </div>
              {p.description && <p className="text-sm text-slate-400 mb-3 line-clamp-2">{p.description}</p>}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div><p className="font-bold text-white">{p.teams?.length || 0}</p><p className="text-[10px] text-slate-500">Teams</p></div>
                <div><p className="font-bold text-white">{p.players?.filter((pl: any) => pl.registrationStatus === 'approved').length || 0}</p><p className="text-[10px] text-slate-500">Players</p></div>
                <div><p className="font-bold text-white">{p.players?.filter((pl: any) => pl.registrationStatus === 'pending').length || 0}</p><p className="text-[10px] text-slate-500">Pending</p></div>
              </div>
              <div className="flex items-center justify-between mt-3 pt-3 border-t border-white/5">
                <p className="text-xs text-slate-500">{p.createdAt ? format(new Date(p.createdAt), 'dd MMM yyyy') : ''}</p>
                <ChevronRight className="w-4 h-4 text-slate-600 group-hover:text-volt-400 transition-colors" />
              </div>
            </div>
          ))}
        </div>
      )}

      <CreatePortalModal isOpen={showCreate} onClose={() => setShowCreate(false)} onCreated={load} />
    </div>
  );
};

const EditConfigModal: React.FC<{ portal: any; onClose: () => void; onSaved: () => void }> = ({ portal, onClose, onSaved }) => {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    baseBidIncrement: portal.config?.baseBidIncrement ?? 1000,
    countdownDuration: portal.config?.countdownDuration ?? 30,
    maxTeams: portal.config?.maxTeams ?? 8,
    maxPlayersTotal: portal.config?.maxPlayersTotal ?? 100,
    minPlayersToStart: portal.config?.minPlayersToStart ?? 20,
    minPlayersPerManager: portal.config?.minPlayersPerManager ?? 11,
    maxPlayersPerManager: portal.config?.maxPlayersPerManager ?? 15,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await auctionPortalApi.updateConfig(portal._id, { config: form });
      toast.success('Portal configuration updated');
      onSaved();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update configuration');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Edit Portal Configuration">
      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          {([
            ['Max Teams', 'maxTeams', 2],
            ['Max Players Total', 'maxPlayersTotal', 2],
            ['Min Players to Start', 'minPlayersToStart', 2],
            ['Bid Increment (₹)', 'baseBidIncrement', 1],
            ['Countdown (sec)', 'countdownDuration', 5],
            ['Min Players/Manager', 'minPlayersPerManager', 1],
            ['Max Players/Manager', 'maxPlayersPerManager', 1],
          ] as const).map(([label, key, min]) => (
            <div key={key}>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">{label}</label>
              <input
                type="number"
                className="input w-full"
                min={min}
                value={form[key]}
                onChange={(e) => setForm((p) => ({ ...p, [key]: Number(e.target.value) }))}
              />
            </div>
          ))}
        </div>
        <div className="flex gap-3 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} className="flex-1">Cancel</Button>
          <Button type="submit" variant="primary" isLoading={saving} className="flex-1">Save Config</Button>
        </div>
      </form>
    </Modal>
  );
};