/**
 * FloatingGroup Component
 *
 * Floating action buttons for navigation and utilities.
 * - Scroll to top/bottom
 * - Christmas effects toggle
 * - Expand/collapse toggle
 */

import { bgmConfig, christmasConfig } from '@constants/site-config';
import { useIsMounted } from '@hooks/useIsMounted';
import { useIsMobile, usePrefersReducedMotion } from '@hooks/useMediaQuery';
import { pageScroll } from '@hooks/useScrollTrigger';
import { useTranslation } from '@hooks/useTranslation';
import { cn } from '@lib/utils';
import { useStore } from '@nanostores/react';
import { $bgmPanelOpen, toggleBgmPanel } from '@store/bgm';
import { christmasEnabled, disableChristmasCompletely, enableChristmas, initChristmasState } from '@store/christmas';
import { $isDrawerOpen } from '@store/modal';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import {
  RiArrowDownSLine,
  RiArrowUpSLine,
  RiCloseLargeFill,
  RiMagicFill,
  RiMusic2Fill,
  RiMusic2Line,
  RiSnowyFill,
  RiSnowyLine,
} from 'react-icons/ri';
import ThemeSettings from '../theme/ThemeSettings';

interface FloatingButtonProps {
  onClick: () => void;
  ariaLabel: string;
  title: string;
  children: React.ReactNode;
  className?: string;
  bgmOpen?: boolean;
  expanded?: boolean;
}

function FloatingButton({ onClick, ariaLabel, title, children, className, bgmOpen, expanded }: FloatingButtonProps) {
  const isMounted = useIsMounted();

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('glass-surface glass-float rounded-full p-2', className)}
      aria-label={ariaLabel}
      title={isMounted ? title : undefined}
      data-tooltip-placement="left"
      data-tooltip-interactive="false"
      data-bgm-toggle={bgmOpen === undefined ? undefined : ''}
      aria-haspopup={bgmOpen === undefined ? undefined : 'dialog'}
      data-toolbar-toggle={expanded === undefined ? undefined : ''}
      aria-expanded={expanded ?? bgmOpen}
      aria-controls={expanded === undefined ? undefined : 'floating-tools'}
    >
      {children}
    </button>
  );
}

function subscribeToReading(callback: () => void) {
  window.addEventListener('reading-change', callback);
  return () => window.removeEventListener('reading-change', callback);
}

const toolbarMode = () => document.documentElement.dataset.readingToolbar ?? 'expanded';
const reduceEffects = () => document.documentElement.dataset.readingMotion === 'reduced';

/** A little travel filters out touch jitter. A shorter reverse gesture brings the buttons back quickly. */
function useQuietTools(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const page = document.body;
    let anchor = Math.max(0, window.scrollY);
    let tucked = false;
    let last = anchor;
    const update = () => {
      const y = Math.max(0, window.scrollY);
      const reading = y > 96 && y + window.innerHeight < document.documentElement.scrollHeight - 48;
      // A taller viewport can expose the footer without moving the document.
      // Only scroll travel can hide the tools, but either event can reveal them.
      if (y === last && (reading || !tucked)) return;
      last = y;
      const hide = reading && (tucked ? y > anchor - 8 : y >= anchor + 24);
      if (hide !== tucked) {
        tucked = hide;
        page.toggleAttribute('data-quiet-tools', tucked);
        anchor = y;
      } else {
        anchor = tucked ? Math.max(anchor, y) : Math.min(anchor, y);
      }
    };
    const unsubscribe = pageScroll.subscribe(update);
    window.addEventListener('resize', update);
    return () => {
      unsubscribe();
      window.removeEventListener('resize', update);
      page.removeAttribute('data-quiet-tools');
    };
  }, [enabled]);
}

function initiallyOpen(toolbar: string, foldOnPhone: boolean) {
  return toolbar !== 'compact' && toolbar !== 'auto' && !foldOnPhone;
}

