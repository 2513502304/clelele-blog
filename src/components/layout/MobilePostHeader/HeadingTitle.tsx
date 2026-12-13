/**
 * HeadingTitle Component
 *
 * Displays the current heading text with animated transitions.
 * Uses bottom-to-top animation when heading changes.
 */

import type { CurrentHeading } from '@hooks/useCurrentHeading';
import { motion } from 'motion/react';

interface HeadingTitleProps {
  /** Current heading info */
  heading: CurrentHeading;
  reducedMotion: boolean;
  /** Additional CSS classes */
  className?: string;
}

export function HeadingTitle({ heading, reducedMotion, className }: HeadingTitleProps) {
  return (
    <motion.span
      key={heading.id}
      className={`block truncate font-medium text-sm ${className || ''}`}
      initial={reducedMotion ? false : { opacity: 0, y: 12, filter: 'blur(3px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : {
              default: { type: 'spring', stiffness: 400, damping: 30 },
              filter: { type: 'tween', duration: 0.2, ease: 'easeOut' },
            }
      }
    >
      {heading.text}
    </motion.span>
  );
}
