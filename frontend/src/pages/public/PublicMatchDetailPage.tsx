import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { format } from 'date-fns';
import { io } from 'socket.io-client';
import { motion, AnimatePresence } from 'framer-motion';
import { BRAND_EASE, ScrollProgressBar, FadeIn } from '../../components/ui/Motion';
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Clock,
  Share2,
  Volume2,
  VolumeX,
  Users,
  Activity,
  Info,
  Star,
  UserCheck,
  Shield,
  SlidersHorizontal,
  X,
  Footprints,
  ArrowUpRight,
  ArrowDownLeft,
  Trophy,
} from 'lucide-react';
import { clsx } from 'clsx';
import { fixtureApi } from '../../services/api';
import { RootState } from '../../store';
import { MatchEventIcon, FootballIcon } from '../../components/match/MatchEventIcon';
import { LiveEventOverlay, LiveBroadcastAlert } from '../../components/match/LiveEventOverlay';
import {
  FullMatchPitch,
  LineupEditorModal,
  PitchPlayer,
  PlayerEventBadges,
  computePlayerEventBadges,
} from '../../components/match/FormationPitch';
import {
  isLiveSoundMuted,
  setLiveSoundMuted,
  unlockLiveSound,
  playLiveEventSound,
} from '../../utils/broadcastSound';
import { TeamLineup } from '../../types';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || '';

const STAGE_LABEL: Record<string, string> = {
  group_stage: 'Group Stage',
  league: 'League',
  round_of_32: 'Round of 32',
  round_of_16: 'Round of 16',
  quarter_final: 'Quarter Final',
  semi_final: 'Semi Final',
  third_place: '3rd Place',
  final: 'Final',
};

type MatchTab = 'lineups' | 'timeline' | 'info';

