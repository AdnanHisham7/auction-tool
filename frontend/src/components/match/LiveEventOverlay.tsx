import React, { useEffect } from 'react';
import { X, ArrowUpRight, ArrowDownLeft, Target, Undo2, XCircle, Radio, Flag } from 'lucide-react';
import { clsx } from 'clsx';
import { FootballIcon, MATCH_EVENT_META } from './MatchEventIcon';
import { SubstitutionBoard } from './SubstitutionBoard';
import { playLiveEventSound } from '../../utils/broadcastSound';

export interface LiveBroadcastAlert {
  id: string;
  type:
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
  minute?: number;
  extraMinute?: number;
  playerName?: string;
  playerJersey?: number | null;
  secondaryPlayerName?: string;
  secondaryPlayerJersey?: number | null;
  teamName?: string;
  homeShortName?: string;
  awayShortName?: string;
  homeScore?: number;
  awayScore?: number;
}

const DURATION_MS = 5500;

export const LiveEventOverlay: React.FC<{
  alert: LiveBroadcastAlert | null;
  onDismiss: () => void;
}> = ({ alert, onDismiss }) => {
  useEffect(() => {
    if (!alert) return;
    playLiveEventSound(alert.type);
    const timer = window.setTimeout(onDismiss, DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [alert, onDismiss]);

  if (!alert) return null;

  const meta = MATCH_EVENT_META[alert.type] || MATCH_EVENT_META.goal;
  const isLightText = !['yellow_card', 'penalty_goal', 'goal'].includes(alert.type);
  const minuteLabel =
    alert.minute != null
      ? `${alert.minute}'${alert.extraMinute ? `+${alert.extraMinute}` : ''}`
      : '';

  return (
    <div className="fixed top-4 left-0 right-0 z-[100] flex justify-center px-3 pointer-events-none">
      <style>{`
        @keyframes broadcastSlideIn {
          0%   { opacity: 0; transform: translateY(-28px) scale(0.94); }
          55%  { opacity: 1; transform: translateY(4px) scale(1.015); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes broadcastShimmer {
          0%   { transform: translateX(-110%); }
          65%  { transform: translateX(110%); }
          100% { transform: translateX(110%); }
        }
        @keyframes broadcastProgress {
          from { width: 100%; }
          to   { width: 0%; }
        }
        @keyframes cardTiltPop {
          0%   { opacity: 0; transform: translateY(18px) rotate(-25deg) scale(0.6); }
          60%  { opacity: 1; transform: translateY(-2px) rotate(8deg) scale(1.08); }
          100% { opacity: 1; transform: translateY(0) rotate(0deg) scale(1); }
        }
        @keyframes ballSpinPulse {
          0%   { transform: scale(0.5) rotate(-180deg); opacity: 0; }
          60%  { transform: scale(1.12) rotate(15deg); opacity: 1; }
          100% { transform: scale(1) rotate(0deg); opacity: 1; }
        }
        @keyframes shockwaveRing {
          0%   { transform: scale(0.7); opacity: 0.75; }
          100% { transform: scale(2.1); opacity: 0; }
        }
      `}</style>

      <div
        key={alert.id}
        className={clsx(
          'pointer-events-auto relative w-full max-w-xl rounded-2xl overflow-hidden shadow-2xl border backdrop-blur-xl',
          'bg-gradient-to-r',
          meta.bannerGradient,
          alert.type === 'yellow_card' ? 'border-amber-200/60 shadow-amber-500/30' :
          alert.type === 'red_card' || alert.type === 'yellow_red_card' ? 'border-red-300/50 shadow-red-600/40' :
          alert.type === 'goal' || alert.type === 'penalty_goal' ? 'border-volt-300/60 shadow-emerald-500/40' :
          'border-white/25 shadow-black/50'
        )}
        style={{ animation: 'broadcastSlideIn 0.45s cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
        role="status"
        aria-live="assertive"
      >
        {/* Full-width sweeping broadcast glaze (runs over banner surface, twice per alert) */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none z-20 rounded-2xl">
          <div
            className="absolute inset-0 w-full h-full"
            style={{
              background:
                'linear-gradient(105deg, transparent 25%, rgba(255,255,255,0.22) 40%, rgba(255,255,255,0.58) 50%, rgba(255,255,255,0.22) 60%, transparent 75%)',
              animation: 'broadcastShimmer 2.4s ease-in-out 0.35s 2 both',
              willChange: 'transform',
            }}
          />
        </div>

        {alert.type === 'substitution' ? (
          <div className="relative z-10 px-4 py-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-white">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold tracking-wider uppercase text-sm leading-none">
                  {meta.headline}
                </span>
                {minuteLabel && (
                  <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-black/25 text-white">
                    {minuteLabel}
                  </span>
                )}
                {alert.teamName && (
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80 hidden sm:inline">
                    · {alert.teamName}
                  </span>
                )}
              </div>
              <button
                onClick={onDismiss}
                className="p-1 rounded-lg text-white/70 hover:text-white hover:bg-black/20 transition-colors"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <SubstitutionBoard
              size="banner"
              offName={alert.playerName || 'Player Off'}
              onName={alert.secondaryPlayerName || 'Player On'}
              offNumber={alert.playerJersey}
              onNumber={alert.secondaryPlayerJersey}
            />
          </div>
        ) : (
        <div className="relative z-10 flex items-center gap-4 px-5 py-4">
          {/* Animated Icon Visual */}
          <div className="relative flex-shrink-0 w-14 h-14 flex items-center justify-center">
            {(alert.type === 'goal' || alert.type === 'penalty_goal') && (
              <>
                <span
                  className="absolute inset-0 rounded-full border-2 border-white/60"
                  style={{ animation: 'shockwaveRing 1.1s ease-out infinite' }}
                />
                <div
                  className="w-12 h-12 rounded-2xl bg-pitch-900/90 text-volt-400 flex items-center justify-center shadow-lg"
                  style={{ animation: 'ballSpinPulse 0.6s cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
                >
                  {alert.type === 'penalty_goal' ? (
                    <Target className="w-7 h-7" />
                  ) : (
                    <FootballIcon className="w-7 h-7" />
                  )}
                </div>
              </>
            )}

            {alert.type === 'own_goal' && (
              <div
                className="w-12 h-12 rounded-2xl bg-pitch-900/85 text-amber-300 flex items-center justify-center shadow-lg"
                style={{ animation: 'ballSpinPulse 0.55s ease-out forwards' }}
              >
                <Undo2 className="w-6 h-6" />
              </div>
            )}

            {alert.type === 'yellow_card' && (
              <div
                className="w-8 h-11 rounded-md bg-yellow-300 border-2 border-white shadow-xl shadow-black/30"
                style={{ animation: 'cardTiltPop 0.55s cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
              />
            )}

            {alert.type === 'red_card' && (
              <div
                className="w-8 h-11 rounded-md bg-red-500 border-2 border-white shadow-xl shadow-black/40"
                style={{ animation: 'cardTiltPop 0.55s cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
              />
            )}

            {alert.type === 'yellow_red_card' && (
              <div
                className="relative w-12 h-12 flex items-center justify-center"
                style={{ animation: 'cardTiltPop 0.55s cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
              >
                <span className="absolute left-1 top-1 w-6 h-9 rounded bg-yellow-300 border-2 border-white -rotate-12 shadow-lg" />
                <span className="absolute right-1 bottom-1 w-6 h-9 rounded bg-red-500 border-2 border-white rotate-12 shadow-lg" />
              </div>
            )}

            {alert.type === 'penalty_missed' && (
              <div className="w-12 h-12 rounded-2xl bg-pitch-900/85 text-rose-400 flex items-center justify-center shadow-lg">
                <XCircle className="w-7 h-7" />
              </div>
            )}

            {alert.type === 'match_live' && (
              <div className="w-12 h-12 rounded-2xl bg-pitch-900/85 text-red-400 flex items-center justify-center shadow-lg animate-pulse">
                <Radio className="w-6 h-6" />
              </div>
            )}

            {alert.type === 'match_completed' && (
              <div className="w-12 h-12 rounded-2xl bg-pitch-900/85 text-gold-400 flex items-center justify-center shadow-lg">
                <Flag className="w-6 h-6" />
              </div>
            )}
          </div>

          {/* Copy & Score */}
          <div className={clsx('flex-1 min-w-0', isLightText ? 'text-white' : 'text-pitch-900')}>
            <div className="flex items-center gap-2">
              <span className="font-display font-bold tracking-wider uppercase text-lg leading-none">
                {meta.headline}
              </span>
              {minuteLabel && (
                <span
                  className={clsx(
                    'text-[11px] font-mono font-bold px-2 py-0.5 rounded-full',
                    isLightText ? 'bg-black/25 text-white' : 'bg-pitch-900/20 text-pitch-900'
                  )}
                >
                  {minuteLabel}
                </span>
              )}
            </div>

            {alert.playerName && (
              <p className="text-sm font-bold truncate mt-1">
                {alert.playerName}
                {alert.secondaryPlayerName && (alert.type === 'goal' || alert.type === 'penalty_goal') && (
                  <span className="font-medium opacity-80"> · Assist: {alert.secondaryPlayerName}</span>
                )}
              </p>
            )}

            {alert.teamName && (
              <p className={clsx('text-[11px] font-semibold uppercase tracking-wide mt-0.5', isLightText ? 'text-white/80' : 'text-pitch-900/75')}>
                {alert.teamName}
              </p>
            )}
          </div>

          {/* Score Chip */}
          {alert.homeShortName && alert.awayShortName && alert.homeScore != null && alert.awayScore != null && (
            <div className="hidden sm:flex flex-col items-center justify-center bg-pitch-900/90 text-white rounded-xl px-3 py-2 flex-shrink-0 border border-white/15">
              <div className="flex items-center gap-2 font-mono font-bold text-sm tabular-nums">
                <span className="text-[10px] text-slate-400">{alert.homeShortName}</span>
                <span className="text-volt-400">{alert.homeScore}</span>
                <span className="text-slate-500">-</span>
                <span className="text-volt-400">{alert.awayScore}</span>
                <span className="text-[10px] text-slate-400">{alert.awayShortName}</span>
              </div>
            </div>
          )}

          {/* Dismiss */}
          <button
            onClick={onDismiss}
            className={clsx(
              'p-1.5 rounded-lg transition-colors flex-shrink-0',
              isLightText ? 'text-white/70 hover:text-white hover:bg-black/20' : 'text-pitch-900/60 hover:text-pitch-900 hover:bg-black/10'
            )}
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        )}

        {/* Auto-dismiss progress bar */}
        <div className="h-1 bg-black/20 w-full">
          <div
            className={clsx('h-full', isLightText ? 'bg-white/70' : 'bg-pitch-900/50')}
            style={{ animation: `broadcastProgress ${DURATION_MS}ms linear forwards` }}
          />
        </div>
      </div>
    </div>
  );
};
