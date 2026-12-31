import React, { useMemo, useState, useEffect } from 'react';
import {
  ArrowLeftRight,
  ArrowDownLeft,
  ArrowUpRight,
  Star,
  Footprints,
  RotateCcw,
  Trash2,
  Save,
  Sparkles,
  Check,
  Users,
} from 'lucide-react';
import { clsx } from 'clsx';
import { toast } from 'sonner';
import { FootballIcon } from './MatchEventIcon';
import { Modal, Button } from '../ui';
import { fixtureApi } from '../../services/api';
import { LineupSlot, TeamLineup } from '../../types';

export interface PitchPlayer {
  _id: string;
  firstName: string;
  lastName: string;
  jerseyNumber?: number;
  position: string;
  category?: string;
  photo?: string;
  teamId?: string;
  skills?: { overall?: number };
}

export interface FormationSlotDef {
  x: number; // percentage 0-100 across pitch width
  y: number; // percentage 0-100 within team's OWN half (0 = attacking edge near halfway line, 100 = own goal line)
  role: string;
}

export interface FormationPreset {
  name: string;
  size: number;
  label: string;
  slots: FormationSlotDef[];
}

export const FORMATIONS: Record<string, FormationPreset> = {
  // ── 11-a-side ──
  '4-3-3': {
    name: '4-3-3',
    size: 11,
    label: '4-3-3 (11v11)',
    slots: [
      { x: 50, y: 88, role: 'GK' },
      { x: 14, y: 68, role: 'LB' },
      { x: 38, y: 71, role: 'CB' },
      { x: 62, y: 71, role: 'CB' },
      { x: 86, y: 68, role: 'RB' },
      { x: 26, y: 44, role: 'CM' },
      { x: 50, y: 49, role: 'CDM' },
      { x: 74, y: 44, role: 'CM' },
      { x: 20, y: 18, role: 'LW' },
      { x: 50, y: 14, role: 'ST' },
      { x: 80, y: 18, role: 'RW' },
    ],
  },
  '4-4-2': {
    name: '4-4-2',
    size: 11,
    label: '4-4-2 (11v11)',
    slots: [
      { x: 50, y: 88, role: 'GK' },
      { x: 14, y: 69, role: 'LB' },
      { x: 38, y: 72, role: 'CB' },
      { x: 62, y: 72, role: 'CB' },
      { x: 86, y: 69, role: 'RB' },
      { x: 14, y: 42, role: 'LM' },
      { x: 38, y: 45, role: 'CM' },
      { x: 62, y: 45, role: 'CM' },
      { x: 86, y: 42, role: 'RM' },
      { x: 36, y: 17, role: 'ST' },
      { x: 64, y: 17, role: 'ST' },
    ],
  },
  '4-2-3-1': {
    name: '4-2-3-1',
    size: 11,
    label: '4-2-3-1 (11v11)',
    slots: [
      { x: 50, y: 88, role: 'GK' },
      { x: 14, y: 70, role: 'LB' },
      { x: 38, y: 73, role: 'CB' },
      { x: 62, y: 73, role: 'CB' },
      { x: 86, y: 70, role: 'RB' },
      { x: 35, y: 52, role: 'CDM' },
      { x: 65, y: 52, role: 'CDM' },
      { x: 18, y: 31, role: 'LM' },
      { x: 50, y: 33, role: 'CAM' },
      { x: 82, y: 31, role: 'RM' },
      { x: 50, y: 13, role: 'ST' },
    ],
  },
  '3-5-2': {
    name: '3-5-2',
    size: 11,
    label: '3-5-2 (11v11)',
    slots: [
      { x: 50, y: 88, role: 'GK' },
      { x: 24, y: 72, role: 'CB' },
      { x: 50, y: 74, role: 'CB' },
      { x: 76, y: 72, role: 'CB' },
      { x: 11, y: 44, role: 'LWB' },
      { x: 31, y: 48, role: 'CM' },
      { x: 50, y: 52, role: 'CDM' },
      { x: 69, y: 48, role: 'CM' },
      { x: 89, y: 44, role: 'RWB' },
      { x: 36, y: 17, role: 'ST' },
      { x: 64, y: 17, role: 'ST' },
    ],
  },
  '5-3-2': {
    name: '5-3-2',
    size: 11,
    label: '5-3-2 (11v11)',
    slots: [
      { x: 50, y: 88, role: 'GK' },
      { x: 11, y: 65, role: 'LWB' },
      { x: 30, y: 73, role: 'CB' },
      { x: 50, y: 75, role: 'CB' },
      { x: 70, y: 73, role: 'CB' },
      { x: 89, y: 65, role: 'RWB' },
      { x: 26, y: 44, role: 'CM' },
      { x: 50, y: 47, role: 'CDM' },
      { x: 74, y: 44, role: 'CM' },
      { x: 36, y: 18, role: 'ST' },
      { x: 64, y: 18, role: 'ST' },
    ],
  },
  '4-1-4-1': {
    name: '4-1-4-1',
    size: 11,
    label: '4-1-4-1 (11v11)',
    slots: [
      { x: 50, y: 88, role: 'GK' },
      { x: 14, y: 70, role: 'LB' },
      { x: 38, y: 73, role: 'CB' },
      { x: 62, y: 73, role: 'CB' },
      { x: 86, y: 70, role: 'RB' },
      { x: 50, y: 55, role: 'CDM' },
      { x: 15, y: 36, role: 'LM' },
      { x: 38, y: 38, role: 'CM' },
      { x: 62, y: 38, role: 'CM' },
      { x: 85, y: 36, role: 'RM' },
      { x: 50, y: 14, role: 'ST' },
    ],
  },

  // ── 7-a-side ──
  '1-2-3-1': {
    name: '1-2-3-1',
    size: 7,
    label: '2-3-1 (7v7)',
    slots: [
      { x: 50, y: 87, role: 'GK' },
      { x: 30, y: 66, role: 'CB' },
      { x: 70, y: 66, role: 'CB' },
      { x: 20, y: 41, role: 'LM' },
      { x: 50, y: 44, role: 'CM' },
      { x: 80, y: 41, role: 'RM' },
      { x: 50, y: 17, role: 'ST' },
    ],
  },
  '1-2-2-1': {
    name: '1-2-2-1',
    size: 7,
    label: '3-2-1 (7v7)',
    slots: [
      { x: 50, y: 87, role: 'GK' },
      { x: 20, y: 65, role: 'LB' },
      { x: 50, y: 69, role: 'CB' },
      { x: 80, y: 65, role: 'RB' },
      { x: 33, y: 40, role: 'CM' },
      { x: 67, y: 40, role: 'CM' },
      { x: 50, y: 16, role: 'ST' },
    ],
  },
  '1-3-2-1': {
    name: '1-3-2-1',
    size: 7,
    label: '2-2-2 (7v7)',
    slots: [
      { x: 50, y: 87, role: 'GK' },
      { x: 30, y: 66, role: 'DF' },
      { x: 70, y: 66, role: 'DF' },
      { x: 28, y: 41, role: 'MF' },
      { x: 72, y: 41, role: 'MF' },
      { x: 34, y: 17, role: 'FW' },
      { x: 66, y: 17, role: 'FW' },
    ],
  },

  // ── 5-a-side ──
  '1-2-1': {
    name: '1-2-1',
    size: 5,
    label: '1-2-1 (5v5)',
    slots: [
      { x: 50, y: 86, role: 'GK' },
      { x: 50, y: 64, role: 'DF' },
      { x: 24, y: 40, role: 'MF' },
      { x: 76, y: 40, role: 'MF' },
      { x: 50, y: 18, role: 'FW' },
    ],
  },
  '2-2': {
    name: '2-2',
    size: 5,
    label: '2-2 (5v5)',
    slots: [
      { x: 50, y: 86, role: 'GK' },
      { x: 30, y: 61, role: 'DF' },
      { x: 70, y: 61, role: 'DF' },
      { x: 32, y: 24, role: 'FW' },
      { x: 68, y: 24, role: 'FW' },
    ],
  },
  '1-1-2': {
    name: '1-1-2',
    size: 5,
    label: '1-1-2 (5v5)',
    slots: [
      { x: 50, y: 86, role: 'GK' },
      { x: 50, y: 66, role: 'DF' },
      { x: 50, y: 44, role: 'MF' },
      { x: 30, y: 20, role: 'FW' },
      { x: 70, y: 20, role: 'FW' },
    ],
  },
};