export const PublicMatchDetailPage: React.FC = () => {
  const { slug, matchId } = useParams<{ slug: string; matchId: string }>();
  const navigate = useNavigate();
  const { user } = useSelector((s: RootState) => s.auth);

  const [match, setMatch] = useState<any>(null);
  const [tournament, setTournament] = useState<any>(null);
  const [homePlayers, setHomePlayers] = useState<PitchPlayer[]>([]);
  const [awayPlayers, setAwayPlayers] = useState<PitchPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<MatchTab>('lineups');
  const [copied, setCopied] = useState(false);

  const [soundMuted, setSoundMuted] = useState(() => isLiveSoundMuted());
  const [liveAlertQueue, setLiveAlertQueue] = useState<LiveBroadcastAlert[]>([]);

  const [editLineupSide, setEditLineupSide] = useState<'home' | 'away' | null>(null);
  const [inspectedPlayer, setInspectedPlayer] = useState<{
    player: PitchPlayer;
    team: any;
    badges: PlayerEventBadges;
  } | null>(null);

  useEffect(() => {
    const unlock = () => unlockLiveSound();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  const toggleSound = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    setLiveSoundMuted(next);
    if (!next) {
      unlockLiveSound();
      playLiveEventSound('substitution');
    }
  };

  const pushAlert = useCallback((alert: LiveBroadcastAlert) => {
    setLiveAlertQueue((q) => [...q.slice(-4), alert]);
  }, []);
  const dismissAlert = useCallback(() => {
    setLiveAlertQueue((q) => q.slice(1));
  }, []);

  const loadDetail = useCallback(() => {
    if (!matchId) return;
    setLoading(true);
    fixtureApi
      .getDetail(matchId)
      .then((res: any) => {
        const d = res.data?.data;
        setMatch(d?.match || null);
        setTournament(d?.tournament || null);
        setHomePlayers(d?.homePlayers || []);
        setAwayPlayers(d?.awayPlayers || []);
      })
      .catch(() => setError('Match not found or unavailable.'))
      .finally(() => setLoading(false));
  }, [matchId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  // Real-time Socket.IO subscription (events, status, AND live lineup updates!)
  useEffect(() => {
    if (!matchId) return;
    const tid = tournament?._id;
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 1500,
    });

    const join = () => {
      socket.emit('match:join', { matchId });
      if (tid) socket.emit('tournament:join', { tournamentId: tid });
    };
    socket.on('connect', join);
    socket.on('reconnect', join);

    socket.on('match:event', (payload: any) => {
      if (payload?.matchId !== matchId) return;
      setMatch((prev: any) =>
        prev
          ? {
              ...prev,
              status: prev.status === 'scheduled' ? 'live' : prev.status,
              events: payload.events ?? prev.events,
            }
          : prev
      );
      if (payload.action === 'added' && payload.event) {
        const ev = payload.event;
        const home = payload.homeTeam;
        const away = payload.awayTeam;
        const evTeamId = ev.teamId?._id || ev.teamId;
        const teamObj = evTeamId === (home?._id || home) ? home : away;
        pushAlert({
          id: `${matchId}-${ev._id || Date.now()}`,
          type: ev.type,
          minute: ev.minute,
          extraMinute: ev.extraMinute,
          playerName: ev.playerName,
          playerJersey: typeof ev.playerId === 'object' ? ev.playerId?.jerseyNumber : null,
          secondaryPlayerName: ev.secondaryPlayerName,
          secondaryPlayerJersey: typeof ev.secondaryPlayerId === 'object' ? ev.secondaryPlayerId?.jerseyNumber : null,
          teamName: teamObj?.name || ev.teamId?.name || '',
          homeShortName: home?.shortName,
          awayShortName: away?.shortName,
          homeScore: payload.liveScore?.homeScore,
          awayScore: payload.liveScore?.awayScore,
        });
      }
    });

    socket.on('match:live', (payload: any) => {
      if (payload?.matchId !== matchId) return;
      setMatch((prev: any) => (prev ? { ...prev, status: 'live' } : prev));
      const m = payload.match;
      pushAlert({
        id: `live-${matchId}-${Date.now()}`,
        type: 'match_live',
        playerName: m ? `${m.homeTeamId?.name || 'Home'} vs ${m.awayTeamId?.name || 'Away'}` : 'Match is now live!',
        homeShortName: m?.homeTeamId?.shortName,
        awayShortName: m?.awayTeamId?.shortName,
        homeScore: 0,
        awayScore: 0,
      });
    });

    socket.on('match:completed', (payload: any) => {
      if (payload?.matchId !== matchId) return;
      const m = payload.match;
      if (m) {
        setMatch((prev: any) => ({ ...prev, ...m }));
        pushAlert({
          id: `ft-${matchId}-${Date.now()}`,
          type: 'match_completed',
          playerName: `${m.homeTeamId?.name || 'Home'} ${m.result?.homeScore ?? 0} - ${m.result?.awayScore ?? 0} ${m.awayTeamId?.name || 'Away'}`,
          homeShortName: m.homeTeamId?.shortName,
          awayShortName: m.awayTeamId?.shortName,
          homeScore: m.result?.homeScore,
          awayScore: m.result?.awayScore,
        });
      }
    });

    socket.on('match:lineup', (payload: any) => {
      if (payload?.matchId !== matchId || !payload?.side || !payload?.lineup) return;
      setMatch((prev: any) =>
        prev
          ? {
              ...prev,
              lineups: {
                ...(prev.lineups || {}),
                [payload.side]: payload.lineup,
              },
            }
          : prev
      );
    });

    return () => {
      socket.emit('match:leave', { matchId });
      if (tid) socket.emit('tournament:leave', { tournamentId: tid });
      socket.disconnect();
    };
  }, [matchId, tournament?._id, pushAlert]);

  const home = match?.homeTeamId;
  const away = match?.awayTeamId;
  const homeId = home?._id || home;
  const awayId = away?._id || away;
  const events: any[] = match?.events || [];

  const isCompleted = match?.status === 'completed';
  const isLive = match?.status === 'live';

  const derivedScore = useMemo(() => {
    let h = 0;
    let a = 0;
    for (const e of events) {
      const tid = e.teamId?._id || e.teamId;
      if (e.type === 'goal' || e.type === 'penalty_goal') {
        if (tid === homeId) h++;
        else a++;
      } else if (e.type === 'own_goal') {
        if (tid === homeId) a++;
        else h++;
      }
    }
    return { home: h, away: a };
  }, [events, homeId]);

  const homeScoreDisplay = isCompleted ? match?.result?.homeScore ?? 0 : derivedScore.home;
  const awayScoreDisplay = isCompleted ? match?.result?.awayScore ?? 0 : derivedScore.away;

  // Check if current logged-in user can edit home/away lineups
  const userAssocId =
    typeof user?.associationId === 'object' ? (user?.associationId as any)?._id : user?.associationId;
  const isAssocOwner =
    user?.role === 'super_admin' ||
    (user?.role === 'association' && userAssocId && match?.associationId === userAssocId);
  const canEditHome =
    Boolean(user && home && match?.status !== 'cancelled' && match?.status !== 'walkover') &&
    (isAssocOwner || (user?.role === 'manager' && (home.managerId?._id || home.managerId) === user?._id));
  const canEditAway =
    Boolean(user && away && match?.status !== 'cancelled' && match?.status !== 'walkover') &&
    (isAssocOwner || (user?.role === 'manager' && (away.managerId?._id || away.managerId) === user?._id));

  const motmId = typeof match?.manOfMatch === 'object' ? match?.manOfMatch?._id : match?.manOfMatch;

  const homeStartingIds = useMemo(
    () => new Set((match?.lineups?.home?.slots || []).map((s: any) => s.playerId).filter(Boolean)),
    [match?.lineups?.home?.slots]
  );
  const awayStartingIds = useMemo(
    () => new Set((match?.lineups?.away?.slots || []).map((s: any) => s.playerId).filter(Boolean)),
    [match?.lineups?.away?.slots]
  );
  const homeBench = useMemo(
    () =>
      homeStartingIds.size > 0
        ? homePlayers.filter((p) => !homeStartingIds.has(p._id))
        : [],
    [homePlayers, homeStartingIds]
  );
  const awayBench = useMemo(
    () =>
      awayStartingIds.size > 0
        ? awayPlayers.filter((p) => !awayStartingIds.has(p._id))
        : [],
    [awayPlayers, awayStartingIds]
  );

  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: `${home?.name} vs ${away?.name}`, url });
        return;
      } catch { /* cancelled */ }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0f14] text-white">
        <div className="h-14 border-b border-white/5 bg-[#0a0f14]" />
        <div className="max-w-5xl mx-auto px-4 pt-6 space-y-6">
          <div className="h-56 skeleton-shimmer rounded-3xl border border-white/10" />
          <div className="flex gap-2">
            <div className="h-10 w-32 skeleton-shimmer rounded-xl" />
            <div className="h-10 w-32 skeleton-shimmer rounded-xl" />
            <div className="h-10 w-28 skeleton-shimmer rounded-xl" />
          </div>
          <div className="h-[460px] max-w-[680px] mx-auto skeleton-shimmer rounded-3xl border border-white/10" />
        </div>
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="min-h-screen bg-[#0a0f14] text-white flex items-center justify-center p-4">
        <div className="text-center max-w-sm space-y-4">
          <Trophy className="w-12 h-12 text-slate-600 mx-auto" />
          <h1 className="font-display font-bold text-2xl uppercase">Match Not Found</h1>
          <p className="text-slate-400 text-sm">{error || 'This match could not be loaded.'}</p>
          <button
            onClick={() => navigate(slug ? `/t/${slug}` : '/')}
            className="bg-volt-400 text-pitch-900 font-bold px-6 py-2.5 rounded-xl text-sm"
          >
            Back to Tournament
          </button>
        </div>
      </div>
    );
  }

  const backHref = slug ? `/t/${slug}` : tournament?.slug ? `/t/${tournament.slug}` : '/';

  return (
    <div className="min-h-screen bg-[#0a0f14] text-white pb-20">
      <ScrollProgressBar />
      <LiveEventOverlay alert={liveAlertQueue[0] || null} onDismiss={dismissAlert} />

      {/* Top Nav */}
      <header className="sticky top-0 z-30 bg-[#0a0f14]/85 backdrop-blur-xl border-b border-white/5">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <Link
            to={backHref}
            className="flex items-center gap-2 text-xs font-semibold text-slate-300 hover:text-white transition-colors min-w-0"
          >
            <ArrowLeft className="w-4 h-4 flex-shrink-0" />
            <span className="truncate">{tournament?.name || 'Tournament'}</span>
          </Link>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={toggleSound}
              className={clsx(
                'flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border transition-colors',
                soundMuted
                  ? 'bg-white/5 border-white/10 text-slate-500 hover:text-slate-300'
                  : 'bg-volt-400/10 border-volt-400/30 text-volt-400'
              )}
              title={soundMuted ? 'Unmute live sounds' : 'Mute live sounds'}
            >
              {soundMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{soundMuted ? 'Muted' : 'Sound'}</span>
            </button>
            <button
              onClick={handleShare}
              className={clsx(
                'flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border transition-colors',
                copied
                  ? 'bg-volt-400/15 border-volt-400/40 text-volt-400'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
              )}
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{copied ? 'Copied!' : 'Share'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-6 space-y-6">
        {/* Broadcast Scoreboard Hero */}
        <motion.section
          initial={{ opacity: 0, y: 16, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.48, ease: BRAND_EASE }}
          className="relative rounded-3xl overflow-hidden border border-white/10 bg-gradient-to-b from-[#131d27] to-[#0c1218] shadow-2xl"
        >
          <img
            src={tournament?.banner || '/default-banner.jpg'}
            alt=""
            onError={(e) => {
              const img = e.target as HTMLImageElement;
              if (!img.dataset.fallbackApplied) {
                img.dataset.fallbackApplied = '1';
                img.src = '/default-banner.jpg';
              }
            }}
            className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
          />
          <div className="relative z-10 p-5 sm:p-8 space-y-6">
            {/* Status & Stage Strip */}
            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold">
              <span className="px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-300 uppercase tracking-wider">
                {STAGE_LABEL[match.stage] || match.stage}
              </span>
              {match.groupName && (
                <span className="px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-400">
                  {match.groupName}
                </span>
              )}
              {isLive ? (
                <span className="px-2.5 py-0.5 rounded-full bg-red-500/20 border border-red-500/40 text-red-400 inline-flex items-center gap-1.5 animate-pulse uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                  Live Now
                </span>
              ) : isCompleted ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 uppercase tracking-wider">
                  Full Time
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-400 uppercase tracking-wider">
                  {match.status}
                </span>
              )}
            </div>

            {/* Teams + Score */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 sm:gap-8">
              {/* Home */}
              <div className="flex flex-col items-center text-center gap-2.5">
                {home?.logo ? (
                  <img src={home.logo} alt={home.name} className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-contain bg-white/5 p-1.5 border border-white/10 shadow-lg" />
                ) : (
                  <div
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center font-display font-bold text-2xl text-white shadow-lg border border-white/20"
                    style={{ backgroundColor: home?.primaryColor || '#334155' }}
                  >
                    {home?.shortName?.slice(0, 2) || 'HM'}
                  </div>
                )}
                <div>
                  <h2 className="font-display font-bold text-base sm:text-xl text-white leading-tight">
                    {home?.name || 'Home Team'}
                  </h2>
                  {match.lineups?.home?.formation && (
                    <span className="text-[11px] font-mono text-volt-400">{match.lineups.home.formation}</span>
                  )}
                </div>
              </div>

              {/* Center Score */}
              <div className="text-center px-2">
                {isCompleted || isLive ? (
                  <>
                    <div className="flex items-center justify-center gap-3 sm:gap-5 font-display font-bold text-4xl sm:text-6xl tabular-nums">
                      <span className={clsx(isCompleted && match.result?.winner === homeId && 'text-volt-400')}>
                        {homeScoreDisplay}
                      </span>
                      <span className="text-slate-600 text-2xl sm:text-4xl">-</span>
                      <span className={clsx(isCompleted && match.result?.winner === awayId && 'text-volt-400')}>
                        {awayScoreDisplay}
                      </span>
                    </div>
                    {match.result?.penaltyShootout && (
                      <p className="text-xs text-slate-400 mt-1 font-mono">
                        ({match.result.homePenaltyScore} - {match.result.awayPenaltyScore} pens)
                      </p>
                    )}
                    {match.result?.extraTime && !match.result?.penaltyShootout && (
                      <p className="text-[11px] text-slate-400 mt-1 uppercase tracking-wider">After Extra Time</p>
                    )}
                  </>
                ) : (
                  <div>
                    <p className="font-display font-bold text-3xl sm:text-4xl text-slate-500">VS</p>
                    <p className="text-xs font-mono text-volt-400 mt-1">
                      {format(new Date(match.scheduledAt), 'HH:mm')}
                    </p>
                  </div>
                )}
              </div>

              {/* Away */}
              <div className="flex flex-col items-center text-center gap-2.5">
                {away?.logo ? (
                  <img src={away.logo} alt={away.name} className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-contain bg-white/5 p-1.5 border border-white/10 shadow-lg" />
                ) : (
                  <div
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center font-display font-bold text-2xl text-white shadow-lg border border-white/20"
                    style={{ backgroundColor: away?.primaryColor || '#334155' }}
                  >
                    {away?.shortName?.slice(0, 2) || 'AW'}
                  </div>
                )}
                <div>
                  <h2 className="font-display font-bold text-base sm:text-xl text-white leading-tight">
                    {away?.name || 'Away Team'}
                  </h2>
                  {match.lineups?.away?.formation && (
                    <span className="text-[11px] font-mono text-volt-400">{match.lineups.away.formation}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Meta row */}
            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-400 pt-2 border-t border-white/5">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                {format(new Date(match.scheduledAt), 'EEE, MMM d, yyyy')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                {format(new Date(match.scheduledAt), 'HH:mm')}
              </span>
              {match.venue && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-500" />
                  {match.venue}
                </span>
              )}
            </div>

            {/* Manager / Admin Edit Lineup Quick Actions */}
            {(canEditHome || canEditAway) && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                {canEditHome && (
                  <button
                    onClick={() => setEditLineupSide('home')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-volt-400 text-pitch-900 font-bold text-xs hover:bg-volt-300 transition-colors shadow-lg shadow-volt-400/20"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Edit {home?.shortName || 'Home'} Lineup
                  </button>
                )}
                {canEditAway && (
                  <button
                    onClick={() => setEditLineupSide('away')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 border border-white/15 text-white font-bold text-xs hover:bg-white/15 transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Edit {away?.shortName || 'Away'} Lineup
                  </button>
                )}
              </div>
            )}
          </div>
        </motion.section>

        {/* Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            { key: 'lineups' as MatchTab, label: 'Pitch Lineups', icon: Users },
            { key: 'timeline' as MatchTab, label: `Timeline (${events.length})`, icon: Activity },
            { key: 'info' as MatchTab, label: 'Match Info', icon: Info },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={clsx(
                'flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all',
                activeTab === key
                  ? 'bg-volt-400 text-pitch-900 shadow-lg shadow-volt-400/15'
                  : 'bg-white/[0.04] text-slate-400 hover:text-white hover:bg-white/[0.08]'
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* TAB: Pitch Lineups */}
        {activeTab === 'lineups' && (
          <FadeIn key="lineups" duration={0.32} distance={10} className="space-y-6">
            <FullMatchPitch
              homeTeam={home}
              awayTeam={away}
              homePlayers={homePlayers}
              awayPlayers={awayPlayers}
              homeLineup={match.lineups?.home}
              awayLineup={match.lineups?.away}
              events={events}
              manOfMatchId={motmId}
              onSelectPlayer={(player, team, badges) => setInspectedPlayer({ player, team, badges })}
            />

            {/* Substitutes / Bench Lists */}
            {(homeBench.length > 0 || awayBench.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { title: `${home?.name || 'Home'} Bench`, team: home, list: homeBench },
                  { title: `${away?.name || 'Away'} Bench`, team: away, list: awayBench },
                ].map(({ title, team, list }) => (
                  <div key={title} className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: team?.primaryColor || '#64748b' }} />
                      {title} ({list.length})
                    </h3>
                    {list.length === 0 ? (
                      <p className="text-xs text-slate-600">No substitutes listed.</p>
                    ) : (
                      <div className="space-y-2">
                        {list.map((p) => {
                          const b = computePlayerEventBadges(p._id, events, motmId);
                          return (
                            <button
                              key={p._id}
                              type="button"
                              onClick={() => setInspectedPlayer({ player: p, team, badges: b })}
                              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl bg-black/25 hover:bg-white/[0.06] border border-white/5 transition-colors text-left"
                            >
                              {p.photo ? (
                                <img src={p.photo} alt="" className="w-8 h-8 rounded-lg object-cover" />
                              ) : (
                                <span
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold text-white"
                                  style={{ backgroundColor: team?.primaryColor || '#334155' }}
                                >
                                  {p.jerseyNumber ?? p.firstName?.[0]}
                                </span>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-white truncate">{p.firstName} {p.lastName}</p>
                                <p className="text-[10px] text-slate-500 uppercase">{p.position}</p>
                              </div>
                              <div className="flex items-center gap-1">
                                {b.subIn && <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />}
                                {b.goals > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-volt-400">
                                    <FootballIcon className="w-3 h-3" /> {b.goals}
                                  </span>
                                )}
                                {b.assists > 0 && <Footprints className="w-3 h-3 text-ice-400" />}
                                {b.yellowCards > 0 && <span className="w-2 h-3 rounded-[1px] bg-amber-400" />}
                                {(b.redCards > 0 || b.yellowRedCards > 0) && <span className="w-2 h-3 rounded-[1px] bg-red-500" />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </FadeIn>
        )}

        {/* TAB: Timeline */}
        {activeTab === 'timeline' && (
          <FadeIn key="timeline" duration={0.32} distance={10} className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5">
            {events.length === 0 ? (
              <div className="text-center py-12 text-slate-500 text-sm">
                <FootballIcon className="w-8 h-8 mx-auto mb-2 opacity-30" />
                No match events recorded yet.
              </div>
            ) : (
              <div className="space-y-3">
                {[...events]
                  .sort((a, b) => (a.minute || 0) - (b.minute || 0))
                  .map((e: any, i: number) => {
                    const isHomeEvent = (e.teamId?._id || e.teamId) === homeId;
                    return (
                      <div
                        key={e._id || i}
                        className={clsx(
                          'flex items-center gap-3 p-3 rounded-xl bg-black/25 border border-white/5',
                          !isHomeEvent && 'flex-row-reverse text-right'
                        )}
                      >
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-xs text-volt-400 w-9 text-center">
                            {e.minute}'{e.extraMinute ? `+${e.extraMinute}` : ''}
                          </span>
                          <MatchEventIcon type={e.type} className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-white truncate">
                            {e.playerId?.firstName ? `${e.playerId.firstName} ${e.playerId.lastName}` : e.playerName}
                            {e.playerId?.jerseyNumber != null && (
                              <span className="text-slate-500 text-xs font-normal ml-1.5">#{e.playerId.jerseyNumber}</span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-400 capitalize">
                            {e.type?.replace(/_/g, ' ')}
                            {e.secondaryPlayerName &&
                              (e.type === 'substitution'
                                ? ` · On: ${e.secondaryPlayerName}`
                                : ` · Assist: ${e.secondaryPlayerName}`)}
                          </p>
                        </div>
                        <span className="text-[10px] font-bold uppercase text-slate-500 shrink-0">
                          {isHomeEvent ? home?.shortName : away?.shortName}
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}
          </FadeIn>
        )}

        {/* TAB: Info */}
        {activeTab === 'info' && (
          <FadeIn key="info" duration={0.32} distance={10} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                <Shield className="w-4 h-4 text-volt-400" /> Match Details
              </h3>
              {[
                ['Tournament', tournament?.name || '—'],
                ['Stage', STAGE_LABEL[match.stage] || match.stage],
                ['Date & Time', format(new Date(match.scheduledAt), 'PPP p')],
                ['Venue', match.venue || 'TBD'],
                ['Referee', match.referee || 'TBD'],
                ['Attendance', match.attendance != null ? match.attendance.toLocaleString() : '—'],
              ].map(([k, v]) => (
                <div key={k as string} className="flex items-center justify-between text-xs border-b border-white/5 pb-2 last:border-0 last:pb-0">
                  <span className="text-slate-500">{k}</span>
                  <span className="text-white font-semibold text-right">{v}</span>
                </div>
              ))}
            </div>

            <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                <Star className="w-4 h-4 text-amber-400" /> Man of the Match
              </h3>
              {match.manOfMatch && typeof match.manOfMatch === 'object' ? (
                <div className="flex items-center gap-4 bg-amber-400/10 border border-amber-400/25 rounded-2xl p-4">
                  {match.manOfMatch.photo ? (
                    <img src={match.manOfMatch.photo} alt="" className="w-14 h-14 rounded-xl object-cover" />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-amber-400/20 flex items-center justify-center text-amber-400">
                      <Star className="w-7 h-7 fill-current" />
                    </div>
                  )}
                  <div>
                    <p className="font-bold text-white text-base">
                      {match.manOfMatch.firstName} {match.manOfMatch.lastName}
                    </p>
                    <p className="text-xs text-amber-300 uppercase">
                      {match.manOfMatch.position}
                      {match.manOfMatch.jerseyNumber != null ? ` · #${match.manOfMatch.jerseyNumber}` : ''}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Not awarded yet.</p>
              )}

              <div className="pt-2 border-t border-white/5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-ice-400" /> Squad Sizes
                </h4>
                <div className="grid grid-cols-2 gap-2 text-center">
                  <div className="bg-black/25 rounded-xl p-3">
                    <p className="font-display font-bold text-xl text-white">{homePlayers.length}</p>
                    <p className="text-[10px] text-slate-500 truncate">{home?.name}</p>
                  </div>
                  <div className="bg-black/25 rounded-xl p-3">
                    <p className="font-display font-bold text-xl text-white">{awayPlayers.length}</p>
                    <p className="text-[10px] text-slate-500 truncate">{away?.name}</p>
                  </div>
                </div>
              </div>
            </div>
          </FadeIn>
        )}
      </main>

      {/* Player Quick Stats Popup */}
      <AnimatePresence>
        {inspectedPlayer && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
            onClick={() => setInspectedPlayer(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              transition={{ duration: 0.22, ease: BRAND_EASE }}
              className="w-full max-w-xs bg-[#121a22] border border-white/15 rounded-3xl p-5 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                {inspectedPlayer.player.photo ? (
                  <img src={inspectedPlayer.player.photo} alt="" className="w-14 h-14 rounded-2xl object-cover border border-white/20" />
                ) : (
                  <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center font-display font-bold text-xl text-white"
                    style={{ backgroundColor: inspectedPlayer.team?.primaryColor || '#334155' }}
                  >
                    {inspectedPlayer.player.jerseyNumber ?? inspectedPlayer.player.firstName?.[0]}
                  </div>
                )}
                <div>
                  <p className="font-bold text-white text-base leading-tight">
                    {inspectedPlayer.player.firstName} {inspectedPlayer.player.lastName}
                  </p>
                  <p className="text-xs text-slate-400">
                    {inspectedPlayer.team?.name} · {inspectedPlayer.player.position}
                  </p>
                </div>
              </div>
              <button onClick={() => setInspectedPlayer(null)} className="text-slate-500 hover:text-white p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-black/30 rounded-xl p-2.5">
                <FootballIcon className="w-4 h-4 mx-auto text-volt-400 mb-1" />
                <p className="font-bold text-white text-base">{inspectedPlayer.badges.goals}</p>
                <p className="text-[10px] text-slate-500">Goals</p>
              </div>
              <div className="bg-black/30 rounded-xl p-2.5">
                <Footprints className="w-4 h-4 mx-auto text-ice-400 mb-1" />
                <p className="font-bold text-white text-base">{inspectedPlayer.badges.assists}</p>
                <p className="text-[10px] text-slate-500">Assists</p>
              </div>
              <div className="bg-black/30 rounded-xl p-2.5">
                <div className="flex items-center justify-center gap-1 h-4 mb-1">
                  <span className="w-2.5 h-3.5 rounded-[2px] bg-amber-400" />
                  <span className="w-2.5 h-3.5 rounded-[2px] bg-red-500" />
                </div>
                <p className="font-bold text-white text-base">
                  {inspectedPlayer.badges.yellowCards}/{inspectedPlayer.badges.redCards + inspectedPlayer.badges.yellowRedCards}
                </p>
                <p className="text-[10px] text-slate-500">Y / R</p>
              </div>
            </div>

            {(inspectedPlayer.badges.subIn || inspectedPlayer.badges.subOut || inspectedPlayer.badges.isMotm) && (
              <div className="flex flex-wrap gap-2 text-xs">
                {inspectedPlayer.badges.isMotm && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30 font-semibold">
                    <Star className="w-3 h-3 fill-current" /> Man of the Match
                  </span>
                )}
                {inspectedPlayer.badges.subIn && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                    <ArrowUpRight className="w-3 h-3" /> Subbed On
                  </span>
                )}
                {inspectedPlayer.badges.subOut && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-ember-500/15 text-ember-300 border border-ember-500/30 font-semibold">
                    <ArrowDownLeft className="w-3 h-3" /> Subbed Off
                  </span>
                )}
              </div>
            )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Manager / Admin Lineup Editor Modal */}
      {editLineupSide && match && (
        <LineupEditorModal
          isOpen={Boolean(editLineupSide)}
          onClose={() => setEditLineupSide(null)}
          matchId={match._id}
          side={editLineupSide}
          team={editLineupSide === 'home' ? home : away}
          players={editLineupSide === 'home' ? homePlayers : awayPlayers}
          initialLineup={editLineupSide === 'home' ? match.lineups?.home : match.lineups?.away}
          onSaved={(side: 'home' | 'away', lineup: TeamLineup) => {
            setMatch((prev: any) => ({
              ...prev,
              lineups: {
                ...(prev?.lineups || {}),
                [side]: lineup,
              },
            }));
          }}
        />
      )}
    </div>
  );
};
