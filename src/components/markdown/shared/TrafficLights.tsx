/**
 * Mac window traffic light dots (red, yellow, green).
 * When handlers are provided, dots become interactive buttons with hover icons.
 */

import { useTranslation } from '@hooks/useTranslation';
import { cn } from '@lib/utils';
import { RiCloseFill, RiFullscreenLine } from 'react-icons/ri';

interface TrafficLightsProps {
  onClose?: () => void;
  onFullscreen?: () => void;
}

export function TrafficLights({ onClose, onFullscreen }: TrafficLightsProps) {
  const { t } = useTranslation();
  const interactive = !!(onClose || onFullscreen);
  return (
    <div className={cn('flex shrink-0 gap-2', interactive && 'group')}>
      <TrafficDot
        color="bg-[#ff5f56]"
        onClick={onClose}
        aria-label={t('common.close')}
        icon={onClose ? <RiCloseFill aria-hidden="true" className="size-2.5 text-black" /> : null}
      />
      <TrafficDot color="bg-[#ffbd2e]" icon={null} />
      <TrafficDot
        color="bg-[#27c93f]"
        onClick={onFullscreen}
        aria-label={t('code.fullscreen')}
        icon={onFullscreen ? <RiFullscreenLine aria-hidden="true" className="size-2.5 text-black" /> : null}
      />
    </div>
  );
}

function TrafficDot({
  color,
  onClick,
  'aria-label': ariaLabel,
  icon,
}: {
  color: string;
  onClick?: () => void;
  'aria-label'?: string;
  icon: React.ReactNode;
}) {
  const base = cn('relative size-3 rounded-full', color);

  if (!onClick) return <span className={base} aria-hidden="true" />;

  // Keep the small dot but extend its hit area without moving the adjacent lights.
  return (
    <button
      type="button"
      onClick={onClick}
      className="group/dot -m-3 flex size-9 cursor-pointer items-center justify-center rounded-full"
      aria-label={ariaLabel}
      title={ariaLabel}
    >
      <span className={base}>
        <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible/dot:opacity-100">
          {icon}
        </span>
      </span>
    </button>
  );
}
