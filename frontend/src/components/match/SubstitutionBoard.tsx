import React from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { clsx } from 'clsx';
import { BRAND_EASE } from '../ui/Motion';

/**
 * 7-segment LED mask per character: [a, b, c, d, e, f, g]
 *  a = top, b = top-right, c = bottom-right, d = bottom,
 *  e = bottom-left, f = top-left, g = middle
 */
const SEGMENTS: Record<string, [number, number, number, number, number, number, number]> = {
  '0': [1, 1, 1, 1, 1, 1, 0],
  '1': [0, 1, 1, 0, 0, 0, 0],
  '2': [1, 1, 0, 1, 1, 0, 1],
  '3': [1, 1, 1, 1, 0, 0, 1],
  '4': [0, 1, 1, 0, 0, 1, 1],
  '5': [1, 0, 1, 1, 0, 1, 1],
  '6': [1, 0, 1, 1, 1, 1, 1],
  '7': [1, 1, 1, 0, 0, 0, 0],
  '8': [1, 1, 1, 1, 1, 1, 1],
  '9': [1, 1, 1, 1, 0, 1, 1],
  '-': [0, 0, 0, 0, 0, 0, 1],
  ' ': [0, 0, 0, 0, 0, 0, 0],
};

const SevenSegDigit: React.FC<{
  char: string;
  color: string;
  glow: string;
  dimColor: string;
  className?: string;
}> = ({ char, color, glow, dimColor, className }) => {
  const mask = SEGMENTS[char] || SEGMENTS[' '];
  const fill = (idx: number) => (mask[idx] ? color : dimColor);

  return (
    <svg
      viewBox="0 0 60 100"
      className={className}
      style={{
        filter: mask.some(Boolean) ? `drop-shadow(0 0 8px ${glow})` : undefined,
      }}
      aria-hidden="true"
    >
      {/* a (top) */}
      <polygon points="10,6 50,6 44,14 16,14" fill={fill(0)} rx="2" />
      {/* b (top-right) */}
      <polygon points="52,8 52,47 45,42 45,16" fill={fill(1)} />
      {/* c (bottom-right) */}
      <polygon points="52,53 52,92 45,84 45,58" fill={fill(2)} />
      {/* d (bottom) */}
      <polygon points="10,94 50,94 44,86 16,86" fill={fill(3)} />
      {/* e (bottom-left) */}
      <polygon points="8,53 8,92 15,84 15,58" fill={fill(4)} />
      {/* f (top-left) */}
      <polygon points="8,8 8,47 15,42 15,16" fill={fill(5)} />
      {/* g (middle) */}
      <polygon points="11,50 17,45 43,45 49,50 43,55 17,55" fill={fill(6)} />
    </svg>
  );
};

const LedNumber: React.FC<{
  value?: number | string | null;
  tone: 'red' | 'green';
  digitClassName?: string;
}> = ({ value, tone, digitClassName = 'w-11 h-20 sm:w-16 sm:h-28' }) => {
  const raw =
    value !== undefined && value !== null && String(value).trim() !== ''
      ? String(value).replace(/\D/g, '').slice(0, 2)
      : '--';
  const padded = raw.length === 1 ? ` ${raw}` : raw.padStart(2, ' ');

  const color = tone === 'red' ? '#ff2a2a' : '#00ff5e';
  const glow = tone === 'red' ? 'rgba(255,42,42,0.85)' : 'rgba(0,255,94,0.85)';
  const dimColor = tone === 'red' ? 'rgba(255,42,42,0.1)' : 'rgba(0,255,94,0.1)';

  return (
    <div className="flex items-center gap-1.5 sm:gap-2" aria-label={raw === '--' ? 'unassigned' : raw}>
      {padded.split('').map((ch, idx) => (
        <SevenSegDigit
          key={idx}
          char={ch}
          color={color}
          glow={glow}
          dimColor={dimColor}
          className={digitClassName}
        />
      ))}
    </div>
  );
};

