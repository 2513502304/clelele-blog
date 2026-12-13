import { useIsMobile } from '@hooks/useMediaQuery';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { RiArrowDownSLine, RiArrowUpSLine, RiCheckboxMultipleLine, RiDraggable } from 'react-icons/ri';

/** Only mount during selection. Controls reuse the top toolbar's state without moving the page. */
export default function GallerySelectionDock({
  children,
  count,
  locale = 'en',
  inlineActions,
}: {
  children: ReactNode;
  count: number;
  locale?: string;
  /** Only pass a toolbar that offers every action in this dock. */
  inlineActions?: RefObject<HTMLElement | null>;
}) {
  const isMobile = useIsMobile();
  const dockRef = useRef<HTMLElement>(null);
  const drag = useRef<{ id: number; dx: number; dy: number; x: number; y: number; moved: boolean } | null>(null);
  const suppressDragClick = useRef(false);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    // A small movement threshold lets every button surface act as a drag handle without
    // consuming ordinary clicks. Native form inputs keep text selection and popup gestures.
    const move = (event: PointerEvent) => {
      const current = drag.current;
      if (!current || current.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > 5) current.moved = true;
      if (!current.moved) return;
      event.preventDefault();
      window.getSelection()?.removeAllRanges();
      setPosition({ x: event.clientX - current.dx, y: event.clientY - current.dy });
    };
    const finish = (event: PointerEvent | FocusEvent) => {
      if ('pointerId' in event && drag.current?.id !== event.pointerId) return;
      suppressDragClick.current = Boolean(drag.current?.moved);
      drag.current = null;
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', finish);
    };
  }, []);
  const [collapsedOverride, setCollapsedOverride] = useState<boolean | null>(null);
  // Follow viewport changes until the user explicitly chooses their preferred state.
  const collapsed = collapsedOverride ?? isMobile;
  const Arrow = collapsed ? RiArrowDownSLine : RiArrowUpSLine;
  const [inlineVisible, setInlineVisible] = useState(false);
  const automatic = isMobile && collapsedOverride === null && !position && Boolean(inlineActions);
  useEffect(() => {
    // Mobile already shows a live count and the same actions in the page.
    // Keep the floating copy for scrolling, manual placement and pair previews.
    const toolbar = inlineActions?.current;
    if (!automatic || !toolbar || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setInlineVisible(entry.intersectionRatio >= 0.999), {
      rootMargin: '-88px 0px -8px',
      threshold: 0.999,
    });
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, [automatic, inlineActions]);
  const zh = locale.startsWith('zh');
  const ja = locale.startsWith('ja');
  const countLabel = zh ? `已选择 ${count} 项` : ja ? `${count} 件選択中` : `${count} selected`;
  return (
    <aside
      ref={dockRef}
      onPointerDownCapture={(event) => {
        if (event.button !== 0 || drag.current) return;
        // A fresh press always owns its click, even immediately after a drag.
        suppressDragClick.current = false;
        const target = event.target as Element;
        // Only the handle suppresses native touch gestures. Keep action buttons
        // and the scrollable contents usable with a finger or stylus.
        if (event.pointerType !== 'mouse' && !target.closest('[data-gallery-dock-handle]')) return;
        if (target.closest('input,textarea,select,[contenteditable=true]')) return;
        const box = event.currentTarget.getBoundingClientRect();
        drag.current = {
          id: event.pointerId,
          dx: event.clientX - box.left,
          dy: event.clientY - box.top,
          x: event.clientX,
          y: event.clientY,
          moved: false,
        };
      }}
      onClickCapture={(event) => {
        if (suppressDragClick.current && event.detail > 0) {
          suppressDragClick.current = false;
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      style={
        position
          ? {
              // Percentages in translate track the dock itself. Expansion and
              // viewport changes clamp immediately without per-move layout reads.
              left: 0,
              top: 0,
              right: 'auto',
              bottom: 'auto',
              translate: `clamp(8px, ${position.x}px, 100vw - 100% - 8px) clamp(8px, ${position.y}px, 100dvh - 100% - 8px)`,
            }
          : undefined
      }
      data-gallery-selection-dock
      data-docked={!position || undefined}
      data-collapsed={collapsed || undefined}
      data-duplicate={(automatic && inlineVisible) || undefined}
      aria-label={zh ? '多选操作' : ja ? '選択操作' : 'Selection actions'}
      className="gallery-selection-dock glass-surface fixed top-1/2 right-20 z-40 max-h-[70dvh] w-60 max-w-[calc(100vw-6rem)] -translate-y-1/2 cursor-grab overflow-y-auto rounded-2xl border border-border p-3 shadow-xl active:cursor-grabbing max-[768px]:top-auto max-[768px]:right-16 max-[768px]:bottom-6 max-[768px]:max-h-[50dvh] max-[768px]:translate-y-0"
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          data-gallery-dock-handle
          aria-label={zh ? '拖动多选工具栏' : ja ? '選択ツールバーを移動' : 'Move selection toolbar'}
          title={zh ? '拖动调整位置，也可使用方向键' : ja ? 'ドラッグまたは矢印キーで移動' : 'Drag or use arrow keys to move'}
          className="flex size-8 shrink-0 cursor-grab touch-none select-none items-center justify-center rounded-lg text-muted-foreground hover:bg-muted active:cursor-grabbing"
          onKeyDown={(event) => {
            const delta = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key];
            const box = dockRef.current?.getBoundingClientRect();
            if (!delta || !box) return;
            event.preventDefault();
            setPosition({ x: box.left + delta[0], y: box.top + delta[1] });
          }}
        >
          <RiDraggable aria-hidden="true" className="size-5" />
        </button>
        <button
          type="button"
          aria-label={countLabel}
          aria-expanded={!collapsed}
          onClick={() => setCollapsedOverride(!collapsed)}
          className="flex min-h-10 min-w-0 flex-1 items-center gap-1.5 font-semibold text-sm"
        >
          <RiCheckboxMultipleLine aria-hidden="true" className="size-4 shrink-0 text-primary" />
          <span className="flex-1 text-balance text-left">{isMobile && zh ? `已选 ${count}` : countLabel}</span>
          <Arrow aria-hidden="true" className="size-4 shrink-0" />
        </button>
      </div>
      {!collapsed && (
        <div className="flex flex-col gap-2 border-border border-t pt-3 [&_button]:w-full [&_select]:w-full">{children}</div>
      )}
    </aside>
  );
}
