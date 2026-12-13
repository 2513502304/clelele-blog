import { rememberReadingPosition } from '@components/theme/reading-position';
import { useTranslation } from '@hooks/useTranslation';
import type { BgmAudioGroup } from '@lib/config/types';
import { onApproach } from '@lib/on-approach';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AudioPlayer, PlaylistPlayer } from './AudioPlayer';
import type { VideoPlayer } from './VideoPlayer';

type Props =
  | { type: 'audio' | 'video'; element: HTMLElement }
  | { type: 'bgm'; panel: HTMLElement | null; audioGroups: BgmAudioGroup[]; apiUrl?: string };

// Normal and retry entries must implement the same minimal player interface.
type Runtime = { AudioPlayer: typeof AudioPlayer; PlaylistPlayer: typeof PlaylistPlayer } | { VideoPlayer: typeof VideoPlayer };

// Some browsers cache a failed module fetch. Let the first explicit retry
// load a fresh Vite entry without deriving a URL from the production hash.
const retry = import.meta.glob<Runtime>(['./AudioPlayer.tsx', './VideoPlayer.tsx'], { query: '?retry' });

/** Ordinary articles never import either player. Once background music has
 * started, keep the runtime even when there is no panel to render into. */
export function MediaSlot(props: Props) {
  const { t } = useTranslation();
  const [runtime, setRuntime] = useState<Runtime | null>();
  const [retrying, setRetrying] = useState(false);
  const restore = useRef<ReturnType<typeof rememberReadingPosition>>(undefined);
  const { type } = props;
  const element = props.type === 'bgm' ? undefined : props.element;
  const [near, setNear] = useState(false);
  const visible = props.type === 'bgm' ? props.panel !== null : near;

  useEffect(() => {
    if (element) return onApproach(element, () => setNear(true));
  }, [element]);

  useEffect(() => {
    if (!visible || runtime !== undefined) return;
    let active = true;
    const request = retrying
      ? retry[type === 'video' ? './VideoPlayer.tsx' : './AudioPlayer.tsx']()
      : type === 'video'
        ? import('./VideoPlayer')
        : import('./AudioPlayer');
    function finish(value: Runtime | null) {
      if (!active) return;
      if (type !== 'bgm') restore.current = rememberReadingPosition();
      setRuntime(value);
    }
    void request.then(finish, () => finish(null));
    return () => {
      active = false;
    };
  }, [type, visible, runtime, retrying]);

  useLayoutEffect(() => {
    if (runtime !== undefined) restore.current?.();
    restore.current = undefined;
  }, [runtime]);

  if (runtime) {
    if ('VideoPlayer' in runtime) return props.type === 'video' && <runtime.VideoPlayer element={props.element} />;
    return props.type === 'bgm' ? (
      <runtime.PlaylistPlayer audioGroups={props.audioGroups} apiUrl={props.apiUrl} panel={props.panel} />
    ) : (
      <runtime.AudioPlayer element={props.element} />
    );
  }

  function retryLoad() {
    if (retrying) return window.location.reload();
    setRetrying(true);
    setRuntime(undefined);
  }
  // Keep exactly the same line box before and during the import. Even
  // one missing line can push the reading anchor out of the sampled gap.
  const pending = element && !near;
  const notice =
    runtime === null ? (
      <div className="audio-player audio-player-error" role="alert">
        <span>{t('audio.playerError')}</span>
        <button type="button" className="audio-player-retry" onClick={retryLoad}>
          {t(retrying ? 'audio.reload' : 'audio.retry')}
        </button>
      </div>
    ) : (
      <output
        className="audio-player audio-player-loading"
        data-media-pending={pending ? type : undefined}
        aria-hidden={pending}
      >
        <span className="audio-player-spinner" />
        {t('common.loading')}
      </output>
    );
  return props.type === 'bgm' ? props.panel && createPortal(notice, props.panel) : notice;
}
