/**
 * Lightweight Web Audio API broadcast sound synthesizer for live match banners.
 * Zero external audio files required; gracefully no-ops when autoplay is blocked or muted.
 */

const MUTE_KEY = 'noxphere_live_sound_muted';

export const isLiveSoundMuted = (): boolean => {
  try {
    return localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
};

export const setLiveSoundMuted = (muted: boolean): void => {
  try {
    localStorage.setItem(MUTE_KEY, String(muted));
  } catch {
    // ignore storage errors
  }
};

let sharedCtx: AudioContext | null = null;

const getAudioContext = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) sharedCtx = new AudioCtx();
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
};

/** Unlock audio on first user interaction so subsequent live socket alerts play cleanly. */
export const unlockLiveSound = (): void => {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
};

const playTone = (
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  options: { type?: OscillatorType; volume?: number; freqEnd?: number } = {}
) => {
  const { type = 'sine', volume = 0.14, freqEnd } = options;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.025, duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
};

const playWhistle = (
  ctx: AudioContext,
  startOffset: number,
  duration: number,
  volume = 0.09
) => {
  const now = ctx.currentTime + startOffset;
  const carrier = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  const gain = ctx.createGain();

  carrier.type = 'sine';
  carrier.frequency.setValueAtTime(2850, now);

  // Subtle pea-whistle trill
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(34, now);
  lfoGain.gain.setValueAtTime(95, now);
  lfo.connect(lfoGain);
  lfoGain.connect(carrier.frequency);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.02);
  gain.gain.setValueAtTime(volume, now + Math.max(0.04, duration - 0.05));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  carrier.connect(gain);
  gain.connect(ctx.destination);

  carrier.start(now);
  lfo.start(now);
  carrier.stop(now + duration + 0.02);
  lfo.stop(now + duration + 0.02);
};

export const playLiveEventSound = async (type: string): Promise<void> => {
  if (isLiveSoundMuted()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') return;

    switch (type) {
      case 'goal':
      case 'penalty_goal':
        // Bright ascending stadium fanfare chord (C5 -> E5 -> G5 -> C6)
        playTone(ctx, 523.25, 0.0, 0.45, { type: 'triangle', volume: 0.28 });
        playTone(ctx, 659.25, 0.09, 0.45, { type: 'triangle', volume: 0.28 });
        playTone(ctx, 783.99, 0.18, 0.55, { type: 'triangle', volume: 0.3 });
        playTone(ctx, 1046.5, 0.27, 0.8, { type: 'sine', volume: 0.26 });
        // Warm sub-bass hit
        playTone(ctx, 130.81, 0.0, 0.55, { type: 'sine', volume: 0.32, freqEnd: 98 });
        break;

      case 'own_goal':
        // Descending two-note alert
        playTone(ctx, 392.0, 0.0, 0.28, { type: 'triangle', volume: 0.26, freqEnd: 330 });
        playTone(ctx, 293.66, 0.22, 0.45, { type: 'triangle', volume: 0.24, freqEnd: 246 });
        break;

      case 'yellow_card':
        // Crisp single short whistle blip + tap
        playWhistle(ctx, 0.0, 0.22, 0.16);
        playTone(ctx, 880, 0.02, 0.14, { type: 'sine', volume: 0.14 });
        break;

      case 'red_card':
      case 'yellow_red_card':
        // Dramatic double whistle + low impact thud
        playWhistle(ctx, 0.0, 0.18, 0.18);
        playWhistle(ctx, 0.24, 0.36, 0.2);
        playTone(ctx, 146.83, 0.0, 0.55, { type: 'sawtooth', volume: 0.12, freqEnd: 73.42 });
        break;

      case 'substitution':
        // Clean modern two-note broadcast chime
        playTone(ctx, 587.33, 0.0, 0.24, { type: 'sine', volume: 0.24 });
        playTone(ctx, 880.0, 0.14, 0.36, { type: 'sine', volume: 0.22 });
        break;

      case 'penalty_missed':
        // Muted soft descending tone
        playTone(ctx, 330.0, 0.0, 0.26, { type: 'sine', volume: 0.22, freqEnd: 261.63 });
        playTone(ctx, 220.0, 0.2, 0.42, { type: 'sine', volume: 0.2, freqEnd: 174.61 });
        break;

      case 'match_live':
        // Classic kickoff whistle
        playWhistle(ctx, 0.0, 0.5, 0.18);
        break;

      case 'match_completed':
        // Classic three-burst full-time whistle
        playWhistle(ctx, 0.0, 0.2, 0.17);
        playWhistle(ctx, 0.26, 0.2, 0.17);
        playWhistle(ctx, 0.52, 0.65, 0.2);
        break;

      default:
        playTone(ctx, 659.25, 0.0, 0.24, { type: 'sine', volume: 0.2 });
        break;
    }
  } catch {
    // silently ignore autoplay or audio errors
  }
};
