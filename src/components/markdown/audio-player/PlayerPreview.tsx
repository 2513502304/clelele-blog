/**
 * PlayerPreview — vinyl disc with tonearm (left) + song info + centered lyrics (right).
 */

import { rememberReadingPosition } from '@components/theme/reading-position';
import { usePlaybackLrcIndex } from '@hooks/usePlaybackTime';
import { useTranslation } from '@hooks/useTranslation';
import type { MetingSong } from '@lib/meting';
import type { PlaybackTimeStore } from '@lib/playback-time-store';
import { cn } from '@lib/utils';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { parseLrc } from './LrcParser';

interface PlayerPreviewProps {
  inline: boolean;
  track: MetingSong | null;
  playing: boolean;
  timeStore: PlaybackTimeStore;
  onTogglePlay: () => void;
  /** Line height in px — must match CSS `.audio-player-lrc p` height. @default 32 */
  lrcLineHeight?: number;
  /** Container height in px — must match CSS `.audio-player-lrc` height. @default 132 */
  lrcContainerHeight?: number;
}

/** Default line height and container height (match CSS values) */
const DEFAULT_LRC_LINE_HEIGHT = 32;
const DEFAULT_LRC_CONTAINER_HEIGHT = 132;

/** Inline lyrics belong in the first layout. For URLs, undefined reserves
 * the lyric area while the current song loads and an empty string frees it. */
function useLrcText(source: string | undefined, inline: boolean): string | undefined {
  const url = source && /^https?:\/\//i.test(source) ? source : undefined;
  const [remote, setRemote] = useState<{ url: string; text: string }>();
  const restore = useRef<ReturnType<typeof rememberReadingPosition>>(undefined);

  useLayoutEffect(() => {
    if (remote) restore.current?.();
    restore.current = undefined;
  }, [remote]);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    void fetch(url, { signal: controller.signal })
      .then((response) => (response.ok ? response.text() : ''))
      .catch(() => '')
      .then((text) => {
        window.clearTimeout(timeout);
        if (!active) return;
        // A missing or invalid lyric file collapses the reserved area.
        if (inline) restore.current = rememberReadingPosition();
        setRemote({ url, text });
      });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [url, inline]);

  if (!url) return source ?? '';
  return remote?.url === url ? remote.text : undefined;
}

export const PlayerPreview = memo(function PlayerPreview({
  inline,
  track,
  playing,
  timeStore,
  onTogglePlay,
  lrcLineHeight = DEFAULT_LRC_LINE_HEIGHT,
  lrcContainerHeight = DEFAULT_LRC_CONTAINER_HEIGHT,
}: PlayerPreviewProps) {
  const { t } = useTranslation();
  const lrcText = useLrcText(track?.lrc, inline);
  const lrcLines = useMemo(() => parseLrc(lrcText ?? ''), [lrcText]);
  const currentLrcIndex = usePlaybackLrcIndex(timeStore, lrcLines);

  const lrcCenterOffset = (lrcContainerHeight - lrcLineHeight) / 2;

  return (
    <div className="audio-player-preview">
      {/* Disc wrapper: vinyl disc + tonearm */}
      <div className="audio-player-disc-wrapper">
        <button
          type="button"
          className="audio-player-disc-button"
          onClick={onTogglePlay}
          aria-label={playing ? t('media.pause') : t('media.play')}
          aria-pressed={playing}
          title={playing ? t('media.pause') : t('media.play')}
        >
          <span className={cn('audio-player-disc', playing && 'spinning')}>
            {track?.pic ? (
              <img src={track.pic} alt={track.name || ''} className="audio-player-cover" draggable={false} />
            ) : (
              <span className="audio-player-cover audio-player-cover-placeholder" />
            )}
          </span>
        </button>
        <div className={cn('audio-player-needle', playing && 'playing')}>
          <div className="audio-player-needle-arm">
            <div className="audio-player-needle-head" />
          </div>
        </div>
      </div>

      {/* Song info + lyrics */}
      <div className="audio-player-info">
        <div className="audio-player-song-name" title={track?.name}>
          {track?.name || 'No track'}
        </div>
        <div className="audio-player-artist" title={track?.artist}>
          {track?.artist || ''}
        </div>

        {/* Lyrics area — current line centered vertically */}
        {lrcText === undefined && (
          <div className="audio-player-lrc" aria-busy="true">
            {t('common.loading')}
          </div>
        )}
        {lrcLines.length > 0 && (
          <div className="audio-player-lrc">
            <div
              className="audio-player-lrc-inner"
              style={{
                transform: `translateY(${lrcCenterOffset - Math.max(0, currentLrcIndex) * lrcLineHeight}px)`,
              }}
            >
              {lrcLines.map((line, i) => (
                <p key={`${line.time}-${i}`} className={cn(i === currentLrcIndex && 'current')}>
                  {line.text || '\u00A0'}
                </p>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
