type Change = 'palette' | 'theme';
let stopActive: ((next?: Change) => void) | undefined;

/** Only the old page is captured. Keep input live and commit each theme toggle even if its snapshot is skipped. */
export function transitionAppearance(kind: Change, update: () => void, animate = true) {
  stopActive?.(kind);
  const root = document.documentElement;
  if (
    !animate ||
    root.dataset.readingMotion === 'reduced' ||
    !document.startViewTransition ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    update();
    return;
  }

  root.style.setProperty('--appearance-scroll-y', `${-window.scrollY}px`);
  // The page snapshot paints above live DOM. Cut a window around the uncaptured settings portal;
  // naming/capturing the panel itself would once again disable its native pointer hit testing.
  const panelElement = document.querySelector('.appearance-panel');
  const panel = panelElement?.getBoundingClientRect();
  let clip = 'none';
  if (panel) {
    const l = panel.left - 2,
      t = panel.top - 2,
      r = panel.right + 2,
      b = panel.bottom + 2,
      c = 26;
    clip = `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z M${l + c} ${t}H${r - c}Q${r} ${t} ${r} ${t + c}V${b - c}Q${r} ${b} ${r - c} ${b}H${l + c}Q${l} ${b} ${l} ${b - c}V${t + c}Q${l} ${t} ${l + c} ${t}Z")`;
  }
  root.style.setProperty('--appearance-clip', clip);
  root.classList.add('appearance-transition');
  root.classList.toggle('theme-transition', kind === 'theme');
  let applied = false;
  function apply() {
    if (applied) return;
    applied = true;
    update();
    root.classList.add('appearance-updated');
  }

  // A failed snapshot must never lose the choice or leave a stale overlay on the next page.
  const listeners = new AbortController();
  function finish() {
    if (listeners.signal.aborted) return;
    listeners.abort();
    stopActive = undefined;
    apply();
    root.classList.remove('appearance-transition', 'appearance-updated', 'theme-transition');
  }

  let transition: ViewTransition;
  try {
    transition = document.startViewTransition(apply);
  } catch {
    finish();
    return;
  }
  stopActive = (next) => {
    // A newer palette supersedes a pending palette. Toggles and cross-control changes compose in order.
    if (kind === 'palette' && next === kind) applied = true;
    transition.skipTransition();
    finish();
  };
  const cancel = () => stopActive?.();
  const { signal } = listeners;
  panelElement?.addEventListener('pointerdown', cancel, { signal });
  window.addEventListener('scroll', cancel, { passive: true, signal });
  window.addEventListener('resize', cancel, { signal });
  document.addEventListener('astro:before-preparation', cancel, { signal });
  // skipTransition rejects ready even though the update can still complete normally.
  void transition.ready?.catch(() => {});
  void transition.finished.then(finish, finish);
}
