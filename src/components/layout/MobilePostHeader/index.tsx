/**
 * MobilePostHeader Component
 *
 * Mobile-only header for post pages that shows current heading title
 * with progress circle and expandable TOC dropdown.
 */

import { animation } from '@constants/design-tokens';
import { useActiveHeading, useExpandedState, useHeadingClickHandler, useHeadingTree } from '@hooks/index';
import { useCurrentHeading } from '@hooks/useCurrentHeading';
import { useTranslation } from '@hooks/useTranslation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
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
  const shouldReduceMotion = useReducedMotion();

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
    <div className="flex items-center gap-2">
      <AnimatePresence mode="wait">
        {showHeadingMode ? (
          <motion.div
            key="heading-mode"
            className="flex items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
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
                  className="flex w-[calc(100vw-12rem)] items-center gap-2.5 rounded-full bg-foreground/10 py-1 pr-3 pl-1.5 backdrop-blur-sm transition-colors hover:bg-foreground/20"
                  aria-label={t('toc.expand')}
                >
                  {/* Progress circle - fixed size container */}
                  <div className="relative shrink-0">
                    <ProgressCircle size={32} strokeWidth={2.5} />
                  </div>
                  <div className="overflow-hidden">
                    <HeadingTitle heading={currentHeading} />
                  </div>
                </button>
              }
            />
          </motion.div>
        ) : (
          <motion.div
            key="logo-mode"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={shouldReduceMotion ? { duration: 0 } : animation.spring.gentle}
          >
            {logo}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
