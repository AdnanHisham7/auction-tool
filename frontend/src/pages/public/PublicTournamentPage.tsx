import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  BRAND_EASE,
  ScrollProgressBar,
  RevealText,
  FadeIn,
  StaggerGrid,
  StaggerItem,
} from '../../components/ui/Motion';
import { format } from 'date-fns';
import { 
  MapPin, Clock, ClipboardList, CalendarDays, BarChart3, Trophy, 
  Activity, Target, Star, ChevronDown, ChevronUp, Share2, Home, 
  RefreshCw, X, Building2, Volume2, VolumeX, ArrowRight, Info,
} from 'lucide-react';
import { io } from 'socket.io-client';
import confetti from 'canvas-confetti';
import { tournamentApi } from '../../services/api';
import { MatchEventIcon, FootballIcon } from '../../components/match/MatchEventIcon';
import { LiveEventOverlay, LiveBroadcastAlert } from '../../components/match/LiveEventOverlay';
import { isLiveSoundMuted, setLiveSoundMuted, unlockLiveSound, playLiveEventSound } from '../../utils/broadcastSound';
import { clsx } from 'clsx';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || '';

// ─── Types ────────────────────────────────────────────────────────────────────

interface PublicData {
  tournament: any;
  matchesByStage: Record<string, any[]>;
  groupStandings: Record<string, any[]>;
  allStages: string[];
  totalMatches: number;
  completedMatches: number;
  scorers: any[];
  assists: any[];
}

type Tab = 'overview' | 'fixtures' | 'standings' | 'bracket' | 'stats';

// ─── Constants ────────────────────────────────────────────────────────────────

const STAGE_ORDER = [
  'group_stage', 'league', 'round_of_32', 'round_of_16',
  'quarter_final', 'semi_final', 'third_place', 'final',
];

const STAGE_LABEL: Record<string, string> = {
  group_stage: 'Group Stage', league: 'League', round_of_32: 'Round of 32',
  round_of_16: 'Round of 16', quarter_final: 'Quarter Final',
  semi_final: 'Semi Final', third_place: '3rd Place', final: 'Final',
};

