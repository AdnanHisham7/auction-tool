import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BRAND_EASE,
  ScrollProgressBar,
  RevealText,
  FadeIn,
} from '../../components/ui/Motion';
import {
  Trophy, Calendar, MapPin, Users, Shield, Globe, Phone, Mail, ArrowLeft, Clock,
  CheckCircle, AlertCircle, Info, ChevronDown, ChevronUp, X, Eye, EyeOff, Activity, ArrowRight,
} from 'lucide-react';
import { api } from '../../services/api';
import { format, isPast, differenceInDays } from 'date-fns';
import { toast } from 'sonner';

interface TournamentDetail {
  _id: string;
  name: string;
  slug: string;
  format: string;
  status: string;
  description?: string;
  banner?: string;
  logo?: string;
  registrationDeadline: string;
  startDate: string;
  endDate: string;
  venue?: string;
  maxTeams: number;
  registeredTeams: number;
  entryFee: number;
  prizePool?: number;
  currency: string;
  squadRules?: {
    minPlayers?: number;
    maxPlayers?: number;
  };
  registrationConstraints?: {
    minPlayersPerTeam?: number;
    maxPlayersPerTeam?: number;
    maxForeignPlayers?: number;
    minAge?: number;
    maxAge?: number;
    ageMin?: number;
    ageMax?: number;
    notes?: string;
  };
  associationId: {
    _id: string;
    name: string;
    logo?: string;
    country: string;
    contactEmail?: string;
    contactPhone?: string;
  };
}

const FORMAT_LABELS: Record<string, string> = {
  franchise_league: 'Franchise League',
  knockout: 'Knockout',
  group_knockout: 'Group Stage + Knockout',
  round_robin: 'Round Robin',
  hybrid: 'Hybrid',
};

