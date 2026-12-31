import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { motion, AnimatePresence } from 'framer-motion';
import { RootState } from '../../store';
import { api } from '../../services/api';
import { format, isPast, differenceInDays } from 'date-fns';
import {
  BRAND_EASE,
  ScrollProgressBar,
  RevealText,
  FadeIn,
  StaggerGrid,
  StaggerItem,
  CountUp,
} from '../../components/ui/Motion';
import { 
  Search, 
  Trophy, 
  Users, 
  Calendar, 
  ChevronRight, 
  Filter, 
  X, 
  Globe, 
  MapPin, 
  Clock, 
  Shield, 
  Star, 
  Zap, 
  ArrowRight,
  Mail
} from 'lucide-react';

interface PublicTournament {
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
  currency: string;
  registrationConstraints: {
    minPlayersPerTeam: number;
    maxPlayersPerTeam: number;
    notes?: string;
  };
  associationId: {
    _id: string;
    name: string;
    logo?: string;
    country: string;
  };
}

const FORMAT_LABELS: Record<string, string> = {
  franchise_league: 'League',
  knockout: 'Knockout',
  group_knockout: 'Group + Knockout',
  round_robin: 'Round Robin',
  hybrid: 'Hybrid',
};

const STATUS_CONFIG: Record<string, { label: string; color: string; dot: string }> = {
  registration_open: { label: 'Open for Registration', color: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/20', dot: 'bg-emerald-400' },
  registration_closed: { label: 'Registration Closed', color: 'text-amber-400 bg-amber-400/10 border-amber-400/20', dot: 'bg-amber-400' },
  ongoing: { label: 'In Progress', color: 'text-blue-400 bg-blue-400/10 border-blue-400/20', dot: 'bg-blue-400' },
  completed: { label: 'Completed', color: 'text-slate-400 bg-slate-400/10 border-slate-400/20', dot: 'bg-slate-400' },
  draft: { label: 'Coming Soon', color: 'text-violet-400 bg-violet-400/10 border-violet-400/20', dot: 'bg-violet-400' },
};

const TournamentCard: React.FC<{ tournament: PublicTournament }> = ({ tournament }) => {
  const navigate = useNavigate();
  const status = STATUS_CONFIG[tournament.status] || STATUS_CONFIG.draft;
  const spotsLeft = tournament.maxTeams - tournament.registeredTeams;
  const deadlinePast = isPast(new Date(tournament.registrationDeadline));
  const daysLeft = differenceInDays(new Date(tournament.registrationDeadline), new Date());
  const isOpen = tournament.status === 'registration_open' && !deadlinePast && spotsLeft > 0;

  return (
    <div
      onClick={() => navigate(`/tournaments/${tournament.slug}`)}
      className="group relative bg-[#0d1117] border border-white/[0.06] rounded-2xl overflow-hidden cursor-pointer hover:border-white/[0.12] transition-all duration-300 hover:shadow-2xl hover:shadow-black/40 hover:-translate-y-0.5"
    >
      {/* Banner */}
      <div className="relative h-36 overflow-hidden bg-gradient-to-br from-[#1a1f2e] to-[#0d1117]">
        <img
          src={tournament.banner || '/default-banner.jpg'}
          alt=""
          onError={(e) => {
            const img = e.target as HTMLImageElement;
            if (!img.dataset.fallbackApplied) {
              img.dataset.fallbackApplied = '1';
              img.src = '/default-banner.jpg';
            }
          }}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0d1117] via-[#0d1117]/40 to-transparent" />

        {/* Association logo + status */}
        <div className="absolute top-3 left-3 right-3 flex items-start justify-between">
          {tournament.associationId?.logo ? (
            <div className="w-8 h-8 rounded-lg bg-white/10 border border-white/10 backdrop-blur-sm overflow-hidden">
              <img src={tournament.associationId.logo} alt="" className="w-full h-full object-contain p-0.5" />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-lg bg-white/10 border border-white/10 backdrop-blur-sm flex items-center justify-center">
              <Shield className="w-4 h-4 text-white/40" />
            </div>
          )}
          <span className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border backdrop-blur-sm ${status.color}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${status.dot} ${isOpen ? 'animate-pulse' : ''}`} />
            {status.label}
          </span>
        </div>

        {/* Tournament logo */}
        <div className="absolute bottom-3 left-3 w-10 h-10 rounded-xl bg-[#0e161d] border border-white/10 overflow-hidden backdrop-blur-sm">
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
      </div>

      {/* Content */}
      <div className="p-4 space-y-3">
        <div>
          <p className="text-xs text-slate-500 font-medium uppercase tracking-wider mb-1">{tournament.associationId?.name}</p>
          <h3 className="font-bold text-white text-base leading-tight line-clamp-1 group-hover:text-white transition-colors">{tournament.name}</h3>
          {tournament.description && (
            <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">{tournament.description}</p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Star className="w-3 h-3 text-amber-400" />
            <span>{FORMAT_LABELS[tournament.format] || tournament.format}</span>
          </div>
          {tournament.venue && (
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <MapPin className="w-3 h-3 text-slate-500" />
              <span className="truncate">{tournament.venue}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Calendar className="w-3 h-3 text-slate-500" />
            <span>{format(new Date(tournament.startDate), 'dd MMM yyyy')}</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Users className="w-3 h-3 text-slate-500" />
            <span>{tournament.registeredTeams}/{tournament.maxTeams} teams</span>
          </div>
        </div>

        {/* Deadline */}
        {tournament.status === 'registration_open' && !deadlinePast && (
          <div className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border ${daysLeft <= 3 ? 'text-red-400 bg-red-400/5 border-red-400/20' : 'text-amber-400 bg-amber-400/5 border-amber-400/20'}`}>
            <Clock className="w-3 h-3" />
            <span>{daysLeft === 0 ? 'Closes today!' : daysLeft === 1 ? '1 day left to register' : `${daysLeft} days left to register`}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-1 border-t border-white/[0.05]">
          <div>
            {tournament.entryFee > 0 ? (
              <p className="text-sm font-bold text-white">
                {tournament.currency === 'INR' ? '₹' : '$'}{tournament.entryFee.toLocaleString()}
                <span className="text-xs font-normal text-slate-500 ml-1">entry</span>
              </p>
            ) : (
              <p className="text-sm font-bold text-emerald-400">Free Entry</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {['ongoing', 'completed', 'fixture_generation'].includes(tournament.status) ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/t/${tournament.slug}`);
                }}
                className="flex items-center gap-1 text-xs font-semibold text-[#c9f731] hover:underline"
              >
                {tournament.status === 'ongoing' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
                )}
                <span>Live Center</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            ) : (
              <>
                <span className="text-xs text-slate-500">
                  {tournament.registrationConstraints?.minPlayersPerTeam ?? 11}–{tournament.registrationConstraints?.maxPlayersPerTeam ?? 25} players
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-600 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { isAuthenticated } = useSelector((s: RootState) => s.auth);

  const [tournaments, setTournaments] = useState<PublicTournament[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [formatFilter, setFormatFilter] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/app/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/tournaments/public', {
        params: {
          page,
          limit: 12,
          search: debouncedSearch || undefined,
          status: statusFilter || undefined,
          format: formatFilter || undefined,
        },
      });
      setTournaments(res.data.data || []);
      setTotal(res.data.meta?.total ?? res.data.pagination?.total ?? 0);
    } catch {
      // silent catch
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter, formatFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [debouncedSearch, statusFilter, formatFilter]);

  const totalPages = Math.ceil(total / 12);
  const hasFilters = statusFilter || formatFilter || debouncedSearch;

  if (isAuthenticated) return null;

  return (
    <div className="min-h-screen bg-pitch-900 text-white">
      <ScrollProgressBar />
      {/* Fixed Sticky Header Navigation */}
      <motion.nav
        initial={{ y: -14, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.45, ease: BRAND_EASE }}
        className="fixed top-0 left-0 right-0 z-50 bg-pitch-900/90 backdrop-blur-md border-b border-white/5"
      >
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2 sm:gap-3 flex-shrink-0 min-w-0"
          >
            <div className="w-8 h-8 rounded-lg overflow-hidden flex items-center justify-center bg-pitch-800 shrink-0">
              <img src="/logo.png" alt="Logo" className="w-full h-full object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
            </div>
            <span className="font-display font-black text-base sm:text-lg tracking-tight whitespace-nowrap">NOXPHERE</span>
          </button>

          {/* Quick Search Field in Header (tablet/desktop) */}
          <div className="relative flex-1 max-w-sm hidden sm:block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
            <input
              type="text"
              placeholder="Search tournaments..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 bg-white/[0.05] border border-white/[0.08] rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-volt-400/60 transition-all"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 flex-shrink-0">
            <button
              onClick={() => setShowFilters(v => !v)}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm border transition-all whitespace-nowrap ${showFilters || hasFilters ? 'border-volt-400/40 text-volt-400 bg-volt-400/5' : 'border-white/10 text-slate-400 hover:text-white'}`}
              aria-label="Toggle filters"
            >
              <Filter className="w-3.5 h-3.5" />
              <span className="hidden md:block">Filter</span>
            </button>
            <button
              onClick={() => navigate('/login')}
              className="text-xs sm:text-sm text-slate-300 hover:text-white transition-colors px-2 sm:px-3 py-2 whitespace-nowrap"
            >
              Sign In
            </button>
            <button
              onClick={() => navigate('/get-started')}
              className="text-xs sm:text-sm bg-volt-400 hover:bg-volt-300 text-pitch-900 font-semibold px-3 sm:px-4 py-2 rounded-xl transition-colors whitespace-nowrap"
            >
              Get Started
            </button>
          </div>
        </div>

        {/* Slidedown Filters Toolbar Block */}
        <AnimatePresence initial={false}>
          {showFilters && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25, ease: BRAND_EASE }}
              className="border-t border-white/5 bg-pitch-900/95 backdrop-blur-xl overflow-hidden"
            >
              <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-col sm:flex-row flex-wrap gap-3 sm:gap-4 items-start sm:items-center">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs text-slate-500 font-medium mr-1">Status:</span>
                  {['', 'registration_open', 'ongoing', 'completed'].map(s => (
                    <button
                      key={s}
                      onClick={() => setStatusFilter(s)}
                      className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-medium border transition-all whitespace-nowrap ${statusFilter === s ? 'border-volt-400/40 text-volt-400 bg-volt-400/5' : 'border-white/10 text-slate-400 hover:text-white'}`}
                    >
                      {s === '' ? 'All' : STATUS_CONFIG[s]?.label || s}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs text-slate-500 font-medium mr-1">Format:</span>
                  {['', 'knockout', 'franchise_league', 'group_knockout', 'round_robin'].map(f => (
                    <button
                      key={f}
                      onClick={() => setFormatFilter(f)}
                      className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-medium border transition-all whitespace-nowrap ${formatFilter === f ? 'border-volt-400/40 text-volt-400 bg-volt-400/5' : 'border-white/10 text-slate-400 hover:text-white'}`}
                    >
                      {f === '' ? 'All' : FORMAT_LABELS[f]}
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.nav>

      {/* Hero Accent Section */}
      <section className="pt-28 sm:pt-32 pb-10 sm:pb-16 px-4 sm:px-6 text-center relative overflow-hidden">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[820px] h-[420px] bg-volt-400/[0.045] rounded-full blur-3xl hero-glow-breathe" />
        </div>

        <div className="max-w-3xl mx-auto space-y-5 sm:space-y-6 relative z-10">
          <FadeIn direction="down" distance={10} delay={0.08}>
            <div className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-1.5 bg-volt-400/10 border border-volt-400/20 rounded-full text-volt-400 text-xs font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-volt-400 animate-pulse" />
              Live tournament platform
            </div>
          </FadeIn>
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-display font-black tracking-tight leading-[1.06]">
            <RevealText text="Find Your Next" mode="chars" delay={0.14} stagger={0.026} />
            <br />
            <RevealText text="Tournament" mode="chars" delay={0.44} stagger={0.032} className="text-volt-400" />
          </h1>
          <FadeIn delay={0.68} distance={14}>
            <p className="text-sm sm:text-lg text-slate-400 max-w-xl mx-auto leading-relaxed px-2">
              Browse open tournaments, register your team, and compete. Everything managed live in one place.
            </p>
          </FadeIn>

          {/* Mobile Search Bar */}
          <FadeIn delay={0.75} distance={10} className="sm:hidden max-w-sm mx-auto pt-1">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
              <input
                type="text"
                placeholder="Search tournaments..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-10 pr-9 py-2.5 bg-white/[0.06] border border-white/[0.1] rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-volt-400/60 transition-all"
              />
              {search && (
                <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </FadeIn>

          <FadeIn delay={0.82} distance={12}>
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-2">
              <div className="flex items-center gap-2 text-slate-400 text-xs sm:text-sm">
                <Trophy className="w-4 h-4 text-volt-400/80" />
                <span><CountUp value={total} className="text-white font-semibold tabular-nums" /> Active Tournaments</span>
              </div>
              <div className="flex items-center gap-2 text-slate-400 text-xs sm:text-sm">
                <Globe className="w-4 h-4 text-slate-500" />
                <span>Multiple formats</span>
              </div>
              <div className="flex items-center gap-2 text-slate-400 text-xs sm:text-sm">
                <Users className="w-4 h-4 text-slate-500" />
                <span>Instant team rosters</span>
              </div>
            </div>
          </FadeIn>
        </div>
      </section>

      {/* Primary Infrastructure Grid Segment */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pb-20 sm:pb-24">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="font-bold text-white text-lg">
              {hasFilters ? 'Search Results' : 'All Tournaments'}
            </h2>
            <p className="text-slate-500 text-sm mt-0.5">
              {loading ? 'Loading...' : `${total} tournament${total !== 1 ? 's' : ''} found`}
            </p>
          </div>
          {hasFilters && (
            <button
              onClick={() => { setSearch(''); setStatusFilter(''); setFormatFilter(''); }}
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white border border-white/10 px-3 py-1.5 rounded-lg transition-colors"
            >
              <X className="w-3 h-3" />
              Clear filters
            </button>
          )}
        </div>

        {/* Grid Engine Loader State vs Dynamic Display Card Loop */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: i * 0.04, ease: BRAND_EASE }}
                className="bg-[#0d1117] border border-white/[0.06] rounded-2xl overflow-hidden"
              >
                <div className="h-36 skeleton-shimmer" />
                <div className="p-4 space-y-3">
                  <div className="h-3 skeleton-shimmer rounded w-1/3" />
                  <div className="h-4 skeleton-shimmer rounded w-3/4" />
                  <div className="h-3 skeleton-shimmer rounded w-full" />
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="h-3 skeleton-shimmer rounded" />
                    <div className="h-3 skeleton-shimmer rounded" />
                  </div>
                  <div className="pt-2 border-t border-white/[0.05] flex justify-between">
                    <div className="h-4 skeleton-shimmer rounded w-16" />
                    <div className="h-4 skeleton-shimmer rounded w-20" />
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        ) : tournaments.length === 0 ? (
          <FadeIn className="text-center py-24 space-y-4">
            <Trophy className="w-12 h-12 text-slate-700 mx-auto" />
            <p className="text-slate-400 font-medium">No tournaments found</p>
            <p className="text-slate-600 text-sm">Try adjusting your structural filters or parameters</p>
          </FadeIn>
        ) : (
          <StaggerGrid
            key={`${page}-${debouncedSearch}-${statusFilter}-${formatFilter}`}
            stagger={0.055}
            delay={0.06}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4"
          >
            {tournaments.map((t) => (
              <StaggerItem key={t._id}>
                <TournamentCard tournament={t} />
              </StaggerItem>
            ))}
          </StaggerGrid>
        )}

        {/* Dynamic Navigational Pagination Controls bar */}
        {totalPages > 1 && (
          <div className="flex justify-center gap-2 mt-12">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-4 py-2 rounded-xl text-sm border border-white/10 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              Previous
            </button>
            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const p = page <= 3 ? i + 1 : page - 2 + i;
                if (p < 1 || p > totalPages) return null;
                return (
                  <button
                    key={p}
                    onClick={() => setPage(p)}
                    className={`w-9 h-9 rounded-xl text-sm border transition-all ${page === p ? 'border-volt-400/40 bg-volt-400/10 text-volt-400 font-bold' : 'border-white/10 text-slate-400 hover:text-white'}`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="px-4 py-2 rounded-xl text-sm border border-white/10 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              Next
            </button>
          </div>
        )}
      </main>

      <footer className="py-10 px-6 border-t border-white/5 bg-pitch-950">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-sm text-slate-500">© {new Date().getFullYear()} Noxphere. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <a href={`mailto:${import.meta.env.VITE_SUPPORT_EMAIL || 'support@fbsystem.in'}`} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-300 transition-colors">
              <Mail className="w-4 h-4" />
              {import.meta.env.VITE_SUPPORT_EMAIL || 'support@fbsystem.in'}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};