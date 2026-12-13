/**
 * CodeBlockFullscreen Component
 *
 * A fullscreen code viewer dialog with syntax highlighting and copy functionality.
 * Uses the unified modal store for state management.
 */

import { CopyButton } from '@components/markdown/shared/CopyButton';
import { MacToolbar } from '@components/markdown/shared/MacToolbar';
import { FloatingFocusManager, FloatingPortal, useFloating, useInteractions, useRole } from '@floating-ui/react';
import { useLive2DAwareDismiss } from '@hooks/useLive2DAwareDismiss';
import { useCodeWrapping, usePrefersReducedMotion } from '@hooks/useMediaQuery';
import { useTranslation } from '@hooks/useTranslation';
import { cn } from '@lib/utils';
import { useStore } from '@nanostores/react';
import { $codeFullscreenData, type CodeBlockData, closeModal } from '@store/modal';
import { AnimatePresence, motion } from 'motion/react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RiTextWrap } from 'react-icons/ri';
import './code-tools.css';
import { onViewerMount } from './viewer-pending';

/**
 * Parse inline style string to React CSSProperties
 */
function parseInlineStyles(styleString: string): React.CSSProperties {
  if (!styleString) return {};

  const styles: Record<string, string> = {};
  const declarations = styleString.split(';').filter((s) => s.trim());

  for (const declaration of declarations) {
    const colonIndex = declaration.indexOf(':');
    if (colonIndex === -1) continue;

    const property = declaration.slice(0, colonIndex).trim();
    const value = declaration.slice(colonIndex + 1).trim();
    if (!property || !value) continue;

    const camelProperty = property.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    styles[camelProperty] = value;
  }

  return styles as React.CSSProperties;
}

/** Shiki emits one span per source line. Find the visible line without
 * measuring the whole listing or doing any work during normal scrolling. */
function firstVisibleLine(view: HTMLElement) {
  if (view.scrollTop <= 0) return;
  const lines = view.querySelectorAll('code > .line');
  const edge = view.getBoundingClientRect().top;
  let start = 0;
  let end = lines.length;
  while (start < end) {
    const mid = Math.floor((start + end) / 2);
    if (lines[mid].getBoundingClientRect().bottom <= edge) start = mid + 1;
    else end = mid;
  }
  const line = lines[start];
  // A single wrapped token can be taller than the viewport. Pin its start
  // to the top when collapsing it back to one line.
  if (line) return { line, offset: Math.max(0, line.getBoundingClientRect().top - edge) };
}

/** A temporary override belongs to this open listing only. Closing it
 * restores the current reading preference, including a change in another tab. */
function Listing({ data }: { data: CodeBlockData }) {
  const { t } = useTranslation();
  const preferred = useCodeWrapping();
  const [override, setOverride] = useState<boolean>();
  const wrapped = override ?? preferred;
  const view = useRef<HTMLDivElement>(null);
  const anchor = useRef<ReturnType<typeof firstVisibleLine>>(undefined);
  // Reuse the highlighted nodes (including the line above) across reflows.
  const markup = useMemo(() => ({ __html: data.codeHTML }), [data.codeHTML]);
  function toggle() {
    if (view.current) anchor.current = firstVisibleLine(view.current);
    setOverride(!wrapped);
  }
  useLayoutEffect(() => {
    const saved = anchor.current;
    anchor.current = undefined;
    if (!saved || !view.current || !saved.line.isConnected) return;
    const offset = saved.line.getBoundingClientRect().top - view.current.getBoundingClientRect().top;
    view.current.scrollTop += offset - saved.offset;
  });

  return (
    <>
      <MacToolbar className="code-tools" language={data.language} onClose={closeModal}>
        <button
          type="button"
          aria-label={t('code.wrapLines')}
          title={t('code.wrapLines')}
          aria-pressed={wrapped}
          onClick={toggle}
          className="code-viewer-wrap flex h-8 min-w-8 items-center justify-center gap-2 rounded-md px-2 text-muted-foreground text-sm hover:bg-accent aria-pressed:bg-primary/10 aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-primary/40 aria-pressed:ring-inset"
        >
          <RiTextWrap aria-hidden="true" className="size-4" />
          <span>{t('code.wrapLines')}</span>
        </button>
        <CopyButton text={data.code} showLabel className="code-viewer-copy" />
      </MacToolbar>
      <div ref={view} className="scroll-feather-mask flex-1 overflow-auto">
        <pre className={cn(data.preClassName, 'p-4')} style={parseInlineStyles(data.preStyle)}>
          <code
            className={cn(data.codeClassName, wrapped && 'whitespace-pre-wrap [overflow-wrap:anywhere]')}
            // biome-ignore lint/security/noDangerouslySetInnerHtml: Shiki source from the existing code block
            dangerouslySetInnerHTML={markup}
          />
        </pre>
      </div>
    </>
  );
}

export default function CodeBlockFullscreen() {
  const { t } = useTranslation();
  const reduced = usePrefersReducedMotion();
  const data = useStore($codeFullscreenData);
  const isOpen = data !== null;

  const { refs, context } = useFloating({
    open: isOpen,
    onOpenChange: (open) => {
      if (!open) closeModal();
    },
  });
  const { dismiss, getInsideElements } = useLive2DAwareDismiss(context);
  const role = useRole(context, { role: 'dialog' });
  const { getFloatingProps } = useInteractions([dismiss, role]);

  if (!data) return null;

  return (
    <FloatingPortal>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            ref={onViewerMount}
            className="fixed inset-0 z-40"
            initial={reduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.2 }}
          >
            <div className="fixed inset-0 bg-black/80 backdrop-blur-sm" />
            <FloatingFocusManager context={context} getInsideElements={getInsideElements}>
              <div className="fixed inset-0 z-50 grid place-items-center px-4">
                <motion.div
                  ref={refs.setFloating}
                  className="relative flex h-[80vh] w-[90vw] max-w-6xl flex-col overflow-hidden overscroll-none rounded-xl bg-background shadow-2xl md:max-w-[90vw]"
                  initial={reduced ? false : { opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: reduced ? 0 : 0.2 }}
                  {...getFloatingProps({ 'aria-label': t('code.fullscreen') })}
                >
                  <Listing data={data} />
                </motion.div>
              </div>
            </FloatingFocusManager>
          </motion.div>
        )}
      </AnimatePresence>
    </FloatingPortal>
  );
}
