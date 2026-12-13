/** The global panel persists across Astro navigation. Load the audio runtime
 * on first open and keep it mounted even when its controls are dismissed. */
import { MediaSlot } from '@components/markdown/MediaSlot';
import { FloatingFocusManager, useDismiss, useFloating, useInteractions, useRole } from '@floating-ui/react';
import { usePrefersReducedMotion } from '@hooks/useMediaQuery';
import { useTranslation } from '@hooks/useTranslation';
import type { BgmAudioGroup } from '@lib/config/types';
import { useStore } from '@nanostores/react';
import { $bgmPanelOpen, closeBgmPanel } from '@store/bgm';
import { $isAnyModalOpen, $isDrawerOpen } from '@store/modal';
import { AnimatePresence, motion } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { RiCloseLine } from 'react-icons/ri';

interface GlobalBGMPlayerProps {
  audioGroups: BgmAudioGroup[];
  metingApi?: string;
}

export default function GlobalBGMPlayer({ audioGroups, metingApi }: GlobalBGMPlayerProps) {
  const { t } = useTranslation();
  const panelOpen = useStore($bgmPanelOpen);
  const isDrawerOpen = useStore($isDrawerOpen);
  const isAnyModalOpen = useStore($isAnyModalOpen);
  const visible = panelOpen && !isDrawerOpen && !isAnyModalOpen;
  const reduceMotion = usePrefersReducedMotion();
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  // A deferred initial focus can move Space's keyup from a song to Close.
  // Establish focus before paint, then respect the reader's next action.
  useLayoutEffect(() => {
    if (!visible) return;
    trigger.current = document.querySelector('[data-bgm-toggle]');
    closeButton.current?.focus({ preventScroll: true });
  }, [visible]);

  const { refs, context } = useFloating({
    open: visible,
    onOpenChange: (open) => {
      if (!open) closeBgmPanel();
    },
  });
  const dismiss = useDismiss(context, {
    outsidePressEvent: 'mousedown',
    // The toggle owns this press. Dismissing here would open it again on click.
    outsidePress: (event) => !(event.target as Element).closest('[data-bgm-toggle]'),
  });
  const role = useRole(context, { role: 'dialog' });
  const { getFloatingProps } = useInteractions([dismiss, role]);

  return (
    <>
      <AnimatePresence>
        {visible && (
          <FloatingFocusManager context={context} modal={false} initialFocus={-1} returnFocus={trigger}>
            <motion.div
              ref={refs.setFloating}
              {...getFloatingProps()}
              aria-label={t('floating.bgm')}
              data-live2d-exclusion
              className="bgm-window fixed right-16 bottom-20 z-40 w-[460px] max-w-[calc(100vw-5rem)]"
              initial={reduceMotion ? false : { opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              transition={{ duration: reduceMotion ? 0 : 0.2, ease: 'easeOut' }}
            >
              <button
                ref={closeButton}
                type="button"
                className="absolute top-2 right-2 z-10 grid size-8 place-items-center rounded-full bg-background/85 text-muted-foreground backdrop-blur-sm transition-colors hover:bg-background hover:text-foreground"
                onClick={closeBgmPanel}
                aria-label={t('audio.closePanel')}
              >
                <RiCloseLine aria-hidden="true" className="size-5" />
              </button>
              <div ref={setHost} className="bgm-panel overflow-y-auto overscroll-contain rounded-2xl shadow-xl" />
            </motion.div>
          </FloatingFocusManager>
        )}
      </AnimatePresence>
      <MediaSlot type="bgm" audioGroups={audioGroups} apiUrl={metingApi} panel={host} />
    </>
  );
}
