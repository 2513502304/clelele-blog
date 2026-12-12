/**
 * MobilePostHeader Component
 *
 * Mobile-only header for post pages that shows current heading title
 * with progress circle and expandable TOC dropdown.
 */

import { animation } from '@constants/design-tokens';
import { useActiveHeading, useExpandedState, useHeadingClickHandler, useHeadingTree, useIsTablet } from '@hooks/index';
import { useCurrentHeading } from '@hooks/useCurrentHeading';
import { useTranslation } from '@hooks/useTranslation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { HeadingTitle } from './HeadingTitle';
import { MobileTOCDropdown } from './MobileTOCDropdown';
import { ProgressCircle } from './ProgressCircle';

interface MobilePostHeaderProps {
  homeHref: string;
  /** Type of logo element to display */
  logoElement: 'image' | 'text';
  /** Text to display when logoElement is 'text' */
  logoText?: string;
  /** Optimized logo image URL shared with the desktop header. */
  logoSrc?: string;
  /** Whether to enable CSS counter numbering in TOC (default: true) */
  enableNumbering?: boolean;
}

function Logo({ homeHref, logoElement, logoSrc, logoText }: MobilePostHeaderProps) {
  return (
    <a href={homeHref} className="flex items-center gap-1">
      {logoElement === 'image' && logoSrc ? (
        <img src={logoSrc} alt="clelele" className="h-8 w-auto" width={89} height={32} />
      ) : (
        <span className="logo-text">{logoText}</span>
      )}
    </a>
  );
}

/** Astro hydrates on the first media match. Unmount observers again when a reader widens the window. */
export function MobilePostHeader(props: MobilePostHeaderProps) {
  return useIsTablet() ? <MobileHeadings {...props} /> : <Logo {...props} />;
}

function MobileHeadings({ enableNumbering = true, ...logo }: MobilePostHeaderProps) {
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
            <Logo {...logo} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
