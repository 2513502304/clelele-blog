import { $activeViewer, closeModal } from '@store/modal';

let timer: number | undefined;
let mounted: HTMLDivElement | null = null;

function cancelWait() {
  if (timer !== undefined) closeModal();
}

function finishWait() {
  if (timer === undefined) return;
  window.clearTimeout(timer);
  timer = undefined;
  document.querySelector<HTMLDialogElement>('#pending-viewer')?.close();
}

/** Attach to the actual portal so even a delayed first hydration can hand off focus. */
export function onViewerMount(element: HTMLDivElement | null) {
  mounted = element;
  if (element) finishWait();
}

/** Install once per document. A failed island must never leave the page locked without a way out. */
export function watchPendingViewers() {
  let noticeTimer: number | undefined;
  document.addEventListener('viewer:failed', (event) => {
    const host = document.getElementById('media-viewers');
    if (!host || event.target !== host || host.dataset.viewer !== $activeViewer.get()) return;
    closeModal();
    const alert = host.querySelector<HTMLElement>('[role="alert"]');
    if (!alert) return;
    alert.hidden = false;
    window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => {
      alert.hidden = true;
    }, 6000);
  });
  $activeViewer.subscribe((viewer) => {
    finishWait();
    const host = document.getElementById('media-viewers');
    if (!host) return;
    if (!viewer) {
      delete host.dataset.viewer;
      return;
    }
    const alert = host.querySelector<HTMLElement>('[role="alert"]');
    if (alert) alert.hidden = true;
    host.dataset.viewer = viewer;
    // A warm viewer cancels this before it paints. Look up the current localized
    // dialog each time because Astro replaces the body during client navigation.
    timer = window.setTimeout(() => {
      // A close and reopen in one tick can retain the same mounted portal.
      if (mounted?.isConnected) return finishWait();
      const dialog = document.querySelector<HTMLDialogElement>('#pending-viewer');
      if (!dialog) return;
      dialog.oncancel = cancelWait;
      dialog.querySelector('button')?.addEventListener('click', cancelWait, { once: true });
      dialog.showModal();
    }, 180);
    host.dispatchEvent(new Event('viewer:request'));
  });
  document.addEventListener('keydown', (event) => {
    if (timer !== undefined && event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) {
      event.preventDefault();
      closeModal();
    }
  });
}
