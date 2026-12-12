import { getLockedHeadingId } from '@lib/heading-scroll-lock';
import { useMemo, useSyncExternalStore } from 'react';

/** Track the last section to cross the reading line just below the fixed header. */
function createHeadingStore(offsetTop: number) {
  let current = '';
  const listeners = new Set<() => void>();
  let observer: IntersectionObserver | undefined;
  let article: HTMLElement | null = null;
  let frame: number | undefined;
  let refresh: (() => void) | undefined;

  function select(heading?: Element) {
    const id = heading?.id ?? '';
    if (id === current) return;
    current = id;
    for (const listener of listeners) listener();
  }

  function observe() {
    frame = undefined;
    observer?.disconnect();
    observer = undefined;
    if (refresh) document.removeEventListener('scrollend', refresh);
    article = document.querySelector('article');
    const targets = Array.from(article?.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6') ?? []).filter(
      (heading) => heading.id && !heading.closest('.link-preview-block'),
    );
    if (!targets.length) {
      refresh = undefined;
      select();
      return;
    }

    // A boxless target reports top=0, even if it follows the current section. Preserve
    // offscreen boxes but remove hidden ones before relying on document order.
    const hidden = new Set<Element>();
    let headings: HTMLElement[] = [];
    function update(entries?: IntersectionObserverEntry[]) {
      if (entries) {
        let changed = !headings.length;
        for (const { target, boundingClientRect: rect } of entries) {
          const boxless = !rect.width && !rect.height;
          if (hidden.has(target) === boxless) continue;
          if (boxless) hidden.add(target);
          else hidden.delete(target);
          changed = true;
        }
        if (changed) headings = targets.filter((heading) => !hidden.has(heading));
      }

      const lockedId = getLockedHeadingId();
      const locked = lockedId && headings.find((heading) => heading.id === lockedId);
      if (locked) return select(locked);

      // The initial delivery contains all targets in observation order, including offscreen ones.
      // Reuse those rectangles instead of forcing layout for every heading on page load.
      if (entries?.length === targets.length) {
        for (let index = entries.length - 1; index >= 0; index--) {
          const { target, boundingClientRect } = entries[index];
          if (!hidden.has(target) && boundingClientRect.top <= offsetTop) return select(target);
        }
        select();
        return;
      }

      // Headings in a prose article follow document order. A jump can skip the entire viewport
      // between frames, so also reconcile once at scrollend, never on each scroll event.
      let low = 0;
      let high = headings.length;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (headings[mid].getBoundingClientRect().top <= offsetTop) low = mid + 1;
        else high = mid;
      }
      select(headings[low - 1]);
    }

    observer = new IntersectionObserver(
      (entries, source) => {
        // A queued callback may belong to a previous article or its pre-decryption DOM.
        if (source === observer) update(entries);
      },
      { rootMargin: `-${offsetTop}px 0px 0px 0px`, threshold: 1 },
    );
    for (const heading of targets) observer.observe(heading);
    refresh = () => update();
    document.addEventListener('scrollend', refresh);
  }

  function schedule(event?: Event) {
    // Mount and astro:page-load often describe the same DOM. Decryption changes it in place.
    if (event?.type === 'astro:page-load' && article && article === document.querySelector('article')) return;
    frame ??= requestAnimationFrame(observe);
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) {
        schedule();
        document.addEventListener('astro:page-load', schedule);
        document.addEventListener('content:decrypted', schedule);
        document.addEventListener('content:tab-change', schedule);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        document.removeEventListener('astro:page-load', schedule);
        document.removeEventListener('content:decrypted', schedule);
        document.removeEventListener('content:tab-change', schedule);
        if (refresh) document.removeEventListener('scrollend', refresh);
        refresh = undefined;
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined;
        observer?.disconnect();
        observer = undefined;
        article = null;
        current = '';
      };
    },
    getSnapshot: () => current,
    getServerSnapshot: () => '',
  };
}

export interface UseActiveHeadingOptions {
  /** Reading line just below the fixed header, in CSS pixels. */
  offsetTop?: number;
  /** Pause tracking independently of a mounted outline's browsing state. */
  enabled?: boolean;
}

const defaultOffset = 80;
// The phone header and an open drawer read the same article. No shared state is created during SSR.
const pageStore = typeof document === 'undefined' ? undefined : createHeadingStore(defaultOffset);
const skipSubscription = () => () => {};

/** Subscribe only for the lifetime of the visible navigation surface. */
export function useActiveHeading({ offsetTop = defaultOffset, enabled = true }: UseActiveHeadingOptions = {}): string {
  const store = useMemo(
    () => (offsetTop === defaultOffset && pageStore ? pageStore : createHeadingStore(offsetTop)),
    [offsetTop],
  );
  return useSyncExternalStore(
    enabled ? store.subscribe : skipSubscription,
    enabled ? store.getSnapshot : store.getServerSnapshot,
    store.getServerSnapshot,
  );
}
