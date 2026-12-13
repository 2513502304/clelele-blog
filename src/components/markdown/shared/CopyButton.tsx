/**
 * Copy button with animated checkmark feedback.
 * Uses useCopyToClipboard hook for state management.
 */

import { useCopyToClipboard } from '@hooks/useCopyToClipboard';
import { useTranslation } from '@hooks/useTranslation';
import { cn } from '@lib/utils';
import { RiErrorWarningLine, RiFileCopyLine } from 'react-icons/ri';
import { CheckIcon } from './icons';

interface CopyButtonProps {
  /** Resolve large sources on click, synchronously within the clipboard gesture. */
  text: string | (() => string);
  className?: string;
  showLabel?: boolean;
}

export function CopyButton({ text, className, showLabel }: CopyButtonProps) {
  const { copied, failed, copy } = useCopyToClipboard();
  const { t } = useTranslation();

  const label = copied ? t('common.copied') : t('common.copy');

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={() => copy(typeof text === 'function' ? text() : text)}
        className={cn(
          'flex items-center justify-center rounded-md text-muted-foreground transition-colors',
          'hover:bg-accent hover:text-accent-foreground active:scale-95',
          showLabel ? 'gap-2 px-3 py-1.5' : 'h-8 w-8',
          copied && 'text-primary',
          failed && 'text-destructive',
          className,
        )}
        aria-label={label}
        title={label}
      >
        {copied ? (
          <CheckIcon />
        ) : failed ? (
          <RiErrorWarningLine aria-hidden="true" className="size-4" />
        ) : (
          <RiFileCopyLine aria-hidden="true" className="size-4" />
        )}
        {showLabel && <span className="text-sm">{label}</span>}
      </button>
      <output
        className={
          failed
            ? 'absolute top-full right-0 z-10 w-max max-w-[min(65vw,14rem)] rounded-lg border bg-popover px-3 py-2 text-popover-foreground text-sm shadow-md'
            : 'sr-only'
        }
      >
        {failed ? t('common.copyFailed') : copied ? label : ''}
      </output>
    </span>
  );
}
