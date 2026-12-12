/**
 * EmbedHydrator component
 * Finds embed placeholders in the DOM and hydrates them with React components
 * Note: Link previews are now server-rendered, only tweets need client hydration
 */

import { ErrorBoundary } from '@components/common';
import { useTranslation } from '@hooks/useTranslation';
import { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

// Keep the embed renderer out of ordinary articles.
const TweetEmbed = lazy(() => import('./TweetEmbed'));

interface TweetPlaceholder {
  element: Element;
  tweetId: string;
}

export function EmbedHydrator() {
  const { t } = useTranslation();
  const [tweetPlaceholders, setTweetPlaceholders] = useState<TweetPlaceholder[]>([]);

  useEffect(() => {
    // Decrypted posts replace their placeholders after the initial scan.
    const scan = () => {
      const placeholders: TweetPlaceholder[] = [];
      document.querySelectorAll<HTMLElement>('.custom-content [data-tweet-embed]').forEach((element) => {
        const tweetId = element.dataset.tweetId;
        if (tweetId && /^\d+$/.test(tweetId)) placeholders.push({ element, tweetId });
      });
      setTweetPlaceholders(placeholders);
    };
    scan();
    document.addEventListener('content:decrypted', scan);
    return () => document.removeEventListener('content:decrypted', scan);
  }, []);

  // Render tweets using portals instead of creating new roots
  return (
    <>
      {tweetPlaceholders.map(({ element, tweetId }) => {
        const link = (
          <a className="break-all" href={`https://x.com/i/status/${encodeURIComponent(tweetId)}`} rel="noopener noreferrer">
            {t('embed.openTweet')}
          </a>
        );
        return createPortal(
          <ErrorBoundary fallback={link}>
            <Suspense fallback={<output aria-busy="true">{t('embed.loadingTweet')}</output>}>
              <TweetEmbed tweetId={tweetId} unavailable={link} />
            </Suspense>
          </ErrorBoundary>,
          element,
        );
      })}
    </>
  );
}