const RegistrationModal: React.FC<{
  tournament: TournamentDetail;
  onClose: () => void;
  onSuccess: () => void;
}> = ({ tournament, onClose, onSuccess }) => {
  const [form, setForm] = useState({
    teamName: '',
    managerName: '',
    managerEmail: '',
    managerPhone: '',
    password: '',
    confirmPassword: '',
    paymentReference: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.teamName.trim()) e.teamName = 'Team name is required';
    if (!form.managerName.trim()) e.managerName = 'Manager name is required';
    if (!form.managerEmail.trim()) e.managerEmail = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.managerEmail)) e.managerEmail = 'Invalid email';
    if (!form.password) e.password = 'Password is required';
    else if (form.password.length < 8) e.password = 'Min 8 characters';
    else if (!/[A-Z]/.test(form.password)) e.password = 'Must contain uppercase letter';
    else if (!/[0-9]/.test(form.password)) e.password = 'Must contain a number';
    if (form.password !== form.confirmPassword) e.confirmPassword = 'Passwords do not match';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setSubmitting(true);
    try {
      await api.post(`/tournaments/${tournament._id}/register-team`, {
        teamName: form.teamName,
        managerName: form.managerName,
        managerEmail: form.managerEmail,
        managerPhone: form.managerPhone || undefined,
        password: form.password,
        paymentReference: form.paymentReference || undefined,
      });
      toast.success('Registration submitted! You will be notified once approved.');
      onSuccess();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Registration failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setForm(f => ({ ...f, [key]: e.target.value }));
      if (errors[key]) setErrors(er => { const n = { ...er }; delete n[key]; return n; });
    },
  });

  const minPlayers = tournament.registrationConstraints?.minPlayersPerTeam ?? tournament.squadRules?.minPlayers;
  const maxPlayers = tournament.registrationConstraints?.maxPlayersPerTeam ?? tournament.squadRules?.maxPlayers;
  const minAge = tournament.registrationConstraints?.minAge ?? tournament.registrationConstraints?.ageMin;
  const maxAge = tournament.registrationConstraints?.maxAge ?? tournament.registrationConstraints?.ageMax;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
        onClick={onClose}
      />
      <motion.div
        initial={{ opacity: 0, y: 22, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 14, scale: 0.96 }}
        transition={{ duration: 0.25, ease: BRAND_EASE }}
        className="relative w-full max-w-4xl bg-[#0d1117] border border-white/[0.08] rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="bg-[#0d1117] border-b border-white/[0.06] px-6 py-4 flex items-center justify-between flex-shrink-0">
          <div>
            <h3 className="font-bold text-white text-lg leading-tight">Register Your Team</h3>
            <p className="text-xs text-slate-500 mt-0.5">{tournament.name}</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-slate-400 hover:text-white transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two-side Body */}
        <div className="grid md:grid-cols-5 overflow-y-auto flex-1">
          {/* Left Side — Tournament Summary & Details */}
          <div className="md:col-span-2 bg-white/[0.02] border-b md:border-b-0 md:border-r border-white/[0.06] p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                {tournament.logo ? (
                  <img src={tournament.logo} alt={tournament.name} className="w-12 h-12 rounded-xl object-contain bg-white/5 p-1 flex-shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-[#c9f731]/10 border border-[#c9f731]/20 flex items-center justify-center flex-shrink-0">
                    <Trophy className="w-6 h-6 text-[#c9f731]" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">{tournament.name}</p>
                  <p className="text-xs text-slate-400">{FORMAT_LABELS[tournament.format] || tournament.format}</p>
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-400">
                {tournament.venue && (
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                    <span className="truncate">{tournament.venue}</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <Calendar className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                  <span>
                    {format(new Date(tournament.startDate), 'MMM d')} – {format(new Date(tournament.endDate), 'MMM d, yyyy')}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Users className="w-3.5 h-3.5 text-slate-500 flex-shrink-0" />
                  <span>{tournament.registeredTeams} / {tournament.maxTeams} teams registered</span>
                </div>
              </div>

              {tournament.prizePool && tournament.prizePool > 0 ? (
                <div className="bg-amber-400/10 border border-amber-400/30 rounded-xl p-3.5 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center flex-shrink-0">
                    <Trophy className="w-5 h-5 text-amber-400" />
                  </div>
                  <div>
                    <p className="text-[10px] text-amber-400/70 uppercase tracking-wider font-bold">Total Prize Pool</p>
                    <p className="text-xl font-black text-amber-400 leading-tight">
                      {tournament.currency === 'INR' ? '₹' : '$'}{tournament.prizePool.toLocaleString()}
                    </p>
                  </div>
                </div>
              ) : null}

              {tournament.entryFee > 0 && (
                <div className="bg-amber-400/5 border border-amber-400/20 rounded-xl p-3.5 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-300 leading-relaxed">
                    <strong>Entry Fee: {tournament.currency === 'INR' ? '₹' : '$'}{tournament.entryFee.toLocaleString()}</strong>
                    <br />
                    Payment details will be shared upon approval. Add your reference if already paid.
                  </div>
                </div>
              )}

              {(minPlayers || maxPlayers || minAge || maxAge) && (
                <div className="bg-white/[0.03] border border-white/[0.06] rounded-xl p-3.5 space-y-1.5 text-xs">
                  <p className="font-semibold text-slate-300 uppercase tracking-wider text-[10px]">Squad Requirements</p>
                  {(minPlayers || maxPlayers) && (
                    <p className="text-slate-400">
                      Squad size: <span className="text-white font-medium">{minPlayers ?? '—'} – {maxPlayers ?? '—'} players</span>
                    </p>
                  )}
                  {(minAge || maxAge) && (
                    <p className="text-slate-400">
                      Age range: <span className="text-white font-medium">{minAge ?? '—'} – {maxAge ?? '—'} yrs</span>
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="bg-blue-400/5 border border-blue-400/20 rounded-xl p-3.5 text-xs text-blue-300 leading-relaxed">
              <strong className="text-blue-200">Note:</strong> Your manager account activates once the association approves your registration. You can log in and add your squad right after approval.
            </div>
          </div>

          {/* Right Side — Registration Form */}
          <div className="md:col-span-3 p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div>
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2.5">Team Information</p>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Team Name *</label>
                  <input
                    {...field('teamName')}
                    className={`w-full px-3 py-2.5 bg-white/[0.04] border rounded-xl text-sm text-white placeholder-slate-600 focus:outline-none focus:border-[#c9f731]/40 transition-all ${errors.teamName ? 'border-red-500/50' : 'border-white/[0.08]'}`}
                    placeholder="FC Barcelona"
                  />
                  {errors.teamName && <p className="text-xs text-red-400 mt-1">{errors.teamName}</p>}
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Manager Account</p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Your Name *</label>
                    <input
                      {...field('managerName')}
                      className={`w-full px-3 py-2.5 bg-white/[0.04] border rounded-xl text-sm text-white placeholder-slate-600 focus:outline-none focus:border-[#c9f731]/40 transition-all ${errors.managerName ? 'border-red-500/50' : 'border-white/[0.08]'}`}
                      placeholder="John Doe"
                    />
                    {errors.managerName && <p className="text-xs text-red-400 mt-1">{errors.managerName}</p>}
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Email Address *</label>
                    <input
                      type="email"
                      {...field('managerEmail')}
                      className={`w-full px-3 py-2.5 bg-white/[0.04] border rounded-xl text-sm text-white placeholder-slate-600 focus:outline-none focus:border-[#c9f731]/40 transition-all ${errors.managerEmail ? 'border-red-500/50' : 'border-white/[0.08]'}`}
                      placeholder="john@example.com"
                    />
                    {errors.managerEmail && <p className="text-xs text-red-400 mt-1">{errors.managerEmail}</p>}
                  </div>
                </div>

                <div className={`grid gap-3 ${tournament.entryFee > 0 ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Phone (optional)</label>
                    <input
                      type="tel"
                      {...field('managerPhone')}
                      className="w-full px-3 py-2.5 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm text-white placeholder-slate-600 focus:outline-none focus:border-[#c9f731]/40 transition-all"
                      placeholder="+91 98765 43210"
                    />
                  </div>
                  {tournament.entryFee > 0 && (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Payment Reference (if paid)</label>
                      <input
                        {...field('paymentReference')}
                        className="w-full px-3 py-2.5 bg-white/[0.04] border border-white/[0.08] rounded-xl text-sm text-white placeholder-slate-600 focus:outline-none focus:border-[#c9f731]/40 transition-all"
                        placeholder="UTR / Transaction ID"
                      />
                    </div>
                  )}
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Password *</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        {...field('password')}
                        className={`w-full px-3 py-2.5 pr-10 bg-white/[0.04] border rounded-xl text-sm text-white placeholder-slate-600 focus:outline-none focus:border-[#c9f731]/40 transition-all ${errors.password ? 'border-red-500/50' : 'border-white/[0.08]'}`}
                        placeholder="Min 8 chars, 1 A-Z, 1 0-9"
                      />
                      <button type="button" onClick={() => setShowPassword(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white transition-colors">
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {errors.password && <p className="text-xs text-red-400 mt-1">{errors.password}</p>}
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Confirm Password *</label>
                    <input
                      type="password"
                      {...field('confirmPassword')}
                      className={`w-full px-3 py-2.5 bg-white/[0.04] border rounded-xl text-sm text-white placeholder-slate-600 focus:outline-none focus:border-[#c9f731]/40 transition-all ${errors.confirmPassword ? 'border-red-500/50' : 'border-white/[0.08]'}`}
                      placeholder="Repeat password"
                    />
                    {errors.confirmPassword && <p className="text-xs text-red-400 mt-1">{errors.confirmPassword}</p>}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={onClose}
                type="button"
                className="px-5 py-3 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 font-semibold rounded-xl text-sm transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="flex-1 py-3 bg-[#c9f731] hover:bg-[#d4f74c] text-[#0d1117] font-bold rounded-xl text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? 'Submitting...' : 'Submit Registration'}
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export const PublicTournamentDetailPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [tournament, setTournament] = useState<TournamentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [showRegistration, setShowRegistration] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [showConstraints, setShowConstraints] = useState(true);

  useEffect(() => {
    if (!slug) return;
    api.get(`/tournaments/slug/${slug}`)
      .then(r => setTournament(r.data.data))
      .catch(() => navigate('/'))
      .finally(() => setLoading(false));
  }, [slug, navigate]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#080c12] text-white">
        <div className="h-16 border-b border-white/[0.06] bg-[#080c12]" />
        <div className="h-48 sm:h-64 skeleton-shimmer" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 -mt-16 relative z-10 grid grid-cols-1 lg:grid-cols-3 gap-6 pb-20">
          <div className="lg:col-span-2 space-y-6">
            <div className="h-56 skeleton-shimmer rounded-2xl border border-white/[0.06]" />
            <div className="h-44 skeleton-shimmer rounded-2xl border border-white/[0.06]" />
            <div className="h-32 skeleton-shimmer rounded-2xl border border-white/[0.06]" />
          </div>
          <div className="h-80 skeleton-shimmer rounded-2xl border border-white/[0.06]" />
        </div>
      </div>
    );
  }

  if (!tournament) return null;

  const deadlinePast = isPast(new Date(tournament.registrationDeadline));
  const spotsLeft = tournament.maxTeams - tournament.registeredTeams;
  const daysLeft = differenceInDays(new Date(tournament.registrationDeadline), new Date());
  const isOpen = tournament.status === 'registration_open' && !deadlinePast && spotsLeft > 0;

  return (
    <div className="min-h-screen bg-[#080c12] text-white">
      <ScrollProgressBar />
      {/* Nav */}
      <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#080c12]/90 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <button onClick={() => navigate('/')} className="flex items-center gap-1.5 sm:gap-2 text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0">
            <ArrowLeft className="w-4 h-4" />
            <span className="text-xs sm:text-sm hidden sm:inline">All Tournaments</span>
            <span className="text-xs sm:hidden">Back</span>
          </button>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              to={`/t/${tournament.slug}`}
              className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-full border transition-colors whitespace-nowrap ${
                tournament.status === 'ongoing'
                  ? 'bg-red-500/15 border-red-500/30 text-red-400 hover:bg-red-500/25'
                  : 'bg-[#c9f731]/10 border-[#c9f731]/25 text-[#c9f731] hover:bg-[#c9f731]/20'
              }`}
            >
              {tournament.status === 'ongoing' ? (
                <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
              ) : (
                <Activity className="w-3.5 h-3.5" />
              )}
              <span>Live Center</span>
            </Link>
            <div className="hidden sm:flex w-7 h-7 bg-[#c9f731] rounded-lg items-center justify-center">
              <span className="font-black text-[#0d1117] text-xs">FP</span>
            </div>
            <Link to="/login" className="text-xs sm:text-sm text-slate-400 hover:text-white transition-colors whitespace-nowrap px-1">Sign In</Link>
          </div>
        </div>
      </header>

      {/* Banner */}
      <div className="relative h-48 sm:h-64 bg-gradient-to-br from-[#1a1f2e] to-[#0d1117] overflow-hidden">
        <motion.img
          initial={{ scale: 1.05, opacity: 0.25 }}
          animate={{ scale: 1, opacity: 0.45 }}
          transition={{ duration: 0.9, ease: BRAND_EASE }}
          src={tournament.banner || '/default-banner.jpg'}
          alt=""
          onError={(e) => {
            const img = e.target as HTMLImageElement;
            if (!img.dataset.fallbackApplied) {
              img.dataset.fallbackApplied = '1';
              img.src = '/default-banner.jpg';
            }
          }}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080c12] via-[#080c12]/30 to-transparent" />
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 -mt-16 relative z-10 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main info */}
          <div className="lg:col-span-2 space-y-6">
            {/* Title card */}
            <FadeIn delay={0.08} distance={18} className="bg-[#0d1117] border border-white/[0.08] rounded-2xl p-5 space-y-4">
              <div className="flex items-start gap-4">
                <div className="w-14 h-14 rounded-xl bg-[#0e161d] border border-white/10 overflow-hidden flex-shrink-0">
                  <img
                    src={tournament.logo || '/default-logo.jpg'}
                    alt=""
                    onError={(e) => {
                      const img = e.target as HTMLImageElement;
                      if (!img.dataset.fallbackApplied) {
                        img.dataset.fallbackApplied = '1';
                        img.src = '/default-logo.jpg';
                      }
                    }}
                    className="w-full h-full object-contain p-0.5"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{tournament.associationId?.name}</span>
                    <span className="text-slate-700">·</span>
                    <span className="text-xs text-slate-500">{FORMAT_LABELS[tournament.format]}</span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-black text-white leading-tight">
                    <RevealText text={tournament.name} mode="words" delay={0.14} stagger={0.055} />
                  </h1>
                </div>
              </div>
              {tournament.description && (
                <p className="text-slate-400 text-sm leading-relaxed">{tournament.description}</p>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { icon: Calendar, label: 'Start Date', value: format(new Date(tournament.startDate), 'dd MMM yyyy') },
                  { icon: Calendar, label: 'End Date', value: format(new Date(tournament.endDate), 'dd MMM yyyy') },
                  { icon: Users, label: 'Teams', value: `${tournament.registeredTeams} / ${tournament.maxTeams}` },
                  { icon: MapPin, label: 'Venue', value: tournament.venue || 'TBA' },
                ].map(({ icon: Icon, label, value }) => (
                  <div key={label} className="bg-white/[0.02] rounded-xl p-3">
                    <div className="flex items-center gap-1.5 mb-1">
                      <Icon className="w-3 h-3 text-slate-600" />
                      <span className="text-xs text-slate-500">{label}</span>
                    </div>
                    <p className="text-sm font-semibold text-white">{value}</p>
                  </div>
                ))}
              </div>
            </FadeIn>

            {/* Registration constraints */}
            <div className="bg-[#0d1117] border border-white/[0.08] rounded-2xl overflow-hidden">
              <button
                onClick={() => setShowConstraints(v => !v)}
                className="w-full flex items-center justify-between p-5 hover:bg-white/[0.02] transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Info className="w-4 h-4 text-[#c9f731]" />
                  <span className="font-bold text-white">Registration Requirements</span>
                </div>
                {showConstraints ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
              </button>
              {showConstraints && (
                <div className="px-5 pb-5 space-y-3 border-t border-white/[0.06]">
                  <p className="text-xs text-slate-500 pt-3">Ensure your team meets these requirements before registering:</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      { label: 'Min Players per Team', value: tournament.registrationConstraints?.minPlayersPerTeam ?? tournament.squadRules?.minPlayers ?? 11 },
                      { label: 'Max Players per Team', value: tournament.registrationConstraints?.maxPlayersPerTeam ?? tournament.squadRules?.maxPlayers ?? 25 },
                      ...((tournament.registrationConstraints?.minAge ?? tournament.registrationConstraints?.ageMin) != null
                        ? [{ label: 'Min Age', value: `${tournament.registrationConstraints?.minAge ?? tournament.registrationConstraints?.ageMin} years` }]
                        : []),
                      ...((tournament.registrationConstraints?.maxAge ?? tournament.registrationConstraints?.ageMax) != null
                        ? [{ label: 'Max Age', value: `${tournament.registrationConstraints?.maxAge ?? tournament.registrationConstraints?.ageMax} years` }]
                        : []),
                    ].map(({ label, value }) => (
                      <div key={label} className="flex items-center justify-between p-3 bg-white/[0.02] rounded-xl">
                        <span className="text-xs text-slate-400">{label}</span>
                        <span className="text-sm font-bold text-white">{value}</span>
                      </div>
                    ))}
                  </div>
                  {tournament.registrationConstraints?.notes && (
                    <div className="bg-amber-400/5 border border-amber-400/20 rounded-xl p-3 text-xs text-amber-300 leading-relaxed">
                      <strong>Notes:</strong> {tournament.registrationConstraints?.notes}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Association info */}
            <div className="bg-[#0d1117] border border-white/[0.08] rounded-2xl p-5">
              <h3 className="font-bold text-white mb-4 flex items-center gap-2">
                <Shield className="w-4 h-4 text-slate-500" />
                Organized by
              </h3>
              <div className="flex items-start gap-4">
                {tournament.associationId?.logo ? (
                  <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 overflow-hidden flex-shrink-0">
                    <img src={tournament.associationId.logo} alt="" className="w-full h-full object-contain p-1" />
                  </div>
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center flex-shrink-0">
                    <Shield className="w-6 h-6 text-slate-600" />
                  </div>
                )}
                <div className="space-y-1 min-w-0">
                  <p className="font-bold text-white">{tournament.associationId?.name}</p>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Globe className="w-3 h-3" />
                    {tournament.associationId?.country}
                  </div>
                  {tournament.associationId?.contactEmail && (
                    <a href={`mailto:${tournament.associationId.contactEmail}`} className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-[#c9f731] transition-colors">
                      <Mail className="w-3 h-3" />
                      {tournament.associationId.contactEmail}
                    </a>
                  )}
                  {tournament.associationId?.contactPhone && (
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Phone className="w-3 h-3" />
                      {tournament.associationId.contactPhone}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Sidebar */}
          <FadeIn delay={0.22} direction="left" distance={16} className="space-y-4">
            {/* Register card */}
            <div className="bg-[#0d1117] border border-white/[0.08] rounded-2xl p-5 space-y-4 sticky top-20">
              <div className="text-center">
                {tournament.entryFee > 0 ? (
                  <>
                    <p className="text-xs text-slate-500 mb-1">Entry Fee</p>
                    <p className="text-3xl font-black text-white">
                      {tournament.currency === 'INR' ? '₹' : '$'}{tournament.entryFee.toLocaleString()}
                    </p>
                  </>
                ) : (
                  <p className="text-2xl font-black text-emerald-400">Free Entry</p>
                )}
                {tournament.prizePool && tournament.prizePool > 0 ? (
                  <div className="mt-3 bg-amber-400/10 border border-amber-400/20 rounded-xl px-3 py-2.5">
                    <p className="text-xs text-amber-400/70 uppercase tracking-wider font-bold flex items-center gap-1.5">
                  <Trophy className="w-3.5 h-3.5 text-amber-400" /> Prize Pool
                </p>
                    <p className="text-2xl font-black text-amber-400 mt-0.5">
                      {tournament.currency === 'INR' ? '₹' : '$'}{tournament.prizePool.toLocaleString()}
                    </p>
                  </div>
                ) : null}
              </div>

              {/* Registration deadline */}
              <div className={`rounded-xl p-3 text-center text-xs ${isOpen ? (daysLeft <= 3 ? 'bg-red-400/5 border border-red-400/20 text-red-300' : 'bg-[#c9f731]/5 border border-[#c9f731]/20 text-[#c9f731]') : 'bg-white/[0.02] border border-white/[0.06] text-slate-400'}`}>
                <Clock className="w-4 h-4 mx-auto mb-1" />
                {deadlinePast ? (
                  'Registration closed'
                ) : (
                  <>
                    Closes {format(new Date(tournament.registrationDeadline), 'dd MMM yyyy')}
                    {daysLeft >= 0 && <span className="block font-bold mt-0.5">{daysLeft === 0 ? 'Last day!' : `${daysLeft} days left`}</span>}
                  </>
                )}
              </div>

              {/* Spots */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Spots filled</span>
                  <span className="text-white font-semibold">{tournament.registeredTeams}/{tournament.maxTeams}</span>
                </div>
                <div className="h-1.5 bg-white/[0.05] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#c9f731] rounded-full transition-all"
                    style={{ width: `${(tournament.registeredTeams / tournament.maxTeams) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-slate-500 text-right">{spotsLeft} spot{spotsLeft !== 1 ? 's' : ''} left</p>
              </div>

              {registered ? (
                <div className="flex items-center gap-2 justify-center p-3 bg-emerald-400/5 border border-emerald-400/20 rounded-xl text-emerald-400 text-sm font-semibold">
                  <CheckCircle className="w-4 h-4" />
                  Registration Submitted
                </div>
              ) : isOpen ? (
                <button
                  onClick={() => setShowRegistration(true)}
                  className="w-full py-3 bg-[#c9f731] hover:bg-[#d4f74c] text-[#0d1117] font-bold rounded-xl text-sm transition-colors"
                >
                  Register Your Team
                </button>
              ) : (
                <div className="flex items-center gap-2 justify-center p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl text-slate-500 text-sm">
                  <AlertCircle className="w-4 h-4" />
                  {tournament.status === 'registration_open' && spotsLeft <= 0 ? 'No spots left' : 'Registration not available'}
                </div>
              )}

              <p className="text-xs text-slate-600 text-center">
                Already registered? <Link to="/login" className="text-slate-400 hover:text-[#c9f731] transition-colors">Sign in →</Link>
              </p>

              <Link
                to={`/t/${tournament.slug}`}
                className={`w-full py-2.5 px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
                  ['fixture_generation', 'ongoing', 'completed'].includes(tournament.status)
                    ? 'bg-[#c9f731]/10 border-[#c9f731]/30 text-[#c9f731] hover:bg-[#c9f731]/20'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07] hover:text-white'
                }`}
              >
                {tournament.status === 'ongoing' ? (
                  <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
                ) : (
                  <Activity className="w-3.5 h-3.5" />
                )}
                <span>
                  {tournament.status === 'ongoing'
                    ? 'Watch Live Scores & Lineups'
                    : tournament.status === 'completed'
                    ? 'View Final Standings & Results'
                    : 'View Fixtures, Standings & Stats'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </FadeIn>
        </div>
      </div>

      <AnimatePresence>
        {showRegistration && tournament && (
          <RegistrationModal
            tournament={tournament}
            onClose={() => setShowRegistration(false)}
            onSuccess={() => { setShowRegistration(false); setRegistered(true); }}
          />
        )}
      </AnimatePresence>
    </div>
  );
};