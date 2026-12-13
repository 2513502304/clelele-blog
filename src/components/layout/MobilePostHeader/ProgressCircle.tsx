/**
 * ProgressCircle Component
 *
 * SVG circular progress indicator showing overall article scroll progress.
 * Uses Motion's useScroll for tracking and useSpring for smooth animation.
 */

import { useTranslation } from '@hooks/useTranslation';
import { motion, useMotionValueEvent, useScroll, useSpring } from 'motion/react';
import { useRef } from 'react';

interface ProgressCircleProps {
  reducedMotion: boolean;
  /** Circle size in pixels (default: 28) */
  size?: number;
  /** Stroke width in pixels (default: 2) */
  strokeWidth?: number;
  /** Additional CSS classes */
  className?: string;
}

export function ProgressCircle({ size = 28, strokeWidth = 2, className, reducedMotion }: ProgressCircleProps) {
  const { t } = useTranslation();
  const indicator = useRef<SVGSVGElement>(null);
  const { scrollYProgress } = useScroll();

  // Update only the integer percentage without rendering React on scroll.
  useMotionValueEvent(scrollYProgress, 'change', (value) => {
    const percent = String(Math.round(Math.min(1, Math.max(0, value)) * 100));
    const node = indicator.current;
    if (node && node.getAttribute('aria-valuenow') !== percent) node.setAttribute('aria-valuenow', percent);
  });

  const springProgress = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001,
  });

  // Apply spring smoothing unless user prefers reduced motion
  const progress = reducedMotion ? scrollYProgress : springProgress;

  const radius = (size - strokeWidth) / 2;
  const center = size / 2;

  return (
    <svg
      ref={indicator}
      width={size}
      height={size}
      className={className}
      aria-label={t('toc.progress')}
      aria-valuenow={0}
      role="progressbar"
      style={{ transform: 'rotate(-90deg)' }}
    >
      {/* Background circle (track) */}
      <circle
        cx={center}
        cy={center}
        r={radius}
        fill="transparent"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        className="opacity-20"
      />
      {/* Progress circle */}
      <motion.circle
        cx={center}
        cy={center}
        r={radius}
        fill="transparent"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        className="text-primary"
        style={{
          pathLength: progress,
        }}
      />
    </svg>
  );
}