const FORMAT_LABEL: Record<string, string> = {
  franchise_league: 'Franchise League',
  knockout: 'Knockout',
  group_knockout: 'Group + Knockout',
  round_robin: 'Round Robin',
  hybrid: 'Hybrid',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const statusBadge = (status: string) => {
  const map: Record<string, string> = {
    scheduled: 'bg-blue-500/15 text-blue-400 border-blue-500/20',
    live: 'bg-red-500/15 text-red-400 border-red-500/20 animate-pulse',
    completed: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20',
    postponed: 'bg-amber-500/15 text-amber-400 border-amber-500/20',
    cancelled: 'bg-slate-500/15 text-slate-400 border-slate-500/20',
  };
  return map[status] || map.scheduled;
};

const progressColor = (pct: number) =>
  pct === 100 ? 'bg-emerald-500' : pct > 50 ? 'bg-volt-400' : 'bg-blue-500';

const fireCelebrationConfetti = () => {
  const duration = 3 * 1000;
  const end = Date.now() + duration;

  (function frame() {
    confetti({
      particleCount: 3,
      angle: 60,
      spread: 55,
      origin: { x: 0, y: 0.8 },
      colors: ['#cafa38', '#ffffff', '#fbbf24']
    });
    confetti({
      particleCount: 3,
      angle: 120,
      spread: 55,
      origin: { x: 1, y: 0.8 },
      colors: ['#cafa38', '#ffffff', '#fbbf24']
    });

    if (Date.now() < end) {
      requestAnimationFrame(frame);
    }
  }());
};

// ─── Sub-components ───────────────────────────────────────────────────────────

const TeamChip: React.FC<{ team: any; align?: 'left' | 'right'; tbd?: boolean; tbdLabel?: string }> = ({
  team, align = 'left', tbd, tbdLabel,
}) => {
  if (tbd) return (
    <div className={clsx('flex items-center gap-2', align === 'right' && 'flex-row-reverse')}>
      <div className="w-8 h-8 rounded-lg bg-amber-400/10 border border-amber-400/20 flex items-center justify-center">
        <span className="text-[10px] font-bold text-amber-400">TBD</span>
      </div>
      <span className="text-sm text-amber-400 font-medium">{tbdLabel || 'TBD'}</span>
    </div>
  );

  if (!team) return <span className="text-sm text-slate-500 italic">Unknown</span>;
  return (
    <div className={clsx('flex items-center gap-2', align === 'right' && 'flex-row-reverse')}>
      {team.logo ? (
        <img src={team.logo} className="w-8 h-8 rounded-lg object-contain bg-white/5 p-0.5" />
      ) : (
        <div className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-black text-white"
          style={{ backgroundColor: team.primaryColor || '#334155' }}>
          {team.shortName?.slice(0, 2) || '?'}
        </div>
      )}
      <div className={clsx(align === 'right' && 'text-right')}>
        <p className="text-sm font-bold text-white leading-tight">{team.name}</p>
        {team.groupName && <p className="text-[10px] text-slate-500">{team.groupName}</p>}
      </div>
    </div>
  );
};

const MatchCard: React.FC<{ match: any; slug?: string; expanded?: boolean }> = ({ match, slug, expanded: initExpanded = false }) => {
  const [expanded, setExpanded] = useState(initExpanded);
  const home = match.homeTeamId;
  const away = match.awayTeamId;
  const isCompleted = match.status === 'completed';
  const isLive = match.status === 'live';

  const notes = (() => { try { return JSON.parse(match.notes || '{}'); } catch { return {}; } })();
  const isTBD = notes.tbd === true;

  const homeId = home?._id || home;
  const awayId = away?._id || away;

  const allEvents: any[] = match.events || [];
  const homeEvents = allEvents.filter((e: any) => (e.teamId?._id || e.teamId) === homeId);
  const awayEvents = allEvents.filter((e: any) => (e.teamId?._id || e.teamId) === awayId);

  const homeGoals = homeEvents.filter((e: any) => e.type === 'goal' || e.type === 'penalty_goal' || e.type === 'own_goal');
  const awayGoals = awayEvents.filter((e: any) => e.type === 'goal' || e.type === 'penalty_goal' || e.type === 'own_goal');

  const homeWon = isCompleted && match.result?.winner && match.result.winner === homeId;
  const awayWon = isCompleted && match.result?.winner && match.result.winner === awayId;

  const hasEvents = allEvents.length > 0;
  const showExpandButton = hasEvents && (isCompleted || isLive);

  return (
    <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl overflow-hidden hover:border-white/[0.12] transition-colors">
      {isLive && (
        <div className="bg-red-500 px-4 py-1 flex items-center gap-2">
          <div className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
          <span className="text-xs font-black text-white uppercase tracking-widest">Live</span>
        </div>
      )}

      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className={clsx('text-[10px] font-semibold px-2 py-0.5 rounded-full border', statusBadge(match.status))}>
              {match.status}
            </span>
            {match.groupName && <span className="text-[10px] text-slate-500">{match.groupName}</span>}
            {isTBD && <span className="text-[10px] text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded-full">TBD</span>}
          </div>
          <div className="flex items-center gap-1 text-[10px] text-slate-500">
            <Clock className="w-3 h-3" />
            {format(new Date(match.scheduledAt), 'MMM d, HH:mm')}
          </div>
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <div className={clsx('text-right', homeWon && 'text-white')}>
            <TeamChip team={home} align="right" tbd={isTBD} tbdLabel={notes.homeSlotDesc} />
          </div>

          <div className="text-center min-w-16">
            {isCompleted ? (
              <div>
                <p className="font-black text-2xl text-white tabular-nums">
                  <span className={homeWon ? 'text-volt-400' : ''}>{match.result?.homeScore}</span>
                  <span className="text-slate-600 mx-1">-</span>
                  <span className={awayWon ? 'text-volt-400' : ''}>{match.result?.awayScore}</span>
                </p>
                {match.result?.penaltyShootout && (
                  <p className="text-[9px] text-slate-500">({match.result.homePenaltyScore} - {match.result.awayPenaltyScore} pens)</p>
                )}
                {match.result?.extraTime && !match.result?.penaltyShootout && (
                  <p className="text-[9px] text-slate-500">AET</p>
                )}
              </div>
            ) : isLive ? (
              <div>
                <p className="font-black text-xl text-red-400">LIVE</p>
                {/* Live score derived from events */}
                {hasEvents && (
                  <p className="text-sm font-black text-white tabular-nums mt-0.5">
                    {homeGoals.length} - {awayGoals.length}
                  </p>
                )}
              </div>
            ) : (
              <div>
                <p className="font-black text-lg text-slate-600">vs</p>
                <p className="text-[10px] text-volt-400/70 font-semibold">{format(new Date(match.scheduledAt), 'HH:mm')}</p>
              </div>
            )}
          </div>

          <div className={awayWon ? 'text-white' : ''}>
            <TeamChip team={away} tbd={isTBD} tbdLabel={notes.awaySlotDesc} />
          </div>
        </div>

        {/* Goal scorers strip — shown for both live and completed */}
        {(isCompleted || isLive) && hasEvents && (
          <div className="mt-3 pt-3 border-t border-white/5 grid grid-cols-2 gap-2">
            <div className="text-right space-y-0.5">
              {homeGoals.map((e: any, i: number) => (
                <p key={i} className="text-[10px] text-slate-400 inline-flex items-center justify-end gap-1 w-full">
                  <MatchEventIcon type={e.type} className="w-3 h-3 flex-shrink-0" />
                  <span>{e.playerName}</span>
                  <span className="text-slate-600">{e.minute}'{e.extraMinute ? `+${e.extraMinute}` : ''}</span>
                </p>
              ))}
            </div>
            <div className="space-y-0.5">
              {awayGoals.map((e: any, i: number) => (
                <p key={i} className="text-[10px] text-slate-400 inline-flex items-center gap-1 w-full">
                  <MatchEventIcon type={e.type} className="w-3 h-3 flex-shrink-0" />
                  <span>{e.playerName}</span>
                  <span className="text-slate-600">{e.minute}'{e.extraMinute ? `+${e.extraMinute}` : ''}</span>
                </p>
              ))}
            </div>
          </div>
        )}

        {match.venue && (
          <div className="flex items-center justify-center gap-1 mt-2 text-[10px] text-slate-600">
            <MapPin className="w-3 h-3" />
            {match.venue}
          </div>
        )}

        {showExpandButton && (
          <button
            className="mt-3 w-full text-[10px] text-slate-500 hover:text-slate-300 flex items-center justify-center gap-1 transition-colors"
            onClick={() => setExpanded(e => !e)}
          >
            {expanded
              ? <><ChevronUp className="w-3 h-3" /> Hide events</>
              : <><ChevronDown className="w-3 h-3" /> {isLive ? `Live timeline (${allEvents.length})` : `All match events (${allEvents.length})`}</>
            }
          </button>
        )}

        {!isTBD && slug && (
          <Link
            to={`/t/${slug}/match/${match._id}`}
            className="mt-3 pt-2.5 border-t border-white/5 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-volt-400/90 hover:text-volt-300 transition-colors"
          >
            <span>Match Details & Lineups</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {expanded && (isCompleted || isLive) && (
        <div className="border-t border-white/5 px-4 py-3">
          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-3">
            {isLive ? (
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse inline-block" />
                Live Timeline
              </span>
            ) : 'Match Timeline'}
          </p>
          <div className="space-y-2">
            {[...allEvents].sort((a: any, b: any) => a.minute - b.minute).map((e: any, i: number) => {
              const isHome = (e.teamId?._id || e.teamId) === homeId;
              return (
                <div key={i} className={clsx('flex items-start gap-3', !isHome && 'flex-row-reverse')}>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] text-slate-500 font-mono w-8 text-right">
                      {e.minute}'{e.extraMinute ? `+${e.extraMinute}` : ''}
                    </span>
                    <MatchEventIcon type={e.type} className="w-4 h-4 flex-shrink-0" />
                  </div>
                  <div className={clsx('flex-1', !isHome && 'text-right')}>
                    <p className="text-xs font-semibold text-white">
                      {e.playerId?.firstName
                        ? `${e.playerId.firstName} ${e.playerId.lastName}`
                        : e.playerName}
                      {e.playerId?.jerseyNumber && (
                        <span className="text-slate-500 font-normal ml-1">#{e.playerId.jerseyNumber}</span>
                      )}
                    </p>
                    {e.secondaryPlayerName && (
                      <p className="text-[10px] text-slate-500">
                        {e.type === 'substitution' ? `↑ ${e.secondaryPlayerName}` : `Assist: ${e.secondaryPlayerName}`}
                      </p>
                    )}
                    {/* Card/sub label */}
                    {(e.type === 'yellow_card' || e.type === 'red_card' || e.type === 'yellow_red_card') && (
                      <p className="text-[10px] text-slate-600 capitalize">{e.type.replace(/_/g, ' ')}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const GroupTable: React.FC<{ standings: any[]; groupName: string }> = ({ standings, groupName }) => (
  <div>
    <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-2">{groupName}</p>
    <div className="bg-white/[0.03] border border-white/[0.07] rounded-xl overflow-hidden">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-white/[0.07]">
            <th className="text-left px-3 py-2 text-slate-500 font-semibold w-6">#</th>
            <th className="text-left px-3 py-2 text-slate-500 font-semibold">Team</th>
            <th className="text-center px-2 py-2 text-slate-500 font-semibold">P</th>
            <th className="text-center px-2 py-2 text-slate-500 font-semibold">W</th>
            <th className="text-center px-2 py-2 text-slate-500 font-semibold">D</th>
            <th className="text-center px-2 py-2 text-slate-500 font-semibold">L</th>
            <th className="text-center px-2 py-2 text-slate-500 font-semibold">GD</th>
            <th className="text-center px-2 py-2 text-white font-bold">Pts</th>
          </tr>
        </thead>
        <tbody>
          {standings.map((row, i) => (
            <tr key={row.teamId} className={clsx(
              'border-b border-white/[0.04] last:border-0',
              i < 2 && 'bg-volt-400/[0.04]'
            )}>
              <td className="px-3 py-2 text-slate-500">{i + 1}</td>
              <td className="px-3 py-2">
                <div className="flex items-center gap-2">
                  {row.logo ? (
                    <img src={row.logo} className="w-5 h-5 rounded object-contain" />
                  ) : (
                    <div className="w-5 h-5 rounded flex items-center justify-center text-[8px] font-bold text-white"
                      style={{ backgroundColor: row.primaryColor || '#334155' }}>
                      {row.shortName?.slice(0, 2)}
                    </div>
                  )}
                  <span className={clsx('font-semibold', i < 2 ? 'text-white' : 'text-slate-300')}>{row.teamName}</span>
                </div>
              </td>
              <td className="text-center px-2 py-2 text-slate-400">{row.played}</td>
              <td className="text-center px-2 py-2 text-emerald-400">{row.won}</td>
              <td className="text-center px-2 py-2 text-slate-400">{row.drawn}</td>
              <td className="text-center px-2 py-2 text-red-400">{row.lost}</td>
              <td className="text-center px-2 py-2 text-slate-400">{row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}</td>
              <td className="text-center px-2 py-2 font-black text-white">{row.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

const BracketMatchNode: React.FC<{ match: any; slug?: string; label?: string }> = ({ match, slug, label }) => {
  const home = match.homeTeamId;
  const away = match.awayTeamId;
  const homeId = home?._id || home;
  const awayId = away?._id || away;
  const isCompleted = match.status === 'completed';
  const isLive = match.status === 'live';

  const notes = (() => { try { return JSON.parse(match.notes || '{}'); } catch { return {}; } })();
  const isTBD = notes.tbd === true;

  const homeWon = isCompleted && match.result?.winner && match.result.winner === homeId;
  const awayWon = isCompleted && match.result?.winner && match.result.winner === awayId;

  // Live derived score from events
  const allEvents: any[] = match.events || [];
  const liveHomeScore = allEvents.filter((e: any) => (e.type === 'goal' || e.type === 'penalty_goal') && (e.teamId?._id || e.teamId) === homeId).length
    + allEvents.filter((e: any) => e.type === 'own_goal' && (e.teamId?._id || e.teamId) !== homeId).length;
  const liveAwayScore = allEvents.filter((e: any) => (e.type === 'goal' || e.type === 'penalty_goal') && (e.teamId?._id || e.teamId) === awayId).length
    + allEvents.filter((e: any) => e.type === 'own_goal' && (e.teamId?._id || e.teamId) !== awayId).length;

  const renderRow = (team: any, isHome: boolean, won: boolean, lost: boolean, tbdDesc?: string) => {
    const score = isCompleted
      ? (isHome ? match.result?.homeScore : match.result?.awayScore)
      : isLive
      ? (isHome ? liveHomeScore : liveAwayScore)
      : null;
    const penScore = match.result?.penaltyShootout
      ? (isHome ? match.result?.homePenaltyScore : match.result?.awayPenaltyScore)
      : null;

    return (
      <div
        className={clsx(
          'flex items-center justify-between gap-2 px-3 py-2 transition-colors',
          won ? 'bg-volt-400/[0.09]' : lost ? 'opacity-65' : ''
        )}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {isTBD && !team?._id ? (
            <div className="w-5 h-5 rounded bg-amber-400/10 border border-amber-400/25 flex items-center justify-center shrink-0">
              <span className="text-[7px] font-bold text-amber-400">?</span>
            </div>
          ) : team?.logo ? (
            <img src={team.logo} alt="" className="w-5 h-5 rounded object-contain bg-white/5 p-0.5 shrink-0" />
          ) : (
            <div
              className="w-5 h-5 rounded flex items-center justify-center text-[8px] font-bold text-white shrink-0"
              style={{ backgroundColor: team?.primaryColor || '#334155' }}
            >
              {team?.shortName?.slice(0, 2) || '?'}
            </div>
          )}
          <span
            className={clsx(
              'text-xs truncate',
              isTBD && !team?._id
                ? 'text-amber-400 italic font-medium'
                : won
                ? 'text-white font-bold'
                : 'text-slate-200 font-medium'
            )}
          >
            {isTBD && !team?._id ? (tbdDesc || 'TBD') : (team?.name || tbdDesc || 'TBD')}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0 font-mono tabular-nums">
          {penScore != null && (
            <span className="text-[10px] text-slate-400">({penScore})</span>
          )}
          {score != null ? (
            <span className={clsx('text-xs font-bold w-4 text-right', won ? 'text-volt-400' : isLive ? 'text-red-400' : 'text-slate-300')}>
              {score}
            </span>
          ) : (
            <span className="text-[10px] text-slate-600 w-4 text-right">—</span>
          )}
        </div>
      </div>
    );
  };

  const inner = (
    <div
      className={clsx(
        'w-full rounded-xl overflow-hidden border transition-all bg-[#0f161e] shadow-lg',
        isLive
          ? 'border-red-500/50 shadow-red-500/10'
          : !isTBD && slug
          ? 'border-white/[0.1] hover:border-volt-400/50 hover:bg-[#131c26]'
          : 'border-white/[0.08]'
      )}
    >
      {/* Micro Header */}
      <div className="px-3 py-1 bg-white/[0.03] border-b border-white/[0.06] flex items-center justify-between gap-2 text-[9px] uppercase tracking-wider font-semibold">
        <span className="text-slate-500 truncate">
          {label || (isTBD ? 'TBD Slot' : format(new Date(match.scheduledAt), 'MMM d · HH:mm'))}
        </span>
        {isLive ? (
          <span className="inline-flex items-center gap-1 text-red-400 font-bold">
            <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" /> Live
          </span>
        ) : isCompleted ? (
          <span className="text-emerald-400 font-bold">
            {match.result?.penaltyShootout ? 'PEN' : match.result?.extraTime ? 'AET' : 'FT'}
          </span>
        ) : (
          <span className="text-blue-400/80">{match.status}</span>
        )}
      </div>

      {/* Team Rows */}
      <div className="divide-y divide-white/[0.06]">
        {renderRow(home, true, Boolean(homeWon), Boolean(awayWon), notes.homeSlotDesc)}
        {renderRow(away, false, Boolean(awayWon), Boolean(homeWon), notes.awaySlotDesc)}
      </div>
    </div>
  );

  if (!isTBD && slug) {
    return (
      <Link to={`/t/${slug}/match/${match._id}`} className="block group focus:outline-none">
        {inner}
      </Link>
    );
  }
  return inner;
};

const BracketView: React.FC<{ matchesByStage: Record<string, any[]>; allStages: string[]; slug?: string }> = ({
  matchesByStage, allStages, slug,
}) => {
  // Separate third_place out so it sits cleanly below the Final instead of breaking connector lines
  const mainStages = allStages
    .filter((s) => s !== 'group_stage' && s !== 'league' && s !== 'third_place')
    .sort((a, b) => STAGE_ORDER.indexOf(a) - STAGE_ORDER.indexOf(b));
  const thirdPlaceMatches = (matchesByStage['third_place'] || [])
    .slice()
    .sort((a: any, b: any) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  const mobileStages = [...mainStages, ...(thirdPlaceMatches.length > 0 ? ['third_place'] : [])];

  const [activeStage, setActiveStage] = useState<string>('');

  useEffect(() => {
    if (mobileStages.length > 0 && !mobileStages.includes(activeStage)) {
      setActiveStage(mobileStages[0]);
    }
  }, [mobileStages, activeStage]);

  if (mobileStages.length === 0) return null;

  // Dynamic minimum bracket canvas height so matches never crowd vertically
  const maxMatchesInFirstRound = Math.max(
    1,
    ...mainStages.map((s) => (matchesByStage[s] || []).length)
  );
  const bracketHeight = Math.max(260, maxMatchesInFirstRound * 108);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-black text-white text-xl uppercase flex items-center gap-2">
          <Trophy className="w-5 h-5 text-volt-400" /> Tournament Bracket
        </h2>
        <span className="text-[11px] text-slate-500">Click any match to view lineups & events</span>
      </div>

      {/* Mobile Stage Tabs */}
      <div className="flex md:hidden border-b border-white/10 overflow-x-auto scrollbar-none whitespace-nowrap">
        {mobileStages.map((stage) => (
          <button
            key={stage}
            onClick={() => setActiveStage(stage)}
            className={clsx(
              'flex-1 py-2.5 px-4 text-xs font-black uppercase tracking-wider transition-colors border-b-2 text-center min-w-[116px]',
              activeStage === stage
                ? 'text-volt-400 border-volt-400'
                : 'text-slate-400 border-transparent hover:text-white'
            )}
          >
            {STAGE_LABEL[stage] || stage}
          </button>
        ))}
      </div>

      <div className="block md:hidden space-y-3">
        {activeStage && (
          (matchesByStage[activeStage] || []).length > 0 ? (
            (matchesByStage[activeStage] || [])
              .slice()
              .sort((a: any, b: any) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
              .map((match: any) => (
                <BracketMatchNode key={match._id} match={match} slug={slug} />
              ))
          ) : (
            <p className="text-sm text-slate-500 text-center py-6">No matches scheduled</p>
          )
        )}
      </div>

      {/* Desktop Tree Bracket with Connector Lines */}
      <div className="hidden md:block overflow-x-auto pb-4">
        <div className="inline-flex items-stretch gap-0 min-w-max py-2 px-1">
          {mainStages.map((stage, stageIdx) => {
            const stageMatches = (matchesByStage[stage] || [])
              .slice()
              .sort((a: any, b: any) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
            const isLast = stageIdx === mainStages.length - 1;
            const nextCount = !isLast ? (matchesByStage[mainStages[stageIdx + 1]] || []).length : 0;
            const showConnectors = !isLast && nextCount > 0 && stageMatches.length > 0;

            return (
              <React.Fragment key={stage}>
                {/* Round Column */}
                <div className="flex flex-col w-[240px] shrink-0">
                  <div className="mb-3 px-2 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-center">
                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-300">
                      {STAGE_LABEL[stage] || stage}
                    </p>
                    <p className="text-[9px] text-slate-500 font-medium mt-0.5">
                      {stageMatches.length} {stageMatches.length === 1 ? 'match' : 'matches'}
                    </p>
                  </div>

                  <div
                    className="flex-1 flex flex-col justify-around gap-4"
                    style={{ minHeight: `${bracketHeight}px` }}
                  >
                    {stageMatches.map((match: any) => (
                      <div key={match._id} className="w-full">
                        <BracketMatchNode
                          match={match}
                          slug={slug}
                          label={stage === 'final' ? 'Grand Final' : undefined}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Pixel-Aligned Connector Gutter between Rounds */}
                {showConnectors && (
                  <div className="flex flex-col w-8 shrink-0" aria-hidden="true">
                    {/* Invisible spacer matching exact round header height */}
                    <div className="mb-3 py-1.5 border border-transparent opacity-0 pointer-events-none select-none">
                      <p className="text-[11px] font-black uppercase tracking-widest">X</p>
                      <p className="text-[9px] mt-0.5">X</p>
                    </div>
                    <div
                      className="flex-1 flex flex-col justify-around"
                      style={{ minHeight: `${bracketHeight}px` }}
                    >
                      {Array.from({ length: Math.max(1, nextCount) }).map((_, pairIdx) => (
                        <div key={pairIdx} className="flex-1 flex items-center">
                          {stageMatches.length === nextCount * 2 ? (
                            <>
                              <div className="w-4 h-1/2 border-r-2 border-y-2 border-white/20 rounded-r-md" />
                              <div className="w-4 h-[2px] bg-white/20" />
                            </>
                          ) : (
                            <div className="w-full h-[2px] bg-white/20" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Dedicated 3rd Place Playoff Card (kept separate so Final tree stays clean) */}
        {thirdPlaceMatches.length > 0 && (
          <div className="mt-6 pt-5 border-t border-white/5">
            <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-3 flex items-center gap-2">
              <Star className="w-3.5 h-3.5 text-amber-400" />
              3rd Place Playoff
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-w-3xl">
              {thirdPlaceMatches.map((match: any) => (
                <BracketMatchNode key={match._id} match={match} slug={slug} label="3rd Place Playoff" />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const StatLeaderboard: React.FC<{ items: any[]; label: string; icon: React.ReactNode; valueKey: string }> = ({
  items, label, icon, valueKey,
}) => (
  <div>
    <p className="text-xs font-black uppercase tracking-widest text-slate-400 mb-3 flex items-center gap-2">
      {icon}
      <span>{label}</span>
    </p>
    <div className="space-y-2">
      {items.slice(0, 8).map((item: any, i: number) => (
        <div key={i} className="flex items-center gap-3 bg-white/[0.03] rounded-xl px-3 py-2">
          <span className="text-xs font-black text-slate-600 w-4">{i + 1}</span>
          {item.player?.photo ? (
            <img src={item.player.photo} className="w-7 h-7 rounded-lg object-cover" />
          ) : (
            <div className="w-7 h-7 rounded-lg bg-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-400">
              {item.player?.firstName?.[0]}{item.player?.lastName?.[0]}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {item.player?.firstName} {item.player?.lastName}
            </p>
            <p className="text-[10px] text-slate-500">{item.teamName || item.team?.name}</p>
          </div>
          <span className="font-black text-volt-400 text-lg leading-none">{item[valueKey] ?? item.count ?? 0}</span>
        </div>
      ))}
      {items.length === 0 && (
        <p className="text-xs text-slate-600 text-center py-4">No data yet</p>
      )}
    </div>
  </div>
);

const TabPaneHeader: React.FC<{ title: string; onRefresh: () => void; isRefreshing: boolean }> = ({ title, onRefresh, isRefreshing }) => (
  <div className="flex items-center justify-between border-b border-white/5 pb-3 mb-5">
    <h2 className="text-xs font-black text-slate-400 uppercase tracking-widest">{title}</h2>
    <button
      onClick={onRefresh}
      disabled={isRefreshing}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/[0.03] border border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.06] transition-all disabled:opacity-50"
    >
      <RefreshCw className={clsx("w-3.5 h-3.5 transition-transform duration-500", isRefreshing && "animate-spin text-volt-400")} />
      <span>{isRefreshing ? 'Updating...' : 'Refresh'}</span>
    </button>
  </div>
);

// ─── Main Public Tournament Page ──────────────────────────────────────────────

export const PublicTournamentPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  
  const [data, setData] = useState<PublicData | null>(null);
  const [loading, setLoading] = useState(true);
  const [subRefresh, setSubRefresh] = useState(false);
  const [error, setError] = useState('');
  
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [filterStage, setFilterStage] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [copied, setCopied] = useState(false); 

  const [showChampPopup, setShowChampPopup] = useState(false);
  const [hasCelebrated, setHasCelebrated] = useState(false);
  const [soundMuted, setSoundMuted] = useState(() => isLiveSoundMuted());
  const [liveAlertQueue, setLiveAlertQueue] = useState<LiveBroadcastAlert[]>([]);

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
  const activeAlert = liveAlertQueue[0] || null;
  const dismissAlert = useCallback(() => {
    setLiveAlertQueue((q) => q.slice(1));
  }, []);
  const pushAlert = useCallback((alert: LiveBroadcastAlert) => {
    setLiveAlertQueue((q) => [...q.slice(-4), alert]);
  }, []);

  // Layout context hooks for tab hints
  const tabsContainerRef = useRef<HTMLDivElement>(null);
  const [shouldAnimateTabs, setShouldAnimateTabs] = useState(false);

  const loadTournamentData = useCallback((initialMount = false) => {
    if (!slug) return;
    if (initialMount) setLoading(true);
    else setSubRefresh(true);

    tournamentApi.getPublicPage(slug)
      .then((r: any) => {
        const freshData = r.data.data;
        setData(freshData);

        const finalMatches = freshData.matchesByStage?.['final'] || [];
        const absoluteFinal = finalMatches.find((m: any) => m.status === 'completed' && m.result?.winner);
        
        if (absoluteFinal && initialMount && !hasCelebrated) {
          setShowChampPopup(true);
          setHasCelebrated(true);
          setTimeout(() => fireCelebrationConfetti(), 300);
        }
      })
      .catch(() => setError('Tournament not found or unavailable.'))
      .finally(() => {
        setLoading(false);
        setSubRefresh(false);
      });
  }, [slug, hasCelebrated]);

  useEffect(() => {
    loadTournamentData(true);
  }, [slug]);

  // Real-time public Socket.IO subscription for live match events & animations
  useEffect(() => {
    const tid = data?.tournament?._id;
    if (!tid) return;

    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 1500,
    });

    const join = () => socket.emit('tournament:join', { tournamentId: tid });
    socket.on('connect', join);
    socket.on('reconnect', join);

    const patchMatch = (matchId: string, updater: (m: any) => any) => {
      setData((prev) => {
        if (!prev) return prev;
        const nextByStage: Record<string, any[]> = {};
        for (const [stage, list] of Object.entries(prev.matchesByStage || {})) {
          nextByStage[stage] = (list as any[]).map((m) =>
            m._id === matchId ? updater(m) : m
          );
        }
        return { ...prev, matchesByStage: nextByStage };
      });
    };

    socket.on('match:event', (payload: any) => {
      if (!payload?.matchId) return;
      patchMatch(payload.matchId, (m) => ({
        ...m,
        status: m.status === 'scheduled' ? 'live' : m.status,
        events: payload.events ?? m.events,
      }));

      if (payload.action === 'added' && payload.event) {
        const ev = payload.event;
        const home = payload.homeTeam;
        const away = payload.awayTeam;
        const evTeamId = ev.teamId?._id || ev.teamId;
        const teamObj = evTeamId === (home?._id || home) ? home : away;
        pushAlert({
          id: `${payload.matchId}-${ev._id || Date.now()}`,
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
      if (!payload?.matchId) return;
      patchMatch(payload.matchId, (m) => ({ ...m, status: 'live' }));
      const m = payload.match;
      pushAlert({
        id: `live-${payload.matchId}-${Date.now()}`,
        type: 'match_live',
        playerName: m ? `${m.homeTeamId?.name || 'Home'} vs ${m.awayTeamId?.name || 'Away'}` : 'Match is now live!',
        homeShortName: m?.homeTeamId?.shortName,
        awayShortName: m?.awayTeamId?.shortName,
        homeScore: 0,
        awayScore: 0,
      });
    });

    socket.on('match:completed', (payload: any) => {
      if (!payload?.matchId) return;
      const m = payload.match;
      if (m) {
        patchMatch(payload.matchId, () => m);
        pushAlert({
          id: `ft-${payload.matchId}-${Date.now()}`,
          type: 'match_completed',
          playerName: `${m.homeTeamId?.name || 'Home'} ${m.result?.homeScore ?? 0} - ${m.result?.awayScore ?? 0} ${m.awayTeamId?.name || 'Away'}`,
          homeShortName: m.homeTeamId?.shortName,
          awayShortName: m.awayTeamId?.shortName,
          homeScore: m.result?.homeScore,
          awayScore: m.result?.awayScore,
        });
      }
      // Refresh full standings/stats silently after completion
      loadTournamentData(false);
    });

    return () => {
      socket.emit('tournament:leave', { tournamentId: tid });
      socket.disconnect();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.tournament?._id]);

  // Lifecycle check to evaluate content dimensions vs viewport restrictions
  useEffect(() => {
    if (!loading && data) {
      // Small delay to allow the tab DOM structure layout trees to fully calculate
      const timer = setTimeout(() => {
        if (tabsContainerRef.current) {
          const { scrollWidth, clientWidth } = tabsContainerRef.current;
          if (scrollWidth > clientWidth) {
            setShouldAnimateTabs(true);
            // Auto turn off class once it executes to avoid re-triggering artifacts
            setTimeout(() => setShouldAnimateTabs(false), 2000);
          }
        }
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [loading, data]);

  const { tournament, matchesByStage, groupStandings, allStages, scorers, assists } = data || {};
  const t = tournament;

  const progressPct = data ? Math.round((data.completedMatches / Math.max(data.totalMatches, 1)) * 100) : 0;
  const groupIds = Object.keys(groupStandings || {}).sort();

  const allMatches = useMemo(() => {
    if (!matchesByStage) return [];
    return Object.values(matchesByStage).flat();
  }, [matchesByStage]);

  const computedChampion = useMemo(() => {
    const finalMatches = matchesByStage?.['final'] || [];
    const completedFinal = finalMatches.find((m: any) => m.status === 'completed' && m.result?.winner);
    if (!completedFinal) return null;
    
    const winnerId = completedFinal.result.winner;
    const homeId = completedFinal.homeTeamId?._id || completedFinal.homeTeamId;
    return winnerId === homeId ? completedFinal.homeTeamId : completedFinal.awayTeamId;
  }, [matchesByStage]);

  const handleShare = async () => {
    const shareData = {
      title: t?.name || 'Tournament',
      text: `Check out the ${t?.name || 'Tournament'} brackets, fixtures, and live scores!`,
      url: window.location.href,
    };

    if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        console.error('Error sharing:', err);
      }
    }

    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(window.location.href);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (err) {
        console.error('Clipboard fallback failed:', err);
      }
    }
  };

  const filteredMatches = useMemo(() => {
    return allMatches.filter(m => {
      if (filterStage && m.stage !== filterStage) return false;
      if (filterStatus && m.status !== filterStatus) return false;
      return true;
    }).sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  }, [allMatches, filterStage, filterStatus]);

  const hasBracket = allStages?.some(s => s !== 'group_stage' && s !== 'league');
  const hasGroupStage = allStages?.includes('group_stage');
  const hasLeague = allStages?.includes('league');

  const tabs: { key: Tab; label: string; icon: React.ComponentType<any>; show: boolean }[] = [
    { key: 'overview', label: 'Overview', icon: ClipboardList, show: true },
    { key: 'fixtures', label: 'Fixtures', icon: CalendarDays, show: true },
    { key: 'standings', label: 'Standings', icon: BarChart3, show: !!(hasGroupStage || hasLeague) },
    { key: 'bracket', label: 'Bracket', icon: Trophy, show: !!hasBracket },
    { key: 'stats', label: 'Stats', icon: Activity, show: true },
  ];

  if (loading) return (
    <div className="min-h-screen bg-[#0a0f14] text-white">
      <div className="h-48 md:h-64 skeleton-shimmer" />
      <div className="max-w-5xl mx-auto px-4 -mt-12 relative z-10 space-y-6 pb-16">
        <div className="flex flex-col md:flex-row items-center md:items-end gap-4">
          <div className="w-20 h-20 md:w-24 md:h-24 rounded-2xl skeleton-shimmer border border-white/10" />
          <div className="space-y-2.5 flex-1 w-full">
            <div className="h-4 w-32 skeleton-shimmer rounded-full mx-auto md:mx-0" />
            <div className="h-9 w-64 max-w-full skeleton-shimmer rounded-xl mx-auto md:mx-0" />
            <div className="h-3.5 w-48 skeleton-shimmer rounded mx-auto md:mx-0" />
          </div>
        </div>
        <div className="h-2 skeleton-shimmer rounded-full" />
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-16 skeleton-shimmer rounded-xl border border-white/5" />
          ))}
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-36 skeleton-shimmer rounded-2xl border border-white/5" />
          ))}
        </div>
      </div>
    </div>
  );

  if (error || !t) return (
    <div className="min-h-screen bg-[#0a0f14] flex items-center justify-center p-4">
      <div className="text-center max-w-sm">
        <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto mb-4">
          <Building2 className="w-8 h-8 text-slate-400" />
        </div>
        <h1 className="font-black text-white text-2xl uppercase mb-2">Not Found</h1>
        <p className="text-slate-400 mb-6">{error || 'This tournament page is not available.'}</p>
        <a href="/" className="inline-block bg-volt-400 text-pitch-900 font-bold px-6 py-3 rounded-xl text-sm">Go Home</a>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0a0f14] text-white overflow-x-hidden relative">
      <ScrollProgressBar />
      {/* Live Broadcast Animated Event Banner */}
      <LiveEventOverlay alert={activeAlert} onDismiss={dismissAlert} />
      
      {/* ── CHAMPIONS CELEBRATION OVERLAY MODAL ── */}
      <AnimatePresence>
        {showChampPopup && computedChampion && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.95 }}
              transition={{ duration: 0.28, ease: BRAND_EASE }}
              className="relative w-full max-w-md p-8 text-center bg-gradient-to-b from-[#121b24] to-[#0b1015] border border-white/10 rounded-3xl shadow-2xl overflow-hidden group"
            >
            
            <button 
              onClick={() => setShowChampPopup(false)}
              className="absolute top-4 right-4 p-1.5 rounded-full bg-white/5 border border-white/10 text-slate-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-48 bg-volt-400/10 blur-[80px] rounded-full pointer-events-none" />

            <div className="w-24 h-24 mx-auto mb-4 relative flex items-center justify-center">
              <div className="absolute inset-0 bg-amber-400/20 blur-xl rounded-full animate-pulse" />
              <img 
                src={t.trophyImage || '/default-trophy.png'} 
                alt="Golden Cup" 
                onError={(e) => {
                  const img = e.target as HTMLImageElement;
                  if (!img.dataset.fallbackApplied) {
                    img.dataset.fallbackApplied = '1';
                    img.src = '/default-trophy.png';
                  }
                }}
                className={clsx(
                  "w-full h-full object-contain relative z-10 filter drop-shadow-[0_10px_20px_rgba(202,250,56,0.3)] animate-bounce",
                  !t.trophyImage && "mix-blend-screen"
                )}
                style={{ animationDuration: '2.5s' }}
              />
            </div>

            <p className="text-[10px] font-black tracking-widest text-volt-400 uppercase mb-1">Champions Crowned</p>
            <h2 className="text-3xl font-black text-white uppercase tracking-tight mb-6 leading-tight">
              Celebration Time!
            </h2>

            <div className="p-4 bg-white/[0.02] border border-white/5 rounded-2xl mb-6 flex flex-col items-center justify-center gap-3">
              {computedChampion.logo ? (
                <img src={computedChampion.logo} className="h-16 w-16 object-contain bg-white/5 p-1 rounded-xl" alt="Winner Logo" />
              ) : (
                <div className="w-14 h-14 rounded-xl flex items-center justify-center text-xl font-black text-white shadow-lg"
                  style={{ backgroundColor: computedChampion.primaryColor || '#cafa38' }}>
                  {computedChampion.shortName?.slice(0, 2) || <Trophy className="w-6 h-6" />}
                </div>
              )}
              <div>
                <p className="text-xl font-black text-white uppercase tracking-wide">{computedChampion.name}</p>
                <p className="text-xs text-slate-500 mt-0.5">Champions of {t.name}</p>
              </div>
            </div>

            <button
              onClick={() => setShowChampPopup(false)}
              className="w-full bg-volt-400 text-slate-950 font-black text-xs uppercase tracking-wider py-3.5 rounded-xl hover:scale-[1.02] transition-transform active:scale-[0.98]"
            >
              View Tournament Dashboard
            </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header banner */}
      <div className="relative">
        <div className="h-48 md:h-64 overflow-hidden bg-[#111827]">
          <motion.img 
            initial={{ scale: 1.05, opacity: 0.18 }}
            animate={{ scale: 1, opacity: 0.4 }}
            transition={{ duration: 1.0, ease: BRAND_EASE }}
            src={t.banner || '/default-banner.jpg'} 
            className="w-full h-full object-cover" 
            alt={`${t.name} Banner`}
            onError={(e) => {
              (e.target as HTMLImageElement).src = '/default-banner.jpg';
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#0a0f14]/50 to-[#0a0f14]" />
        </div>

        {/* Back / Share */}
        <div className="absolute top-3 sm:top-4 left-3 sm:left-4 right-3 sm:right-4 flex items-center justify-between gap-2 z-20">
          <button 
            onClick={() => navigate('/')} 
            className="flex items-center gap-1.5 text-xs text-slate-300 bg-black/50 backdrop-blur-sm px-2.5 sm:px-3 py-1.5 rounded-full hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Home className="w-3.5 h-3.5" />
            <span className="hidden xs:inline sm:inline">Home</span>
          </button>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Link
              to={`/tournaments/${t.slug}`}
              className={clsx(
                "flex items-center gap-1.5 text-xs bg-black/50 backdrop-blur-sm px-2.5 sm:px-3 py-1.5 rounded-full transition-all duration-200 border whitespace-nowrap",
                t.status === 'registration_open'
                  ? "text-volt-400 border-volt-400/30 hover:bg-volt-400/10"
                  : "text-slate-300 border-white/10 hover:text-white hover:bg-white/10"
              )}
              title="Tournament info & team registration"
            >
              <Info className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {t.status === 'registration_open' ? 'Register Team' : 'Tournament Info'}
              </span>
            </Link>
            <button
              onClick={toggleSound}
              className={clsx(
                "flex items-center gap-1.5 text-xs bg-black/40 backdrop-blur-sm px-3 py-1.5 rounded-full transition-all duration-200",
                soundMuted ? "text-slate-500 hover:text-slate-300" : "text-volt-400 border border-volt-400/25 hover:bg-volt-400/10"
              )}
              title={soundMuted ? 'Unmute live event sounds' : 'Mute live event sounds'}
              aria-label={soundMuted ? 'Unmute live event sounds' : 'Mute live event sounds'}
            >
              {soundMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{soundMuted ? 'Muted' : 'Sound'}</span>
            </button>
            <button
              onClick={handleShare}
              className={clsx(
                "flex items-center gap-1.5 text-xs bg-black/40 backdrop-blur-sm px-3 py-1.5 rounded-full transition-all duration-200",
                copied ? "text-volt-400 border border-volt-400/30 bg-volt-400/5" : "text-slate-400 hover:text-white"
              )}
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{copied ? 'Copied!' : 'Share'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 -mt-12 relative z-10">
        
        {/* TROPHY INTEGRATION */}
        <div className="absolute -top-24 right-4 md:right-8 w-32 h-44 md:w-56 md:h-72 pointer-events-none select-none z-0 mix-blend-screen overflow-visible">
          <div className="absolute inset-0 bg-volt-400/10 blur-[60px] rounded-full animate-pulse duration-[4000ms]" />
          <img 
            src={t.trophyImage || '/default-trophy.png'} 
            alt="Tournament Trophy"
            onError={(e) => {
              const img = e.target as HTMLImageElement;
              if (!img.dataset.fallbackApplied) {
                img.dataset.fallbackApplied = '1';
                img.src = '/default-trophy.png';
              }
            }}
            className="w-full h-full object-contain filter drop-shadow-[0_10px_30px_rgba(202,250,56,0.2)] opacity-35 sm:opacity-50 md:opacity-85 transition-all"
          />
          <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-b from-transparent to-[#0a0f14]" />
        </div>

        {/* Identity row */}
        <div className="relative z-10 mb-6 flex flex-col items-center text-center gap-4 w-full pr-0 md:flex-row md:items-end md:text-left md:gap-5 md:pr-48">
          <motion.div
            initial={{ scale: 0.85, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: BRAND_EASE }}
            className="w-20 h-20 md:w-24 md:h-24 rounded-2xl bg-[#0e161d] border p-1 border-white/10 shrink-0 shadow-2xl flex items-center justify-center backdrop-blur-md"
          >
            <img 
              src={t.logo || '/default-logo.jpg'} 
              className="w-full h-full object-contain rounded-xl" 
              alt={`${t.name} Logo`}
              onError={(e) => {
                const img = e.target as HTMLImageElement;
                if (!img.dataset.fallbackApplied) {
                  img.dataset.fallbackApplied = '1';
                  img.src = '/default-logo.jpg';
                }
              }}
            />
          </motion.div>

          <div className="min-w-0 flex-1 w-full">
            <FadeIn delay={0.1} distance={10} className="flex flex-wrap items-center justify-center gap-2 mb-2 md:justify-start">
              <span className="text-[10px] text-volt-400 font-semibold uppercase tracking-widest bg-volt-400/10 px-2.5 py-0.5 rounded-full border border-volt-400/20 whitespace-nowrap">
                {FORMAT_LABEL[t.format] || t.format}
              </span>
              <span className={clsx('text-[10px] font-semibold px-2.5 py-0.5 rounded-full border whitespace-nowrap', {
                'bg-emerald-500/15 text-emerald-400 border-emerald-500/20': t.status === 'ongoing',
                'bg-blue-500/15 text-blue-400 border-blue-500/20': t.status === 'registration_open',
                'bg-amber-500/15 text-amber-400 border-amber-500/20': t.status === 'completed',
                'bg-slate-500/15 text-slate-400 border-slate-500/20': !['ongoing', 'registration_open', 'completed'].includes(t.status),
              })}>
                {t.status?.replace(/_/g, ' ')}
              </span>
            </FadeIn>

            <h1 className="font-black text-2xl md:text-4xl text-white uppercase leading-tight tracking-tight break-words max-w-full">
              <RevealText text={t.name} mode="words" delay={0.16} stagger={0.055} />
            </h1>

            <FadeIn delay={0.34} distance={8} className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 mt-2 text-xs text-slate-400 md:justify-start">
              {t.venue && (
                <span className="flex items-center gap-1.5 min-w-0 max-w-full">
                  <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="truncate">{t.venue}</span>
                </span>
              )}
              {t.startDate && (
                <span className="whitespace-nowrap bg-white/5 px-2 py-0.5 rounded text-[11px] md:bg-transparent md:p-0 md:text-xs">
                  {format(new Date(t.startDate), 'MMM d')} – {t.endDate ? format(new Date(t.endDate), 'MMM d, yyyy') : '?'}
                </span>
              )}
            </FadeIn>
          </div>
        </div>

        {/* Progress bar */}
        <FadeIn delay={0.28} distance={8} className="mb-6 relative z-10">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
            <span>{data?.completedMatches} / {data?.totalMatches} matches played</span>
            <span className="font-semibold">{progressPct}%</span>
          </div>
          <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
            <motion.div
              className={clsx('h-full rounded-full', progressColor(progressPct))}
              initial={{ width: 0 }}
              animate={{ width: `${progressPct}%` }}
              transition={{ duration: 0.9, delay: 0.35, ease: BRAND_EASE }}
            />
          </div>
        </FadeIn>

        {/* Quick stats row */}
        <StaggerGrid stagger={0.045} delay={0.2} className="grid grid-cols-3 md:grid-cols-6 gap-3 mb-6 relative z-10">
          {[
            { label: 'Teams', value: t.registeredTeams || t.maxTeams },
            { label: 'Matches', value: data?.totalMatches || 0 },
            { label: 'Completed', value: data?.completedMatches || 0 },
            { label: 'Format', value: FORMAT_LABEL[t.format]?.split(' ')[0] || t.format },
            { label: 'Goals', value: allMatches.reduce((s: number, m: any) => s + (m.result?.homeScore || 0) + (m.result?.awayScore || 0), 0) },
            { label: 'Groups', value: groupIds.length || '—' },
          ].map(({ label, value }) => (
            <StaggerItem key={label}>
              <div className="bg-white/[0.03] border border-white/[0.07] rounded-xl p-3 text-center backdrop-blur-sm">
                <p className="font-black text-xl text-white leading-tight">{value}</p>
                <p className="text-[10px] text-slate-500 uppercase tracking-wider mt-0.5">{label}</p>
              </div>
            </StaggerItem>
          ))}
        </StaggerGrid>

        {/* ── UPDATED TABS WRAPPER WITH PEEK HINT ANIMATION ── */}
        <div className="relative z-10 mb-6">
          <style>{`
            @keyframes tabPeekHint {
              0% { transform: translateX(0); }
              25% { transform: translateX(-30px); }
              50% { transform: translateX(0); }
              70% { transform: translateX(10px); }
              100% { transform: translateX(0); }
            }
            .animate-tab-peek {
              animation: tabPeekHint 1.2s cubic-bezier(0.25, 1, 0.5, 1) 1;
              animation-delay: 400ms;
            }
          `}</style>
          
          <div 
            ref={tabsContainerRef}
            className={clsx(
              "flex gap-2 overflow-x-auto pb-1 scrollbar-none transition-transform will-change-transform",
              shouldAnimateTabs && "animate-tab-peek"
            )}
          >
            {tabs.filter(tb => tb.show).map(tb => {
              const IconComponent = tb.icon;
              return (
                <button
                  key={tb.key}
                  onClick={() => setActiveTab(tb.key)}
                  className={clsx(
                    'flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all shrink-0',
                    activeTab === tb.key
                      ? 'bg-volt-400 text-pitch-900 shadow-lg shadow-volt-400/10'
                      : 'bg-white/[0.04] text-slate-400 hover:bg-white/[0.08] hover:text-white'
                  )}
                >
                  <IconComponent className={clsx(
                    "w-3.5 h-3.5",
                    activeTab === tb.key ? "text-pitch-900" : "text-slate-400 group-hover:text-white"
                  )} />
                  <span>{tb.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ── TAB: Overview ── */}
        {activeTab === 'overview' && (
          <div className="space-y-8 pb-16">
            <TabPaneHeader title="Tournament Overview" onRefresh={() => loadTournamentData(false)} isRefreshing={subRefresh} />
            
            {t.description && (
              <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5">
                <p className="text-sm text-slate-300 leading-relaxed">{t.description}</p>
              </div>
            )}

            {allMatches.some((m: any) => m.status === 'live') && (
              <div>
                <h2 className="font-black text-white uppercase mb-3 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse inline-block" />
                  Live Now
                </h2>
                <div className="grid md:grid-cols-2 gap-3">
                  {allMatches.filter((m: any) => m.status === 'live').map((m: any) => (
                    <MatchCard key={m._id} match={m} slug={t.slug} />
                  ))}
                </div>
              </div>
            )}

            {allMatches.filter((m: any) => m.status === 'completed').length > 0 && (
              <div>
                <h2 className="font-black text-white uppercase mb-3">Recent Results</h2>
                <div className="grid md:grid-cols-2 gap-3">
                  {allMatches.filter((m: any) => m.status === 'completed')
                    .sort((a: any, b: any) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime())
                    .slice(0, 4).map((m: any) => (
                      <MatchCard key={m._id} match={m} slug={t.slug} />
                    ))}
                </div>
              </div>
            )}

            {allMatches.filter((m: any) => m.status === 'scheduled').length > 0 && (
              <div>
                <h2 className="font-black text-white uppercase mb-3">Upcoming</h2>
                <div className="grid md:grid-cols-2 gap-3">
                  {allMatches.filter((m: any) => m.status === 'scheduled').slice(0, 4).map((m: any) => (
                    <MatchCard key={m._id} match={m} slug={t.slug} />
                  ))}
                </div>
              </div>
            )}

            {scorers && scorers.length > 0 && (
              <div>
                <h2 className="font-black text-white uppercase mb-3 flex items-center gap-2">
                  <FootballIcon className="w-5 h-5 text-volt-400" />
                  <span>Top Scorer</span>
                </h2>
                <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-4 flex items-center gap-4">
                  {scorers[0]?.player?.photo ? (
                    <img src={scorers[0].player.photo} className="w-14 h-14 rounded-xl object-cover" />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-volt-400/10 flex items-center justify-center text-volt-400">
                      <FootballIcon className="w-7 h-7" />
                    </div>
                  )}
                  <div>
                    <p className="font-black text-white text-lg">{scorers[0]?.player?.firstName} {scorers[0]?.player?.lastName}</p>
                    <p className="text-slate-400 text-xs">{scorers[0]?.teamName}</p>
                  </div>
                  <div className="ml-auto text-center">
                    <p className="font-black text-volt-400 text-4xl">{scorers[0]?.goals ?? scorers[0]?.count ?? 0}</p>
                    <p className="text-[10px] text-slate-500">goals</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Fixtures ── */}
        {activeTab === 'fixtures' && (
          <div className="space-y-5 pb-16">
            <TabPaneHeader title="Fixtures & Schedules" onRefresh={() => loadTournamentData(false)} isRefreshing={subRefresh} />
            
            <div className="flex gap-3 flex-wrap">
              <select
                className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-volt-400/40 bg-[#0a0f14]"
                value={filterStage}
                onChange={e => setFilterStage(e.target.value)}
              >
                <option value="" className="bg-[#0a0f14] text-white">All Stages</option>
                {allStages?.map(s => (
                  <option key={s} value={s} className="bg-[#0a0f14] text-white">
                    {STAGE_LABEL[s] || s}
                  </option>
                ))}
              </select>

              <select
                className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-volt-400/40 bg-[#0a0f14]"
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
              >
                <option value="" className="bg-[#0a0f14] text-white">All Statuses</option>
                {['scheduled', 'live', 'completed', 'postponed', 'cancelled'].map(s => (
                  <option key={s} value={s} className="bg-[#0a0f14] text-white uppercase">
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {filteredMatches.length === 0 ? (
              <div className="text-center py-16 text-slate-500">No matches found for selected filters</div>
            ) : (
              <div className="space-y-6">
                {STAGE_ORDER.filter(s => filteredMatches.some((m: any) => m.stage === s)).map(stage => {
                  const stageMatches = filteredMatches.filter((m: any) => m.stage === stage);
                  const byDate = stageMatches.reduce<Record<string, any[]>>((acc, m) => {
                    const day = format(new Date(m.scheduledAt), 'yyyy-MM-dd');
                    if (!acc[day]) acc[day] = [];
                    acc[day].push(m);
                    return acc;
                  }, {});

                  return (
                    <div key={stage}>
                      <h3 className="font-black text-white uppercase text-sm mb-4 flex items-center gap-2">
                        <span className="h-px flex-1 bg-white/5" />
                        {STAGE_LABEL[stage] || stage}
                        <span className="h-px flex-1 bg-white/5" />
                      </h3>
                      {Object.entries(byDate).sort().map(([date, dayMatches]) => (
                        <div key={date} className="mb-4">
                          <p className="text-[10px] font-semibold text-slate-500 uppercase mb-2">
                            {format(new Date(date), 'EEEE, MMMM d')}
                          </p>
                          <div className="grid md:grid-cols-2 gap-3">
                            {dayMatches.map((m: any) => <MatchCard key={m._id} match={m} slug={t.slug} />)}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Standings ── */}
        {activeTab === 'standings' && (
          <div className="space-y-6 pb-16">
            <TabPaneHeader title="Group Standings" onRefresh={() => loadTournamentData(false)} isRefreshing={subRefresh} />
            
            {groupIds.length === 0 ? (
              <div className="text-center py-16 text-slate-500">No standings available yet</div>
            ) : (
              <div className="grid md:grid-cols-2 gap-6">
                {groupIds.map(gid => {
                  const rows = groupStandings![gid] || [];
                  const groupNum = parseInt(gid.replace('group_', ''));
                  const groupName = `Group ${String.fromCharCode(65 + (isNaN(groupNum) ? 0 : groupNum))}`;
                  return <GroupTable key={gid} standings={rows} groupName={groupName} />;
                })}
              </div>
            )}
            <p className="text-[10px] text-slate-600 text-center">
              Top 2 in each group (highlighted) advance to knockout rounds
            </p>
          </div>
        )}

        {/* ── TAB: Bracket ── */}
        {activeTab === 'bracket' && (
          <div className="pb-16 space-y-6">
            <TabPaneHeader title="Knockout Bracket" onRefresh={() => loadTournamentData(false)} isRefreshing={subRefresh} />
            
            {hasBracket ? (
              <BracketView matchesByStage={matchesByStage!} allStages={allStages!} slug={t.slug} />
            ) : (
              <div className="text-center py-16 text-slate-500">Knockout bracket not yet available</div>
            )}

            {computedChampion && (
              <div className="mt-8 bg-gradient-to-br from-volt-400/10 via-white/[0.02] to-amber-400/5 border border-white/10 rounded-3xl p-8 text-center relative overflow-hidden backdrop-blur-md">
                <div className="w-24 h-24 mx-auto mb-4 relative flex items-center justify-center">
                  <div className="absolute inset-0 bg-amber-400/20 blur-xl rounded-full" />
                  <img 
                    src={t.trophyImage || '/default-trophy.png'} 
                    alt="Champion Trophy" 
                    onError={(e) => {
                      const img = e.target as HTMLImageElement;
                      if (!img.dataset.fallbackApplied) {
                        img.dataset.fallbackApplied = '1';
                        img.src = '/default-trophy.png';
                      }
                    }}
                    className={clsx(
                      "w-full h-full object-contain relative z-10 filter drop-shadow-[0_4px_12px_rgba(251,191,36,0.3)] animate-bounce",
                      !t.trophyImage && "mix-blend-screen"
                    )} 
                    style={{ animationDuration: '3s' }}
                  />
                </div>

                <p className="text-slate-400 text-xs font-black uppercase tracking-widest mb-2">Tournament Champion</p>
                <div className="flex items-center justify-center gap-3 mb-2">
                  {computedChampion.logo && (
                    <img src={computedChampion.logo} className="w-12 h-12 rounded-xl object-contain bg-white/5 p-1" />
                  )}
                  <h2 className="font-black text-white text-3xl md:text-4xl uppercase tracking-tight">{computedChampion.name}</h2>
                </div>
                <p className="text-slate-500 text-xs font-semibold">{t.name} Champion</p>
              </div>
            )}
          </div>
        )}

        {/* ── TAB: Stats ── */}
        {activeTab === 'stats' && (
          <div className="space-y-8 pb-16">
            <TabPaneHeader title="Player Statistics" onRefresh={() => loadTournamentData(false)} isRefreshing={subRefresh} />
            
            <div className="grid md:grid-cols-2 gap-8">
              <StatLeaderboard
                items={scorers || []}
                label="Top Scorers"
                icon={<FootballIcon className="w-4 h-4 text-volt-400" />}
                valueKey="goals"
              />
              <StatLeaderboard
                items={assists || []}
                label="Top Assists"
                icon={<Target className="w-4 h-4 text-field-400" />}
                valueKey="assists"
              />
            </div>

            <div>
              <p className="text-xs font-black uppercase tracking-widest text-slate-400 mb-3 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-ice-400" />
                <span>Tournament Stats</span>
              </p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: 'Total Goals', value: allMatches.reduce((s: number, m: any) => s + (m.result?.homeScore || 0) + (m.result?.awayScore || 0), 0) },
                  { label: 'Avg Goals/Match', value: data?.completedMatches ? (allMatches.reduce((s: number, m: any) => s + (m.result?.homeScore || 0) + (m.result?.awayScore || 0), 0) / data.completedMatches).toFixed(1) : '—' },
                  { label: 'Clean Sheets', value: allMatches.filter((m: any) => m.result && (m.result.homeScore === 0 || m.result.awayScore === 0)).length },
                  { label: 'Cards', value: allMatches.reduce((s: number, m: any) => s + (m.events || []).filter((e: any) => e.type === 'yellow_card' || e.type === 'red_card').length, 0) },
                ].map(({ label, value }) => (
                  <div key={label} className="bg-white/[0.03] border border-white/[0.07] rounded-xl p-4 text-center">
                    <p className="font-black text-2xl text-white">{value}</p>
                    <p className="text-[10px] text-slate-500 mt-0.5">{label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <footer className="border-t border-white/5 mt-8 py-6 text-center relative z-10">
        <p className="text-xs text-slate-600">
          Live Match Center · {t.name} ·{' '}
          <Link to={`/tournaments/${t.slug}`} className="text-slate-400 hover:text-white hover:underline">
            Tournament Info & Registration
          </Link>
          {' '}·{' '}
          <a href="/login" className="text-volt-400 hover:underline">Admin Login</a>
        </p>
      </footer>
    </div>
  );
};