export const getBestDefaultFormation = (playerCount: number): string => {
  if (playerCount <= 5) return '1-2-1';
  if (playerCount <= 8) return '1-2-3-1';
  return '4-3-3';
};

const posGroup = (pos: string): 'GK' | 'DF' | 'MF' | 'FW' => {
  const p = (pos || '').toUpperCase();
  if (p === 'GK' || p === 'GOALKEEPER') return 'GK';
  if (['DF', 'DEFENDER', 'CB', 'LB', 'RB', 'LWB', 'RWB'].includes(p)) return 'DF';
  if (['FW', 'FORWARD', 'ST', 'CF', 'SS', 'LW', 'RW', 'LWF', 'RWF'].includes(p)) return 'FW';
  return 'MF';
};

const slotGroup = (role: string): 'GK' | 'DF' | 'MF' | 'FW' => posGroup(role);

export function buildDefaultSlots(formationName: string, players: PitchPlayer[]): LineupSlot[] {
  const preset = FORMATIONS[formationName] || FORMATIONS['4-3-3'];
  const remaining = [...players];
  const assigned = new Map<number, string>();

  // First pass: match exact position group
  preset.slots.forEach((slot, idx) => {
    const sg = slotGroup(slot.role);
    const matchIdx = remaining.findIndex((p) => posGroup(p.position) === sg);
    if (matchIdx !== -1) {
      assigned.set(idx, remaining[matchIdx]._id);
      remaining.splice(matchIdx, 1);
    }
  });

  // Second pass: fill remaining empty slots with leftover players
  preset.slots.forEach((_, idx) => {
    if (!assigned.has(idx) && remaining.length > 0) {
      assigned.set(idx, remaining.shift()!._id);
    }
  });

  return preset.slots.map((s, idx) => ({
    slotIndex: idx,
    x: s.x,
    y: s.y,
    role: s.role,
    playerId: assigned.get(idx) ?? null,
  }));
}

