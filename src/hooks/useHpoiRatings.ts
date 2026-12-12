import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import type { HpoiCollectionItem, HpoiFigureDetail } from '@/types/hpoi';

type Detail = HpoiFigureDetail;
const pending = new Map<string, Promise<Record<string, Detail>>>();
const CACHE_MS = 30 * 60 * 1000;
const BATCH_SIZE = 6;

interface Snapshot {
  limit: number;
  ids: string;
  scores: Record<string, Detail>;
  batches: string[][];
  expires: number;
}

/** Only pagination raises the limit. A search or sort can also produce a
 * longer prefix, but must start a new lookup for previously missing scores.
 * Keep the delimiter in the comparison so ID 12 never extends ID 1. */
function appendedIds(previous: Snapshot, limit: number, ids: string) {
  if (!previous.ids || limit <= previous.limit || !ids.startsWith(`${previous.ids},`)) return;
  return ids.slice(previous.ids.length + 1).split(',');
}

/** Reuse optional scores across overlapping categories; never retry a failed batch in a render loop. */
async function readRatings(ids: string[]) {
  const url = `/api/hpoi/ratings?ids=${[...ids].sort().join(',')}&details=1&v=4`;
  let request = pending.get(url);
  if (!request) {
    request = Promise.allSettled([...pending.values()])
      .then(() => fetch(url))
      .then(async (response) => {
        if (!response.ok) throw new Error('Ratings unavailable');
        const data = await response.json();
        const scores: Record<string, Detail> = {};
        for (const id of ids) {
          // Absent/invalid IDs are temporary failures, not a cacheable "unrated" result.
          const detail = data?.[id];
          if (!detail || (detail.score !== null && !(typeof detail.score === 'string' && /^\d+(\.\d+)?$/.test(detail.score))))
            continue;
          scores[id] = detail;
          // Old containers can still serve score-only responses during a rolling deployment.
          if (!detail.specs) continue;
          try {
            sessionStorage.setItem(
              `hpoi-detail-v4:${id}`,
              JSON.stringify({ detail: scores[id], expires: Date.now() + CACHE_MS }),
            );
          } catch {
            /* Optional storage. */
          }
        }
        return scores;
      })
      .finally(() => pending.delete(url));
    pending.set(url, request);
  }
  return request;
}

/** Covers render immediately. Scores arrive independently; callers may wait only for explicit score sorting. */
export function useHpoiRatings(items: HpoiCollectionItem[], limit: number) {
  const ids = items.map((item) => item.id).join(',');
  const [state, setState] = useState<Snapshot>({ limit, ids: '', scores: {}, batches: [], expires: 0 });
  // Publishing a batch or typing another letter with identical results
  // must not restart the loader. Read the page limit only when the IDs change.
  const snapshot = useEffectEvent(() => ({ previous: state, limit }));
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const { previous, limit } = snapshot();
      const now = Date.now();
      const appended = now < previous.expires ? appendedIds(previous, limit, ids) : undefined;
      const scores: Record<string, Detail> = appended ? { ...previous.scores } : {};
      const missing: string[] = [];
      let expires = appended ? previous.expires : now + CACHE_MS;
      // Keep missing/failed scores settled while extending the list. Nothing
      // about a failure is written to storage or carried into a new search.
      for (const id of appended ?? ids.split(',').filter(Boolean)) {
        try {
          const cached = JSON.parse(sessionStorage.getItem(`hpoi-detail-v4:${id}`) || 'null');
          if (cached?.expires > now && cached.detail) {
            expires = Math.min(expires, cached.expires);
            scores[id] = cached.detail;
            continue;
          }
        } catch {
          /* Optional storage. */
        }
        missing.push(id);
      }
      // Keep each old batch intact, including a partially filled one already
      // in flight. Repacking on a second scroll would defeat request sharing.
      const batches = appended ? [...previous.batches] : [];
      for (let i = 0; i < missing.length; i += BATCH_SIZE) batches.push(missing.slice(i, i + BATCH_SIZE));

      // Publish cached scores immediately, then settle each batch independently.
      // Failed and absent scores leave the queue just like successful results.
      for (let i = 0; !cancelled; i++) {
        setState({ limit, ids, expires, scores: { ...scores }, batches: batches.slice(i) });
        const batch = batches[i];
        if (!batch) return;
        try {
          Object.assign(scores, await readRatings(batch));
        } catch {
          /* Leave failed enrichment absent; the list cover and score remain usable. */
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [ids]);
  // Keep settled labels steady even in the first frame before the effect runs.
  const pendingIds = useMemo(() => {
    if (state.ids === ids) return new Set(state.batches.flat());
    const appended = appendedIds(state, limit, ids);
    return new Set(appended ? [...state.batches.flat(), ...appended] : ids.split(',').filter(Boolean));
  }, [state, limit, ids]);
  return {
    details: state.scores,
    scores: Object.fromEntries(Object.entries(state.scores).map(([id, d]) => [id, d.score])),
    pendingIds,
    loading: pendingIds.size > 0,
  };
}
