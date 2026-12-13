/**
 * Dialog Component
 *
 * A modal dialog component built on Radix UI Dialog primitives.
 * Features animated overlay and content with Motion library.
 *
 * @example
 * ```tsx
 * <Dialog open={isOpen} onOpenChange={setIsOpen}>
 *   <DialogTrigger asChild>
 *     <Button>Open Dialog</Button>
 *   </DialogTrigger>
 *   <DialogContent>
 *     <DialogHeader>
 *       <DialogTitle>Title</DialogTitle>
 *       <DialogDescription>Description</DialogDescription>
 *     </DialogHeader>
 *     <p>Content goes here</p>
 *   </DialogContent>
 * </Dialog>
 * ```
 */

import { animation } from '@constants/design-tokens';
import { useTranslation } from '@hooks/useTranslation';
import { cn } from '@lib/utils';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { registerPageOverlay } from '@store/page-activity';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type React from 'react';
import { createContext, forwardRef, useCallback, useContext, useEffect, useState } from 'react';

// Context for animation state and open state
interface DialogContextValue {
  isOpen: boolean;
  isAnimating: boolean;
  setIsAnimating: (v: boolean) => void;
}

const DialogContext = createContext<DialogContextValue | null>(null);

// Root Dialog component with animation state management
interface DialogProps extends DialogPrimitive.DialogProps {
  children: React.ReactNode;
  /** Only the studio moves the active Live2D surface inside the dialog. */
  keepLive2DActive?: boolean;
}

function Dialog({ children, open, onOpenChange, keepLive2DActive = false, ...props }: DialogProps) {
  const [isAnimating, setIsAnimating] = useState(false);
  useEffect(() => {
    if (open && props.modal !== false) return registerPageOverlay(keepLive2DActive);
  }, [open, props.modal, keepLive2DActive]);

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen && isAnimating) return;
      onOpenChange?.(nextOpen);
    },
    [isAnimating, onOpenChange],
  );

  return (
    <DialogContext.Provider value={{ isOpen: !!open, isAnimating, setIsAnimating }}>
      <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange} {...props}>
        {children}
      </DialogPrimitive.Root>
    </DialogContext.Provider>
  );
}

Dialog.displayName = 'Dialog';

// Trigger
const DialogTrigger = DialogPrimitive.Trigger;

// Portal
const DialogPortal = DialogPrimitive.Portal;

// Close button
const DialogClose = DialogPrimitive.Close;

// Subscribe to locale changes only while a dismissible dialog is mounted.
function DialogCloseLabel() {
  const { t } = useTranslation();
  return <span className="sr-only">{t('common.close')}</span>;
}

// Overlay with animation
const DialogOverlay = forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay ref={ref} className={cn('fixed inset-0 z-50 bg-black/80', className)} {...props} />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

// Content with animation
interface DialogContentProps extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  showClose?: boolean;
  /** Large image management forms can skip composited opacity layers during opening/closing. */
  animated?: boolean;
  overlayClassName?: string;
  /**
   * 长文本等内部滚动场景使用稳定坐标与淡入动画。默认的缩放动画会让 Dialog 在动画结束后仍处于
   * transform 合成层，部分浏览器滚动大段文字时会持续重新栅格化，表现为滚轮卡顿。
   */
  stableScroll?: boolean;
}

const DialogContent = forwardRef<React.ComponentRef<typeof DialogPrimitive.Content>, DialogContentProps>(
  ({ className, children, showClose = true, overlayClassName, stableScroll = false, animated = true, ...props }, ref) => {
    const context = useContext(DialogContext);
    const isOpen = context?.isOpen ?? false;
    const reducedMotion = useReducedMotion();
    const shouldAnimate = animated && !reducedMotion;

    return (
      <DialogPortal forceMount>
        <AnimatePresence mode="wait">
          {isOpen && (
            <motion.div
              key="dialog-overlay"
              initial={shouldAnimate ? { opacity: 0 } : false}
              animate={{ opacity: 1 }}
              exit={shouldAnimate ? { opacity: 0 } : undefined}
              transition={{ duration: shouldAnimate ? animation.duration.fast / 1000 : 0 }}
              onAnimationStart={() => context?.setIsAnimating(true)}
              onAnimationComplete={() => context?.setIsAnimating(false)}
            >
              <DialogOverlay className={overlayClassName} />
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {isOpen && (
            <DialogPrimitive.Content ref={ref} asChild {...props}>
              <motion.div
                key="dialog-content"
                className={cn(
                  'glass-surface fixed top-1/2 left-1/2 z-50 grid w-full max-w-lg gap-4 rounded-xl border bg-background p-6 shadow-lg',
                  'duration-200',
                  stableScroll && '[translate:-50%_-50%]',
                  className,
                )}
                initial={
                  !shouldAnimate ? false : stableScroll ? { opacity: 0 } : { opacity: 0, scale: 0.95, x: '-50%', y: '-48%' }
                }
                animate={stableScroll ? { opacity: 1 } : { opacity: 1, scale: 1, x: '-50%', y: '-50%' }}
                exit={
                  !shouldAnimate ? undefined : stableScroll ? { opacity: 0 } : { opacity: 0, scale: 0.95, x: '-50%', y: '-48%' }
                }
                transition={
                  !shouldAnimate
                    ? { duration: 0 }
                    : stableScroll
                      ? { duration: animation.duration.fast / 1000 }
                      : animation.spring.default
                }
              >
                {children}
                {showClose && (
                  <DialogPrimitive.Close className="absolute top-4 right-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground">
                    <svg
                      aria-hidden="true"
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                    <DialogCloseLabel />
                  </DialogPrimitive.Close>
                )}
              </motion.div>
            </DialogPrimitive.Content>
          )}
        </AnimatePresence>
      </DialogPortal>
    );
  },
);
DialogContent.displayName = DialogPrimitive.Content.displayName;

// Header
function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col space-y-1.5 text-center sm:text-left', className)} {...props} />;
}
DialogHeader.displayName = 'DialogHeader';

// Footer
function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2', className)} {...props} />;
}
DialogFooter.displayName = 'DialogFooter';

// Title
const DialogTitle = forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn('font-semibold text-lg leading-none tracking-tight', className)} {...props} />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

// Description
const DialogDescription = forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn('text-muted-foreground text-sm', className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