export interface PlayerEventBadges {
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
  yellowRedCards: number;
  ownGoals: number;
  subIn: boolean;
  subOut: boolean;
  isMotm: boolean;
}

export function computePlayerEventBadges(
  playerId: string,
  events: any[] = [],
  manOfMatchId?: string | null
): PlayerEventBadges {
  const badges: PlayerEventBadges = {
    goals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    yellowRedCards: 0,
    ownGoals: 0,
    subIn: false,
    subOut: false,
    isMotm: Boolean(manOfMatchId && manOfMatchId === playerId),
  };

  for (const e of events) {
    const pid = typeof e.playerId === 'object' ? e.playerId?._id : e.playerId;
    const sid = typeof e.secondaryPlayerId === 'object' ? e.secondaryPlayerId?._id : e.secondaryPlayerId;
    if (pid === playerId) {
      if (e.type === 'goal' || e.type === 'penalty_goal') badges.goals += 1;
      else if (e.type === 'own_goal') badges.ownGoals += 1;
      else if (e.type === 'yellow_card') badges.yellowCards += 1;
      else if (e.type === 'red_card') badges.redCards += 1;
      else if (e.type === 'yellow_red_card') badges.yellowRedCards += 1;
      else if (e.type === 'substitution') badges.subOut = true;
    }
    if (sid === playerId) {
      if (e.type === 'goal' || e.type === 'penalty_goal') badges.assists += 1;
      else if (e.type === 'substitution') badges.subIn = true;
    }
  }

  return badges;
}

const shortNameOf = (player?: PitchPlayer | null) => {
  if (!player) return 'Empty';
  return (player.lastName || player.firstName || 'Player').slice(0, 12);
};

// ─── Reusable Player Pitch Card ──────────────────────────────────────────────

