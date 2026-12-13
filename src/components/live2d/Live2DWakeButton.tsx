import { useTranslation } from '@hooks/useTranslation';
import { registerLive2DFocusNode } from '@lib/live2d/focus-scope';
import { useStore } from '@nanostores/react';
import { $live2dState, live2dActions } from '@store/live2d';
import { $activeViewer } from '@store/modal';
import { RiLoader4Line, RiRefreshLine, RiUserSmileLine } from 'react-icons/ri';

interface WakeButtonProps {
  status?: 'dormant' | 'pending' | 'retry' | 'failed';
  onWake?: () => void;
}

const labels = {
  dormant: 'live2d.wake',
  pending: 'live2d.loading',
  retry: 'live2d.retry',
  failed: 'live2d.reload',
} as const;

function registerButton(node: HTMLButtonElement | null) {
  if (node) return registerLive2DFocusNode(node);
}

/** The same modal focus scope and visibility policy apply before and after the first wake. */
export function Live2DWakeButton({ status = 'dormant', onWake }: WakeButtonProps) {
  const { t } = useTranslation();
  const { displayPolicy } = useStore($live2dState).preferences;
  const viewer = useStore($activeViewer);
  if (viewer && displayPolicy === 'smart') return null;
  const pending = status === 'pending';
  const Icon = pending ? RiLoader4Line : status === 'dormant' ? RiUserSmileLine : RiRefreshLine;
  const label = t(labels[status]);
  return (
    <button
      ref={registerButton}
      type="button"
      className="live2d-wake"
      data-live2d-wake={status}
      data-live2d-policy={displayPolicy}
      onClick={() => {
        if (pending) return;
        // Browsers may cache a rejected module for the rest of this document.
        // Offer an explicit reload, never refresh a reader's page on our own.
        if (status === 'failed') return window.location.reload();
        live2dActions.wake();
        onWake?.();
      }}
      aria-label={label}
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      title={label}
    >
      <Icon aria-hidden="true" className={pending ? 'motion-safe:animate-spin' : undefined} />
      {status === 'failed' && <span>{label}</span>}
    </button>
  );
}
