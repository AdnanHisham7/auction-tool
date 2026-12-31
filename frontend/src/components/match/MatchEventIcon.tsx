import React from 'react';
import {
  Target,
  Undo2,
  ArrowLeftRight,
  XCircle,
  Radio,
  Flag,
} from 'lucide-react';
import { clsx } from 'clsx';

export type MatchEventKind =
  | 'goal'
  | 'penalty_goal'
  | 'own_goal'
  | 'yellow_card'
  | 'red_card'
  | 'yellow_red_card'
  | 'substitution'
  | 'penalty_missed';

export interface MatchEventMeta {
  label: string;
  shortLabel: string;
  accent: string;
  bg: string;
  border: string;
  bannerGradient: string;
  headline: string;
}

export const MATCH_EVENT_META: Record<string, MatchEventMeta> = {
  goal: {
    label: 'Goal',
    shortLabel: 'Goal',
    accent: 'text-field-400',
    bg: 'bg-field-400/15',
    border: 'border-field-400/40',
    bannerGradient: 'from-emerald-600/95 via-field-500/95 to-volt-400/90',
    headline: 'GOAL!',
  },
  penalty_goal: {
    label: 'Penalty Goal',
    shortLabel: 'Pen Goal',
    accent: 'text-volt-400',
    bg: 'bg-volt-400/15',
    border: 'border-volt-400/40',
    bannerGradient: 'from-lime-600/95 via-volt-400/95 to-emerald-500/90',
    headline: 'PENALTY GOAL!',
  },
  own_goal: {
    label: 'Own Goal',
    shortLabel: 'Own Goal',
    accent: 'text-ember-400',
    bg: 'bg-ember-400/15',
    border: 'border-ember-400/40',
    bannerGradient: 'from-orange-700/95 via-ember-500/95 to-amber-500/90',
    headline: 'OWN GOAL',
  },
  yellow_card: {
    label: 'Yellow Card',
    shortLabel: 'Yellow',
    accent: 'text-amber-400',
    bg: 'bg-amber-400/15',
    border: 'border-amber-400/40',
    bannerGradient: 'from-amber-600/95 via-yellow-400/95 to-amber-500/90',
    headline: 'YELLOW CARD',
  },
  red_card: {
    label: 'Red Card',
    shortLabel: 'Red',
    accent: 'text-red-400',
    bg: 'bg-red-500/15',
    border: 'border-red-500/40',
    bannerGradient: 'from-red-800/95 via-red-600/95 to-rose-600/90',
    headline: 'RED CARD',
  },
  yellow_red_card: {
    label: '2nd Yellow (Red)',
    shortLabel: '2nd Yellow',
    accent: 'text-red-400',
    bg: 'bg-red-500/15',
    border: 'border-red-500/40',
    bannerGradient: 'from-amber-600/95 via-red-600/95 to-red-800/95',
    headline: 'SECOND YELLOW — RED',
  },
  substitution: {
    label: 'Substitution',
    shortLabel: 'Sub',
    accent: 'text-ice-400',
    bg: 'bg-ice-400/15',
    border: 'border-ice-400/40',
    bannerGradient: 'from-sky-700/95 via-ice-500/95 to-emerald-500/90',
    headline: 'SUBSTITUTION',
  },
  penalty_missed: {
    label: 'Penalty Missed',
    shortLabel: 'Pen Miss',
    accent: 'text-rose-400',
    bg: 'bg-rose-500/15',
    border: 'border-rose-500/40',
    bannerGradient: 'from-slate-800/95 via-rose-800/95 to-slate-900/95',
    headline: 'PENALTY MISSED',
  },
  match_live: {
    label: 'Kick Off',
    shortLabel: 'Live',
    accent: 'text-red-400',
    bg: 'bg-red-500/15',
    border: 'border-red-500/40',
    bannerGradient: 'from-red-700/95 via-ember-500/95 to-red-800/95',
    headline: 'KICK OFF',
  },
  match_completed: {
    label: 'Full Time',
    shortLabel: 'FT',
    accent: 'text-gold-400',
    bg: 'bg-gold-400/15',
    border: 'border-gold-400/40',
    bannerGradient: 'from-pitch-800/95 via-slate-700/95 to-pitch-900/95',
    headline: 'FULL TIME',
  },
};

/** Clean geometric football SVG (no emoji dependency). */
export const FootballIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9.5" />
    <polygon points="12,7.2 16.2,10.2 14.6,15.1 9.4,15.1 7.8,10.2" fill="currentColor" fillOpacity="0.22" />
    <line x1="12" y1="2.5" x2="12" y2="7.2" />
    <line x1="21" y1="9" x2="16.2" y2="10.2" />
    <line x1="17.8" y1="19.5" x2="14.6" y2="15.1" />
    <line x1="6.2" y1="19.5" x2="9.4" y2="15.1" />
    <line x1="3" y1="9" x2="7.8" y2="10.2" />
  </svg>
);

export const MatchEventIcon: React.FC<{
  type: string;
  className?: string;
}> = ({ type, className = 'w-4 h-4' }) => {
  switch (type) {
    case 'goal':
      return <FootballIcon className={clsx(className, 'text-field-400')} />;
    case 'penalty_goal':
      return <Target className={clsx(className, 'text-volt-400')} />;
    case 'own_goal':
      return <Undo2 className={clsx(className, 'text-ember-400')} />;
    case 'yellow_card':
      return (
        <span
          className={clsx(
            'inline-block rounded-[3px] bg-amber-400 shadow-sm shadow-amber-400/40 ring-1 ring-amber-200/40 flex-shrink-0',
            className.includes('w-6') ? 'w-4 h-5' : className.includes('w-5') ? 'w-3.5 h-4' : 'w-2.5 h-3.5'
          )}
          aria-label="Yellow card"
        />
      );
    case 'red_card':
      return (
        <span
          className={clsx(
            'inline-block rounded-[3px] bg-red-500 shadow-sm shadow-red-500/40 ring-1 ring-red-300/40 flex-shrink-0',
            className.includes('w-6') ? 'w-4 h-5' : className.includes('w-5') ? 'w-3.5 h-4' : 'w-2.5 h-3.5'
          )}
          aria-label="Red card"
        />
      );
    case 'yellow_red_card':
      return (
        <span className="relative inline-flex items-center justify-center w-4 h-4 flex-shrink-0" aria-label="Second yellow card">
          <span className="absolute -left-0.5 -top-0.5 w-2.5 h-3.5 rounded-[2px] bg-amber-400 ring-1 ring-black/40 -rotate-12" />
          <span className="absolute right-0 bottom-0 w-2.5 h-3.5 rounded-[2px] bg-red-500 ring-1 ring-black/40 rotate-6" />
        </span>
      );
    case 'substitution':
      return <ArrowLeftRight className={clsx(className, 'text-ice-400')} />;
    case 'penalty_missed':
      return <XCircle className={clsx(className, 'text-rose-400')} />;
    case 'match_live':
      return <Radio className={clsx(className, 'text-red-400')} />;
    case 'match_completed':
      return <Flag className={clsx(className, 'text-gold-400')} />;
    default:
      return <FootballIcon className={clsx(className, 'text-slate-400')} />;
  }
};
