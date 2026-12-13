import { rememberReadingPosition } from '@components/theme/reading-position';
import { useAudioPlayer } from '@hooks/useAudioPlayer';
import { useMediaQuery } from '@hooks/useMediaQuery';
import { useTranslation } from '@hooks/useTranslation';
import type { BgmAudioGroup } from '@lib/config/types';
import { resolveAudioGroups } from '@lib/meting';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PlayerPlaylist } from './audio-player/PlayerPlaylist';
import { PlayerPreview } from './audio-player/PlayerPreview';
import { MediaControls } from './shared/MediaControls';

/** Read the grouped playlist embedded in a Markdown media block. */
export function AudioPlayer({ element }: { element: HTMLElement }) {
  const dataSrc = element.dataset.src || '[]';
  const audioGroups = useMemo(() => {
    try {
      const groups = JSON.parse(dataSrc);
      return Array.isArray(groups) ? groups : [];
    } catch {
      return [];
    }
  }, [dataSrc]);
  return <PlaylistPlayer audioGroups={audioGroups} apiUrl={element.dataset.api} />;
}

interface PlaylistProps {
  audioGroups: BgmAudioGroup[];
  apiUrl?: string;
  /** Omit for an inline player. A closed global panel has no target until it reopens. */
  panel?: HTMLElement | null;
}

type Queue = Awaited<ReturnType<typeof resolveAudioGroups>>;

/** Keep playlist requests, the media element and its position independent of
 * the lifetime of the floating controls. Only the visible UI uses a portal. */
export function PlaylistPlayer({ audioGroups, apiUrl, panel }: PlaylistProps) {
  const { t } = useTranslation();
  const [queue, setQueue] = useState<Queue | null>();
  const [activeTab, setActiveTab] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const isMobile = useMediaQuery('(max-width: 600px)');
  const inline = panel === undefined;
  const restore = useRef<ReturnType<typeof rememberReadingPosition>>(undefined);
  useLayoutEffect(() => {
    if (queue !== undefined) restore.current?.();
    restore.current = undefined;
  }, [queue]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a manual retry starts another request for the same sources
  useEffect(() => {
    let active = true;
    setQueue(undefined);
    setActiveTab(0);
    function finish(value: Queue | null) {
      if (!active) return;
      if (inline) restore.current = rememberReadingPosition();
      setQueue(value);
    }
    void resolveAudioGroups(audioGroups, apiUrl).then(finish, () => finish(null));
    return () => {
      active = false;
    };
  }, [audioGroups, apiUrl, attempt, inline]);

  const player = useAudioPlayer(queue?.tracks ?? []);
  if (panel === null) return null;

  function content() {
    if (queue === undefined) {
      return (
        <output className="audio-player audio-player-loading">
          <span className="audio-player-spinner" />
          {t('audio.loading')}
        </output>
      );
    }
    if (queue === null) {
      return (
        <div className="audio-player audio-player-error" role="alert">
          <span>{t('audio.loadError')}</span>
          <button type="button" className="audio-player-retry" onClick={() => setAttempt((n) => n + 1)}>
            {t('audio.retry')}
          </button>
        </div>
      );
    }
    if (!queue.tracks.length) {
      return <div className="audio-player audio-player-empty">{t('audio.empty')}</div>;
    }

    return (
      <div className="audio-player not-prose" data-media-failed={player.state.error ? '' : undefined}>
        <PlayerPreview
          inline={inline}
          track={queue.tracks[player.state.currentIndex] ?? null}
          playing={player.state.playing}
          timeStore={player.timeStore}
          onTogglePlay={player.togglePlay}
          lrcLineHeight={panel ? 28 : undefined}
          lrcContainerHeight={panel ? (isMobile ? 168 : 140) : undefined}
        />
        <MediaControls
          playing={player.state.playing}
          failed={Boolean(player.state.error)}
          loading={player.state.loading}
          mode={player.state.mode}
          volume={player.state.volume}
          muted={player.state.muted}
          timeStore={player.timeStore}
          onTogglePlay={player.togglePlay}
          onPrev={player.prevTrack}
          onNext={player.nextTrack}
          onSeek={player.seek}
          onSetMode={player.setMode}
          onSetVolume={player.setVolume}
          onToggleMute={player.toggleMute}
        />
        <PlayerPlaylist
          tracks={queue.tracks}
          groups={queue.groups}
          currentIndex={player.state.currentIndex}
          timeStore={player.timeStore}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onTrackSelect={player.play}
          onTogglePlay={player.togglePlay}
          onSeek={player.seek}
        />
      </div>
    );
  }

  return panel ? createPortal(content(), panel) : content();
}
