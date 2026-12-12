import type { ClientDirective } from 'astro';

/**
 * Astro inlines this directive, so keep the store and React out of its bundle.
 * Each viewer keeps its own island and can fail independently of the other two.
 */
const viewerDirective: ClientDirective = (load, { value: kind }, island) => {
  const host = island.closest<HTMLElement>('#media-viewers');
  if (!host) return;
  let started = false;
  let module: ReturnType<typeof load> | undefined;
  const prepare = () => {
    module ??= load().catch((error) => {
      module = undefined;
      throw error;
    });
    return module;
  };

  const start = async () => {
    if (started || !island.isConnected) return;
    started = true;
    try {
      const hydrate = await prepare();
      await hydrate();
      host.removeEventListener('viewer:request', request);
    } catch {
      started = false;
      // A failed idle load, cancelled request or old page must stay silent.
      if (island.isConnected && host.dataset.viewer === kind) {
        host.dispatchEvent(new Event('viewer:failed', { bubbles: true }));
      }
    }
  };
  const request = () => {
    if (host.dataset.viewer === kind) void start();
  };

  // Scope listeners to the current page and pick up requests made before connection.
  host.addEventListener('viewer:request', request);
  request();
  if (host.dataset.preload) {
    const preload = () => {
      if (!island.isConnected) return;
      // Only the gallery lightbox listens for intent before opening. The others
      // can stay unmounted until requested, even when their code is already warm.
      if (host.dataset.preload === 'gallery' && kind === 'imageLightbox') void start();
      else void prepare().catch(() => {});
    };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(preload);
    else window.setTimeout(preload, 200);
  }
};

export default viewerDirective;
