/** Start once, a little ahead of the reader. Keep the original eager fallback
 * in browsers without an observer and release pending work on navigation. */
export function onDiagramApproach(element: Element, start: () => void) {
  if (typeof IntersectionObserver === 'undefined') {
    start();
    return () => {};
  }
  let active = true;
  const observer = new IntersectionObserver(
    (entries) => {
      if (!active || !entries.some((entry) => entry.isIntersecting)) return;
      cancel();
      start();
    },
    { rootMargin: '1400px 0px' },
  );
  function cancel() {
    // An observation queued just before a navigation may still be delivered.
    active = false;
    observer.disconnect();
  }
  observer.observe(element);
  return cancel;
}