export interface SubstitutionBoardProps {
  offName?: string;
  onName?: string;
  offNumber?: number | string | null;
  onNumber?: number | string | null;
  size?: 'hero' | 'banner';
}

/**
 * Authentic 4th Official Electronic Substitution Board.
 * Jersey numbers glow inside the board (LED red = OFF, green = ON),
 * while player names sit cleanly outside the board on left & right.
 */
export const SubstitutionBoard: React.FC<SubstitutionBoardProps> = ({
  offName = 'Player Off',
  onName = 'Player On',
  offNumber,
  onNumber,
  size = 'hero',
}) => {
  const isHero = size === 'hero';

  return (
    <div
      className={clsx(
        'w-full flex items-center justify-center',
        isHero ? 'flex-col lg:flex-row gap-6 lg:gap-10' : 'gap-3'
      )}
    >
      {/* LEFT — Player OFF (outside the board) */}
      <motion.div
        initial={{ opacity: 0, x: isHero ? -36 : -14 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.45, delay: 0.34, ease: BRAND_EASE }}
        className={clsx(
          'flex items-center gap-2.5 min-w-0',
          isHero
            ? 'order-2 lg:order-1 lg:flex-col lg:items-end lg:text-right lg:w-64'
            : 'flex-1 justify-end text-right'
        )}
      >
        <span
          className={clsx(
            'inline-flex items-center gap-1 rounded-full bg-red-600/25 border border-red-400/50 text-red-200 font-black uppercase tracking-widest shrink-0',
            isHero ? 'px-3 py-1 text-xs' : 'px-1.5 py-0.5 text-[9px]'
          )}
        >
          <ArrowDown className={isHero ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'} />
          OUT
        </span>
        <p
          className={clsx(
            'font-display font-bold text-white leading-tight truncate max-w-full',
            isHero ? 'text-2xl sm:text-3xl lg:text-4xl lg:whitespace-normal' : 'text-xs'
          )}
        >
          {offName}
        </p>
      </motion.div>

      {/* CENTER — Animated Electronic Referee Board */}
      <motion.div
        initial={{ y: isHero ? 120 : 32, rotate: -4, scale: 0.88, opacity: 0 }}
        animate={{ y: 0, rotate: 0, scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 170, damping: 16, mass: 0.9 }}
        className={clsx(
          'relative flex items-center shrink-0 select-none',
          isHero ? 'order-1 lg:order-2' : ''
        )}
      >
        {/* Left Rubber Handle */}
        <div
          className={clsx(
            'rounded-l-full bg-gradient-to-b from-zinc-700 via-zinc-900 to-zinc-800 border-y border-l border-white/15 shadow-lg',
            isHero ? 'w-4 sm:w-5 h-24 sm:h-32' : 'w-1.5 h-9'
          )}
        />

        {/* Matte Black Aluminum Board Housing */}
        <div
          className={clsx(
            'relative bg-gradient-to-b from-zinc-800 via-[#121417] to-[#0a0b0d] border-2 border-zinc-600/80 shadow-[0_28px_80px_rgba(0,0,0,0.75)] flex flex-col items-center',
            isHero ? 'rounded-2xl sm:rounded-3xl p-3 sm:p-5' : 'rounded-lg p-1.5 border'
          )}
        >
          {/* Tiny corner screws (hero only) */}
          {isHero && (
            <>
              <span className="absolute top-2 left-2 w-1.5 h-1.5 rounded-full bg-zinc-500/80 shadow-inner" />
              <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-zinc-500/80 shadow-inner" />
              <span className="absolute bottom-2 left-2 w-1.5 h-1.5 rounded-full bg-zinc-500/80 shadow-inner" />
              <span className="absolute bottom-2 right-2 w-1.5 h-1.5 rounded-full bg-zinc-500/80 shadow-inner" />
            </>
          )}

          {/* Top Power / Signal Strip */}
          {isHero && (
            <div className="flex items-center justify-between w-full px-2 pb-2">
              <span className="text-[9px] font-mono font-bold tracking-[0.25em] text-zinc-500 uppercase">
                OFFICIAL BOARD
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_6px_#ef4444]" />
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
              </span>
            </div>
          )}

          {/* Smoked Glass LED Matrix Display */}
          <div
            className={clsx(
              'relative overflow-hidden bg-[#060606] border border-zinc-700/80 shadow-inner flex items-center',
              isHero ? 'rounded-xl sm:rounded-2xl px-4 sm:px-7 py-3 sm:py-5 gap-4 sm:gap-7' : 'rounded px-2 py-1 gap-2'
            )}
          >
            {/* Subtle dotted LED matrix grid overlay */}
            <div
              className="absolute inset-0 pointer-events-none opacity-25"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(255,255,255,0.22) 1px, transparent 1px)',
                backgroundSize: isHero ? '6px 6px' : '3px 3px',
              }}
            />

            {/* Diagonal Glass Reflection */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(125deg, rgba(255,255,255,0.09) 0%, transparent 38%, transparent 100%)',
              }}
            />

            {/* RED OFF Digits */}
            <motion.div
              initial={{ opacity: 0.2 }}
              animate={{ opacity: [0.2, 1, 0.85, 1] }}
              transition={{ duration: 0.55, delay: 0.22 }}
              className="relative z-10 flex flex-col items-center gap-1"
            >
              <LedNumber
                value={offNumber}
                tone="red"
                digitClassName={isHero ? 'w-11 h-20 sm:w-16 sm:h-28 lg:w-20 lg:h-36' : 'w-4 h-7'}
              />
            </motion.div>

            {/* Center Divider Bar */}
            <div
              className={clsx(
                'relative z-10 bg-zinc-700/80 rounded-full shrink-0',
                isHero ? 'w-[2px] h-20 sm:h-28 lg:h-32' : 'w-px h-6'
              )}
            />

            {/* GREEN ON Digits */}
            <motion.div
              initial={{ opacity: 0.2 }}
              animate={{ opacity: [0.2, 1, 0.85, 1] }}
              transition={{ duration: 0.55, delay: 0.34 }}
              className="relative z-10 flex flex-col items-center gap-1"
            >
              <LedNumber
                value={onNumber}
                tone="green"
                digitClassName={isHero ? 'w-11 h-20 sm:w-16 sm:h-28 lg:w-20 lg:h-36' : 'w-4 h-7'}
              />
            </motion.div>
          </div>
        </div>

        {/* Right Rubber Handle */}
        <div
          className={clsx(
            'rounded-r-full bg-gradient-to-b from-zinc-700 via-zinc-900 to-zinc-800 border-y border-r border-white/15 shadow-lg',
            isHero ? 'w-4 sm:w-5 h-24 sm:h-32' : 'w-1.5 h-9'
          )}
        />
      </motion.div>

      {/* RIGHT — Player ON (outside the board) */}
      <motion.div
        initial={{ opacity: 0, x: isHero ? 36 : 14 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.45, delay: 0.42, ease: BRAND_EASE }}
        className={clsx(
          'flex items-center gap-2.5 min-w-0',
          isHero
            ? 'order-3 lg:flex-col lg:items-start lg:text-left lg:w-64'
            : 'flex-1 justify-start text-left'
        )}
      >
        <span
          className={clsx(
            'inline-flex items-center gap-1 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 font-black uppercase tracking-widest shrink-0',
            isHero ? 'px-3 py-1 text-xs' : 'px-1.5 py-0.5 text-[9px]'
          )}
        >
          <ArrowUp className={isHero ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'} />
          IN
        </span>
        <p
          className={clsx(
            'font-display font-bold text-white leading-tight truncate max-w-full',
            isHero ? 'text-2xl sm:text-3xl lg:text-4xl lg:whitespace-normal' : 'text-xs'
          )}
        >
          {onName}
        </p>
      </motion.div>
    </div>
  );
};
