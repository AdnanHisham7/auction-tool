import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import {
  Plus, Trophy, Calendar, Users, QrCode, Download, Edit, Globe, Lock, Shield,
  Share2, UserPlus, CheckCircle, XCircle, Clock, CreditCard, Info, X, ExternalLink,
  Bookmark, Trash2, AlertTriangle, ClipboardList, Image as ImageIcon, Upload,
} from 'lucide-react';
import { tournamentApi, teamApi, api, tournamentStartApi } from '../../services/api';
import { Tournament } from '../../types';
import { RootState } from '../../store';
import { AppDispatch } from '../../store';
import { setActiveTournament, clearActiveTournament } from '../../store/slices/activeTournamentSlice';
import { Button, Badge, Card, Skeleton, EmptyState, Modal, Input, Select, StatCard, Tabs } from '../../components/ui';
import { StaggerGrid, StaggerItem } from '../../components/ui/Motion';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format, isFuture, isAfter } from 'date-fns';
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

// ---- Date validation helper ----
function validateTournamentDates(
  regDeadline: string,
  startDate: string,
  endDate: string,
  checkDeadlineFuture = true
): string | null {
  const reg = new Date(regDeadline);
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (checkDeadlineFuture && !isFuture(reg)) return 'Registration deadline must be in the future';
  if (!isAfter(start, reg)) return 'Start date must be after the registration deadline';
  if (!isAfter(end, start)) return 'End date must be after the start date';
  return null;
}

// ---- Create Tournament Modal ----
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
  minPlayersPerTeam: z.number().min(1).default(11),
  maxPlayersPerTeam: z.number().min(1).default(25),
  constraintNotes: z.string().optional(),
  // Format-specific configs
  numberOfGroups: z.number().min(1).max(16).default(2),
  qualifiersPerGroup: z.number().min(1).max(8).default(2),
  groupTwoLegs: z.boolean().default(false),
  thirdPlaceMatch: z.boolean().default(false),
  leagueRounds: z.number().min(1).max(4).default(1),
  homeAndAway: z.boolean().default(false),
  pointsForWin: z.number().min(1).max(10).default(3),
  pointsForDraw: z.number().min(0).max(10).default(1),
  pointsForLoss: z.number().min(0).max(10).default(0),
});
type CreateForm = z.infer<typeof createSchema>;

