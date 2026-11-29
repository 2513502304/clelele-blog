import { useEffect, useState } from 'react';
import type { HpoiPurchase } from '@/lib/hpoi/purchases-schema';

const endpoint = '/api/hpoi/purchases';

/** One owner-only, memory-only index per visible collection. Multiple cards share pending reads. */
function createOwnerIndex(signal: AbortSignal) {
  const records = new Map<string, HpoiPurchase[]>();
  const pending = new Map<string, Promise<HpoiPurchase[]>>();
  let loading: Promise<void> | undefined;
  async function request(init?: RequestInit) {
    const response = await fetch(endpoint, { ...init, cache: 'no-store', signal });
    if (!response.ok) throw new Error('Private purchases unavailable.');
    return response.json();
  }
  function warm() {
    loading ??= request()
      .then((view) => {
        if (!view.configured) throw new Error('Private purchase store is unavailable.');
        for (const row of (view.snapshot?.records ?? []) as HpoiPurchase[]) {
          const group = records.get(row.figureId);
          if (group) group.push(row);
          else records.set(row.figureId, [row]);
        }
      })
      .catch((error) => {
        loading = undefined;
        throw error;
      });
    return loading;
  }
  return {
    peek: (id: string) => records.get(id),
    warm,
    async read(id: string) {
      await warm();
      const cached = records.get(id);
      if (cached) return cached;
      let lookup = pending.get(id);
      if (!lookup) {
        lookup = request({
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'figure', figureId: id }),
        })
          .then((data) => {
            const rows: HpoiPurchase[] = data.records;
            if (!Array.isArray(rows) || !rows.length || rows.some((row) => row.figureId !== id))
              throw new Error('Incomplete private purchase response.');
            records.set(id, rows);
            return rows;
          })
          .finally(() => pending.delete(id));
        pending.set(id, lookup);
      }
      return lookup;
    },
  };
}
export type OwnerPurchaseIndex = ReturnType<typeof createOwnerIndex>;

export interface OwnerPurchaseSession {
  index: OwnerPurchaseIndex;
  Detail: typeof import('@/components/hpoi/HpoiPurchaseDetail').default | null;
}

/** Release owner data on hide or navigation and reauthorize when the collection is restored. */
export function useHpoiOwnerPurchases(owner: boolean) {
  const [index, setIndex] = useState<OwnerPurchaseSession>();
  useEffect(() => {
    if (!owner) {
      setIndex(undefined);
      return;
    }
    let controller: AbortController;
    function clear() {
      controller?.abort();
      setIndex(undefined);
    }
    async function open(verify: boolean) {
      clear();
      if (document.hidden) return;
      const current = new AbortController();
      controller = current;
      try {
        if (verify && !(await fetch('/api/site-profile/access', { cache: 'no-store', signal: current.signal })).ok) return;
        if (current.signal.aborted) return;
        const next = createOwnerIndex(current.signal);
        // Resolve the component before a click. Mounting React.lazy on a warm record still suspends its first paint.
        const [Detail] = await Promise.all([
          import('@/components/hpoi/HpoiPurchaseDetail').then(
            (module) => module.default,
            () => null,
          ),
          next.warm().catch(() => {
            /* Opening retries a failed index load. */
          }),
        ]);
        if (!current.signal.aborted) setIndex({ index: next, Detail });
      } catch {
        /* On a read failure the open card can retry. */
      }
    }
    const visible = () => {
      if (document.hidden) clear();
      else void open(true);
    };
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) void open(true);
    };
    void open(false);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', restored);
    return () => {
      clear();
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', restored);
    };
  }, [owner]);
  return owner ? index : undefined;
}
