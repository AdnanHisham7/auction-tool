import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Plus, Trophy, Calendar, Users, QrCode, Download, Edit, Globe, Lock, Shield, Share2 } from 'lucide-react';
import { tournamentApi } from '../../services/api';
import { Tournament } from '../../types';
import { RootState } from '../../store';
import { Button, Badge, Card, Skeleton, EmptyState, Modal, Input, Select, StatCard, Tabs } from '../../components/ui';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { toast } from 'sonner';
import QRCode from 'react-qr-code';
import { PlayersTab, TeamsTab, FixturesTab, StandingsTab, AuctionTab } from './TabComponents';
import { SetupAuctionModal } from './SetupAuctionModal';

const statusColor: Record<string, any> = {
  ongoing: 'green', registration_open: 'blue', auction_active: 'yellow',
  draft: 'gray', completed: 'gray', cancelled: 'red', auction_pending: 'yellow',
  fixture_generation: 'blue', registration_closed: 'gray',
};

const statusLabel: Record<string, string> = {
  ongoing: 'Ongoing', registration_open: 'Registration Open', auction_active: 'Auction Live',
  draft: 'Draft', completed: 'Completed', cancelled: 'Cancelled',
  fixture_generation: 'Generating Fixtures', auction_pending: 'Auction Pending',
  registration_closed: 'Reg. Closed',
};

const formatLabel: Record<string, string> = {
  franchise_league: 'Franchise League', knockout: 'Knockout',
  group_knockout: 'Group + Knockout', round_robin: 'Round Robin', hybrid: 'Hybrid',
};

const createSchema = z.object({
  name: z.string().min(3, 'Min 3 characters'),
  format: z.enum(['franchise_league', 'knockout', 'group_knockout', 'round_robin', 'hybrid']),
  description: z.string().optional(),
  registrationDeadline: z.string().min(1, 'Required'),
  startDate: z.string().min(1, 'Required'),
  endDate: z.string().min(1, 'Required'),
  venue: z.string().optional(),
  maxTeams: z.number().min(2).max(128),
  entryFee: z.number().min(0).optional(),
  prizePool: z.number().min(0).optional(),
  currency: z.string().default('INR'),
});
type CreateForm = z.infer<typeof createSchema>;

const CreateTournamentModal: React.FC<{ isOpen: boolean; onClose: () => void; onCreated: () => void }> = ({ isOpen, onClose, onCreated }) => {
  const [isLoading, setIsLoading] = useState(false);
  const { register, handleSubmit, formState: { errors }, reset } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { format: 'knockout', maxTeams: 16, currency: 'INR' },
  });

  const onSubmit = async (data: CreateForm) => {
    setIsLoading(true);
    try {
      await tournamentApi.create(data as any);
      toast.success('Tournament created!');
      reset();
      onCreated();
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create tournament');
    } finally { setIsLoading(false); }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Create Tournament" size="lg">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Input label="Tournament Name" placeholder="Premier League 2025" error={errors.name?.message} {...register('name')} />
        <Select label="Competition Format" error={errors.format?.message} options={[
          { value: 'franchise_league', label: 'Franchise League' },
          { value: 'knockout', label: 'Knockout Tournament' },
          { value: 'group_knockout', label: 'Group Stage + Knockout' },
          { value: 'round_robin', label: 'Round Robin / League' },
          { value: 'hybrid', label: 'Hybrid Format' },
        ]} {...register('format')} />
        
        {/* Responsive Grid layouts within Modals */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input label="Max Teams" type="number" error={errors.maxTeams?.message} {...register('maxTeams', { valueAsNumber: true })} />
          <Input label="Venue" placeholder="City Stadium" {...register('venue')} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input label="Registration Deadline" type="date" error={errors.registrationDeadline?.message} {...register('registrationDeadline')} />
          <Input label="Start Date" type="date" error={errors.startDate?.message} {...register('startDate')} />
          <Input label="End Date" type="date" error={errors.endDate?.message} {...register('endDate')} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input label="Entry Fee" type="number" placeholder="0" {...register('entryFee', { valueAsNumber: true })} />
          <Input label="Prize Pool" type="number" placeholder="0" {...register('prizePool', { valueAsNumber: true })} />
          <Select label="Currency" options={[{ value: 'INR', label: 'INR ₹' }, { value: 'USD', label: 'USD $' }]} {...register('currency')} />
        </div>
        <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} className="w-full sm:w-auto">Cancel</Button>
          <Button type="submit" isLoading={isLoading} className="w-full sm:flex-1">Create Tournament</Button>
        </div>
      </form>
    </Modal>
  );
};

