import { type OverviewPage, unpackOverview } from '@lib/style-gallery-overview-payload';
import { useCallback, useEffect, useRef, useState } from 'react';

type Cursor = number | 'all';

/** Ordinary browsing pages complete stacks. Global operations can upgrade to the entire public revision. */
export function useOverviewPages(initial: OverviewPage) {
  const [examples, setExamples] = useState(() => unpackOverview(initial.payload));
  const [page, setPage] = useState(initial);
  const [progress, setProgress] = useState<{ cursor: Cursor; status: 'loading' | 'failed' } | null>(null);
  const deleted = useRef(new Set<string>());
  const accepted = useRef(initial);
  const request = useRef<{ cursor: Cursor; controller: AbortController; task: Promise<void> } | null>(null);
  useEffect(
    () => () => {
      request.current?.controller.abort();
      request.current = null;
    },
    [],
  );
  const load = useCallback((cursor: Cursor): Promise<void> => {
    // A sentinel notification can still be queued for the page that just finished.
    const { full, next: expected, revision } = accepted.current;
    if (full || (cursor !== 'all' && cursor !== expected)) return Promise.resolve();
    const previous = request.current;
    if (previous) {
      if (previous.cursor === cursor || previous.cursor === 'all') return previous.task;
      previous.controller.abort();
    }
    const controller = new AbortController();
    setProgress({ cursor, status: 'loading' });
    const task = (async () => {
      try {
        const params = new URLSearchParams({ offset: String(cursor), revision });
        const response = await fetch(`/api/style-gallery/overview-page?${params}`, { signal: controller.signal });
        if (!response.ok) throw Error('Gallery page unavailable');
        const next: OverviewPage = await response.json();
        if (controller.signal.aborted) return;
        const rows = unpackOverview(next.payload).filter((row) => !deleted.current.has(row.id));
        accepted.current = next;
        setExamples((current) => (next.full ? rows : [...current, ...rows]));
        setPage(next);
        setProgress(null);
      } catch {
        if (!controller.signal.aborted) setProgress({ cursor, status: 'failed' });
      } finally {
        if (request.current?.controller === controller) request.current = null;
      }
    })();
    request.current = { cursor, controller, task };
    return task;
  }, []);
  const remove = useCallback((id: string) => {
    deleted.current.add(id);
    setExamples((current) => current.filter((row) => row.id !== id));
  }, []);
  return { examples, page, progress, load, remove, removed: deleted.current };
}
