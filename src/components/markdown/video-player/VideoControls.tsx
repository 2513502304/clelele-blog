/**
 * VideoControls — video player controls wrapper.
 * Delegates to shared MediaControls with fullscreen button.
 */

import { useTranslation } from '@hooks/useTranslation';
import type { PlaybackTimeStore } from '@lib/playback-time-store';
import type { RefObject } from 'react';
import { RiFullscreenLine } from 'react-icons/ri';
import type { PlayMode } from '@/store/player';
import { MediaControls } from '../shared/MediaControls';

interface VideoControlsProps {
  playing: boolean;
  failed: boolean;
  loading: boolean;
  mode: PlayMode;
  volume: number;
  muted: boolean;
  timeStore: PlaybackTimeStore;
  showTrackButtons: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onSetMode: (mode: PlayMode) => void;
  onSetVolume: (volume: number) => void;
  onToggleMute: () => void;
}

export function VideoControls({ showTrackButtons, videoRef, ...controlProps }: VideoControlsProps) {
  const { t } = useTranslation();
  const handleFullscreen = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.fullscreenEnabled && video.requestFullscreen) {
        await video.requestFullscreen();
      } else {
        (video as HTMLVideoElement & { webkitEnterFullscreen?: () => void }).webkitEnterFullscreen?.();
      }
    } catch {
      // WebKit can throw synchronously before metadata arrives. Keep the
      // inline player usable and let the next user gesture try again.
    }
  };

  return (
    <MediaControls
      {...controlProps}
      showModeButton={showTrackButtons}
      showTrackButtons={showTrackButtons}
      extraButtons={
        <button
          type="button"
          className="audio-player-btn"
          onClick={handleFullscreen}
          title={t('media.fullscreen')}
          aria-label={t('media.fullscreen')}
        >
          <RiFullscreenLine aria-hidden="true" />
        </button>
      }
    />
  );
}
