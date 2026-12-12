import { isLive2DMobileViewport } from '@lib/live2d/geometry';
import { $live2dState, live2dActions } from '@store/live2d';
import { useEffect, useState } from 'react';
import { Live2DWakeButton } from './Live2DWakeButton';
import type { Live2DWidgetConfig } from './Live2DWidget';

type WidgetModule = typeof import('./Live2DWidget');
type Entry = 'initial' | 'dormant' | 'desktop' | 'visitor' | 'retry' | 'retrying' | 'failed' | WidgetModule['default'];

// A rejected module URL can stay rejected even across reloads on WebKit.
// Give an explicit retry a fresh Vite entry without guessing a hashed URL.
const retryEntry = import.meta.glob<WidgetModule>('./Live2DWidget.tsx', { query: '?retry' });

/** Keep the catalog, controls and renderer out of a dormant reader's startup path. */
export default function Live2DLauncher(config: Live2DWidgetConfig) {
  const { defaultCharacterId, defaultCostumeId, displayPolicy, audioEnabled } = config;
  const [entry, setEntry] = useState<Entry>('initial');
  const waiting = entry === 'initial' || entry === 'dormant';
  useEffect(() => {
    live2dActions.initialize({
      selection: { characterId: defaultCharacterId, costumeId: defaultCostumeId },
      displayPolicy,
      audioEnabled,
    });
  }, [audioEnabled, defaultCharacterId, defaultCostumeId, displayPolicy]);

  useEffect(() => {
    if (!waiting) return;
    if ($live2dState.get().preferences.hidden) {
      setEntry('dormant');
      return;
    }
    const update = () => {
      if (!isLive2DMobileViewport(window.innerWidth)) setEntry('desktop');
    };
    setEntry('dormant');
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [waiting]);

  useEffect(() => {
    if (entry !== 'visitor' && entry !== 'desktop' && entry !== 'retrying') return;
    let active = true;
    const request = entry === 'retrying' ? retryEntry['./Live2DWidget.tsx']() : import('./Live2DWidget');
    void request.then(
      ({ default: Widget }) => {
        // Once started, the persistent widget owns subsequent resizes and SPA swaps.
        if (active) setEntry(() => Widget);
      },
      () => {
        if (active) setEntry(entry === 'retrying' ? 'failed' : 'retry');
      },
    );
    return () => {
      active = false;
    };
  }, [entry]);

  if (typeof entry === 'function') {
    const Widget = entry;
    return <Widget {...config} />;
  }
  if (entry === 'initial' || entry === 'desktop') return null;
  return (
    <Live2DWakeButton
      status={entry === 'visitor' || entry === 'retrying' ? 'pending' : entry}
      onWake={() => setEntry(entry === 'retry' ? 'retrying' : 'visitor')}
    />
  );
}
