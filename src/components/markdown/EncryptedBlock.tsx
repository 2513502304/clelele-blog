import { useRetimer } from '@hooks/useRetimer';
import { useTranslation } from '@hooks/useTranslation';
import { Icon } from '@iconify/react';
import { decryptContent } from '@lib/crypto/decrypt';
import { cn } from '@lib/utils';
import { useCallback, useEffect, useRef, useState } from 'react';

interface EncryptedBlockProps {
  element: HTMLElement;
}

type DecryptState = 'locked' | 'decrypting' | 'unlocked' | 'error';

export function EncryptedBlock({ element }: EncryptedBlockProps) {
  const [state, setState] = useState<DecryptState>('locked');
  // Keep the same innerHTML object on rescans. Replacing the markup would
  // discard any diagrams or toolbar mounts inserted after the unlock.
  const [markup, setMarkup] = useState({ __html: '' });
  const inputRef = useRef<HTMLInputElement>(null);
  const retimer = useRetimer();
  const { t } = useTranslation();

  const handleDecrypt = useCallback(async () => {
    const password = inputRef.current?.value;
    if (!password) return;

    const { cipher, iv, salt } = element.dataset;
    if (!cipher || !iv || !salt) return;

    setState('decrypting');
    const result = await decryptContent(cipher, iv, salt, password);

    if (result) {
      setMarkup({ __html: result });
      setState('unlocked');
    } else {
      setState('error');
      retimer(setTimeout(() => setState('locked'), 600));
    }
  }, [element, retimer]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') handleDecrypt();
    },
    [handleDecrypt],
  );

  // Notify both DOM and React enhancers only once the new content is in place.
  useEffect(() => {
    if (state === 'unlocked' && element.isConnected) {
      document.dispatchEvent(new CustomEvent('content:decrypted'));
    }
  }, [state, element]);

  if (!element.dataset.cipher || !element.dataset.iv || !element.dataset.salt) {
    return <div className="encrypted-block-error">Error: Missing encryption data</div>;
  }

  if (state === 'unlocked') {
    return (
      <div className="encrypted-block-content prose dark:prose-invert max-w-none">
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: content is from our own build-time markdown pipeline */}
        <div dangerouslySetInnerHTML={markup} />
      </div>
    );
  }

  return (
    <div className="encrypted-block-locked">
      <Icon
        icon="ri:lock-2-fill"
        className={cn('encrypted-block-icon', state === 'error' && 'encrypted-block-icon-error')}
        aria-label={t('encrypted.locked')}
      />
      <div className="encrypted-block-input-group">
        <input
          ref={inputRef}
          type="password"
          className="encrypted-block-input"
          placeholder={t('encrypted.placeholder')}
          autoComplete="off"
          onKeyDown={handleKeyDown}
          disabled={state === 'decrypting'}
        />
        <button
          type="button"
          className={cn('encrypted-block-btn', state === 'error' && 'encrypted-shake')}
          onClick={handleDecrypt}
          disabled={state === 'decrypting'}
          aria-label={t('encrypted.submit')}
        >
          {state === 'decrypting' ? (
            <Icon icon="ri:loader-4-line" className="animate-spin" />
          ) : (
            <Icon icon="ri:lock-unlock-line" />
          )}
        </button>
      </div>
    </div>
  );
}
