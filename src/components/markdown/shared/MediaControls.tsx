/**
 * Shared media controls for audio and video players.
 *
 * Renders playback mode, prev/play/next, volume, and progress bar.
 * Accepts optional extra buttons (e.g. fullscreen) and conditional track buttons.
 *
 * Progress bar width is updated imperatively via ref (zero re-renders from timeupdate).
 */

import { usePlaybackFormattedTime, usePlaybackProgress } from '@hooks/usePlaybackTime';
import { useTranslation } from '@hooks/useTranslation';
import type { PlaybackTimeStore } from '@lib/playback-time-store';
import { getRangeValueAtPointer } from '@lib/range-input';
import { cn } from '@lib/utils';
import { type CSSProperties, memo, useEffect, useRef } from 'react';
import {
  RiLoader4Line,
  RiOrderPlayLine,
  RiPauseLargeLine,
  RiPlayLargeFill,
  RiRepeatOneLine,
  RiRestartLine,
  RiShuffleLine,
  RiSkipBackLine,
  RiSkipForwardLine,
  RiVolumeDownLine,
  RiVolumeMuteLine,
  RiVolumeUpLine,
} from 'react-icons/ri';
import type { PlayMode } from '@/store/player';

export interface MediaControlsProps {
  playing: boolean;
  failed: boolean;
  loading: boolean;
  mode: PlayMode;
  volume: number;
  muted: boolean;
  timeStore: PlaybackTimeStore;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onSetMode: (mode: PlayMode) => void;
  onSetVolume: (volume: number) => void;
  onToggleMute: () => void;
  showModeButton?: boolean;
  showTrackButtons?: boolean;
  extraButtons?: React.ReactNode;
}

const MODE_ICONS = {
  order: RiOrderPlayLine,
  random: RiShuffleLine,
  loop: RiRepeatOneLine,
};

const MODE_LABEL_KEYS: Record<PlayMode, 'media.playModeOrder' | 'media.playModeRandom' | 'media.playModeLoop'> = {
  order: 'media.playModeOrder',
  random: 'media.playModeRandom',
  loop: 'media.playModeLoop',
};

const MODE_CYCLE: PlayMode[] = ['order', 'random', 'loop'];