const PitchPlayerNode: React.FC<{
  player?: PitchPlayer | null;
  role: string;
  teamColor: string;
  badges?: PlayerEventBadges;
  selected?: boolean;
  isDropTarget?: boolean;
  compact?: boolean;
  draggable?: boolean;
  onClick?: () => void;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDragLeave?: () => void;
  onDrop?: (e: React.DragEvent) => void;
}> = ({
  player,
  role,
  teamColor,
  badges,
  selected,
  isDropTarget,
  compact = false,
  draggable = false,
  onClick,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
}) => {
  const hasAnyEvent = badges && (
    badges.goals > 0 || badges.assists > 0 || badges.yellowCards > 0 ||
    badges.redCards > 0 || badges.yellowRedCards > 0 || badges.ownGoals > 0 ||
    badges.subIn || badges.subOut || badges.isMotm
  );

  return (
    <button
      type="button"
      onClick={onClick}
      draggable={draggable && Boolean(player)}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={clsx(
        'group relative flex flex-col items-center select-none transition-transform duration-150 focus:outline-none',
        onClick && 'cursor-pointer hover:scale-105',
        selected && 'scale-110 z-30',
        isDropTarget && 'scale-110 z-30'
      )}
    >
      {/* Avatar / Jersey Card */}
      <div className="relative">
        <div
          className={clsx(
            'rounded-xl flex items-center justify-center overflow-hidden shadow-lg border-2 transition-all',
            compact ? 'w-9 h-9 sm:w-10 sm:h-10' : 'w-11 h-11 sm:w-12 sm:h-12',
            !player && 'border-dashed border-white/40 bg-black/35',
            selected && 'ring-4 ring-volt-400 border-volt-400 shadow-volt-400/40',
            isDropTarget && !selected && 'ring-4 ring-ice-400 border-ice-400',
            player && !selected && !isDropTarget && 'border-white/85 group-hover:border-volt-300'
          )}
          style={player ? { backgroundColor: teamColor || '#1e293b' } : undefined}
        >
          {player ? (
            player.photo ? (
              <img
                src={player.photo}
                alt={`${player.firstName} ${player.lastName}`}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className={clsx('font-display font-bold text-white drop-shadow', compact ? 'text-xs' : 'text-sm')}>
                {player.jerseyNumber ?? player.firstName?.[0] ?? '?'}
              </span>
            )
          ) : (
            <span className="text-[9px] font-bold text-white/60 uppercase">{role}</span>
          )}
        </div>

        {/* Jersey number micro-chip when player has a photo */}
        {player?.photo && player?.jerseyNumber != null && (
          <span
            className="absolute -bottom-1 -left-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-pitch-900 border border-white/60 text-[9px] font-mono font-bold text-white flex items-center justify-center shadow"
          >
            {player.jerseyNumber}
          </span>
        )}

        {/* Top-Right Badges: Goals / Own Goals / MOTM */}
        {hasAnyEvent && badges && (
          <div className="absolute -top-2 -right-2.5 flex items-center gap-0.5 z-20">
            {badges.isMotm && (
              <span
                className="w-4 h-4 rounded-full bg-amber-400 text-pitch-900 flex items-center justify-center shadow ring-1 ring-white"
                title="Man of the Match"
              >
                <Star className="w-2.5 h-2.5 fill-current" />
              </span>
            )}
            {badges.goals > 0 && (
              <span
                className="h-4 min-w-[16px] px-0.5 rounded-full bg-white text-pitch-900 flex items-center justify-center gap-0.5 shadow ring-1 ring-emerald-600/60"
                title={`${badges.goals} goal(s)`}
              >
                <FootballIcon className="w-3 h-3 text-pitch-900" />
                {badges.goals > 1 && <span className="text-[9px] font-black leading-none">{badges.goals}</span>}
              </span>
            )}
            {badges.ownGoals > 0 && (
              <span
                className="h-4 min-w-[16px] px-1 rounded-full bg-ember-500 text-white text-[8px] font-black flex items-center justify-center shadow ring-1 ring-white/80"
                title={`${badges.ownGoals} own goal(s)`}
              >
                OG
              </span>
            )}
          </div>
        )}

        {/* Top-Left Badges: Cards */}
        {hasAnyEvent && badges && (badges.yellowCards > 0 || badges.redCards > 0 || badges.yellowRedCards > 0) && (
          <div className="absolute -top-1.5 -left-2 flex items-center gap-0.5 z-20">
            {(badges.redCards > 0 || badges.yellowRedCards > 0) ? (
              <span
                className="relative flex items-center"
                title={badges.yellowRedCards > 0 ? '2nd Yellow (Red Card)' : 'Red Card'}
              >
                {badges.yellowRedCards > 0 && (
                  <span className="w-2.5 h-3.5 rounded-[2px] bg-amber-400 border border-white/80 -rotate-12 shadow" />
                )}
                <span className={clsx('w-2.5 h-3.5 rounded-[2px] bg-red-500 border border-white/90 shadow', badges.yellowRedCards > 0 && '-ml-1.5 rotate-6')} />
              </span>
            ) : (
              <span className="flex items-center gap-0.5" title={`${badges.yellowCards} yellow card(s)`}>
                <span className="w-2.5 h-3.5 rounded-[2px] bg-amber-400 border border-white/90 shadow" />
                {badges.yellowCards > 1 && (
                  <span className="text-[9px] font-black text-amber-300 drop-shadow">{badges.yellowCards}</span>
                )}
              </span>
            )}
          </div>
        )}

        {/* Bottom-Right Badges: Assists (Boot icon) & Sub arrows */}
        {hasAnyEvent && badges && (badges.assists > 0 || badges.subIn || badges.subOut) && (
          <div className="absolute -bottom-1.5 -right-2.5 flex items-center gap-0.5 z-20">
            {badges.assists > 0 && (
              <span
                className="h-4 min-w-[16px] px-0.5 rounded-full bg-ice-500 text-white flex items-center justify-center gap-0.5 shadow ring-1 ring-white/80"
                title={`${badges.assists} assist(s)`}
              >
                <Footprints className="w-2.5 h-2.5" />
                {badges.assists > 1 && <span className="text-[9px] font-black leading-none">{badges.assists}</span>}
              </span>
            )}
            {badges.subOut && (
              <span
                className="w-3.5 h-3.5 rounded-full bg-ember-500 text-white flex items-center justify-center shadow ring-1 ring-white/70"
                title="Substituted off"
              >
                <ArrowDownLeft className="w-2.5 h-2.5" />
              </span>
            )}
            {badges.subIn && (
              <span
                className="w-3.5 h-3.5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow ring-1 ring-white/70"
                title="Substituted on"
              >
                <ArrowUpRight className="w-2.5 h-2.5" />
              </span>
            )}
          </div>
        )}
      </div>

      {/* Name plate */}
      <div
        className={clsx(
          'mt-1 px-1.5 py-0.5 rounded-md max-w-[74px] sm:max-w-[88px] truncate text-center shadow-md backdrop-blur-sm border',
          player
            ? 'bg-black/75 border-white/15 text-white'
            : 'bg-black/45 border-white/10 text-white/50'
        )}
      >
        <p className={clsx('font-semibold leading-tight truncate', compact ? 'text-[9px]' : 'text-[10px]')}>
          {player ? shortNameOf(player) : role}
        </p>
      </div>
    </button>
  );
};

// ─── Stadium Pitch Background SVG ────────────────────────────────────────────

