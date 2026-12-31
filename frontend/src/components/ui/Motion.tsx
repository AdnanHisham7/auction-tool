import React, { useEffect, useRef, useState } from 'react';
import {
  motion,
  useScroll,
  useSpring,
  useInView,
  animate,
} from 'framer-motion';

/** Shared sports-broadcast ease-out curve (snappy start, smooth settle). */
export const BRAND_EASE = [0.22, 1, 0.36, 1] as const;

/** Thin top scroll progress indicator for long public pages. */
export const ScrollProgressBar: React.FC = () => {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001,
  });

  return (
    <motion.div
      style={{ scaleX }}
      className="fixed top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-volt-400 via-field-400 to-ice-400 origin-left z-[60] pointer-events-none"
      aria-hidden="true"
    />
  );
};

/**
 * Masked letter-by-letter or word-by-word headline reveal.
 * Renders cleanly with GPU transform + opacity only (no layout shift).
 */
export const RevealText: React.FC<{
  text: string;
  mode?: 'chars' | 'words';
  delay?: number;
  stagger?: number;
  duration?: number;
  className?: string;
}> = ({
  text,
  mode = 'chars',
  delay = 0.05,
  stagger = mode === 'chars' ? 0.028 : 0.065,
  duration = 0.55,
  className,
}) => {
  const tokens = mode === 'chars' ? Array.from(text) : text.split(' ');

  return (
    <span className={className} aria-label={text}>
      {tokens.map((token, idx) => (
        <span
          key={`${token}-${idx}`}
          className="inline-block overflow-hidden align-bottom pb-[0.06em] -mb-[0.06em]"
          aria-hidden="true"
        >
          <motion.span
            className="inline-block will-change-transform"
            initial={{ y: '105%', opacity: 0 }}
            animate={{ y: '0%', opacity: 1 }}
            transition={{
              duration,
              delay: delay + idx * stagger,
              ease: BRAND_EASE,
            }}
          >
            {token === ' ' ? '\u00A0' : token}
            {mode === 'words' && idx < tokens.length - 1 ? '\u00A0' : ''}
          </motion.span>
        </span>
      ))}
    </span>
  );
};

type Direction = 'up' | 'down' | 'left' | 'right' | 'none';

const directionOffset = (direction: Direction, distance: number) => {
  switch (direction) {
    case 'up':
      return { y: distance, x: 0 };
    case 'down':
      return { y: -distance, x: 0 };
    case 'left':
      return { x: distance, y: 0 };
    case 'right':
      return { x: -distance, y: 0 };
    default:
      return { x: 0, y: 0 };
  }
};

/** Smooth directional fade-in for mount or scroll-into-view blocks. */
export const FadeIn: React.FC<{
  children: React.ReactNode;
  direction?: Direction;
  distance?: number;
  delay?: number;
  duration?: number;
  inView?: boolean;
  className?: string;
}> = ({
  children,
  direction = 'up',
  distance = 18,
  delay = 0,
  duration = 0.5,
  inView = false,
  className,
}) => {
  const offset = directionOffset(direction, distance);

  if (inView) {
    return (
      <motion.div
        className={className}
        initial={{ opacity: 0, ...offset }}
        whileInView={{ opacity: 1, x: 0, y: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration, delay, ease: BRAND_EASE }}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, ...offset }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ duration, delay, ease: BRAND_EASE }}
    >
      {children}
    </motion.div>
  );
};

/** Parent stagger container for card grids and lists. */
export const StaggerGrid: React.FC<{
  children: React.ReactNode;
  stagger?: number;
  delay?: number;
  className?: string;
}> = ({ children, stagger = 0.055, delay = 0.04, className }) => (
  <motion.div
    className={className}
    initial="hidden"
    animate="show"
    variants={{
      hidden: {},
      show: {
        transition: {
          staggerChildren: stagger,
          delayChildren: delay,
        },
      },
    }}
  >
    {children}
  </motion.div>
);

/** Child item paired with StaggerGrid. */
export const StaggerItem: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <motion.div
    className={className}
    variants={{
      hidden: { opacity: 0, y: 20, scale: 0.97 },
      show: {
        opacity: 1,
        y: 0,
        scale: 1,
        transition: {
          duration: 0.48,
          ease: BRAND_EASE,
        },
      },
    }}
  >
    {children}
  </motion.div>
);

/** Animated numeric count-up for hero stats and KPI cards. */
export const CountUp: React.FC<{
  value: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}> = ({ value, duration = 0.85, prefix = '', suffix = '', className }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const isInView = useInView(ref, { once: true, amount: 0.2 });
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!isInView) return;
    const controls = animate(display, value, {
      duration,
      ease: BRAND_EASE,
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, isInView, duration]);

  return (
    <span ref={ref} className={className}>
      {prefix}
      {display.toLocaleString()}
      {suffix}
    </span>
  );
};

/** Subtle route-level page entrance used inside AppLayout. */
export const PageTransition: React.FC<{
  children: React.ReactNode;
  routeKey: string;
  className?: string;
}> = ({ children, routeKey, className }) => (
  <motion.div
    key={routeKey}
    className={className}
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.32, ease: BRAND_EASE }}
  >
    {children}
  </motion.div>
);