const CreateTournamentModal: React.FC<{ isOpen: boolean; onClose: () => void; onCreated: () => void }> = ({ isOpen, onClose, onCreated }) => {
  const [isLoading, setIsLoading] = useState(false);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [trophyFile, setTrophyFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string>('');
  const [logoPreview, setLogoPreview] = useState<string>('');
  const [trophyPreview, setTrophyPreview] = useState<string>('');

  const pickImage = (
    file: File | undefined,
    setFile: (f: File | null) => void,
    setPreview: (s: string) => void
  ) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Please select an image file'); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error('Image must be smaller than 5 MB'); return; }
    setFile(file);
    setPreview(URL.createObjectURL(file));
  };

  const clearBranding = () => {
    setBannerFile(null); setBannerPreview('');
    setLogoFile(null); setLogoPreview('');
    setTrophyFile(null); setTrophyPreview('');
  };

  const { register, handleSubmit, formState: { errors }, reset, watch } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: {
      format: 'knockout',
      maxTeams: 16,
      currency: 'INR',
      minPlayersPerTeam: 11,
      maxPlayersPerTeam: 25,
      numberOfGroups: 2,
      qualifiersPerGroup: 2,
      groupTwoLegs: false,
      thirdPlaceMatch: false,
      leagueRounds: 1,
      homeAndAway: false,
      pointsForWin: 3,
      pointsForDraw: 1,
      pointsForLoss: 0,
    },
  });
  const selectedFormat = watch('format');
  const needsGroupConfig = selectedFormat === 'group_knockout' || selectedFormat === 'hybrid';
  const needsLeagueConfig = selectedFormat === 'round_robin' || selectedFormat === 'franchise_league' || selectedFormat === 'hybrid';

  const onSubmit = async (data: CreateForm) => {
    const dateErr = validateTournamentDates(data.registrationDeadline, data.startDate, data.endDate);
    if (dateErr) { toast.error(dateErr); return; }

    if (data.maxPlayersPerTeam < data.minPlayersPerTeam) {
      toast.error('Max players must be ≥ min players per team');
      return;
    }

    const payload: Record<string, unknown> = {
      ...data,
      registrationConstraints: {
        minPlayersPerTeam: data.minPlayersPerTeam,
        maxPlayersPerTeam: data.maxPlayersPerTeam,
        notes: data.constraintNotes,
      },
    };
    if (needsGroupConfig) {
      payload.groupConfig = {
        numberOfGroups: Number(data.numberOfGroups) || 2,
        teamsPerGroup: Math.max(2, Math.ceil(Number(data.maxTeams) / Math.max(1, Number(data.numberOfGroups) || 2))),
        qualifiersPerGroup: Number(data.qualifiersPerGroup) || 2,
        roundRobin: true,
        twoLegs: Boolean(data.groupTwoLegs),
        thirdPlaceMatch: Boolean(data.thirdPlaceMatch),
      };
    }
    if (needsLeagueConfig) {
      payload.leagueConfig = {
        rounds: data.homeAndAway ? Math.max(2, Number(data.leagueRounds) || 2) : Math.max(1, Number(data.leagueRounds) || 1),
        homeAndAway: Boolean(data.homeAndAway),
        pointsForWin: Number(data.pointsForWin ?? 3),
        pointsForDraw: Number(data.pointsForDraw ?? 1),
        pointsForLoss: Number(data.pointsForLoss ?? 0),
      };
    }

    setIsLoading(true);
    try {
      const res = await tournamentApi.create(payload);
      const createdId = res.data?.data?._id;
      if (createdId && (bannerFile || logoFile || trophyFile)) {
        const uploads: Promise<any>[] = [];
        if (bannerFile) uploads.push(tournamentApi.uploadBanner(createdId, bannerFile));
        if (logoFile) uploads.push(tournamentApi.uploadLogo(createdId, logoFile));
        if (trophyFile) uploads.push(tournamentApi.uploadTrophy(createdId, trophyFile));
        const results = await Promise.allSettled(uploads);
        const failed = results.filter((r) => r.status === 'rejected').length;
        if (failed > 0) {
          toast.warning(`Tournament created, but ${failed} branding image(s) failed to upload. You can retry in Edit.`);
        } else {
          toast.success('Tournament & branding created!');
        }
      } else {
        toast.success('Tournament created!');
      }
      reset();
      clearBranding();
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

        {needsGroupConfig && (
          <div className="p-3.5 bg-volt-400/5 border border-volt-400/20 rounded-xl space-y-3">
            <p className="text-xs font-semibold text-volt-400 uppercase tracking-wider">Group Stage Configuration</p>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Number of Groups" type="number" min={1} max={16} {...register('numberOfGroups', { valueAsNumber: true })} />
              <Input label="Qualifiers per Group" type="number" min={1} max={8} {...register('qualifiersPerGroup', { valueAsNumber: true })} />
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" {...register('groupTwoLegs')} className="accent-volt-400" />
                Double round-robin (2 legs)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" {...register('thirdPlaceMatch')} className="accent-volt-400" />
                Include 3rd-place playoff
              </label>
            </div>
          </div>
        )}

        {needsLeagueConfig && (
          <div className="p-3.5 bg-ice-400/5 border border-ice-400/20 rounded-xl space-y-3">
            <p className="text-xs font-semibold text-ice-400 uppercase tracking-wider">League Configuration</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Input label="Rounds" type="number" min={1} max={4} {...register('leagueRounds', { valueAsNumber: true })} />
              <Input label="Win Pts" type="number" min={1} max={10} {...register('pointsForWin', { valueAsNumber: true })} />
              <Input label="Draw Pts" type="number" min={0} max={10} {...register('pointsForDraw', { valueAsNumber: true })} />
              <Input label="Loss Pts" type="number" min={0} max={10} {...register('pointsForLoss', { valueAsNumber: true })} />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input type="checkbox" {...register('homeAndAway')} className="accent-volt-400" />
              Home & Away (2 legs minimum)
            </label>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input label="Max Teams" type="number" error={errors.maxTeams?.message} {...register('maxTeams', { valueAsNumber: true })} />
          <Input label="Venue" placeholder="City Stadium" {...register('venue')} />
        </div>

        <div className="p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl space-y-1">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5" /> Date Rules
          </p>
          <p className="text-xs text-slate-500">Deadline must be future · Start must be after deadline · End must be after start</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input label="Registration Deadline" type="date" error={errors.registrationDeadline?.message} {...register('registrationDeadline')} />
          <Input label="Start Date" type="date" error={errors.startDate?.message} {...register('startDate')} />
          <Input label="End Date" type="date" error={errors.endDate?.message} {...register('endDate')} />
        </div>

        <div className="border-t border-white/[0.06] pt-4">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Registration Constraints (shown to managers)</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Min Players per Team" type="number" error={errors.minPlayersPerTeam?.message} {...register('minPlayersPerTeam', { valueAsNumber: true })} />
            <Input label="Max Players per Team" type="number" error={errors.maxPlayersPerTeam?.message} {...register('maxPlayersPerTeam', { valueAsNumber: true })} />
          </div>
          <div className="mt-3">
            <Input label="Additional Notes for Managers (optional)" placeholder="e.g. Only state-level players eligible" {...register('constraintNotes')} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input label="Entry Fee" type="number" placeholder="0" {...register('entryFee', { valueAsNumber: true })} />
          <Input label="Prize Pool" type="number" placeholder="0" {...register('prizePool', { valueAsNumber: true })} />
          <Select label="Currency" options={[{ value: 'INR', label: 'INR ₹' }, { value: 'USD', label: 'USD $' }]} {...register('currency')} />
        </div>

        <div className="border-t border-white/[0.06] pt-4 space-y-3">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5 text-volt-400" />
            Tournament Branding (optional)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[
              { label: 'Banner Image', hint: 'Landscape (16:9)', preview: bannerPreview, onPick: (f?: File) => pickImage(f, setBannerFile, setBannerPreview), onClear: () => { setBannerFile(null); setBannerPreview(''); } },
              { label: 'Tournament Logo', hint: 'Square PNG/JPG', preview: logoPreview, onPick: (f?: File) => pickImage(f, setLogoFile, setLogoPreview), onClear: () => { setLogoFile(null); setLogoPreview(''); } },
              { label: 'Trophy Image', hint: 'Portrait PNG', preview: trophyPreview, onPick: (f?: File) => pickImage(f, setTrophyFile, setTrophyPreview), onClear: () => { setTrophyFile(null); setTrophyPreview(''); } },
            ].map((item) => (
              <div key={item.label} className="bg-pitch-900/70 border border-white/10 rounded-xl p-2.5 space-y-2">
                <div className="h-20 rounded-lg bg-pitch-800 border border-dashed border-white/15 overflow-hidden flex items-center justify-center relative">
                  {item.preview ? (
                    <>
                      <img src={item.preview} alt={item.label} className="w-full h-full object-contain" />
                      <button
                        type="button"
                        onClick={item.onClear}
                        className="absolute top-1 right-1 p-0.5 rounded-full bg-black/70 text-white hover:bg-red-500 transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </>
                  ) : (
                    <ImageIcon className="w-6 h-6 text-slate-600" />
                  )}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-white truncate">{item.label}</p>
                    <p className="text-[10px] text-slate-500">{item.hint}</p>
                  </div>
                  <label className="cursor-pointer inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-semibold text-volt-400 shrink-0">
                    <Upload className="w-3 h-3" />
                    <span>Pick</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => item.onPick(e.target.files?.[0])}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} className="w-full sm:w-auto">Cancel</Button>
          <Button type="submit" isLoading={isLoading} className="w-full sm:flex-1">Create Tournament</Button>
        </div>
      </form>
    </Modal>
  );
};

// ---- In-Hand Team Registration Modal (association side) ----
const InHandRegModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  tournamentId: string;
  onSuccess: () => void;
}> = ({ isOpen, onClose, tournamentId, onSuccess }) => {
  const [form, setForm] = useState({ teamName: '', managerName: '', managerEmail: '', managerPhone: '', password: '' });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!form.teamName || !form.managerName || !form.managerEmail) {
      toast.error('Team name, manager name, and email are required');
      return;
    }
    setLoading(true);
    try {
      await api.post(`/tournaments/${tournamentId}/register-team-inhand`, form);
      toast.success('Team registered and approved');
      setForm({ teamName: '', managerName: '', managerEmail: '', managerPhone: '', password: '' });
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to register team');
    } finally { setLoading(false); }
  };

  const f = (k: keyof typeof form) => ({
    value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm(prev => ({ ...prev, [k]: e.target.value })),
  });

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add Team (In-Hand Payment)" size="md">
      <div className="space-y-4">
        <div className="p-3 bg-amber-400/5 border border-amber-400/20 rounded-xl text-xs text-amber-300">
          Use this form when payment has been collected in hand. The manager account will be created and immediately activated.
        </div>
        <Input label="Team Name *" placeholder="FC Barcelona" {...f('teamName')} />
        <Input label="Manager Name *" placeholder="John Doe" {...f('managerName')} />
        <Input label="Manager Email *" type="email" placeholder="john@example.com" {...f('managerEmail')} />
        <Input label="Manager Phone" type="tel" placeholder="+91 98765 43210" {...f('managerPhone')} />
        <Input
          label="Temporary Password (leave blank to auto-generate)"
          type="password"
          placeholder="Min 8 characters"
          {...f('password')}
        />
        <p className="text-xs text-slate-500">If no password is set, a secure password will be emailed to the manager.</p>
        <div className="flex gap-3 pt-2">
          <Button variant="secondary" onClick={onClose} className="flex-1">Cancel</Button>
          <Button onClick={handleSubmit} isLoading={loading} className="flex-1">Register Team</Button>
        </div>
      </div>
    </Modal>
  );
};