const PitchMarkings: React.FC<{ full?: boolean }> = ({ full = false }) => (
  <>
    {/* Mowed grass stripes */}
    <div
      className="absolute inset-0"
      style={{
        background: full
          ? 'repeating-linear-gradient(180deg, #1b6b3a 0%, #1b6b3a 8.33%, #175c31 8.33%, #175c31 16.66%)'
          : 'repeating-linear-gradient(180deg, #1b6b3a 0%, #1b6b3a 16.66%, #175c31 16.66%, #175c31 33.33%)',
      }}
    />
    {/* Subtle stadium vignette */}
    <div
      className="absolute inset-0 pointer-events-none"
      style={{
        background: 'radial-gradient(ellipse at center, rgba(255,255,255,0.06) 0%, rgba(0,0,0,0.28) 100%)',
      }}
    />
    {/* Outer touchline */}
    <div className="absolute inset-2.5 sm:inset-3 border-2 border-white/40 rounded-md pointer-events-none" />

    {full ? (
      <>
        {/* Halfway line */}
        <div className="absolute left-2.5 right-2.5 sm:left-3 sm:right-3 top-1/2 -translate-y-px h-[2px] bg-white/40 pointer-events-none" />
        {/* Center circle */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 sm:w-28 sm:h-28 rounded-full border-2 border-white/40 pointer-events-none" />
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white/60 pointer-events-none" />

        {/* Away penalty box (top) */}
        <div className="absolute top-2.5 sm:top-3 left-1/2 -translate-x-1/2 w-[54%] h-[13%] border-b-2 border-x-2 border-white/40 pointer-events-none" />
        <div className="absolute top-2.5 sm:top-3 left-1/2 -translate-x-1/2 w-[26%] h-[5.5%] border-b-2 border-x-2 border-white/40 pointer-events-none" />

        {/* Home penalty box (bottom) */}
        <div className="absolute bottom-2.5 sm:bottom-3 left-1/2 -translate-x-1/2 w-[54%] h-[13%] border-t-2 border-x-2 border-white/40 pointer-events-none" />
        <div className="absolute bottom-2.5 sm:bottom-3 left-1/2 -translate-x-1/2 w-[26%] h-[5.5%] border-t-2 border-x-2 border-white/40 pointer-events-none" />
      </>
    ) : (
      <>
        {/* Halfway arc at top */}
        <div className="absolute top-2.5 sm:top-3 left-1/2 -translate-x-1/2 w-24 h-12 rounded-b-full border-b-2 border-x-2 border-white/40 pointer-events-none" />
        {/* Penalty box at bottom */}
        <div className="absolute bottom-2.5 sm:bottom-3 left-1/2 -translate-x-1/2 w-[56%] h-[22%] border-t-2 border-x-2 border-white/40 pointer-events-none" />
        <div className="absolute bottom-2.5 sm:bottom-3 left-1/2 -translate-x-1/2 w-[26%] h-[9%] border-t-2 border-x-2 border-white/40 pointer-events-none" />
      </>
    )}
  </>
);

// ─── Public Dual-Team Full Pitch View ────────────────────────────────────────

export const FullMatchPitch: React.FC<{
  homeTeam: any;
  awayTeam: any;
  homePlayers: PitchPlayer[];
  awayPlayers: PitchPlayer[];
  homeLineup?: TeamLineup;
  awayLineup?: TeamLineup;
  events: any[];
  manOfMatchId?: string | null;
  onSelectPlayer?: (player: PitchPlayer, team: any, badges: PlayerEventBadges) => void;
}> = ({
  homeTeam,
  awayTeam,
  homePlayers,
  awayPlayers,
  homeLineup,
  awayLineup,
  events,
  manOfMatchId,
  onSelectPlayer,
}) => {
  const awayFormation = awayLineup?.formation || getBestDefaultFormation(awayPlayers.length || 11);
  const homeFormation = homeLineup?.formation || getBestDefaultFormation(homePlayers.length || 11);

  const awaySlots: LineupSlot[] = useMemo(() => {
    if (awayLineup?.slots && awayLineup.slots.length > 0) return awayLineup.slots;
    return buildDefaultSlots(awayFormation, awayPlayers);
  }, [awayLineup, awayFormation, awayPlayers]);

  const homeSlots: LineupSlot[] = useMemo(() => {
    if (homeLineup?.slots && homeLineup.slots.length > 0) return homeLineup.slots;
    return buildDefaultSlots(homeFormation, homePlayers);
  }, [homeLineup, homeFormation, homePlayers]);

  const awayMap = useMemo(() => new Map(awayPlayers.map((p) => [p._id, p])), [awayPlayers]);
  const homeMap = useMemo(() => new Map(homePlayers.map((p) => [p._id, p])), [homePlayers]);

  const hasSavedAway = Boolean(awayLineup?.slots && awayLineup.slots.length > 0);
  const hasSavedHome = Boolean(homeLineup?.slots && homeLineup.slots.length > 0);

  return (
    <div className="space-y-3">
      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 px-1">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1"><FootballIcon className="w-3 h-3 text-white" /> Goal</span>
          <span className="inline-flex items-center gap-1"><Footprints className="w-3 h-3 text-ice-400" /> Assist</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-3 rounded-[1px] bg-amber-400 inline-block" /> Yellow</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-3 rounded-[1px] bg-red-500 inline-block" /> Red</span>
          <span className="inline-flex items-center gap-1"><ArrowUpRight className="w-3 h-3 text-emerald-400" /> On</span>
          <span className="inline-flex items-center gap-1"><ArrowDownLeft className="w-3 h-3 text-ember-400" /> Off</span>
          <span className="inline-flex items-center gap-1"><Star className="w-3 h-3 text-amber-400 fill-amber-400" /> MOTM</span>
        </div>
        {(!hasSavedHome || !hasSavedAway) && (
          <span className="text-slate-500 italic">Auto-placed until manager saves lineup</span>
        )}
      </div>

      {/* Pitch Canvas */}
      <div className="relative w-full max-w-[680px] mx-auto aspect-[3/4.8] sm:aspect-[3/4.4] rounded-3xl overflow-hidden border border-white/15 shadow-2xl">
        <PitchMarkings full />

        {/* Away team label (top corner) */}
        <div className="absolute top-4 left-4 z-20 flex items-center gap-2 bg-black/55 backdrop-blur-sm border border-white/15 rounded-full px-3 py-1">
          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: awayTeam?.primaryColor || '#ef4444' }} />
          <span className="text-[11px] font-bold text-white uppercase tracking-wide">{awayTeam?.shortName || 'AWAY'}</span>
          <span className="text-[10px] font-mono text-volt-400">{awayFormation}</span>
        </div>

        {/* Home team label (bottom corner) */}
        <div className="absolute bottom-4 left-4 z-20 flex items-center gap-2 bg-black/55 backdrop-blur-sm border border-white/15 rounded-full px-3 py-1">
          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: homeTeam?.primaryColor || '#3b82f6' }} />
          <span className="text-[11px] font-bold text-white uppercase tracking-wide">{homeTeam?.shortName || 'HOME'}</span>
          <span className="text-[10px] font-mono text-volt-400">{homeFormation}</span>
        </div>

        {/* Away Team (top half, attacking downward: GK near top, ST near halfway line) */}
        {awaySlots.map((slot) => {
          const player = slot.playerId ? awayMap.get(slot.playerId) || null : null;
          const badges = player ? computePlayerEventBadges(player._id, events, manOfMatchId) : undefined;
          // Mirror vertically into top half (y=88 GK -> ~6% from top; y=14 ST -> ~43% from top)
          const topPct = 5 + ((100 - slot.y) / 100) * 42;
          const leftPct = 100 - slot.x;
          return (
            <div
              key={`away-${slot.slotIndex}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
              style={{ left: `${leftPct}%`, top: `${topPct}%` }}
            >
              <PitchPlayerNode
                player={player}
                role={slot.role}
                teamColor={awayTeam?.primaryColor || '#dc2626'}
                badges={badges}
                compact
                onClick={player && onSelectPlayer && badges ? () => onSelectPlayer(player, awayTeam, badges) : undefined}
              />
            </div>
          );
        })}

        {/* Home Team (bottom half, attacking upward: ST near halfway line, GK near bottom) */}
        {homeSlots.map((slot) => {
          const player = slot.playerId ? homeMap.get(slot.playerId) || null : null;
          const badges = player ? computePlayerEventBadges(player._id, events, manOfMatchId) : undefined;
          // Map into bottom half (y=14 ST -> ~58% from top; y=88 GK -> ~94% from top)
          const topPct = 53 + (slot.y / 100) * 42;
          const leftPct = slot.x;
          return (
            <div
              key={`home-${slot.slotIndex}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
              style={{ left: `${leftPct}%`, top: `${topPct}%` }}
            >
              <PitchPlayerNode
                player={player}
                role={slot.role}
                teamColor={homeTeam?.primaryColor || '#2563eb'}
                badges={badges}
                compact
                onClick={player && onSelectPlayer && badges ? () => onSelectPlayer(player, homeTeam, badges) : undefined}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ─── Interactive Lineup & Formation Editor Modal (Manager / Admin) ───────────

export const LineupEditorModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  matchId: string;
  side: 'home' | 'away';
  team: any;
  players: PitchPlayer[];
  initialLineup?: TeamLineup;
  onSaved: (side: 'home' | 'away', lineup: TeamLineup) => void;
}> = ({ isOpen, onClose, matchId, side, team, players, initialLineup, onSaved }) => {
  const [formation, setFormation] = useState<string>('4-3-3');
  const [slots, setSlots] = useState<LineupSlot[]>([]);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);
  const [selectedBenchId, setSelectedBenchId] = useState<string | null>(null);
  const [dragPayload, setDragPayload] = useState<{ kind: 'slot'; slotIndex: number } | { kind: 'bench'; playerId: string } | null>(null);
  const [hoverSlotIdx, setHoverSlotIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const initFormation =
      initialLineup?.formation && FORMATIONS[initialLineup.formation]
        ? initialLineup.formation
        : getBestDefaultFormation(players.length || 11);
    setFormation(initFormation);
    if (initialLineup?.slots && initialLineup.slots.length > 0) {
      setSlots(initialLineup.slots.map((s, idx) => ({
        slotIndex: s.slotIndex ?? idx,
        x: s.x,
        y: s.y,
        role: s.role,
        playerId: s.playerId || null,
      })));
    } else {
      setSlots(buildDefaultSlots(initFormation, players));
    }
    setSelectedSlotIdx(null);
    setSelectedBenchId(null);
  }, [isOpen, initialLineup, players]);

  const playerMap = useMemo(() => new Map(players.map((p) => [p._id, p])), [players]);
  const assignedIds = useMemo(
    () => new Set(slots.map((s) => s.playerId).filter(Boolean) as string[]),
    [slots]
  );
  const benchPlayers = useMemo(
    () => players.filter((p) => !assignedIds.has(p._id)),
    [players, assignedIds]
  );

  const handleFormationChange = (nextName: string) => {
    const preset = FORMATIONS[nextName];
    if (!preset) return;
    setFormation(nextName);
    // Keep existing assigned players in order when changing formation
    const currentAssignedIds = slots.map((s) => s.playerId).filter(Boolean) as string[];
    const nextSlots: LineupSlot[] = preset.slots.map((def, idx) => ({
      slotIndex: idx,
      x: def.x,
      y: def.y,
      role: def.role,
      playerId: currentAssignedIds[idx] ?? null,
    }));
    setSlots(nextSlots);
    setSelectedSlotIdx(null);
    setSelectedBenchId(null);
  };

  const swapSlots = (idxA: number, idxB: number) => {
    if (idxA === idxB) return;
    setSlots((prev) => {
      const next = [...prev];
      const pidA = next[idxA].playerId;
      const pidB = next[idxB].playerId;
      next[idxA] = { ...next[idxA], playerId: pidB };
      next[idxB] = { ...next[idxB], playerId: pidA };
      return next;
    });
  };

  const assignBenchToSlot = (playerId: string, slotIdx: number) => {
    setSlots((prev) =>
      prev.map((s, idx) => {
        if (idx === slotIdx) return { ...s, playerId };
        if (s.playerId === playerId) return { ...s, playerId: null };
        return s;
      })
    );
  };

  const handleSlotClick = (slotIdx: number) => {
    if (selectedBenchId) {
      assignBenchToSlot(selectedBenchId, slotIdx);
      setSelectedBenchId(null);
      setSelectedSlotIdx(null);
      return;
    }
    if (selectedSlotIdx === null) {
      setSelectedSlotIdx(slotIdx);
      return;
    }
    if (selectedSlotIdx === slotIdx) {
      setSelectedSlotIdx(null);
      return;
    }
    swapSlots(selectedSlotIdx, slotIdx);
    setSelectedSlotIdx(null);
  };

  const handleBenchClick = (playerId: string) => {
    if (selectedSlotIdx !== null) {
      assignBenchToSlot(playerId, selectedSlotIdx);
      setSelectedSlotIdx(null);
      setSelectedBenchId(null);
      return;
    }
    setSelectedBenchId((prev) => (prev === playerId ? null : playerId));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fixtureApi.updateLineup(matchId, {
        side,
        formation,
        slots,
      });
      const savedLineup: TeamLineup = res.data?.data?.lineup || { formation, slots };
      toast.success(`${team?.name || side} lineup saved & published live!`);
      onSaved(side, savedLineup);
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save lineup');
    } finally {
      setSaving(false);
    }
  };

  const assignedCount = assignedIds.size;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Edit Lineup — ${team?.name || (side === 'home' ? 'Home Team' : 'Away Team')}`}
      size="xl"
    >
      <div className="space-y-4">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-pitch-900 border border-white/10 rounded-2xl p-3">
          <div className="flex items-center gap-2.5">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-wider">Formation</label>
            <select
              className="input h-9 text-sm font-bold text-volt-400 bg-pitch-800 border-white/15 pr-8"
              value={formation}
              onChange={(e) => handleFormationChange(e.target.value)}
            >
              <optgroup label="11-a-side">
                {Object.values(FORMATIONS).filter((f) => f.size === 11).map((f) => (
                  <option key={f.name} value={f.name}>{f.label}</option>
                ))}
              </optgroup>
              <optgroup label="7-a-side">
                {Object.values(FORMATIONS).filter((f) => f.size === 7).map((f) => (
                  <option key={f.name} value={f.name}>{f.label}</option>
                ))}
              </optgroup>
              <optgroup label="5-a-side">
                {Object.values(FORMATIONS).filter((f) => f.size === 5).map((f) => (
                  <option key={f.name} value={f.name}>{f.label}</option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-mono mr-1">
              {assignedCount}/{slots.length} on pitch
            </span>
            <Button
              size="xs"
              variant="secondary"
              icon={<Sparkles className="w-3 h-3" />}
              onClick={() => {
                setSlots(buildDefaultSlots(formation, players));
                setSelectedSlotIdx(null);
                setSelectedBenchId(null);
              }}
            >
              Auto-fill
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={<Trash2 className="w-3 h-3" />}
              onClick={() => {
                setSlots((prev) => prev.map((s) => ({ ...s, playerId: null })));
                setSelectedSlotIdx(null);
                setSelectedBenchId(null);
              }}
            >
              Clear
            </Button>
          </div>
        </div>

        {/* Instruction hint */}
        <p className="text-xs text-slate-400 flex items-center gap-1.5 px-1">
          <ArrowLeftRight className="w-3.5 h-3.5 text-volt-400 flex-shrink-0" />
          <span>
            {selectedSlotIdx !== null
              ? 'Tap another pitch slot or a bench player to swap.'
              : selectedBenchId
              ? 'Tap any slot on the pitch to place this player.'
              : 'Drag and drop or click two player cards to swap positions. Changes appear live on the public match page.'}
          </span>
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* LEFT: Half Pitch Editor */}
          <div className="lg:col-span-3">
            <div className="relative w-full aspect-[4/4.3] rounded-2xl overflow-hidden border border-white/15 shadow-2xl">
              <PitchMarkings />

              {slots.map((slot, idx) => {
                const player = slot.playerId ? playerMap.get(slot.playerId) || null : null;
                return (
                  <div
                    key={`${formation}-${idx}`}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-10"
                    style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
                  >
                    <PitchPlayerNode
                      player={player}
                      role={slot.role}
                      teamColor={team?.primaryColor || '#2563eb'}
                      selected={selectedSlotIdx === idx}
                      isDropTarget={hoverSlotIdx === idx}
                      draggable
                      onClick={() => handleSlotClick(idx)}
                      onDragStart={(e) => {
                        setDragPayload({ kind: 'slot', slotIndex: idx });
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setHoverSlotIdx(idx);
                      }}
                      onDragLeave={() => setHoverSlotIdx((h) => (h === idx ? null : h))}
                      onDrop={(e) => {
                        e.preventDefault();
                        setHoverSlotIdx(null);
                        if (!dragPayload) return;
                        if (dragPayload.kind === 'slot') swapSlots(dragPayload.slotIndex, idx);
                        else assignBenchToSlot(dragPayload.playerId, idx);
                        setDragPayload(null);
                        setSelectedSlotIdx(null);
                        setSelectedBenchId(null);
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT: Bench / Squad Pool */}
          <div className="lg:col-span-2 bg-pitch-900/70 border border-white/10 rounded-2xl p-3 flex flex-col max-h-[520px]">
            <div className="flex items-center justify-between mb-3 px-1">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-volt-400" />
                Bench / Available ({benchPlayers.length})
              </h4>
              {selectedSlotIdx !== null && slots[selectedSlotIdx]?.playerId && (
                <button
                  type="button"
                  onClick={() => {
                    setSlots((prev) =>
                      prev.map((s, i) => (i === selectedSlotIdx ? { ...s, playerId: null } : s))
                    );
                    setSelectedSlotIdx(null);
                  }}
                  className="text-[10px] font-semibold text-ember-400 hover:text-ember-300 flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Send to bench
                </button>
              )}
            </div>

            {benchPlayers.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-slate-500 text-xs">
                <Check className="w-6 h-6 text-field-400 mb-1" />
                All squad players are on the pitch
              </div>
            ) : (
              <div className="space-y-1.5 overflow-y-auto pr-1 flex-1">
                {benchPlayers.map((p) => {
                  const isSel = selectedBenchId === p._id;
                  return (
                    <button
                      key={p._id}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        setDragPayload({ kind: 'bench', playerId: p._id });
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onClick={() => handleBenchClick(p._id)}
                      className={clsx(
                        'w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition-all',
                        isSel
                          ? 'bg-volt-400/15 border-volt-400/60 text-white'
                          : 'bg-pitch-800/80 border-white/5 hover:border-white/20 text-slate-200'
                      )}
                    >
                      {p.photo ? (
                        <img src={p.photo} alt="" className="w-8 h-8 rounded-lg object-cover flex-shrink-0" />
                      ) : (
                        <span
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold text-white flex-shrink-0"
                          style={{ backgroundColor: team?.primaryColor || '#334155' }}
                        >
                          {p.jerseyNumber ?? p.firstName?.[0] ?? '?'}
                        </span>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold truncate">
                          {p.firstName} {p.lastName}
                        </p>
                        <p className="text-[10px] text-slate-500 uppercase">
                          {p.position}{p.jerseyNumber != null ? ` · #${p.jerseyNumber}` : ''}
                        </p>
                      </div>
                      {isSel && <span className="text-[10px] font-bold text-volt-400">Pick slot</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-white/10">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            isLoading={saving}
            icon={<Save className="w-4 h-4" />}
            onClick={handleSave}
          >
            Save & Publish Lineup
          </Button>
        </div>
      </div>
    </Modal>
  );
};
