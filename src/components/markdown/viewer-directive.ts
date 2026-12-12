import type { ClientDirective } from 'astro';

/**
 * Astro inlines this directive, so keep the store and React out of its bundle.
 * Each viewer keeps its own island and can fail independently of the other two.
 */
const viewerDirective: ClientDirective = (load, { value: kind }, island) => {
  const host = island.closest<HTMLElement>('#media-viewers');
  if (!host) return;
  let started = false;

  const start = async () => {
    if (started || !island.isConnected) return;
    started = true;
    try {
      const hydrate = await load();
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
  if (host.hasAttribute('data-preload')) {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(start);
    else window.setTimeout(start, 200);
  }
};

export default viewerDirective;