// ---- Registration Management Tab ----
const RegistrationsTab: React.FC<{ tournamentId: string; isAdmin: boolean; onRefresh: () => void }> = ({ tournamentId, isAdmin, onRefresh }) => {
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [showInHand, setShowInHand] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await tournamentApi.getById(tournamentId);
      setRegistrations(res.data.data?.teamRegistrations || []);
    } catch { } finally { setLoading(false); }
  }, [tournamentId]);

  useEffect(() => { load(); }, [load]);

  const approve = async (regId: string) => {
    setActionLoading(regId + '_approve');
    try {
      await api.patch(`/tournaments/${tournamentId}/registrations/${regId}/approve`);
      toast.success('Approved');
      load();
      onRefresh();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to approve');
    } finally { setActionLoading(null); }
  };

  const reject = async (regId: string) => {
    setActionLoading(regId + '_reject');
    try {
      await api.patch(`/tournaments/${tournamentId}/registrations/${regId}/reject`);
      toast.success('Rejected');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to reject');
    } finally { setActionLoading(null); }
  };

  const markPaid = async (regId: string) => {
    setActionLoading(regId + '_pay');
    try {
      await api.patch(`/tournaments/${tournamentId}/registrations/${regId}/payment`, { reference: 'In-hand' });
      toast.success('Payment marked as received');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed');
    } finally { setActionLoading(null); }
  };

  const statusBadge = (s: string) => {
    if (s === 'approved') return <span className="badge badge-green text-xs">Approved</span>;
    if (s === 'rejected') return <span className="badge badge-red text-xs">Rejected</span>;
    return <span className="badge badge-yellow text-xs">Pending</span>;
  };

  const payBadge = (s: string) => {
    if (s === 'paid') return <span className="badge badge-green text-xs">Paid</span>;
    if (s === 'failed') return <span className="badge badge-red text-xs">Failed</span>;
    return <span className="badge badge-gray text-xs">Pending</span>;
  };

  if (loading) return <div className="space-y-2">{[1, 2, 3].map(i => <div key={i} className="h-16 bg-pitch-700 animate-pulse rounded-xl" />)}</div>;

  return (
    <div className="space-y-4">
      {isAdmin && (
        <div className="flex justify-between items-center">
          <p className="text-sm text-slate-400">{registrations.length} registration{registrations.length !== 1 ? 's' : ''}</p>
          <Button
            size="sm"
            icon={<UserPlus className="w-4 h-4" />}
            onClick={() => setShowInHand(true)}
          >
            Add Team (In-Hand)
          </Button>
        </div>
      )}

      {registrations.length === 0 ? (
        <EmptyState icon={<ClipboardList className="w-10 h-10 text-slate-500" />} title="No registrations yet" description="Teams will appear here once they register" />
      ) : (
        <div className="bg-pitch-800 border border-white/5 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead>
                <tr className="border-b border-white/5 text-xs text-slate-500 uppercase tracking-wider">
                  {['Team', 'Manager', 'Payment Method', 'Payment', 'Status', 'Registered', ...(isAdmin ? ['Actions'] : [])].map(h => (
                    <th key={h} className="text-left px-4 py-3 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {registrations.map((r: any) => (
                  <tr key={r._id} className="border-b border-white/[0.03] last:border-0 hover:bg-white/[0.01] transition-colors">
                    <td className="px-4 py-3 font-semibold text-white">{r.teamName}</td>
                    <td className="px-4 py-3">
                      <p className="text-white text-sm">{r.managerName}</p>
                      <p className="text-slate-500 text-xs">{r.managerEmail}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-1.5 text-xs">
                        {r.paymentMethod === 'in_hand' ? (
                          <><CreditCard className="w-3.5 h-3.5 text-amber-400" /> In Hand</>
                        ) : (
                          <><Globe className="w-3.5 h-3.5 text-blue-400" /> Online</>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-3">{payBadge(r.paymentStatus)}</td>
                    <td className="px-4 py-3">{statusBadge(r.status)}</td>
                    <td className="px-4 py-3 text-slate-500 text-xs">
                      {(r.createdAt || r.registeredAt) ? format(new Date(r.createdAt || r.registeredAt), 'dd MMM yyyy') : '-'}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          {r.status === 'pending' && (
                            <>
                              <button
                                onClick={() => approve(r._id)}
                                disabled={!!actionLoading}
                                className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 disabled:opacity-50 transition-colors"
                              >
                                <CheckCircle className="w-3.5 h-3.5" />
                                {actionLoading === r._id + '_approve' ? '...' : 'Approve'}
                              </button>
                              <button
                                onClick={() => reject(r._id)}
                                disabled={!!actionLoading}
                                className="flex items-center gap-1 text-xs text-red-400 hover:text-red-300 disabled:opacity-50 transition-colors"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                {actionLoading === r._id + '_reject' ? '...' : 'Reject'}
                              </button>
                            </>
                          )}
                          {r.paymentStatus === 'pending' && r.status !== 'rejected' && (
                            <button
                              onClick={() => markPaid(r._id)}
                              disabled={!!actionLoading}
                              className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 disabled:opacity-50 transition-colors"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              {actionLoading === r._id + '_pay' ? '...' : 'Mark Paid'}
                            </button>
                          )}
                          {r.status === 'approved' && r.paymentStatus === 'paid' && (
                            <span className="flex items-center gap-1 text-xs text-slate-600">
                              <CheckCircle className="w-3 h-3" /> Done
                            </span>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <InHandRegModal
        isOpen={showInHand}
        onClose={() => setShowInHand(false)}
        tournamentId={tournamentId}
        onSuccess={() => { load(); onRefresh(); }}
      />
    </div>
  );
};

// ---- Tournaments List Page ----
export const TournamentsPage: React.FC = () => {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterFormat, setFilterFormat] = useState('');
  const { user } = useSelector((s: RootState) => s.auth);
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await tournamentApi.list({ search, status: filterStatus, format: filterFormat });
      setTournaments(res.data.data || []);
    } catch { toast.error('Failed to load tournaments'); }
    finally { setLoading(false); }
  }, [search, filterStatus, filterFormat]);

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
        <EmptyState icon={<Trophy className="w-10 h-10 text-volt-400/60" />} title="No tournaments found"
          description="Try adjusting your filters or create a new tournament"
          action={(user?.role === 'association') ? <Button onClick={() => setShowCreate(true)}>Create Tournament</Button> : undefined}
        />
      ) : (
        <StaggerGrid
          key={`${search}-${filterStatus}-${filterFormat}`}
          stagger={0.05}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {tournaments.map((t) => (
            <StaggerItem key={t._id}>
            <Card className="overflow-hidden group" hover glow>
              <div className="h-28 bg-gradient-to-br from-pitch-600 to-pitch-800 relative overflow-hidden cursor-pointer" onClick={() => navigate(`/app/tournaments/${t._id}`)}>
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
              <div className="p-4 cursor-pointer" onClick={() => navigate(`/app/tournaments/${t._id}`)}>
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
              <div className="px-4 pb-4 flex items-center gap-2 border-t border-white/5 pt-3">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch(setActiveTournament({ _id: t._id, name: t.name, slug: t.slug, status: t.status, format: t.format, logo: t.logo }));
                    toast.success(`"${t.name}" set as active tournament`);
                  }}
                  className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg transition-all ${activeTournament?._id === t._id ? 'bg-volt-400/20 text-volt-400 border border-volt-400/30' : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10 border border-white/5'}`}
                >
                  <Bookmark className="w-3 h-3" />
                  {activeTournament?._id === t._id ? 'Active' : 'Set Active'}
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    window.open(`/t/${t.slug}`, '_blank');
                  }}
                  className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-white/5 text-slate-400 hover:text-white hover:bg-white/10 border border-white/5 transition-all"
                  title="Open Live Match Center (fixtures, scores, standings, lineups)"
                >
                  <ExternalLink className="w-3 h-3" />
                  Live Center
                </button>
              </div>
            </Card>
            </StaggerItem>
          ))}
        </StaggerGrid>
      )}
      <CreateTournamentModal isOpen={showCreate} onClose={() => setShowCreate(false)} onCreated={load} />
    </div>
  );
};

