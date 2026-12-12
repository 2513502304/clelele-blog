/**
 * Toggle button between rendered diagram view and source code view.
 * Shared by mermaid and infographic toolbars.
 */

import { useTranslation } from '@hooks/useTranslation';
import { cn } from '@lib/utils';
import { RiBarChartBoxLine, RiCodeSSlashLine } from 'react-icons/ri';

interface ViewSourceToggleProps {
  isSourceView: boolean;
  onToggle: () => void;
  disabled?: boolean;
  className?: string;
}

export function ViewSourceToggle({ isSourceView, onToggle, disabled, className }: ViewSourceToggleProps) {
  const { t } = useTranslation();
  const label = isSourceView ? t('code.viewRendered') : t('code.viewSource');

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      className={cn(
        'flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors',
        'hover:bg-accent hover:text-accent-foreground active:scale-95',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      aria-label={label}
      title={label}
    >
      {isSourceView ? (
        <RiBarChartBoxLine aria-hidden="true" className="size-4" />
      ) : (
        <RiCodeSSlashLine aria-hidden="true" className="size-4" />
      )}
    </button>
  );
}
