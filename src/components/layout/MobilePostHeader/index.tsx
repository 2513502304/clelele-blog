/**
 * MobilePostHeader Component
 *
 * Mobile-only header for post pages that shows current heading title
 * with progress circle and expandable TOC dropdown.
 */

import { animation } from '@constants/design-tokens';
import { useActiveHeading, useExpandedState, useHeadingClickHandler, useHeadingTree } from '@hooks/index';
import { useCurrentHeading } from '@hooks/useCurrentHeading';
import { usePrefersReducedMotion } from '@hooks/useMediaQuery';
import { useTranslation } from '@hooks/useTranslation';
import { motion } from 'motion/react';
import { HeadingTitle } from './HeadingTitle';
import { MobileTOCDropdown } from './MobileTOCDropdown';
import { ProgressCircle } from './ProgressCircle';

interface Props {
  logo: React.ReactNode;
  enableNumbering: boolean;
}

/** Only mounted while the article header fits the mobile breakpoint. */
export default function MobilePostHeader({ enableNumbering, logo }: Props) {
  const { t } = useTranslation();
  const shouldReduceMotion = usePrefersReducedMotion();

  const headings = useHeadingTree();
  const activeId = useActiveHeading();
  const currentHeading = useCurrentHeading({ headings, activeId });

  // Get expanded state for TOC accordion
  const { expandedIds, setExpandedIds } = useExpandedState({
    headings,
    activeId,
    defaultExpanded: false,
  });

  // Determine if we should show heading mode
  const showHeadingMode = headings.length > 0 && currentHeading !== null;

  // Handle heading click in TOC dropdown
  const handleHeadingClick = useHeadingClickHandler({ headings, setExpandedIds });

  return (
    <div className="flex w-full min-w-0 items-center justify-center">
      {/* A tab can replace its heading tree one frame before the observer
          reports the new active id. Never queue a logo exit ahead of it. */}
      {showHeadingMode ? (
        <motion.div
          key="heading-mode"
          className="flex w-full items-center justify-center"
          initial={shouldReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={shouldReduceMotion ? { duration: 0 } : animation.spring.gentle}
        >
          <MobileTOCDropdown
            headings={headings}
            activeId={activeId}
            expandedIds={expandedIds}
            onHeadingClick={handleHeadingClick}
            enableNumbering={enableNumbering}
            trigger={
              <button
                type="button"
                className="flex w-[max(11rem,calc(100vw-12rem))] max-w-full items-center gap-2.5 rounded-full bg-foreground/10 py-1 pr-3 pl-1.5 backdrop-blur-sm transition-colors hover:bg-foreground/20 max-[420px]:gap-[6px] max-[420px]:py-[3px] max-[420px]:pr-[8px] max-[420px]:pl-[4px]"
                aria-label={t('toc.expand')}
                aria-description={currentHeading.text}
              >
                {/* Progress circle - fixed size container */}
                <div className="relative shrink-0">
                  <ProgressCircle size={32} strokeWidth={2.5} reducedMotion={shouldReduceMotion} />
                </div>
                <div className="min-w-0 overflow-hidden">
                  <HeadingTitle heading={currentHeading} reducedMotion={shouldReduceMotion} />
                </div>
              </button>
            }
          />
        </motion.div>
      ) : (
        <motion.div
          key="logo-mode"
          initial={shouldReduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={shouldReduceMotion ? { duration: 0 } : animation.spring.gentle}
        >
          {logo}
        </motion.div>
      )}
    </div>
  );
}