// ---- Tournament Detail Page ----
export const TournamentDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');
  const [showQR, setShowQR] = useState(false);
  const [qrMode, setQrMode] = useState<'register' | 'live'>('register');
  const [showCloseRegModal, setShowCloseRegModal] = useState(false);
  const [closingReg, setClosingReg] = useState(false);
  const [closeRegTeams, setCloseRegTeams] = useState<any[]>([]);
  const [closeRegTeamsLoading, setCloseRegTeamsLoading] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { user } = useSelector((s: RootState) => s.auth);
  const { tournament: activeTournament } = useSelector((s: RootState) => s.activeTournament);
  const navigate = useNavigate();
  const dispatch = useDispatch<AppDispatch>();
  const isAdmin = user?.role === 'association' || user?.role === 'super_admin';
  const isManager = user?.role === 'manager';
  const [showSetupAuction, setShowSetupAuction] = useState(false);
  // Derive portal type from user's association object (populated on login)
  const portalType: string = typeof user?.associationId === 'object'
    ? (user?.associationId as any)?.portalType || 'tournament_only'
    : 'tournament_only';
  const hasAuctionAccess = portalType === 'auction_only' || portalType === 'auction_tournament';

  const loadTournament = useCallback(async () => {
    if (!id) return;
    try {
      const [tRes, sRes] = await Promise.all([
        tournamentApi.getById(id),
        tournamentApi.getStats(id).catch(() => ({ data: { data: null } })),
      ]);
      setTournament(tRes.data.data);
      setStats(sRes.data.data);
    } catch { toast.error('Failed to load tournament'); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { loadTournament(); }, [loadTournament]);

  const openCloseRegModal = async () => {
    if (!id) return;
    setShowCloseRegModal(true);
    setCloseRegTeamsLoading(true);
    try {
      const res = await teamApi.listByTournament(id);
      setCloseRegTeams(res.data?.data || []);
    } catch {
      setCloseRegTeams([]);
    } finally {
      setCloseRegTeamsLoading(false);
    }
  };

  const updateStatus = async (status: string) => {
    if (!id || !tournament) return;
    try {
      await tournamentApi.updateStatus(id, status);
      setTournament({ ...tournament, status: status as any });
      toast.success('Status updated');
    } catch (err: any) { toast.error(err.response?.data?.message || 'Failed'); }
  };

  // Uses the dedicated /start endpoint which enforces:
  // i) every team has >= minPlayersPerTeam  ii) at least one fixture is set
  const handleStartTournament = async () => {
    if (!id || !tournament) return;
    if (!confirm('Start the tournament? This will lock team rosters and begin match tracking.')) return;
    try {
      await tournamentStartApi.start(id);
      setTournament({ ...tournament, status: 'ongoing' as any });
      toast.success('Tournament started!');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Cannot start tournament — check prerequisites');
    }
  };

  const canDelete = Boolean(tournament && !['ongoing', 'auction_active', 'completed'].includes(tournament.status));

  const handleDeleteTournament = async () => {
    if (!id || !tournament) return;
    setDeleting(true);
    try {
      await tournamentApi.delete(id);
      if (activeTournament?._id === id) {
        dispatch(clearActiveTournament());
      }
      toast.success(`"${tournament.name}" deleted`);
      setShowDeleteModal(false);
      navigate('/app/tournaments');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to delete tournament');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <div className="space-y-4 px-4 sm:px-0"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  if (!tournament) return <EmptyState icon={<XCircle className="w-10 h-10 text-ember-400" />} title="Tournament not found" />;

  const tabs = [
    { id: 'overview', label: 'Overview' },
    ...(isAdmin ? [{ id: 'registrations', label: 'Registrations' }] : []),
    { id: 'players', label: 'Players' },
    { id: 'teams', label: 'Teams' },
    ...(tournament.auctionId ? [{ id: 'auction', label: 'Auction' }] : []),
    { id: 'fixtures', label: 'Fixtures' },
    { id: 'standings', label: 'Standings' },
    ...(isAdmin ? [{ id: 'settings', label: 'Settings' }] : []),
  ];

  const registrationConstraints = (tournament as any).registrationConstraints;

  return (
    <div className="space-y-6 animate-fade-in px-4 sm:px-0">

      {/* Hero Banner */}
      <div className="relative rounded-2xl overflow-hidden min-h-[16rem] md:min-h-0 md:h-48">
        {tournament.banner
          ? <img src={tournament.banner} alt={tournament.name} className="absolute inset-0 w-full h-full object-cover" />
          : <div className="absolute inset-0 w-full h-full bg-gradient-to-br from-pitch-700 to-pitch-800 flex items-center justify-center"><Trophy className="w-20 h-20 text-white/10" /></div>
        }
        <div className="absolute inset-0 bg-gradient-to-t from-pitch-900 via-pitch-900/80 to-transparent md:via-pitch-900/60" />
        <div className="absolute inset-0 p-4 sm:p-6 flex flex-col md:flex-row md:items-end justify-between gap-4 justify-end">
          <div>
            <Badge variant={statusColor[tournament.status] || 'gray'} dot className="mb-2 w-fit">{statusLabel[tournament.status]}</Badge>
            <h1 className="font-display font-black text-white text-2xl sm:text-4xl uppercase tracking-tight leading-tight md:leading-none">{tournament.name}</h1>
            <p className="text-slate-400 text-xs sm:text-sm mt-1">{formatLabel[tournament.format]} · {(tournament.associationId as any)?.name}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {tournament.slug && (
              <>
                <Button
                  variant="secondary" size="sm"
                  icon={<ExternalLink className="w-4 h-4" />}
                  className="flex-1 md:flex-none justify-center"
                  onClick={() => {
                    const url = `${window.location.origin}/t/${tournament.slug}`;
                    navigator.clipboard?.writeText(url).then(() => toast.success('Live Center link copied!')).catch(() => {});
                    window.open(url, '_blank');
                  }}
                >
                  Live Center
                </Button>
                <Button
                  variant="secondary" size="sm"
                  icon={<Share2 className="w-4 h-4" />}
                  className="flex-1 md:flex-none justify-center"
                  onClick={() => {
                    const url = `${window.location.origin}/tournaments/${tournament.slug}`;
                    navigator.clipboard?.writeText(url).then(() => toast.success('Registration link copied!')).catch(() => {});
                    window.open(url, '_blank');
                  }}
                >
                  Registration Page
                </Button>
              </>
            )}
            {tournament.qrCodeUrl && (
              <Button variant="secondary" size="sm" icon={<QrCode className="w-4 h-4" />} className="flex-1 md:flex-none justify-center" onClick={() => setShowQR(true)}>QR Code</Button>
            )}
            {isAdmin && (
              <Button variant="secondary" size="sm" icon={<Edit className="w-4 h-4" />} className="flex-1 md:flex-none justify-center" onClick={() => navigate(`/app/tournaments/${id}/edit`)}>Edit</Button>
            )}
          </div>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Registered Teams" value={`${tournament.registeredTeams || 0}/${tournament.maxTeams}`} icon={<Shield className="w-5 h-5" />} color="volt" />
        <StatCard label="Total Players" value={stats?.stats?.totalPlayers ?? '-'} icon={<Users className="w-5 h-5" />} color="ice" />
        <StatCard label="Start Date" value={format(new Date(tournament.startDate), 'MMM d')} icon={<Calendar className="w-5 h-5" />} color="field" />
        <StatCard label="Prize Pool" value={tournament.prizePool ? `₹${(tournament.prizePool / 1000).toFixed(0)}K` : 'TBD'} icon={<Trophy className="w-5 h-5" />} color="gold" />
      </div>

      {/* Admin Action Card */}
      {isAdmin && (
        <Card className="p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="section-title mb-1">Tournament Status</p>
              <p className="text-sm text-slate-300">Current: <span className="text-volt-400 font-semibold">{statusLabel[tournament.status]}</span></p>
            </div>
            <div className="flex flex-wrap gap-2 w-full sm:w-auto">
              {tournament.status === 'draft' && <Button size="sm" className="w-full sm:w-auto" onClick={() => updateStatus('registration_open')}>Open Registration</Button>}
              {tournament.status === 'registration_open' && (
                <Button size="sm" className="w-full sm:w-auto" onClick={openCloseRegModal}>Close Registration</Button>
              )}
              {tournament.status === 'registration_closed' && (
                <>
                  {hasAuctionAccess && (!tournament.auctionId
                    ? <Button size="sm" className="w-full sm:w-auto" onClick={() => setShowSetupAuction(true)}>Setup Auction</Button>
                    : <Button size="sm" className="w-full sm:w-auto" onClick={() => setActiveTab('auction')}>Manage Auction</Button>
                  )}
                  <Button size="sm" variant="secondary" className="w-full sm:w-auto" onClick={() => updateStatus('fixture_generation')}>Skip to Fixtures</Button>
                </>
              )}
              {['auction_pending', 'auction_active'].includes(tournament.status) && tournament.auctionId && (
                <Button size="sm" className="w-full sm:w-auto" onClick={() => setActiveTab('auction')}>Go to Auction Room</Button>
              )}
              {tournament.status === 'fixture_generation' && (
                <>
                  <Button
                    size="sm"
                    className="w-full sm:w-auto"
                    onClick={() => {
                      dispatch(setActiveTournament({
                        _id: tournament._id,
                        name: tournament.name,
                        slug: tournament.slug,
                        status: tournament.status,
                        format: tournament.format,
                        logo: tournament.logo,
                      }));
                      navigate('/app/fixtures');
                    }}
                  >
                    Generate Fixtures
                  </Button>
                  <Button size="sm" variant="primary" className="w-full sm:w-auto" icon={<Trophy className="w-4 h-4" />} onClick={handleStartTournament}>Start Tournament</Button>
                </>
              )}
              {tournament.status === 'ongoing' && <Button size="sm" className="w-full sm:w-auto" onClick={() => updateStatus('completed')}>Complete</Button>}
              {!['completed', 'cancelled'].includes(tournament.status) && (
                <Button size="sm" variant="danger" className="w-full sm:w-auto" onClick={() => updateStatus('cancelled')}>Cancel</Button>
              )}
              {canDelete && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full sm:w-auto text-ember-400 border border-ember-400/30 hover:bg-ember-400/10"
                  icon={<Trash2 className="w-3.5 h-3.5" />}
                  onClick={() => setShowDeleteModal(true)}
                >
                  Delete
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      {/* Overview Tab */}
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
            <h3 className="font-bold text-white mb-3">Registration Constraints</h3>
            <dl className="space-y-3">
              {[
                ['Min Players / Team', registrationConstraints?.minPlayersPerTeam ?? tournament.squadRules.minPlayers],
                ['Max Players / Team', registrationConstraints?.maxPlayersPerTeam ?? tournament.squadRules.maxPlayers],
                ...((registrationConstraints?.minAge ?? registrationConstraints?.ageMin) != null ? [['Min Age', `${registrationConstraints.minAge ?? registrationConstraints.ageMin} yrs`]] : []),
                ...((registrationConstraints?.maxAge ?? registrationConstraints?.ageMax) != null ? [['Max Age', `${registrationConstraints.maxAge ?? registrationConstraints.ageMax} yrs`]] : []),
              ].map(([k, v]) => (
                <div key={k as string} className="flex items-center justify-between">
                  <dt className="text-xs text-slate-500">{k}</dt>
                  <dd className="text-sm font-semibold text-white">{v}</dd>
                </div>
              ))}
            </dl>
            {registrationConstraints?.notes && (
              <div className="mt-4 pt-4 border-t border-white/5">
                <p className="text-xs text-slate-500 mb-1">Notes for Managers</p>
                <p className="text-sm text-slate-300">{registrationConstraints.notes}</p>
              </div>
            )}
            {tournament.description && (
              <div className="mt-4 pt-4 border-t border-white/5">
                <p className="text-xs text-slate-500 mb-2">Description</p>
                <p className="text-sm text-slate-300 break-words">{tournament.description}</p>
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'registrations' && id && isAdmin && (
        <RegistrationsTab tournamentId={id} isAdmin={isAdmin} onRefresh={loadTournament} />
      )}
      {activeTab === 'players' && id && <PlayersTab tournamentId={id} />}
      {activeTab === 'teams' && id && <TeamsTab tournamentId={id} isAdmin={isAdmin} />}
      {activeTab === 'auction' && id && tournament.auctionId && (
        <AuctionTab auctionId={typeof tournament.auctionId === 'object' ? (tournament.auctionId as any)._id : tournament.auctionId} isAdmin={isAdmin} />
      )}
      {activeTab === 'fixtures' && id && <FixturesTab tournamentId={id} isAdmin={isAdmin} />}
      {activeTab === 'standings' && id && <StandingsTab tournamentId={id} />}
      {activeTab === 'settings' && id && isAdmin && (
        <div className="space-y-4">
          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-white">Tournament Settings</h3>
                <p className="text-xs text-slate-500 mt-0.5">Manage tournament metadata, dates, rules, and constraints.</p>
              </div>
              <Button size="sm" onClick={() => navigate(`/app/tournaments/${id}/edit`)}>Edit Details</Button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                ['Public Registration', tournament.settings?.publicRegistration ? 'Enabled' : 'Disabled'],
                ['Show Standings', tournament.settings?.showStandings ? 'Visible' : 'Hidden'],
                ['Show Stats', tournament.settings?.showStats !== false ? 'Visible' : 'Hidden'],
                ['In-Hand Payment', tournament.settings?.allowInHandPayment ? 'Allowed' : 'Disabled'],
                ['Payment Before Approval', tournament.settings?.requirePaymentBeforeApproval ? 'Required' : 'Optional'],
                ['Format', formatLabel[tournament.format] || tournament.format],
              ].map(([label, val]) => (
                <div key={label} className="bg-pitch-800/60 border border-white/5 rounded-xl p-3">
                  <p className="text-[10px] text-slate-500 uppercase tracking-wider">{label}</p>
                  <p className="text-sm font-bold text-white mt-1">{val}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-6 border border-ember-400/20 bg-ember-400/[0.03]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-bold text-ember-400 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4" />
                  Danger Zone
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {canDelete
                    ? 'Deleting this tournament will remove its teams, players, fixtures, and cancel any linked auction.'
                    : `Tournaments in "${statusLabel[tournament.status]}" status cannot be deleted.`}
                </p>
              </div>
              <Button
                size="sm"
                variant="danger"
                disabled={!canDelete}
                icon={<Trash2 className="w-4 h-4" />}
                onClick={() => setShowDeleteModal(true)}
                className="flex-shrink-0"
              >
                Delete Tournament
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* QR Modal */}
      <Modal isOpen={showQR} onClose={() => setShowQR(false)} title="Tournament QR Code" size="sm">
        {(() => {
          const qrUrl =
            qrMode === 'register'
              ? `${window.location.origin}/tournaments/${tournament.slug}`
              : `${window.location.origin}/t/${tournament.slug}`;
          return (
            <div className="text-center space-y-4 px-2">
              <div className="grid grid-cols-2 gap-1.5 bg-pitch-900 p-1 rounded-xl border border-white/10">
                <button
                  type="button"
                  onClick={() => setQrMode('register')}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    qrMode === 'register' ? 'bg-volt-400 text-pitch-900' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Registration Page
                </button>
                <button
                  type="button"
                  onClick={() => setQrMode('live')}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    qrMode === 'live' ? 'bg-volt-400 text-pitch-900' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Live Center
                </button>
              </div>
              <p className="text-sm text-slate-400">
                {qrMode === 'register'
                  ? 'Share this link for team registration & rules'
                  : 'Share this link for live scores, standings & lineups'}
              </p>
              <div className="bg-white p-4 rounded-xl inline-block max-w-full">
                <QRCode value={qrUrl} size={180} style={{ height: "auto", maxWidth: "100%", width: "100%" }} />
              </div>
              <p className="text-xs text-slate-500 font-mono break-all bg-pitch-900 p-2 rounded border border-white/5">{qrUrl}</p>
              <Button onClick={() => {
                const link = document.createElement('a');
                link.download = `${tournament.slug}-${qrMode}-qr.png`;
                link.href = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(qrUrl)}`;
                link.click();
              }} icon={<Download className="w-4 h-4" />} className="w-full">Download QR Code</Button>
            </div>
          );
        })()}
      </Modal>

      <SetupAuctionModal
        isOpen={showSetupAuction}
        onClose={() => setShowSetupAuction(false)}
        tournamentId={id!}
        tournamentName={tournament.name}
        onSuccess={(auctionId) => { navigate(`/app/auctions/${auctionId}`); }}
      />

      {/* Delete Tournament Confirmation Modal */}
      <Modal isOpen={showDeleteModal} onClose={() => setShowDeleteModal(false)} title="Delete Tournament?" size="sm">
        <div className="space-y-4">
          <div className="flex items-start gap-3 bg-ember-400/10 border border-ember-400/30 rounded-xl p-4">
            <AlertTriangle className="w-5 h-5 text-ember-400 flex-shrink-0 mt-0.5" />
            <div className="text-xs text-slate-300 leading-relaxed">
              <p className="font-semibold text-ember-400 mb-1">Delete "{tournament.name}"?</p>
              <p>This will permanently hide the tournament and cascade-delete all associated teams, players, fixtures, notifications, and cancel any linked auction.</p>
            </div>
          </div>
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setShowDeleteModal(false)}>Cancel</Button>
            <Button
              variant="danger"
              className="flex-1"
              isLoading={deleting}
              icon={<Trash2 className="w-4 h-4" />}
              onClick={handleDeleteTournament}
            >
              Yes, Delete
            </Button>
          </div>
        </div>
      </Modal>

      {/* Strict Close Registration Checklist Modal */}
      {showCloseRegModal && (() => {
        const regs: any[] = tournament.teamRegistrations || [];
        const pendingRegs = regs.filter((r) => r.status === 'pending').length;
        const unpaidRegs = regs.filter((r) => r.status !== 'rejected' && r.paymentStatus === 'pending').length;
        const approvedCount = closeRegTeamsLoading ? (tournament.registeredTeams || 0) : closeRegTeams.length;
        const minPlayers = tournament.registrationConstraints?.minPlayersPerTeam ?? tournament.squadRules?.minPlayers ?? 11;
        const underMannedTeams = hasAuctionAccess
          ? []
          : closeRegTeams.filter((t: any) => (t.squadSize ?? 0) < minPlayers);

        const allTeamsRegistered = approvedCount >= tournament.maxTeams;
        const noPendingRegs = pendingRegs === 0;
        const allSquadsReady = hasAuctionAccess || (!closeRegTeamsLoading && underMannedTeams.length === 0);
        const canClose = !closeRegTeamsLoading && allTeamsRegistered && noPendingRegs && allSquadsReady;

        return (
          <Modal isOpen={showCloseRegModal} onClose={() => setShowCloseRegModal(false)} title="Close Registration" size="md">
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-pitch-900 border border-white/10 rounded-xl p-3">
                  <p className={`font-display text-2xl font-black ${allTeamsRegistered ? 'text-field-400' : 'text-ember-400'}`}>{approvedCount}/{tournament.maxTeams}</p>
                  <p className="text-[10px] text-slate-500 uppercase">Teams</p>
                </div>
                <div className="bg-pitch-900 border border-white/10 rounded-xl p-3">
                  <p className={`font-display text-2xl font-black ${noPendingRegs ? 'text-field-400' : 'text-ember-400'}`}>{pendingRegs}</p>
                  <p className="text-[10px] text-slate-500 uppercase">Pending</p>
                </div>
                <div className="bg-pitch-900 border border-white/10 rounded-xl p-3">
                  <p className={`font-display text-2xl font-black ${unpaidRegs > 0 ? 'text-amber-400' : 'text-slate-400'}`}>{unpaidRegs}</p>
                  <p className="text-[10px] text-slate-500 uppercase">Unpaid</p>
                </div>
              </div>

              {closeRegTeamsLoading ? (
                <Skeleton className="h-24" />
              ) : (
                <div className="space-y-2 text-xs">
                  {/* Check 1: All teams registered */}
                  <div className={`flex items-start gap-2.5 rounded-xl p-3 border ${allTeamsRegistered ? 'bg-field-400/5 border-field-400/20 text-field-300' : 'bg-ember-400/10 border-ember-400/30 text-ember-300'}`}>
                    {allTeamsRegistered ? <CheckCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-field-400" /> : <XCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-ember-400" />}
                    <div className="flex-1">
                      <p className="font-semibold">
                        All team slots filled ({approvedCount}/{tournament.maxTeams})
                      </p>
                      {!allTeamsRegistered && (
                        <p className="text-[11px] opacity-90 mt-0.5">
                          Register {tournament.maxTeams - approvedCount} more team(s), or{' '}
                          <button
                            type="button"
                            onClick={() => { setShowCloseRegModal(false); navigate(`/app/tournaments/${id}/edit`); }}
                            className="underline font-bold text-white"
                          >
                            reduce Max Teams
                          </button>{' '}
                          to {Math.max(2, approvedCount)} in Edit Tournament.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Check 2: No pending registrations */}
                  <div className={`flex items-start gap-2.5 rounded-xl p-3 border ${noPendingRegs ? 'bg-field-400/5 border-field-400/20 text-field-300' : 'bg-ember-400/10 border-ember-400/30 text-ember-300'}`}>
                    {noPendingRegs ? <CheckCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-field-400" /> : <XCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-ember-400" />}
                    <div>
                      <p className="font-semibold">No pending team registrations</p>
                      {!noPendingRegs && (
                        <p className="text-[11px] opacity-90 mt-0.5">
                          Approve or reject the {pendingRegs} pending registration(s) in the Registrations tab first.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Check 3: Min squad size per team */}
                  <div className={`flex items-start gap-2.5 rounded-xl p-3 border ${allSquadsReady ? 'bg-field-400/5 border-field-400/20 text-field-300' : 'bg-ember-400/10 border-ember-400/30 text-ember-300'}`}>
                    {allSquadsReady ? <CheckCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-field-400" /> : <XCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-ember-400" />}
                    <div className="flex-1">
                      <p className="font-semibold">
                        {hasAuctionAccess
                          ? 'Squad minimums checked after auction'
                          : `Every team has at least ${minPlayers} player(s)`}
                      </p>
                      {!hasAuctionAccess && underMannedTeams.length > 0 && (
                        <div className="mt-1.5 space-y-1">
                          {underMannedTeams.map((t: any) => (
                            <div key={t._id} className="flex items-center justify-between bg-black/20 rounded-lg px-2.5 py-1">
                              <span>{t.name} ({t.squadSize ?? 0}/{minPlayers})</span>
                              <button
                                type="button"
                                onClick={() => { setShowCloseRegModal(false); navigate(`/app/teams/${t._id}`); }}
                                className="text-[11px] text-white underline font-semibold"
                              >
                                Add players →
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {unpaidRegs > 0 && (
                    <div className="bg-amber-400/10 border border-amber-400/30 text-amber-300 rounded-xl p-3">
                      <strong>Warning:</strong> {unpaidRegs} approved/active registration(s) still have pending payment.
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <Button variant="secondary" className="flex-1" onClick={() => setShowCloseRegModal(false)}>Cancel</Button>
                <Button
                  className="flex-1"
                  disabled={!canClose}
                  isLoading={closingReg}
                  onClick={async () => {
                    setClosingReg(true);
                    try {
                      await updateStatus('registration_closed');
                      setShowCloseRegModal(false);
                    } finally {
                      setClosingReg(false);
                    }
                  }}
                >
                  Confirm Close Registration
                </Button>
              </div>
            </div>
          </Modal>
        );
      })()}
    </div>
  );
};

// ---- Tournament Edit Page ----
export const TournamentEditPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [tournament, setTournament] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<'banner' | 'logo' | 'trophy' | null>(null);
  const [form, setForm] = useState<any>({});

  const handleUploadAsset = async (kind: 'banner' | 'logo' | 'trophy', file?: File) => {
    if (!file || !id) return;
    if (!file.type.startsWith('image/')) { toast.error('Please select an image file'); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error('Image must be smaller than 5 MB'); return; }
    setUploadingAsset(kind);
    try {
      const res =
        kind === 'banner'
          ? await tournamentApi.uploadBanner(id, file)
          : kind === 'logo'
          ? await tournamentApi.uploadLogo(id, file)
          : await tournamentApi.uploadTrophy(id, file);
      const url = res.data?.data?.url;
      if (url) {
        const fieldKey = kind === 'trophy' ? 'trophyImage' : kind;
        setTournament((prev: any) => (prev ? { ...prev, [fieldKey]: url } : prev));
      }
      toast.success(`${kind.charAt(0).toUpperCase() + kind.slice(1)} updated!`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || `Failed to upload ${kind}`);
    } finally {
      setUploadingAsset(null);
    }
  };

  useEffect(() => {
    if (!id) return;
    tournamentApi.getById(id).then(r => {
      const t = r.data.data;
      setTournament(t);
      setForm({
        name: t.name,
        description: t.description || '',
        venue: t.venue || '',
        registrationDeadline: t.registrationDeadline?.slice(0, 10) || '',
        startDate: t.startDate?.slice(0, 10) || '',
        endDate: t.endDate?.slice(0, 10) || '',
        entryFee: t.entryFee || 0,
        prizePool: t.prizePool || 0,
        maxTeams: t.maxTeams,
        minPlayersPerTeam: t.registrationConstraints?.minPlayersPerTeam ?? t.squadRules?.minPlayers ?? 11,
        maxPlayersPerTeam: t.registrationConstraints?.maxPlayersPerTeam ?? t.squadRules?.maxPlayers ?? 25,
        constraintNotes: t.registrationConstraints?.notes || '',
        numberOfGroups: t.groupConfig?.numberOfGroups ?? 2,
        qualifiersPerGroup: t.groupConfig?.qualifiersPerGroup ?? 2,
        groupTwoLegs: Boolean(t.groupConfig?.twoLegs),
        thirdPlaceMatch: Boolean(t.groupConfig?.thirdPlaceMatch),
        leagueRounds: t.leagueConfig?.rounds ?? 1,
        homeAndAway: Boolean(t.leagueConfig?.homeAndAway),
        pointsForWin: t.leagueConfig?.pointsForWin ?? 3,
        pointsForDraw: t.leagueConfig?.pointsForDraw ?? 1,
        pointsForLoss: t.leagueConfig?.pointsForLoss ?? 0,
      });
    }).catch(() => toast.error('Failed to load tournament'))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSave = async () => {
    const originalDeadline = tournament?.registrationDeadline?.slice(0, 10) || '';
    const deadlineChanged = form.registrationDeadline !== originalDeadline;
    const dateErr = validateTournamentDates(
      form.registrationDeadline,
      form.startDate,
      form.endDate,
      deadlineChanged
    );
    if (dateErr) { toast.error(dateErr); return; }
    if (Number(form.maxPlayersPerTeam) < Number(form.minPlayersPerTeam)) {
      toast.error('Max players must be ≥ min players per team');
      return;
    }
    setSaving(true);
    try {
      const needsGroup = tournament?.format === 'group_knockout' || tournament?.format === 'hybrid';
      const needsLeague = tournament?.format === 'round_robin' || tournament?.format === 'franchise_league' || tournament?.format === 'hybrid';
      const updatePayload: Record<string, unknown> = {
        name: form.name,
        description: form.description,
        venue: form.venue,
        registrationDeadline: form.registrationDeadline,
        startDate: form.startDate,
        endDate: form.endDate,
        entryFee: Number(form.entryFee),
        prizePool: Number(form.prizePool),
        maxTeams: Number(form.maxTeams),
        registrationConstraints: {
          minPlayersPerTeam: Number(form.minPlayersPerTeam),
          maxPlayersPerTeam: Number(form.maxPlayersPerTeam),
          notes: form.constraintNotes,
        },
      };
      if (needsGroup) {
        updatePayload.groupConfig = {
          numberOfGroups: Number(form.numberOfGroups) || 2,
          teamsPerGroup: Math.max(2, Math.ceil(Number(form.maxTeams) / Math.max(1, Number(form.numberOfGroups) || 2))),
          qualifiersPerGroup: Number(form.qualifiersPerGroup) || 2,
          roundRobin: true,
          twoLegs: Boolean(form.groupTwoLegs),
          thirdPlaceMatch: Boolean(form.thirdPlaceMatch),
        };
      }
      if (needsLeague) {
        updatePayload.leagueConfig = {
          rounds: form.homeAndAway ? Math.max(2, Number(form.leagueRounds) || 2) : Math.max(1, Number(form.leagueRounds) || 1),
          homeAndAway: Boolean(form.homeAndAway),
          pointsForWin: Number(form.pointsForWin ?? 3),
          pointsForDraw: Number(form.pointsForDraw ?? 1),
          pointsForLoss: Number(form.pointsForLoss ?? 0),
        };
      }
      await tournamentApi.update(id!, updatePayload);
      toast.success('Tournament updated');
      navigate(`/app/tournaments/${id}`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update');
    } finally { setSaving(false); }
  };

  if (loading) return <div className="space-y-4"><Skeleton className="h-12" /><Skeleton className="h-64" /></div>;
  if (!tournament) return <EmptyState icon={<XCircle className="w-10 h-10 text-ember-400" />} title="Tournament not found" />;

  const field = (k: string) => ({
    value: form[k] ?? '',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f: any) => ({ ...f, [k]: e.target.value })),
  });

  return (
    <div className="space-y-6 max-w-2xl animate-fade-in px-4 sm:px-0">
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(`/app/tournaments/${id}`)} className="text-slate-400 hover:text-white transition-colors">
          <X className="w-5 h-5" />
        </button>
        <div>
          <p className="section-title mb-0.5">Tournament</p>
          <h1 className="font-display font-black text-white text-2xl uppercase">Edit</h1>
        </div>
      </div>

      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-volt-400" />
              Tournament Branding
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">Shown on your public tournament and match center pages.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { kind: 'banner' as const, label: 'Banner Image', hint: 'Landscape (16:9)', src: tournament.banner, fallback: '/default-banner.jpg' },
            { kind: 'logo' as const, label: 'Tournament Logo', hint: 'Square PNG/JPG', src: tournament.logo, fallback: '/default-logo.jpg' },
            { kind: 'trophy' as const, label: 'Trophy Image', hint: 'Portrait PNG recommended', src: tournament.trophyImage, fallback: '/default-trophy.png' },
          ].map((asset) => (
            <div key={asset.kind} className="bg-pitch-900/70 border border-white/10 rounded-xl p-3 space-y-2.5">
              <div className="h-28 rounded-lg bg-pitch-800 border border-white/10 overflow-hidden flex items-center justify-center relative">
                <img
                  src={asset.src || asset.fallback}
                  alt={asset.label}
                  className={
                    asset.kind === 'banner'
                      ? 'w-full h-full object-cover'
                      : asset.kind === 'trophy' && !asset.src
                      ? 'w-full h-full object-contain p-1 mix-blend-screen'
                      : 'w-full h-full object-contain p-1'
                  }
                />
                {!asset.src && (
                  <span className="absolute top-1.5 left-1.5 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/70 text-slate-300 border border-white/10">
                    Default
                  </span>
                )}
                {uploadingAsset === asset.kind && (
                  <div className="absolute inset-0 bg-black/70 flex items-center justify-center text-xs font-semibold text-volt-400">
                    Uploading…
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">{asset.label}</p>
                  <p className="text-[10px] text-slate-500">{asset.hint}</p>
                </div>
                <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-volt-400/10 hover:bg-volt-400/20 border border-volt-400/30 text-[11px] font-bold text-volt-400 shrink-0 transition-colors">
                  <Upload className="w-3 h-3" />
                  <span>{asset.src ? 'Change' : 'Upload'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingAsset !== null}
                    onChange={(e) => {
                      handleUploadAsset(asset.kind, e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <Input label="Tournament Name" {...field('name')} />
        <div className="space-y-1">
          <label className="block text-xs text-slate-400 font-medium">Description</label>
          <textarea
            rows={3}
            className="input w-full resize-none"
            {...field('description')}
          />
        </div>
        <Input label="Venue" {...field('venue')} />

        <div className="p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5" /> Date Rules
          </p>
          <p className="text-xs text-slate-500">Deadline must be future · Start must be after deadline · End must be after start</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input label="Registration Deadline" type="date" {...field('registrationDeadline')} />
          <Input label="Start Date" type="date" {...field('startDate')} />
          <Input label="End Date" type="date" {...field('endDate')} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input label="Max Teams" type="number" {...field('maxTeams')} />
          <Input label="Entry Fee (₹)" type="number" {...field('entryFee')} />
          <Input label="Prize Pool (₹)" type="number" {...field('prizePool')} />
        </div>

        <div className="border-t border-white/[0.06] pt-4">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Registration Constraints</p>
          <div className="grid grid-cols-2 gap-4 mb-3">
            <Input label="Min Players / Team" type="number" {...field('minPlayersPerTeam')} />
            <Input label="Max Players / Team" type="number" {...field('maxPlayersPerTeam')} />
          </div>
          <Input label="Notes for Managers" {...field('constraintNotes')} />
        </div>

        {(tournament.format === 'group_knockout' || tournament.format === 'hybrid') && (
          <div className="p-3.5 bg-volt-400/5 border border-volt-400/20 rounded-xl space-y-3">
            <p className="text-xs font-semibold text-volt-400 uppercase tracking-wider">Group Stage Configuration</p>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Number of Groups" type="number" min={1} max={16} {...field('numberOfGroups')} />
              <Input label="Qualifiers per Group" type="number" min={1} max={8} {...field('qualifiersPerGroup')} />
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.groupTwoLegs)}
                  onChange={(e) => setForm((f: any) => ({ ...f, groupTwoLegs: e.target.checked }))}
                  className="accent-volt-400"
                />
                Double round-robin (2 legs)
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.thirdPlaceMatch)}
                  onChange={(e) => setForm((f: any) => ({ ...f, thirdPlaceMatch: e.target.checked }))}
                  className="accent-volt-400"
                />
                Include 3rd-place playoff
              </label>
            </div>
          </div>
        )}

        {(tournament.format === 'round_robin' || tournament.format === 'franchise_league' || tournament.format === 'hybrid') && (
          <div className="p-3.5 bg-ice-400/5 border border-ice-400/20 rounded-xl space-y-3">
            <p className="text-xs font-semibold text-ice-400 uppercase tracking-wider">League Configuration</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Input label="Rounds" type="number" min={1} max={4} {...field('leagueRounds')} />
              <Input label="Win Pts" type="number" min={1} max={10} {...field('pointsForWin')} />
              <Input label="Draw Pts" type="number" min={0} max={10} {...field('pointsForDraw')} />
              <Input label="Loss Pts" type="number" min={0} max={10} {...field('pointsForLoss')} />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.homeAndAway)}
                onChange={(e) => setForm((f: any) => ({ ...f, homeAndAway: e.target.checked }))}
                className="accent-volt-400"
              />
              Home & Away (2 legs minimum)
            </label>
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <Button variant="secondary" onClick={() => navigate(`/app/tournaments/${id}`)} className="flex-1">Cancel</Button>
          <Button onClick={handleSave} isLoading={saving} className="flex-1">Save Changes</Button>
        </div>
      </Card>
    </div>
  );
};