export const TournamentsPage: React.FC = () => {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterFormat, setFilterFormat] = useState('');
  const { user } = useSelector((s: RootState) => s.auth);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const fn = (user?.role === 'association' || user?.role === 'super_admin')
        ? tournamentApi.list : tournamentApi.listPublic;
      const res = await fn({ search, status: filterStatus, format: filterFormat });
      setTournaments(res.data.data);
    } catch { toast.error('Failed to load tournaments'); }
    finally { setLoading(false); }
  }, [search, filterStatus, filterFormat, user?.role]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-6 animate-fade-in px-4 sm:px-0">
      <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
        <div>
          <p className="section-title mb-1">Competition</p>
          <h1 className="font-display font-black text-white text-3xl uppercase tracking-tight">Tournaments</h1>
          <p className="text-sm text-slate-500 mt-0.5">{tournaments.length} tournaments</p>
        </div>
        {(user?.role === 'association' || user?.role === 'super_admin') && (
          <Button icon={<Plus className="w-4 h-4" />} onClick={() => setShowCreate(true)} className="w-full sm:w-auto">New Tournament</Button>
        )}
      </div>

      <Card className="p-4 flex flex-col sm:flex-row flex-wrap gap-3">
        <input className="input w-full sm:flex-1 min-w-0 sm:min-w-48" placeholder="Search tournaments..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input w-full sm:w-auto sm:min-w-40" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
          <option value="">All Statuses</option>
          {Object.entries(statusLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="input w-full sm:w-auto sm:min-w-40" value={filterFormat} onChange={(e) => setFilterFormat(e.target.value)}>
          <option value="">All Formats</option>
          {Object.entries(formatLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Card>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"><Skeleton className="h-56" count={6} /></div>
      ) : tournaments.length === 0 ? (
        <EmptyState icon="🏆" title="No tournaments found"
          description="Try adjusting your filters or create a new tournament"
          action={(user?.role === 'association') ? <Button onClick={() => setShowCreate(true)}>Create Tournament</Button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tournaments.map((t) => (
            <Card key={t._id} className="overflow-hidden cursor-pointer group" hover glow onClick={() => navigate(`/tournaments/${t._id}`)}>
              <div className="h-28 bg-gradient-to-br from-pitch-600 to-pitch-800 relative overflow-hidden">
                {t.banner
                  ? <img src={t.banner} alt={t.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  : <div className="absolute inset-0 flex items-center justify-center opacity-10"><Trophy className="w-16 h-16 text-white" /></div>
                }
                <div className="absolute top-3 left-3">
                  <Badge variant={statusColor[t.status] || 'gray'} dot>{statusLabel[t.status] || t.status}</Badge>
                </div>
                {t.logo && (
                  <div className="absolute bottom-3 right-3 w-10 h-10 rounded-xl overflow-hidden bg-pitch-900/80 p-1">
                    <img src={t.logo} alt="logo" className="w-full h-full object-contain" />
                  </div>
                )}
              </div>
              <div className="p-4">
                <h3 className="font-display font-black text-white text-lg uppercase leading-tight mb-1 group-hover:text-volt-400 transition-colors">{t.name}</h3>
                <p className="text-xs text-slate-500 mb-3">{formatLabel[t.format]}</p>
                <div className="grid grid-cols-3 gap-2 mb-3">
                  <div className="text-center">
                    <p className="font-display text-volt-400 text-base">{t.registeredTeams}</p>
                    <p className="text-[10px] text-slate-600 uppercase">Teams</p>
                  </div>
                  <div className="text-center">
                    <p className="font-display text-ice-400 text-base">{t.maxTeams}</p>
                    <p className="text-[10px] text-slate-600 uppercase">Max</p>
                  </div>
                  <div className="text-center">
                    <p className="font-display text-field-400 text-base">{t.prizePool ? `₹${(t.prizePool / 1000).toFixed(0)}K` : '-'}</p>
                    <p className="text-[10px] text-slate-600 uppercase">Prize</p>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{format(new Date(t.startDate), 'MMM d, yyyy')}</span>
                  {t.settings?.publicRegistration
                    ? <span className="flex items-center gap-1 text-field-400"><Globe className="w-3 h-3" />Public</span>
                    : <span className="flex items-center gap-1 text-slate-500"><Lock className="w-3 h-3" />Private</span>
                  }
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      <CreateTournamentModal isOpen={showCreate} onClose={() => setShowCreate(false)} onCreated={load} />
    </div>
  );
};

export const TournamentDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');
  const [showQR, setShowQR] = useState(false);
  const { user } = useSelector((s: RootState) => s.auth);
  const navigate = useNavigate();
  const isAdmin = user?.role === 'association' || user?.role === 'super_admin';
  const [showSetupAuction, setShowSetupAuction] = useState(false);

  useEffect(() => {
    if (!id) return;
    Promise.all([tournamentApi.getById(id), tournamentApi.getStats(id)])
      .then(([tRes, sRes]) => { setTournament(tRes.data.data); setStats(sRes.data.data); })
      .catch(() => toast.error('Failed to load tournament'))
      .finally(() => setLoading(false));
  }, [id]);

  const updateStatus = async (status: string) => {
    if (!id || !tournament) return;
    try {
      await tournamentApi.updateStatus(id, status);
      setTournament({ ...tournament, status: status as any });
      toast.success('Status updated');
    } catch (err: any) { toast.error(err.response?.data?.message || 'Failed'); }
  };

  if (loading) return <div className="space-y-4 px-4 sm:px-0"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  if (!tournament) return <EmptyState icon="❌" title="Tournament not found" />;

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'players', label: 'Players' },
    { id: 'teams', label: 'Teams' },
    ...(tournament.auctionId ? [{ id: 'auction', label: 'Auction' }] : []),
    { id: 'fixtures', label: 'Fixtures' },
    { id: 'standings', label: 'Standings' },
    ...(isAdmin ? [{ id: 'settings', label: 'Settings' }] : []),
  ];

  return (
    <div className="space-y-6 animate-fade-in px-4 sm:px-0">
      
      {/* 1. HERO BANNER - Shifted layout mechanics for Mobile */}
      <div className="relative rounded-2xl overflow-hidden min-h-[16rem] md:min-h-0 md:h-48">
        {tournament.banner
          ? <img src={tournament.banner} alt={tournament.name} className="absolute inset-0 w-full h-full object-cover" />
          : <div className="absolute inset-0 w-full h-full bg-gradient-to-br from-pitch-700 to-pitch-800 flex items-center justify-center"><Trophy className="w-20 h-20 text-white/10" /></div>
        }
        <div className="absolute inset-0 bg-gradient-to-t from-pitch-900 via-pitch-900/80 to-transparent md:via-pitch-900/60" />
        
        {/* Changed from items-end to items-start/flex-col on mobile */}
        <div className="absolute inset-0 p-4 sm:p-6 flex flex-col md:flex-row md:items-end justify-between gap-4 justify-end">
          <div>
            <Badge variant={statusColor[tournament.status] || 'gray'} dot className="mb-2 w-fit">{statusLabel[tournament.status]}</Badge>
            <h1 className="font-display font-black text-white text-2xl sm:text-4xl uppercase tracking-tight leading-tight md:leading-none">{tournament.name}</h1>
            <p className="text-slate-400 text-xs sm:text-sm mt-1">{formatLabel[tournament.format]} · {(tournament.associationId as any)?.name}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {tournament.slug && (
              <Button
                variant="secondary"
                size="sm"
                icon={<Share2 className="w-4 h-4" />}
                className="flex-1 md:flex-none justify-center"
                onClick={() => {
                  const url = `${window.location.origin}/t/${tournament.slug}`;
                  navigator.clipboard?.writeText(url).then(() => toast.success('Public link copied!')).catch(() => {});
                  window.open(url, '_blank');
                }}
              >
                Public Page
              </Button>
            )}
            {tournament.qrCodeUrl && (
              <Button variant="secondary" size="sm" icon={<QrCode className="w-4 h-4" />} className="flex-1 md:flex-none justify-center" onClick={() => setShowQR(true)}>QR Code</Button>
            )}
            {isAdmin && (
              <Button variant="secondary" size="sm" icon={<Edit className="w-4 h-4" />} className="flex-1 md:flex-none justify-center" onClick={() => navigate(`/tournaments/${id}/edit`)}>Edit</Button>
            )}
          </div>
        </div>
      </div>

      {/* 2. STAT CARDS GRID - Configured grid breakouts */}
      <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Registered Teams" value={`${tournament.registeredTeams}/${tournament.maxTeams}`} icon={<Shield className="w-5 h-5" />} color="volt" />
        <StatCard label="Total Players" value={stats?.stats?.totalPlayers ?? '-'} icon={<Users className="w-5 h-5" />} color="ice" />
        <StatCard label="Start Date" value={format(new Date(tournament.startDate), 'MMM d')} icon={<Calendar className="w-5 h-5" />} color="field" />
        <StatCard label="Prize Pool" value={tournament.prizePool ? `₹${(tournament.prizePool / 1000).toFixed(0)}K` : 'TBD'} icon={<Trophy className="w-5 h-5" />} color="gold" />
      </div>

      {/* 3. ADMIN ACTION CARD - Made flex properties warp vertically */}
      {isAdmin && (
        <Card className="p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="section-title mb-1">Tournament Status</p>
              <p className="text-sm text-slate-300">Current: <span className="text-volt-400 font-semibold">{statusLabel[tournament.status]}</span></p>
            </div>
            <div className="flex flex-wrap gap-2 w-full sm:w-auto">
              {tournament.status === 'draft' && <Button size="sm" className="w-full sm:w-auto" onClick={() => updateStatus('registration_open')}>Open Registration</Button>}
              {tournament.status === 'registration_open' && <Button size="sm" className="w-full sm:w-auto" onClick={() => updateStatus('registration_closed')}>Close Registration</Button>}
              {tournament.status === 'registration_closed' && (
                <>
                  {!tournament.auctionId
                    ? <Button size="sm" className="w-full sm:w-auto" onClick={() => setShowSetupAuction(true)}>Setup Auction</Button>
                    : <Button size="sm" className="w-full sm:w-auto" onClick={() => setActiveTab('auction')}>Manage Auction</Button>
                  }
                  <Button size="sm" variant="secondary" className="w-full sm:w-auto" onClick={() => updateStatus('fixture_generation')}>Skip to Fixtures</Button>
                </>
              )}
              {['auction_pending', 'auction_active'].includes(tournament.status) && tournament.auctionId && (
                <Button size="sm" className="w-full sm:w-auto" onClick={() => setActiveTab('auction')}>Go to Auction Room</Button>
              )}
              {tournament.status === 'fixture_generation' && (
                <>
                  <Button size="sm" className="w-full sm:w-auto" onClick={() => { setActiveTab('fixtures'); navigate('/fixtures'); }}>Generate Fixtures</Button>
                  <Button size="sm" variant="secondary" className="w-full sm:w-auto" onClick={() => updateStatus('ongoing')}>Start Tournament</Button>
                </>
              )}
              {tournament.status === 'ongoing' && <Button size="sm" className="w-full sm:w-auto" onClick={() => updateStatus('completed')}>Complete</Button>}
              {!['completed', 'cancelled'].includes(tournament.status) && (
                <Button size="sm" variant="danger" className="w-full sm:w-auto" onClick={() => updateStatus('cancelled')}>Cancel</Button>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Your built-in <Tabs /> component should handle overflow internal styling (like using horizontal scroll wrappers) */}
      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      {/* 4. OVERVIEW CARDS - Stack grids cleanly */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="p-5">
            <h3 className="font-bold text-white mb-3">Tournament Info</h3>
            <dl className="space-y-3">
              {[
                ['Format', formatLabel[tournament.format]],
                ['Registration Deadline', format(new Date(tournament.registrationDeadline), 'MMM d, yyyy')],
                ['Start Date', format(new Date(tournament.startDate), 'MMM d, yyyy')],
                ['End Date', format(new Date(tournament.endDate), 'MMM d, yyyy')],
                ['Venue', tournament.venue || 'TBD'],
                ['Entry Fee', tournament.entryFee ? `₹${tournament.entryFee.toLocaleString()}` : 'Free'],
              ].map(([k, v]) => (
                <div key={k as string} className="flex items-center justify-between gap-2">
                  <dt className="text-xs text-slate-500 shrink-0">{k}</dt>
                  <dd className="text-sm font-semibold text-white text-right truncate max-w-[65%]">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card className="p-5">
            <h3 className="font-bold text-white mb-3">Squad Rules</h3>
            <dl className="space-y-3">
              {[
                ['Min Players', tournament.squadRules.minPlayers],
                ['Max Players', tournament.squadRules.maxPlayers],
              ].map(([k, v]) => (
                <div key={k as string} className="flex items-center justify-between">
                  <dt className="text-xs text-slate-500">{k}</dt>
                  <dd className="text-sm font-semibold text-white">{v}</dd>
                </div>
              ))}
            </dl>
            {tournament.description && (
              <div className="mt-4 pt-4 border-t border-white/5">
                <p className="text-xs text-slate-500 mb-2">Description</p>
                <p className="text-sm text-slate-300 break-words">{tournament.description}</p>
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'players' && id && <PlayersTab tournamentId={id} />}
      {activeTab === 'teams' && id && <TeamsTab tournamentId={id} isAdmin={isAdmin} />}
      {activeTab === 'auction' && id && tournament.auctionId && (
        <AuctionTab auctionId={typeof tournament.auctionId === 'object' ? (tournament.auctionId as any)._id : tournament.auctionId} isAdmin={isAdmin} />
      )}
      {activeTab === 'fixtures' && id && <FixturesTab tournamentId={id} isAdmin={isAdmin} />}
      {activeTab === 'standings' && id && <StandingsTab tournamentId={id} />}

      {/* QR MODAL - Centered wrapper configurations */}
      <Modal isOpen={showQR} onClose={() => setShowQR(false)} title="Tournament QR Code" size="sm">
        <div className="text-center space-y-4 px-2">
          <p className="text-sm text-slate-400">Share this QR code for player registration</p>
          <div className="bg-white p-4 rounded-xl inline-block max-w-full">
            <QRCode value={`${window.location.origin}/register/${tournament.slug}`} size={180} style={{ height: "auto", maxWidth: "100%", width: "100%" }} />
          </div>
          <p className="text-xs text-slate-500 font-mono break-all bg-pitch-900 p-2 rounded border border-white/5">{window.location.origin}/register/{tournament.slug}</p>
          <Button onClick={() => {
            const link = document.createElement('a');
            link.download = `${tournament.slug}-qr.png`;
            link.href = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(`${window.location.origin}/register/${tournament.slug}`)}`;
            link.click();
          }} icon={<Download className="w-4 h-4" />} className="w-full">Download QR Code</Button>
        </div>
      </Modal>

      <SetupAuctionModal
        isOpen={showSetupAuction}
        onClose={() => setShowSetupAuction(false)}
        tournamentId={id!}
        tournamentName={tournament.name}
        onSuccess={(auctionId) => {
          navigate(`/auctions/${auctionId}`);
        }}
      />
    </div>
  );
};