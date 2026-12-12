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
    const headings = Array.from(article?.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6') ?? []).filter(
      (heading) => heading.id && !heading.closest('.link-preview-block'),
    );
    if (!headings.length) {
      refresh = undefined;
      select();
      return;
    }

    function update(entries?: IntersectionObserverEntry[]) {
      const lockedId = getLockedHeadingId();
      const locked = lockedId && headings.find((heading) => heading.id === lockedId);
      if (locked) return select(locked);

      // The initial delivery contains all targets in observation order, including offscreen ones.
      // Reuse those rectangles instead of forcing layout for every heading on page load.
      if (entries?.length === headings.length) {
        for (let index = entries.length - 1; index >= 0; index--) {
          if (entries[index].boundingClientRect.top <= offsetTop) return select(entries[index].target);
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
    for (const heading of headings) observer.observe(heading);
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
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        document.removeEventListener('astro:page-load', schedule);
        document.removeEventListener('content:decrypted', schedule);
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
}

/** Subscribe only for the lifetime of the visible navigation surface. */
export function useActiveHeading({ offsetTop = 80 }: UseActiveHeadingOptions = {}): string {
  const store = useMemo(() => createHeadingStore(offsetTop), [offsetTop]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
}
