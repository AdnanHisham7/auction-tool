import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Search, Trophy, Users, Calendar, ChevronRight, Filter, X, Globe, MapPin, Clock, Shield, Star, Zap, ArrowRight } from 'lucide-react';
import { api } from '../../services/api';
import { format, isPast, differenceInDays } from 'date-fns';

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
        {tournament.banner ? (
          <img src={tournament.banner} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-60" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Trophy className="w-16 h-16 text-white/5" />
          </div>
        )}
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
        {tournament.logo && (
          <div className="absolute bottom-3 left-3 w-10 h-10 rounded-xl bg-black/50 border border-white/10 overflow-hidden backdrop-blur-sm">
            <img src={tournament.logo} alt="" className="w-full h-full object-contain p-1" />
          </div>
        )}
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
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-500">{tournament.registrationConstraints.minPlayersPerTeam}–{tournament.registrationConstraints.maxPlayersPerTeam} players</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-600 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
          </div>
        </div>
      </div>
    </div>
  );
};

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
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
      setTotal(res.data.pagination?.total || 0);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter, formatFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [debouncedSearch, statusFilter, formatFilter]);

  const totalPages = Math.ceil(total / 12);
  const hasFilters = statusFilter || formatFilter || debouncedSearch;

  return (
    <div className="min-h-screen bg-[#080c12] text-white">
      {/* Nav */}
      <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#080c12]/90 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <div className="w-8 h-8 bg-[#c9f731] rounded-xl flex items-center justify-center">
              <span className="font-black text-[#0d1117] text-sm">FP</span>
            </div>
            <span className="font-black text-white text-lg tracking-tight hidden sm:block">FieldPulse</span>
          </div>

          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500 pointer-events-none" />
            <input
              type="text"
              placeholder="Search tournaments..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-white/[0.05] border border-white/[0.08] rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#c9f731]/40 focus:bg-white/[0.07] transition-all"
            />
            {search && (
              <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={() => setShowFilters(v => !v)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm border transition-all ${showFilters || hasFilters ? 'border-[#c9f731]/40 text-[#c9f731] bg-[#c9f731]/5' : 'border-white/[0.08] text-slate-400 hover:text-white'}`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span className="hidden sm:block">Filter</span>
            </button>
            <Link to="/login" className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#c9f731] text-[#0d1117] hover:bg-[#d4f74c] transition-colors">
              Sign In
            </Link>
          </div>
        </div>

        {/* Filter bar */}
        {showFilters && (
          <div className="border-t border-white/[0.06] bg-[#0d1117]/80 backdrop-blur-xl">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-medium">Status:</span>
                {['', 'registration_open', 'ongoing', 'completed'].map(s => (
                  <button
                    key={s}
                    onClick={() => setStatusFilter(s)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium border transition-all ${statusFilter === s ? 'border-[#c9f731]/40 text-[#c9f731] bg-[#c9f731]/5' : 'border-white/[0.08] text-slate-400 hover:text-white'}`}
                  >
                    {s === '' ? 'All' : STATUS_CONFIG[s]?.label || s}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 font-medium">Format:</span>
                {['', 'knockout', 'franchise_league', 'group_knockout', 'round_robin'].map(f => (
                  <button
                    key={f}
                    onClick={() => setFormatFilter(f)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium border transition-all ${formatFilter === f ? 'border-[#c9f731]/40 text-[#c9f731] bg-[#c9f731]/5' : 'border-white/[0.08] text-slate-400 hover:text-white'}`}
                  >
                    {f === '' ? 'All' : FORMAT_LABELS[f]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Hero */}
      <section className="relative py-20 px-4 sm:px-6 overflow-hidden">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[400px] bg-[#c9f731]/[0.03] rounded-full blur-3xl" />
          <div className="absolute top-20 left-0 w-[400px] h-[400px] bg-blue-500/[0.03] rounded-full blur-3xl" />
        </div>

        <div className="relative max-w-3xl mx-auto text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#c9f731]/20 bg-[#c9f731]/5 text-[#c9f731] text-xs font-semibold">
            <Zap className="w-3 h-3" />
            Live tournament platform
          </div>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black leading-tight tracking-tight">
            Find Your Next
            <br />
            <span className="text-[#c9f731]">Tournament</span>
          </h1>
          <p className="text-slate-400 text-base sm:text-lg max-w-xl mx-auto leading-relaxed">
            Browse open tournaments, register your team, and compete. Everything managed in one place.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-6 pt-2">
            {[
              { icon: Trophy, label: `${total} Tournaments` },
              { icon: Globe, label: 'Multiple formats' },
              { icon: Users, label: 'Team registration' },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-2 text-slate-400 text-sm">
                <Icon className="w-4 h-4 text-slate-600" />
                {label}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tournaments grid */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pb-20">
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
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white border border-white/[0.08] px-3 py-1.5 rounded-lg transition-colors"
            >
              <X className="w-3 h-3" />
              Clear filters
            </button>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="bg-[#0d1117] border border-white/[0.06] rounded-2xl overflow-hidden animate-pulse">
                <div className="h-36 bg-white/[0.03]" />
                <div className="p-4 space-y-3">
                  <div className="h-3 bg-white/[0.04] rounded w-1/3" />
                  <div className="h-4 bg-white/[0.06] rounded w-3/4" />
                  <div className="h-3 bg-white/[0.03] rounded w-full" />
                  <div className="grid grid-cols-2 gap-2">
                    <div className="h-3 bg-white/[0.03] rounded" />
                    <div className="h-3 bg-white/[0.03] rounded" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : tournaments.length === 0 ? (
          <div className="text-center py-24 space-y-4">
            <Trophy className="w-12 h-12 text-slate-700 mx-auto" />
            <p className="text-slate-400 font-medium">No tournaments found</p>
            <p className="text-slate-600 text-sm">Try adjusting your filters or check back later</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {tournaments.map(t => <TournamentCard key={t._id} tournament={t} />)}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex justify-center gap-2 mt-10">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-4 py-2 rounded-xl text-sm border border-white/[0.08] text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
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
                    className={`w-9 h-9 rounded-xl text-sm border transition-all ${page === p ? 'border-[#c9f731]/40 bg-[#c9f731]/10 text-[#c9f731] font-bold' : 'border-white/[0.08] text-slate-400 hover:text-white'}`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="px-4 py-2 rounded-xl text-sm border border-white/[0.08] text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              Next
            </button>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.06] py-8 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-[#c9f731] rounded-lg flex items-center justify-center">
              <span className="font-black text-[#0d1117] text-xs">FP</span>
            </div>
            <span className="text-slate-500 text-sm">FieldPulse — Tournament Management</span>
          </div>
          <p className="text-slate-600 text-xs">© {new Date().getFullYear()} FieldPulse. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
};