export default function FloatingGroup() {
  const { t } = useTranslation();
  const toolbar = useSyncExternalStore(subscribeToReading, toolbarMode, () => 'expanded');
  const reduceThemeMotion = useSyncExternalStore(subscribeToReading, reduceEffects, () => false);
  const reduceMotion = usePrefersReducedMotion() || reduceThemeMotion;
  const mobile = useIsMobile();
  const foldOnPhone = toolbar === 'mobile' && mobile;
  const [expanded, setExpanded] = useState(initiallyOpen(toolbar, foldOnPhone));
  const [editing, setEditing] = useState(false);
  // The panel must stay usable when the reader selects a folded toolbar.
  const isExpanded = expanded || editing;
  // A resize or a preference in another tab can fold the group without a
  // click. Move focus before the tools become inert, leaving the page and
  // the open settings portal alone. Editing itself must not reset manual toggles.
  const beforeFold = useEffectEvent(() => {
    if (!editing && document.getElementById('floating-tools')?.contains(document.activeElement)) {
      document.querySelector<HTMLButtonElement>('[data-toolbar-toggle]')?.focus({ preventScroll: true });
    }
  });
  useEffect(() => {
    const expand = initiallyOpen(toolbar, foldOnPhone);
    if (!expand) beforeFold();
    setExpanded(expand);
  }, [toolbar, foldOnPhone]);
  const isDrawerOpen = useStore($isDrawerOpen);
  const isChristmasEnabled = useStore(christmasEnabled);
  const isBgmPanelOpen = useStore($bgmPanelOpen);
  useQuietTools(toolbar === 'auto' && !isExpanded && !isDrawerOpen && !isBgmPanelOpen);

  const SnowIcon = isChristmasEnabled ? RiSnowyFill : RiSnowyLine;
  const MusicIcon = isBgmPanelOpen ? RiMusic2Fill : RiMusic2Line;
  const ToggleIcon = isExpanded ? RiCloseLargeFill : RiMagicFill;

  // Initialize christmas state on mount
  useEffect(() => {
    initChristmasState();
  }, []);

  const behavior = reduceMotion ? 'instant' : 'smooth';
  const scrollToTop = () => window.scrollTo({ top: 0, behavior });

  const scrollToBottom = () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior });

  const toggleChristmas = () => {
    if (christmasEnabled.get()) {
      disableChristmasCompletely();
    } else {
      enableChristmas();
    }
  };

  function toggleExpand() {
    setEditing(false);
    setExpanded(!isExpanded);
  }

  function toggleSettings() {
    if (editing) {
      const selector = expanded ? '[data-appearance-toggle]' : '[data-toolbar-toggle]';
      document.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll: true });
    }
    setEditing(!editing);
  }

  // Hide when drawer is open
  const isHidden = isDrawerOpen;

  return (
    <motion.div
      className="fixed right-4 bottom-4 z-50 flex flex-col gap-2 text-primary"
      data-floating-group
      data-live2d-exclusion
      inert={isHidden}
      animate={{
        x: isHidden ? 200 : 0,
        opacity: isHidden ? 0 : 1,
      }}
      transition={{ duration: reduceMotion ? 0 : 0.3, ease: 'easeInOut' }}
    >
      <div id="floating-tools" className="contents" inert={!isExpanded}>
        <AnimatePresence>
          {isExpanded && (
            <motion.div
              className="flex flex-col gap-2"
              initial={reduceMotion ? false : { y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 50, opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.15, ease: 'easeInOut' }}
            >
              <ThemeSettings open={editing} onToggle={toggleSettings} />
              {christmasConfig.enabled && (
                <FloatingButton onClick={toggleChristmas} ariaLabel={t('floating.christmas')} title={t('floating.christmas')}>
                  <SnowIcon aria-hidden="true" className="h-5 w-5" />
                </FloatingButton>
              )}
              {bgmConfig.enabled && bgmConfig.audio.length > 0 && (
                <FloatingButton
                  onClick={toggleBgmPanel}
                  ariaLabel={t('floating.bgm')}
                  title={t('floating.bgm')}
                  bgmOpen={isBgmPanelOpen}
                >
                  <MusicIcon aria-hidden="true" className="h-5 w-5" />
                </FloatingButton>
              )}
              <FloatingButton onClick={scrollToTop} ariaLabel={t('floating.backToTop')} title={t('floating.backToTop')}>
                <RiArrowUpSLine aria-hidden="true" className="h-5 w-5" />
              </FloatingButton>
              <FloatingButton
                onClick={scrollToBottom}
                ariaLabel={t('floating.scrollToBottom')}
                title={t('floating.scrollToBottom')}
              >
                <RiArrowDownSLine aria-hidden="true" className="h-5 w-5" />
              </FloatingButton>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <FloatingButton
        onClick={toggleExpand}
        expanded={isExpanded}
        ariaLabel={t('floating.toggleToolbar')}
        title={t('floating.toggleToolbar')}
        className="size-9 flex-center"
      >
        <ToggleIcon aria-hidden="true" className="size-4" />
      </FloatingButton>
    </motion.div>
  );
}
