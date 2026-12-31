import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import { motion, AnimatePresence } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  Maximize,
  Minimize,
  Volume2,
  VolumeX,
  ArrowLeft,
  Radio,
  Target,
  Undo2,
  ArrowUpRight,
  ArrowDownLeft,
  XCircle,
  Flag,
  MapPin,
  Trophy,
} from 'lucide-react';
import { clsx } from 'clsx';
import { fixtureApi } from '../../services/api';
import { FootballIcon, MatchEventIcon } from '../../components/match/MatchEventIcon';
import { SubstitutionBoard } from '../../components/match/SubstitutionBoard';
import { BRAND_EASE } from '../../components/ui/Motion';
import {
  isLiveSoundMuted,
  setLiveSoundMuted,
  unlockLiveSound,
  playLiveEventSound,
} from '../../utils/broadcastSound';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || '';

const STAGE_LABEL: Record<string, string> = {
  group_stage: 'Group Stage',
  league: 'League',
  round_of_32: 'Round of 32',
  round_of_16: 'Round of 16',
  quarter_final: 'Quarter Final',
  semi_final: 'Semi Final',
  third_place: '3rd Place Playoff',
  final: 'Grand Final',
};

type BroadcastEventType =
  | 'goal'
  | 'penalty_goal'
  | 'own_goal'
  | 'yellow_card'
  | 'red_card'
  | 'yellow_red_card'
  | 'substitution'
  | 'penalty_missed'
  | 'match_live'
  | 'match_completed';

interface FullscreenAlert {
  id: string;
  type: BroadcastEventType;
  minute?: number;
  extraMinute?: number;
  playerName?: string;
  playerJersey?: number | null;
  secondaryPlayerName?: string;
  secondaryPlayerJersey?: number | null;
  teamName?: string;
  teamColor?: string;
  homeScore?: number;
  awayScore?: number;
  homeShortName?: string;
  awayShortName?: string;
}

const TAKEOVER_DURATION_MS = 5600;

const TAKEOVER_THEME: Record<
  BroadcastEventType,
  {
    headline: string;
    bg: string;
    accent: string;
    text: string;
    subText: string;
    ring: string;
  }
> = {
  goal: {
    headline: 'GOAL!',
    bg: 'radial-gradient(circle at 50% 42%, #22c55e 0%, #15803d 42%, #052e16 100%)',
    accent: 'text-volt-400',
    text: 'text-white',
    subText: 'text-emerald-100/90',
    ring: 'border-volt-400/60',
  },
  penalty_goal: {
    headline: 'PENALTY GOAL!',
    bg: 'radial-gradient(circle at 50% 42%, #84cc16 0%, #3f6212 48%, #0a1705 100%)',
    accent: 'text-volt-300',
    text: 'text-white',
    subText: 'text-lime-100/90',
    ring: 'border-volt-300/60',
  },
  own_goal: {
    headline: 'OWN GOAL',
    bg: 'radial-gradient(circle at 50% 42%, #ea580c 0%, #9a3412 48%, #1c0b04 100%)',
    accent: 'text-amber-300',
    text: 'text-white',
    subText: 'text-orange-100/85',
    ring: 'border-amber-300/50',
  },
  yellow_card: {
    headline: 'YELLOW CARD',
    bg: 'radial-gradient(circle at 50% 42%, #eab308 0%, #a16207 48%, #1f1402 100%)',
    accent: 'text-yellow-200',
    text: 'text-white',
    subText: 'text-yellow-100/90',
    ring: 'border-yellow-200/60',
  },
  red_card: {
    headline: 'RED CARD',
    bg: 'radial-gradient(circle at 50% 42%, #dc2626 0%, #991b1b 48%, #200404 100%)',
    accent: 'text-red-200',
    text: 'text-white',
    subText: 'text-red-100/90',
    ring: 'border-red-300/60',
  },
  yellow_red_card: {
    headline: '2ND YELLOW — RED',
    bg: 'radial-gradient(circle at 50% 42%, #dc2626 0%, #b45309 58%, #1c0604 100%)',
    accent: 'text-yellow-200',
    text: 'text-white',
    subText: 'text-amber-100/90',
    ring: 'border-red-300/60',
  },
  substitution: {
    headline: 'SUBSTITUTION',
    bg: 'radial-gradient(circle at 50% 42%, #0284c7 0%, #0c4a6e 50%, #041524 100%)',
    accent: 'text-ice-300',
    text: 'text-white',
    subText: 'text-sky-100/90',
    ring: 'border-ice-300/55',
  },
  penalty_missed: {
    headline: 'PENALTY MISSED',
    bg: 'radial-gradient(circle at 50% 42%, #be123c 0%, #4c0519 52%, #120208 100%)',
    accent: 'text-rose-300',
    text: 'text-white',
    subText: 'text-rose-100/85',
    ring: 'border-rose-300/50',
  },
  match_live: {
    headline: 'KICK OFF',
    bg: 'radial-gradient(circle at 50% 42%, #dc2626 0%, #7f1d1d 48%, #0a0f14 100%)',
    accent: 'text-volt-400',
    text: 'text-white',
    subText: 'text-slate-100/90',
    ring: 'border-volt-400/50',
  },
  match_completed: {
    headline: 'FULL TIME',
    bg: 'radial-gradient(circle at 50% 42%, #ca8a04 0%, #713f12 45%, #090d12 100%)',
    accent: 'text-gold-400',
    text: 'text-white',
    subText: 'text-amber-100/90',
    ring: 'border-gold-400/55',
  },
};

