/**
 * Tweet embed component using react-tweet
 * Provides a lightweight, theme-aware Twitter/X embed
 */

import { useIsDarkTheme } from '@hooks/index';
import { useTranslation } from '@hooks/useTranslation';
import { type ReactElement, useMemo } from 'react';
import { Tweet } from 'react-tweet';

interface TweetEmbedProps {
  tweetId: string;
  unavailable: ReactElement;
}

function TweetEmbed({ tweetId, unavailable }: TweetEmbedProps) {
  const { t } = useTranslation();
  const components = useMemo(() => ({ TweetNotFound: () => unavailable }), [unavailable]);
  const isDark = useIsDarkTheme();

  const theme = isDark ? 'dark' : 'light';
  return (
    <div className="not-prose my-6 flex justify-center" data-theme={theme}>
      <Tweet id={tweetId} components={components} fallback={<output aria-busy="true">{t('embed.loadingTweet')}</output>} />
    </div>
  );
}

export default TweetEmbed;