export const MediaControls = memo(function MediaControls({
  playing,
  failed,
  loading,
  mode,
  volume,
  muted,
  timeStore,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onSetMode,
  onSetVolume,
  onToggleMute,
  showModeButton = true,
  showTrackButtons = true,
  extraButtons,
}: MediaControlsProps) {
  const { t } = useTranslation();
  const progressBarRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLInputElement>(null);
  const progressPointerId = useRef<number | null>(null);
  const volumePointerId = useRef<number | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const seekFrame = useRef<number | null>(null);
  usePlaybackProgress(timeStore, progressBarRef, sliderRef);
  const formattedTime = usePlaybackFormattedTime(timeStore);

  useEffect(
    () => () => {
      if (seekFrame.current !== null) cancelAnimationFrame(seekFrame.current);
    },
    [],
  );

  const commitSeek = (next: number) => {
    if (seekFrame.current !== null) cancelAnimationFrame(seekFrame.current);
    seekFrame.current = null;
    pendingSeek.current = null;
    onSeek(next);
  };

  const scheduleSeek = (next: number) => {
    pendingSeek.current = next;
    if (seekFrame.current !== null) return;
    seekFrame.current = requestAnimationFrame(() => {
      seekFrame.current = null;
      const pending = pendingSeek.current;
      pendingSeek.current = null;
      if (pending !== null) onSeek(pending);
    });
  };

  const applyProgress = (input: HTMLInputElement, next: number, commit: 'now' | 'frame' = 'now') => {
    const duration = timeStore.getDuration();
    if (duration <= 0) return;
    input.valueAsNumber = next;
    const ratio = duration > 0 ? Math.max(0, Math.min(1, next / duration)) : 0;
    if (progressBarRef.current) progressBarRef.current.style.width = `${ratio * 100}%`;
    if (commit === 'frame') scheduleSeek(next);
    else commitSeek(next);
  };

  const handleProgressInput = (event: React.FormEvent<HTMLInputElement>) => {
    if (progressPointerId.current === null) applyProgress(event.currentTarget, event.currentTarget.valueAsNumber);
  };

  const applyVolume = (input: HTMLInputElement, next: number) => {
    input.valueAsNumber = next;
    input.style.setProperty('--audio-player-volume', `${next * 100}%`);
    onSetVolume(next);
  };

  const cycleMode = () => {
    const idx = MODE_CYCLE.indexOf(mode);
    onSetMode(MODE_CYCLE[(idx + 1) % MODE_CYCLE.length]);
  };

  const handleVolumeInput = (event: React.FormEvent<HTMLInputElement>) => {
    if (volumePointerId.current === null) applyVolume(event.currentTarget, event.currentTarget.valueAsNumber);
  };

  const displayedVolume = muted ? 0 : volume;
  const VolumeIcon = displayedVolume === 0 ? RiVolumeMuteLine : displayedVolume < 0.5 ? RiVolumeDownLine : RiVolumeUpLine;
  const ModeIcon = MODE_ICONS[mode];
  const muteLabel = t(muted ? 'media.unmute' : 'media.mute');
  const playLabel = t(playing ? 'media.pause' : failed ? 'media.retryPlayback' : 'media.play');

  return (
    <div className="audio-player-controls">
      <div className="audio-player-buttons">
        {showModeButton && (
          <button
            type="button"
            className="audio-player-btn"
            onClick={cycleMode}
            title={t(MODE_LABEL_KEYS[mode])}
            aria-label={t(MODE_LABEL_KEYS[mode])}
          >
            <ModeIcon aria-hidden="true" />
          </button>
        )}
        {showTrackButtons && (
          <button
            type="button"
            className="audio-player-btn"
            onClick={onPrev}
            title={t('media.prevTrack')}
            aria-label={t('media.prevTrack')}
          >
            <RiSkipBackLine aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className={cn('audio-player-btn audio-player-btn-play', loading && 'loading')}
          onClick={onTogglePlay}
          title={playLabel}
          aria-label={playLabel}
          aria-busy={loading}
        >
          {loading ? (
            <RiLoader4Line aria-hidden="true" className="motion-safe:animate-spin" />
          ) : playing ? (
            <RiPauseLargeLine aria-hidden="true" />
          ) : failed ? (
            <RiRestartLine aria-hidden="true" />
          ) : (
            <RiPlayLargeFill className="ml-0.5" aria-hidden="true" />
          )}
        </button>
        {showTrackButtons && (
          <button
            type="button"
            className="audio-player-btn"
            onClick={onNext}
            title={t('media.nextTrack')}
            aria-label={t('media.nextTrack')}
          >
            <RiSkipForwardLine aria-hidden="true" />
          </button>
        )}

        {extraButtons}

        <div className="audio-player-volume-group">
          <button type="button" className="audio-player-btn" onClick={onToggleMute} title={muteLabel} aria-label={muteLabel}>
            <VolumeIcon aria-hidden="true" />
          </button>
          <input
            type="range"
            className="audio-player-volume"
            min={0}
            max={1}
            step={0.01}
            value={displayedVolume}
            onInput={handleVolumeInput}
            onPointerDown={(event) => {
              if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
              event.preventDefault();
              event.currentTarget.focus();
              volumePointerId.current = event.pointerId;
              event.currentTarget.setPointerCapture(event.pointerId);
              applyVolume(event.currentTarget, getRangeValueAtPointer(event.currentTarget, event.clientX));
            }}
            onPointerMove={(event) => {
              if (volumePointerId.current !== event.pointerId) return;
              applyVolume(event.currentTarget, getRangeValueAtPointer(event.currentTarget, event.clientX));
            }}
            onPointerUp={(event) => {
              if (volumePointerId.current !== event.pointerId) return;
              applyVolume(event.currentTarget, getRangeValueAtPointer(event.currentTarget, event.clientX));
              volumePointerId.current = null;
            }}
            onPointerCancel={() => {
              volumePointerId.current = null;
            }}
            onLostPointerCapture={() => {
              volumePointerId.current = null;
            }}
            style={{ '--audio-player-volume': `${displayedVolume * 100}%` } as CSSProperties}
            aria-label={t('media.volume', { percent: String(Math.round(displayedVolume * 100)) })}
            title={t('media.volume', { percent: String(Math.round(displayedVolume * 100)) })}
          />
          <output className="audio-player-volume-value" aria-live="polite">
            {Math.round(displayedVolume * 100)}%
          </output>
        </div>
      </div>

      <div className="audio-player-progress-row">
        <div className="audio-player-progress">
          <div ref={progressBarRef} className="audio-player-progress-bar" style={{ width: '0%' }} />
          <input
            ref={sliderRef}
            className="audio-player-progress-input"
            type="range"
            min={0}
            max={Math.max(timeStore.getDuration(), 1)}
            step={0.1}
            defaultValue={timeStore.getCurrentTime()}
            aria-label={t('media.progress')}
            onPointerDown={(event) => {
              if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
              event.preventDefault();
              event.currentTarget.focus();
              progressPointerId.current = event.pointerId;
              event.currentTarget.dataset.scrubbing = 'true';
              event.currentTarget.setPointerCapture(event.pointerId);
              applyProgress(event.currentTarget, getRangeValueAtPointer(event.currentTarget, event.clientX));
            }}
            onPointerMove={(event) => {
              if (progressPointerId.current !== event.pointerId) return;
              applyProgress(event.currentTarget, getRangeValueAtPointer(event.currentTarget, event.clientX), 'frame');
            }}
            onPointerUp={(event) => {
              if (progressPointerId.current !== event.pointerId) return;
              applyProgress(event.currentTarget, getRangeValueAtPointer(event.currentTarget, event.clientX));
              progressPointerId.current = null;
              delete event.currentTarget.dataset.scrubbing;
            }}
            onPointerCancel={(event) => {
              progressPointerId.current = null;
              delete event.currentTarget.dataset.scrubbing;
            }}
            onLostPointerCapture={(event) => {
              progressPointerId.current = null;
              delete event.currentTarget.dataset.scrubbing;
            }}
            onBlur={(event) => {
              progressPointerId.current = null;
              delete event.currentTarget.dataset.scrubbing;
            }}
            onInput={handleProgressInput}
          />
        </div>
        <output className="audio-player-time-value" aria-live="off">
          {formattedTime}
        </output>
      </div>
    </div>
  );
});