const fireStadiumConfetti = (colors: string[]) => {
  const end = Date.now() + 2600;
  (function frame() {
    confetti({
      particleCount: 4,
      angle: 60,
      spread: 70,
      origin: { x: 0, y: 0.72 },
      colors,
      zIndex: 120,
    });
    confetti({
      particleCount: 4,
      angle: 120,
      spread: 70,
      origin: { x: 1, y: 0.72 },
      colors,
      zIndex: 120,
    });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
};

export const BroadcastScreenPage: React.FC = () => {
  const { matchId } = useParams<{ matchId: string }>();

  const [match, setMatch] = useState<any>(null);
  const [tournament, setTournament] = useState<any>(null);
  const [playersById, setPlayersById] = useState<Record<string, any>>({});
  const playersByIdRef = useRef<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundMuted, setSoundMuted] = useState(() => isLiveSoundMuted());
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimerRef = useRef<number | null>(null);

  const [alertQueue, setAlertQueue] = useState<FullscreenAlert[]>([]);
  const activeAlert = alertQueue[0] || null;
  const [scoreFlashSide, setScoreFlashSide] = useState<'home' | 'away' | null>(null);

  const pushAlert = useCallback((alert: FullscreenAlert) => {
    setAlertQueue((q) => [...q.slice(-5), alert]);
  }, []);

  const dismissAlert = useCallback(() => {
    setAlertQueue((q) => q.slice(1));
  }, []);

  // Auto-hide projector controls when idle
  useEffect(() => {
    const show = () => {
      setControlsVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => setControlsVisible(false), 3000);
    };
    show();
    window.addEventListener('pointermove', show);
    window.addEventListener('pointerdown', show);
    return () => {
      window.removeEventListener('pointermove', show);
      window.removeEventListener('pointerdown', show);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  // Unlock Web Audio on first click
  useEffect(() => {
    const unlock = () => unlockLiveSound();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  // Track fullscreen changes
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch { /* ignore unsupported */ }
  };

  const toggleSound = () => {
    const next = !soundMuted;
    setSoundMuted(next);
    setLiveSoundMuted(next);
    if (!next) {
      unlockLiveSound();
      playLiveEventSound('substitution');
    }
  };

  // Trigger audio + confetti + auto-dismiss when a full-screen event takeover opens
  useEffect(() => {
    if (!activeAlert) return;
    playLiveEventSound(activeAlert.type);
    if (activeAlert.type === 'goal' || activeAlert.type === 'penalty_goal') {
      fireStadiumConfetti(['#ccff00', '#22c55e', '#ffffff']);
    } else if (activeAlert.type === 'match_completed') {
      fireStadiumConfetti(['#ffd700', '#ccff00', '#ffffff']);
    }
    const timer = window.setTimeout(dismissAlert, TAKEOVER_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [activeAlert, dismissAlert]);

  // Initial load
  useEffect(() => {
    if (!matchId) return;
    setLoading(true);
    fixtureApi
      .getDetail(matchId)
      .then((res: any) => {
        const d = res.data?.data;
        setMatch(d?.match || null);
        setTournament(d?.tournament || null);
        const map: Record<string, any> = {};
        for (const p of [...(d?.homePlayers || []), ...(d?.awayPlayers || [])]) {
          if (p?._id) map[p._id] = p;
        }
        setPlayersById(map);
        playersByIdRef.current = map;
      })
      .catch(() => setError('Match not found or unavailable.'))
      .finally(() => setLoading(false));
  }, [matchId]);

  // Real-time Socket.IO subscription
  useEffect(() => {
    if (!matchId) return;
    const tid = tournament?._id;
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1200,
    });

    const join = () => {
      setConnected(true);
      socket.emit('match:join', { matchId });
      if (tid) socket.emit('tournament:join', { tournamentId: tid });
    };
    socket.on('connect', join);
    socket.on('reconnect', join);
    socket.on('disconnect', () => setConnected(false));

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
        const homeId = home?._id || home;
        const evTeamId = ev.teamId?._id || ev.teamId;
        const isHomeEvent = evTeamId === homeId;
        const teamObj = isHomeEvent ? home : away;

        if (ev.type === 'goal' || ev.type === 'penalty_goal') {
          setScoreFlashSide(isHomeEvent ? 'home' : 'away');
          window.setTimeout(() => setScoreFlashSide(null), 1600);
        } else if (ev.type === 'own_goal') {
          setScoreFlashSide(isHomeEvent ? 'away' : 'home');
          window.setTimeout(() => setScoreFlashSide(null), 1600);
        }

        const resolveJersey = (pRef: any): number | null => {
          if (pRef && typeof pRef === 'object' && pRef.jerseyNumber != null) {
            return pRef.jerseyNumber;
          }
          const pid = typeof pRef === 'object' ? pRef?._id : pRef;
          if (pid && playersByIdRef.current[pid]?.jerseyNumber != null) {
            return playersByIdRef.current[pid].jerseyNumber;
          }
          return null;
        };

        pushAlert({
          id: `${matchId}-${ev._id || Date.now()}`,
          type: ev.type,
          minute: ev.minute,
          extraMinute: ev.extraMinute,
          playerName: ev.playerName,
          playerJersey: resolveJersey(ev.playerId),
          secondaryPlayerName: ev.secondaryPlayerName,
          secondaryPlayerJersey: resolveJersey(ev.secondaryPlayerId),
          teamName: teamObj?.name || ev.teamId?.name || '',
          teamColor: teamObj?.primaryColor,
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
        playerName: m ? `${m.homeTeamId?.name || 'Home'} vs ${m.awayTeamId?.name || 'Away'}` : 'Match Started',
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
          playerName: `${m.homeTeamId?.name || 'Home'} vs ${m.awayTeamId?.name || 'Away'}`,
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
        prev ? { ...prev, lineups: { ...(prev.lineups || {}), [payload.side]: payload.lineup } } : prev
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

  const homeScore = isCompleted ? match?.result?.homeScore ?? 0 : derivedScore.home;
  const awayScore = isCompleted ? match?.result?.awayScore ?? 0 : derivedScore.away;

  const homeGoals = useMemo(
    () =>
      events.filter((e) => {
        const tid = e.teamId?._id || e.teamId;
        return (
          ((e.type === 'goal' || e.type === 'penalty_goal') && tid === homeId) ||
          (e.type === 'own_goal' && tid !== homeId)
        );
      }),
    [events, homeId]
  );
  const awayGoals = useMemo(
    () =>
      events.filter((e) => {
        const tid = e.teamId?._id || e.teamId;
        return (
          ((e.type === 'goal' || e.type === 'penalty_goal') && tid === awayId) ||
          (e.type === 'own_goal' && tid !== awayId)
        );
      }),
    [events, awayId]
  );

  const recentEvents = useMemo(
    () => [...events].sort((a, b) => (b.minute || 0) - (a.minute || 0)).slice(0, 5),
    [events]
  );

  if (loading) {
    return (
      <div className="h-screen w-screen bg-[#06090d] flex items-center justify-center text-white">
        <div className="text-center space-y-4">
          <div className="w-16 h-16 border-4 border-volt-400/20 border-t-volt-400 rounded-full animate-spin mx-auto" />
          <p className="text-slate-400 text-sm uppercase tracking-[0.25em] font-semibold">Initializing Broadcast</p>
        </div>
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="h-screen w-screen bg-[#06090d] flex items-center justify-center text-white p-6 text-center">
        <div className="space-y-4">
          <Trophy className="w-16 h-16 text-slate-600 mx-auto" />
          <h1 className="font-display text-3xl font-bold uppercase">{error || 'Match Not Found'}</h1>
          <Link to="/app/fixtures" className="inline-block bg-volt-400 text-pitch-900 font-bold px-6 py-3 rounded-xl text-sm">
            Back to Fixtures
          </Link>
        </div>
      </div>
    );
  }

  const theme = activeAlert ? TAKEOVER_THEME[activeAlert.type] || TAKEOVER_THEME.goal : null;

  const renderTeamBlock = (team: any, goalList: any[], formation?: string) => (
    <div className="flex flex-col items-center text-center gap-4 px-2 min-w-0">
      <div className="relative">
        <div
          className="absolute inset-0 blur-3xl opacity-30 rounded-full pointer-events-none"
          style={{ backgroundColor: team?.primaryColor || '#ccff00' }}
        />
        {team?.logo ? (
          <img
            src={team.logo}
            alt={team.name}
            className="relative w-28 h-28 sm:w-36 sm:h-36 lg:w-44 lg:h-44 object-contain drop-shadow-2xl rounded-3xl bg-black/30 p-3 border border-white/10"
          />
        ) : (
          <div
            className="relative w-28 h-28 sm:w-36 sm:h-36 lg:w-44 lg:h-44 rounded-3xl flex items-center justify-center font-display font-black text-4xl sm:text-6xl text-white shadow-2xl border-2 border-white/25"
            style={{ backgroundColor: team?.primaryColor || '#1e293b' }}
          >
            {team?.shortName?.slice(0, 2) || '?'}
          </div>
        )}
      </div>

      <div className="space-y-1 max-w-full">
        <h2 className="font-display font-black uppercase tracking-tight text-white leading-tight break-words text-2xl sm:text-4xl lg:text-5xl">
          {team?.name || 'TBD'}
        </h2>
        <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-mono text-slate-400">
          {team?.shortName && <span className="uppercase tracking-widest">{team.shortName}</span>}
          {formation && <span className="text-volt-400 font-bold">· {formation}</span>}
        </div>
      </div>

      {/* Live goal scorers strip under each crest */}
      {goalList.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-xs lg:max-w-sm pt-1">
          {goalList.slice(-6).map((e: any, i: number) => (
            <span
              key={e._id || i}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/45 border border-white/10 text-xs text-slate-200 font-medium"
            >
              <MatchEventIcon type={e.type} className="w-3.5 h-3.5" />
              <span className="truncate max-w-[130px]">{e.playerName}</span>
              <span className="text-volt-400 font-mono text-[11px]">
                {e.minute}'{e.extraMinute ? `+${e.extraMinute}` : ''}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#05080c] text-white select-none flex flex-col justify-between">
      <style>{`
        @keyframes broadcastFullGlaze {
          0%   { transform: translateX(-120%); }
          65%  { transform: translateX(120%); }
          100% { transform: translateX(120%); }
        }
        @keyframes stadiumShock {
          0%   { transform: scale(0.5); opacity: 0.7; }
          100% { transform: scale(3.2); opacity: 0; }
        }
      `}</style>

      {/* Atmospheric Stadium Background */}
      <img
        src={tournament?.banner || '/default-banner.jpg'}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at 50% 45%, rgba(16,24,34,0.45) 0%, rgba(5,8,12,0.92) 75%, rgba(3,5,8,0.98) 100%)',
        }}
      />
      {/* Side team color atmospheric glows */}
      <div
        className="absolute -left-32 top-1/2 -translate-y-1/2 w-[45vw] h-[60vh] rounded-full blur-[140px] opacity-20 pointer-events-none"
        style={{ backgroundColor: home?.primaryColor || '#3b82f6' }}
      />
      <div
        className="absolute -right-32 top-1/2 -translate-y-1/2 w-[45vw] h-[60vh] rounded-full blur-[140px] opacity-20 pointer-events-none"
        style={{ backgroundColor: away?.primaryColor || '#ef4444' }}
      />

      {/* Discrete Projector Controls (auto-fade when idle) */}
      <div
        className={clsx(
          'fixed top-4 right-4 z-40 flex items-center gap-2 transition-opacity duration-500',
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        )}
      >
        <span
          className={clsx(
            'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold bg-black/55 border backdrop-blur-md',
            connected ? 'border-emerald-400/30 text-emerald-300' : 'border-red-400/40 text-red-300'
          )}
        >
          <span className={clsx('w-2 h-2 rounded-full', connected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400')} />
          {connected ? 'Live Link' : 'Reconnecting'}
        </span>
        <button
          onClick={toggleSound}
          className="p-2.5 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white backdrop-blur-md transition-colors"
          title={soundMuted ? 'Unmute sounds' : 'Mute sounds'}
        >
          {soundMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-volt-400" />}
        </button>
        <button
          onClick={toggleFullscreen}
          className="p-2.5 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white backdrop-blur-md transition-colors"
          title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
        >
          {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
        </button>
        <Link
          to={tournament?.slug ? `/t/${tournament.slug}/match/${match._id}` : '/app/fixtures'}
          className="p-2.5 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-white backdrop-blur-md transition-colors"
          title="Exit broadcast view"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
      </div>

      {/* TOP BAR: Tournament Identity & Match Status */}
      <header className="relative z-10 flex items-center justify-between gap-4 px-6 sm:px-10 pt-6 sm:pt-8">
        <div className="flex items-center gap-3.5 min-w-0">
          <img
            src={tournament?.logo || '/default-logo.jpg'}
            alt=""
            className="w-11 h-11 sm:w-14 sm:h-14 rounded-2xl object-contain bg-black/40 border border-white/10 p-1 shrink-0"
          />
          <div className="min-w-0">
            <p className="font-display font-black uppercase tracking-tight text-white text-lg sm:text-2xl truncate">
              {tournament?.name || 'Match Broadcast'}
            </p>
            <div className="flex items-center gap-3 text-xs sm:text-sm text-slate-400 font-semibold uppercase tracking-widest">
              <span>{STAGE_LABEL[match.stage] || match.stage}</span>
              {match.groupName && <span>· {match.groupName}</span>}
              {match.venue && (
                <span className="hidden md:inline-flex items-center gap-1 text-slate-500">
                  · <MapPin className="w-3.5 h-3.5" /> {match.venue}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="shrink-0">
          {isLive ? (
            <div className="inline-flex items-center gap-2.5 px-5 py-2 rounded-full bg-red-600/25 border border-red-400/50 text-red-300 font-display font-black text-sm sm:text-base uppercase tracking-[0.2em]">
              <span className="w-3 h-3 rounded-full bg-red-500 animate-pulse" />
              LIVE
            </div>
          ) : isCompleted ? (
            <div className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-gold-400/15 border border-gold-400/40 text-gold-400 font-display font-black text-sm sm:text-base uppercase tracking-[0.2em]">
              FULL TIME
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-blue-500/15 border border-blue-400/35 text-blue-300 font-display font-black text-sm sm:text-base uppercase tracking-[0.2em]">
              PRE-MATCH
            </div>
          )}
        </div>
      </header>

      {/* CENTER: Mammoth Stadium Scoreboard */}
      <main className="relative z-10 flex-1 grid grid-cols-[1fr_auto_1fr] items-center gap-4 sm:gap-8 px-6 sm:px-12 lg:px-20">
        {renderTeamBlock(home, homeGoals, match.lineups?.home?.formation)}

        <div className="flex flex-col items-center justify-center px-2 sm:px-6">
          <div className="flex items-center gap-4 sm:gap-8 lg:gap-12 font-display font-black tabular-nums leading-none">
            <motion.span
              key={`h-${homeScore}`}
              initial={{ scale: 1.35, color: '#ccff00' }}
              animate={{ scale: 1, color: scoreFlashSide === 'home' ? '#ccff00' : '#ffffff' }}
              transition={{ duration: 0.55, ease: BRAND_EASE }}
              style={{ fontSize: 'clamp(4.5rem, 15vw, 12.5rem)' }}
              className="drop-shadow-[0_12px_40px_rgba(0,0,0,0.65)]"
            >
              {homeScore}
            </motion.span>

            <span
              className="text-slate-600 font-bold"
              style={{ fontSize: 'clamp(2.5rem, 8vw, 6.5rem)' }}
            >
              :
            </span>

            <motion.span
              key={`a-${awayScore}`}
              initial={{ scale: 1.35, color: '#ccff00' }}
              animate={{ scale: 1, color: scoreFlashSide === 'away' ? '#ccff00' : '#ffffff' }}
              transition={{ duration: 0.55, ease: BRAND_EASE }}
              style={{ fontSize: 'clamp(4.5rem, 15vw, 12.5rem)' }}
              className="drop-shadow-[0_12px_40px_rgba(0,0,0,0.65)]"
            >
              {awayScore}
            </motion.span>
          </div>

          {match.result?.penaltyShootout && (
            <p className="mt-3 px-4 py-1 rounded-full bg-white/10 border border-white/15 font-mono font-bold text-sm sm:text-lg text-volt-400">
              PENS {match.result.homePenaltyScore} – {match.result.awayPenaltyScore}
            </p>
          )}
          {match.result?.extraTime && !match.result?.penaltyShootout && (
            <p className="mt-3 text-xs sm:text-sm uppercase tracking-[0.25em] text-slate-400 font-bold">
              After Extra Time
            </p>
          )}
        </div>

        {renderTeamBlock(away, awayGoals, match.lineups?.away?.formation)}
      </main>

      {/* BOTTOM TICKER: Recent Match Events */}
      <footer className="relative z-10 border-t border-white/10 bg-black/55 backdrop-blur-xl px-6 sm:px-10 py-3.5">
        <div className="flex items-center gap-4 overflow-x-auto scrollbar-none">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-volt-400 shrink-0 pr-3 border-r border-white/10">
            <Radio className="w-3.5 h-3.5" />
            Match Feed
          </span>
          {recentEvents.length === 0 ? (
            <span className="text-xs sm:text-sm text-slate-500 uppercase tracking-wider">
              Waiting for kick-off events…
            </span>
          ) : (
            recentEvents.map((ev: any, i: number) => (
              <div
                key={ev._id || i}
                className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 shrink-0"
              >
                <MatchEventIcon type={ev.type} className="w-4 h-4" />
                <span className="font-mono font-bold text-xs text-volt-400">
                  {ev.minute}'{ev.extraMinute ? `+${ev.extraMinute}` : ''}
                </span>
                <span className="text-xs sm:text-sm font-semibold text-white whitespace-nowrap">
                  {ev.playerName}
                </span>
              </div>
            ))
          )}
        </div>
      </footer>

      {/* ════════════════ FULL-SCREEN CINEMATIC EVENT TAKEOVER ════════════════ */}
      <AnimatePresence>
        {activeAlert && theme && (
          <motion.div
            key={activeAlert.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: BRAND_EASE }}
            onClick={dismissAlert}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 sm:p-12 overflow-hidden cursor-pointer"
            style={{ background: theme.bg }}
            role="status"
            aria-live="assertive"
          >
            {/* Expanding Stadium Shockwave Rings */}
            <div
              className={clsx('absolute w-72 h-72 rounded-full border-4 pointer-events-none', theme.ring)}
              style={{ animation: 'stadiumShock 1.5s ease-out infinite' }}
            />
            <div
              className={clsx('absolute w-72 h-72 rounded-full border-2 pointer-events-none', theme.ring)}
              style={{ animation: 'stadiumShock 1.5s ease-out 0.45s infinite' }}
            />

            {/* Full-width repeating glaze beam */}
            <div className="absolute inset-0 overflow-hidden pointer-events-none">
              <div
                className="absolute inset-0 w-full h-full"
                style={{
                  background:
                    'linear-gradient(105deg, transparent 25%, rgba(255,255,255,0.14) 42%, rgba(255,255,255,0.34) 50%, rgba(255,255,255,0.14) 58%, transparent 75%)',
                  animation: 'broadcastFullGlaze 2.6s ease-in-out 0.25s 2 both',
                }}
              />
            </div>

            {/* Center Takeover Content */}
            {activeAlert.type === 'substitution' ? (
              <div className="relative z-10 flex flex-col items-center text-center space-y-8 w-full max-w-6xl px-4">
                <motion.div
                  initial={{ y: -20, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.4, ease: BRAND_EASE }}
                  className="space-y-2"
                >
                  <h1
                    className="font-display font-black uppercase tracking-tight leading-none text-white drop-shadow-[0_10px_30px_rgba(0,0,0,0.5)]"
                    style={{ fontSize: 'clamp(2.4rem, 7vw, 5.5rem)' }}
                  >
                    SUBSTITUTION
                  </h1>
                  <div className="flex items-center justify-center gap-3">
                    {activeAlert.teamName && (
                      <span className="text-sm sm:text-xl font-bold uppercase tracking-[0.2em] text-ice-300">
                        {activeAlert.teamName}
                      </span>
                    )}
                    {activeAlert.minute != null && (
                      <span className="px-3.5 py-0.5 rounded-full bg-black/40 border border-white/25 font-mono font-bold text-base sm:text-xl text-white">
                        {activeAlert.minute}'{activeAlert.extraMinute ? `+${activeAlert.extraMinute}` : ''}
                      </span>
                    )}
                  </div>
                </motion.div>

                {/* Iconic Raised Electronic Referee Substitution Board (names outside board!) */}
                <SubstitutionBoard
                  size="hero"
                  offName={activeAlert.playerName || 'Player Off'}
                  onName={activeAlert.secondaryPlayerName || 'Player On'}
                  offNumber={activeAlert.playerJersey}
                  onNumber={activeAlert.secondaryPlayerJersey}
                />

                {activeAlert.homeShortName &&
                  activeAlert.awayShortName &&
                  activeAlert.homeScore != null &&
                  activeAlert.awayScore != null && (
                    <motion.div
                      initial={{ scale: 0.85, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.35, delay: 0.45, ease: BRAND_EASE }}
                      className="inline-flex items-center gap-4 px-7 py-2.5 rounded-2xl bg-black/55 border border-white/20 font-display font-black text-xl sm:text-3xl tabular-nums shadow-2xl"
                    >
                      <span className="text-slate-300 text-base sm:text-xl">{activeAlert.homeShortName}</span>
                      <span className={theme.accent}>{activeAlert.homeScore}</span>
                      <span className="text-slate-500">–</span>
                      <span className={theme.accent}>{activeAlert.awayScore}</span>
                      <span className="text-slate-300 text-base sm:text-xl">{activeAlert.awayShortName}</span>
                    </motion.div>
                  )}
              </div>
            ) : (
            <div className="relative z-10 flex flex-col items-center text-center space-y-6 max-w-5xl">
              {/* Giant Event Visual */}
              <motion.div
                initial={{ scale: 0.35, rotate: activeAlert.type.includes('card') ? -28 : -160, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 210, damping: 16 }}
                className="flex items-center justify-center"
              >
                {activeAlert.type === 'goal' && (
                  <div className="w-32 h-32 sm:w-44 sm:h-44 rounded-full bg-black/35 border-4 border-volt-400/70 flex items-center justify-center shadow-2xl">
                    <FootballIcon className="w-20 h-20 sm:w-28 sm:h-28 text-volt-400" />
                  </div>
                )}
                {activeAlert.type === 'penalty_goal' && (
                  <div className="w-32 h-32 sm:w-44 sm:h-44 rounded-full bg-black/35 border-4 border-volt-300/70 flex items-center justify-center shadow-2xl">
                    <Target className="w-20 h-20 sm:w-28 sm:h-28 text-volt-300" />
                  </div>
                )}
                {activeAlert.type === 'own_goal' && (
                  <div className="w-32 h-32 sm:w-44 sm:h-44 rounded-full bg-black/35 border-4 border-amber-300/70 flex items-center justify-center shadow-2xl">
                    <Undo2 className="w-20 h-20 sm:w-28 sm:h-28 text-amber-300" />
                  </div>
                )}
                {activeAlert.type === 'yellow_card' && (
                  <div className="w-28 h-40 sm:w-36 sm:h-52 rounded-2xl bg-yellow-300 border-4 border-white shadow-[0_25px_80px_rgba(0,0,0,0.55)]" />
                )}
                {activeAlert.type === 'red_card' && (
                  <div className="w-28 h-40 sm:w-36 sm:h-52 rounded-2xl bg-red-500 border-4 border-white shadow-[0_25px_80px_rgba(0,0,0,0.6)]" />
                )}
                {activeAlert.type === 'yellow_red_card' && (
                  <div className="relative w-44 h-48 sm:w-56 sm:h-60 flex items-center justify-center">
                    <span className="absolute left-3 top-2 w-24 h-36 sm:w-32 sm:h-44 rounded-2xl bg-yellow-300 border-4 border-white -rotate-12 shadow-2xl" />
                    <span className="absolute right-3 bottom-2 w-24 h-36 sm:w-32 sm:h-44 rounded-2xl bg-red-500 border-4 border-white rotate-12 shadow-2xl" />
                  </div>
                )}
                {activeAlert.type === 'penalty_missed' && (
                  <div className="w-32 h-32 sm:w-44 sm:h-44 rounded-full bg-black/35 border-4 border-rose-300/70 flex items-center justify-center shadow-2xl">
                    <XCircle className="w-20 h-20 sm:w-28 sm:h-28 text-rose-300" />
                  </div>
                )}
                {activeAlert.type === 'match_live' && (
                  <div className="w-32 h-32 sm:w-44 sm:h-44 rounded-full bg-black/35 border-4 border-volt-400/70 flex items-center justify-center shadow-2xl animate-pulse">
                    <Radio className="w-20 h-20 sm:w-28 sm:h-28 text-volt-400" />
                  </div>
                )}
                {activeAlert.type === 'match_completed' && (
                  <div className="w-32 h-32 sm:w-44 sm:h-44 rounded-full bg-black/35 border-4 border-gold-400/70 flex items-center justify-center shadow-2xl">
                    <Flag className="w-20 h-20 sm:w-28 sm:h-28 text-gold-400" />
                  </div>
                )}
              </motion.div>

              {/* Headline */}
              <motion.h1
                initial={{ y: 36, opacity: 0, scale: 0.92 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                transition={{ duration: 0.45, delay: 0.12, ease: BRAND_EASE }}
                className={clsx(
                  'font-display font-black uppercase tracking-tight leading-none drop-shadow-[0_12px_40px_rgba(0,0,0,0.6)]',
                  theme.text
                )}
                style={{ fontSize: 'clamp(3.2rem, 11vw, 9rem)' }}
              >
                {theme.headline}
              </motion.h1>

              {/* Minute + Player + Team */}
              <motion.div
                initial={{ y: 24, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.4, delay: 0.24, ease: BRAND_EASE }}
                className="space-y-2"
              >
                {activeAlert.playerName && (
                  <p className={clsx('font-display font-bold text-2xl sm:text-5xl tracking-tight', theme.text)}>
                    {activeAlert.playerName}
                  </p>
                )}

                {activeAlert.secondaryPlayerName && (activeAlert.type === 'goal' || activeAlert.type === 'penalty_goal') && (
                  <p className={clsx('text-lg sm:text-2xl font-semibold', theme.subText)}>
                    Assist: {activeAlert.secondaryPlayerName}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  {activeAlert.teamName && (
                    <span className={clsx('text-base sm:text-2xl font-bold uppercase tracking-[0.2em]', theme.accent)}>
                      {activeAlert.teamName}
                    </span>
                  )}
                  {activeAlert.minute != null && (
                    <span className="px-4 py-1 rounded-full bg-black/40 border border-white/25 font-mono font-bold text-lg sm:text-2xl text-white">
                      {activeAlert.minute}'{activeAlert.extraMinute ? `+${activeAlert.extraMinute}` : ''}
                    </span>
                  )}
                </div>
              </motion.div>

              {/* Updated Score Pill */}
              {activeAlert.homeShortName &&
                activeAlert.awayShortName &&
                activeAlert.homeScore != null &&
                activeAlert.awayScore != null && (
                  <motion.div
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.35, delay: 0.34, ease: BRAND_EASE }}
                    className="mt-2 inline-flex items-center gap-4 sm:gap-6 px-8 py-3 rounded-2xl bg-black/55 border border-white/20 font-display font-black text-2xl sm:text-4xl tabular-nums shadow-2xl"
                  >
                    <span className="text-slate-300 text-lg sm:text-2xl">{activeAlert.homeShortName}</span>
                    <span className={theme.accent}>{activeAlert.homeScore}</span>
                    <span className="text-slate-500">–</span>
                    <span className={theme.accent}>{activeAlert.awayScore}</span>
                    <span className="text-slate-300 text-lg sm:text-2xl">{activeAlert.awayShortName}</span>
                  </motion.div>
                )}
            </div>
            )}

            {/* Bottom Progress Bar */}
            <motion.div
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: TAKEOVER_DURATION_MS / 1000, ease: 'linear' }}
              className="absolute bottom-0 left-0 right-0 h-2 bg-white/60 origin-left"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
