/** Retry a failed site-owned slot in place. Leave custom series URLs and
 * responsive sources alone, and never start a second request while loading. */
export function retryCoverPhoto(image: HTMLImageElement | null) {
  const src = image?.getAttribute('src');
  if (!image || !image.complete || image.naturalWidth || image.srcset || !src || !isSiteCover(src)) return;
  // WebKit can keep a failed image in the document cache even with no-store.
  // Vary the slot alias only. The immutable redirect target stays reusable.
  const alias = new URL(src, window.location.origin);
  alias.searchParams.set('retry', String(Number(alias.searchParams.get('retry')) + 1));
  image.src = alias.pathname + alias.search;
}

/** Cover slots are emitted as relative paths, optionally with a revision. */
export function isSiteCover(src: string) {
  return /^\/api\/site-assets\/[a-z-]+(?:\?(?:v=[^&#]+(?:&retry=\d+)?|retry=\d+))?$/.test(src);
}
