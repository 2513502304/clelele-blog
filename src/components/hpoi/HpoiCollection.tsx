import { useHpoiCollection, useHpoiMembership } from '@hooks/useHpoiCollection';
import { useHpoiRatings } from '@hooks/useHpoiRatings';
import { useSiteAdminAccess } from '@hooks/useSiteAdminAccess';
import { useTranslation } from '@hooks/useTranslation';
import { Icon } from '@iconify/react';
import { createHpoiImageProxyUrl } from '@lib/hpoi/image';
import { releasePeriod, stateColor } from '@lib/hpoi/releases';
import { sortHpoiCollectionItems } from '@lib/hpoi/sort';
import { cn } from '@lib/utils';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { InlineSpinner } from '@/components/ui/InlineSpinner';
import { useHpoiOwnerPurchases } from '@/hooks/useHpoiOwnerPurchases';
import type { TranslationKey } from '@/i18n/types';
import type { ManualFigure } from '@/lib/hpoi/manual-schema';
import type { HpoiCollectionItem, HpoiCollectionState, HpoiProfileStats, HpoiSortDirection, HpoiSortKey } from '@/types/hpoi';
import { HPOI_COLLECTION_STATES } from '@/types/hpoi';
import { CollectionLoadMore } from '../collection/CollectionLoadMore';
import StyleGalleryGrid, { StyleGalleryLayoutToggle } from '../style-gallery/StyleGalleryGrid';
import { HpoiCard } from './HpoiCard';
import { HpoiReleaseCalendar } from './HpoiReleaseCalendar';
import { ManualFigureCard } from './ManualFigureCard';

const ManualFigureAdmin = lazy(() => import('./ManualFigureAdmin'));

const STATE_LABELS: Record<HpoiCollectionState, TranslationKey> = {
  all: 'hpoi.all',
  care: 'hpoi.care',
  want: 'hpoi.want',
  preorder: 'hpoi.preorder',
  buy: 'hpoi.buy',
  resell: 'hpoi.resell',
};

const PROFILE_STATS: Array<{ field: keyof HpoiProfileStats; label: TranslationKey; icon: string }> = [
  { field: 'owned', label: 'hpoi.owned', icon: 'ri:archive-stack-line' },
  { field: 'totalSpent', label: 'hpoi.totalSpent', icon: 'ri:wallet-3-line' },
  { field: 'amazonChange', label: 'hpoi.amazonChange', icon: 'ri:line-chart-line' },
  { field: 'wanted', label: 'hpoi.wanted', icon: 'ri:heart-3-line' },
  { field: 'preordered', label: 'hpoi.preordered', icon: 'ri:calendar-check-line' },
  { field: 'pendingPayment', label: 'hpoi.pendingPayment', icon: 'ri:bank-card-line' },
];

const SORT_OPTIONS: Array<{ key: HpoiSortKey; label: TranslationKey }> = [
  { key: 'default', label: 'hpoi.sortDefault' },
  { key: 'id', label: 'hpoi.sortId' },
  { key: 'title', label: 'hpoi.sortTitle' },
  { key: 'score', label: 'hpoi.sortScore' },
  { key: 'releaseDate', label: 'hpoi.sortReleaseDate' },
];

/** Reuse public category snapshots while a bounded background crawl refreshes their membership. */
export function HpoiCollection() {
  const owner = useSiteAdminAccess();
  const [editor, setEditor] = useState<{ initialId?: string } | null>(null);
  const [manualAttempt, setManualAttempt] = useState(0);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!owner) return;
    const params = new URLSearchParams(location.search);
    if (params.get('manual') === '1') {
      const id = params.get('entry') ?? '';
      setEditor({ initialId: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : undefined });
    }
  }, [owner]);
  function manage(trigger: HTMLElement, initialId?: string) {
    opener.current = trigger;
    const url = new URL(location.href);
    url.searchParams.set('manual', '1');
    if (initialId) url.searchParams.set('entry', initialId);
    else url.searchParams.delete('entry');
    history.replaceState(history.state, '', url);
    setEditor({ initialId });
  }
  function close() {
    const url = new URL(location.href);
    url.searchParams.delete('manual');
    url.searchParams.delete('entry');
    history.replaceState(history.state, '', url);
    setEditor(null);
  }
  return (
    <>
      <CollectionContents owner={owner} onManage={manage} manualRevision={manualAttempt} />
      {owner && editor && (
        <Suspense fallback={<output className="block text-sm">正在打开手录藏品…</output>}>
          <ManualFigureAdmin
            initialId={editor.initialId}
            onClose={close}
            onRestoreFocus={() =>
              (opener.current?.isConnected
                ? opener.current
                : document.querySelector<HTMLElement>('[data-manual-manage]')
              )?.focus({ preventScroll: true })
            }
            onSaved={() => {
              // A refreshed search or an unpublished card can remove the original opener after the dialog closes.
              opener.current = null;
              setManualAttempt((n) => n + 1);
            }}
          />
        </Suspense>
      )}
    </>
  );
}
type ManageFigure = (trigger: HTMLElement, initialId?: string) => void;

function CollectionContents({
  owner,
  onManage,
  manualRevision,
}: {
  owner: boolean;
  onManage: ManageFigure;
  manualRevision: number;
}) {
  const { t, locale } = useTranslation();
  const [activeState, setActiveState] = useState<HpoiCollectionState>('all');
  const [sortKey, setSortKey] = useState<HpoiSortKey>('default');
  const [sortDirection, setSortDirection] = useState<HpoiSortDirection>('asc');

  const [masonry, setMasonry] = useState(true);
  const collection = useHpoiCollection(activeState);
  const purchases = useHpoiOwnerPurchases(owner);
  const externalMembership = useHpoiMembership();
  const [manual, setManual] = useState<ManualFigure[]>([]);
  const [manualLoading, setManualLoading] = useState(true);
  const [manualError, setManualError] = useState(false);
  const [manualAttempt, setManualAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: An explicit retry refetches public manual entries.
  useEffect(() => {
    const controller = new AbortController();
    setManualLoading(true);
    fetch('/api/hpoi/manual', { signal: controller.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const body = await r.json();
        if (!Array.isArray(body.items)) throw new Error();
        if (!controller.signal.aborted) {
          setManual(body.items);
          setManualError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setManualError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setManualLoading(false);
      });
    return () => controller.abort();
  }, [manualAttempt, manualRevision]);
  const membership = useMemo(
    () => new Map([...externalMembership, ...manual.map((f) => [`manual-${f.id}`, f.state] as const)]),
    [externalMembership, manual],
  );
  const allItems = useMemo<HpoiCollectionItem[]>(
    () => [
      ...manual
        .filter((f) => activeState === 'all' || activeState === f.state)
        .map((f) => ({
          id: `manual-${f.id}`,
          title: f.title,
          manual: f,
          detailUrl: '',
          imageUrl: null,
          releaseText: null,
          releaseDate: null,
          score: null,
        })),
      ...collection.items,
    ],
    [manual, activeState, collection.items],
  );
  const [calendar, setCalendar] = useState(true);
  const [release, setRelease] = useState('');
  const [query, setQuery] = useState('');
  const matches = useMemo(() => {
    const terms = query.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return allItems;
    // Filter the category snapshot before sorting, calendar grouping and visible-card pagination.
    return allItems.filter((item) => {
      const title = `${item.title} ${item.manual?.maker ?? ''} ${item.manual?.kind ?? ''} ${item.id}`
        .normalize('NFKC')
        .toLowerCase();
      return terms.every((term) => title.includes(term));
    });
  }, [allItems, query]);
  const filtered = useMemo(() => {
    if (!release) return matches;
    return matches.filter((item) => (release === 'undated' ? !releasePeriod(item).month : item.releaseDate === release));
  }, [matches, release]);
  const [visibleCount, setVisibleCount] = useState(24);
  const detailItems = useMemo(
    () => [
      ...new Map(
        [
          ...sortHpoiCollectionItems(filtered, sortKey, sortDirection).slice(0, visibleCount),
          ...(sortKey === 'score' ? filtered.filter((item) => !item.score) : []),
        ].map((item) => [item.id, item]),
      ).values(),
    ],
    [filtered, sortKey, sortDirection, visibleCount],
  );
  const upstreamDetails = useMemo(() => detailItems.filter((item) => !item.manual), [detailItems]);
  const ratings = useHpoiRatings(upstreamDetails, visibleCount);
  const data = collection.meta?.profile ? { ...collection.meta, profile: collection.meta.profile } : null;
  const error = collection.error;
  const combinedComplete = collection.complete && !manualLoading && !manualError;
  function retrySources() {
    if (error) collection.loadMore();
    if (manualError) setManualAttempt((n) => n + 1);
  }
  const waitingForComplete =
    ((sortKey !== 'default' || sortDirection !== 'asc') && !collection.complete && !error) ||
    (sortKey === 'score' && filtered.some((item) => !item.score && ratings.pendingIds.has(item.id)));
  const activeItems = useMemo(
    () =>
      sortHpoiCollectionItems(
        filtered.map((item) => ({ ...item, score: item.score ?? ratings.scores[item.id] ?? null })),
        sortKey,
        sortDirection,
      ),
    [filtered, ratings.scores, sortKey, sortDirection],
  );
  const visibleItems = waitingForComplete ? [] : activeItems.slice(0, visibleCount);
  const loadMore = () => {
    setVisibleCount((n) => n + 24);
  };

  function handleStateChange(state: HpoiCollectionState) {
    setActiveState(state);
    setRelease('');
    setVisibleCount(24);
  }

  function handleSortChange(key: HpoiSortKey) {
    setSortKey(key);
    setVisibleCount(24);
  }

  function toggleSortDirection() {
    setSortDirection((direction) => (direction === 'asc' ? 'desc' : 'asc'));
    setVisibleCount(24);
  }

  if (!data && (!error || manualLoading) && !manual.length) return <HpoiCollectionSkeleton />;

  if (!data && error && !manual.length) {
    return (
      <div className="flex min-h-80 flex-col items-center justify-center gap-4 py-10 text-center">
        <Icon icon="ri:cloud-off-line" className="size-8 text-muted-foreground" />
        <p className="text-muted-foreground text-sm">{t('hpoi.error')}</p>
        {owner && (
          <button
            type="button"
            data-manual-manage
            aria-haspopup="dialog"
            onClick={(e) => onManage(e.currentTarget)}
            className="underline"
          >
            {t('hpoi.manualManage')}
          </button>
        )}
        <button
          type="button"
          onClick={retrySources}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground text-sm transition-colors hover:bg-primary/90"
        >
          <Icon icon="ri:refresh-line" className="size-4" />
          {t('hpoi.retry')}
        </button>
      </div>
    );
  }

  const updatedAt =
    data &&
    new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(data.fetchedAt));

  return (
    <div className="space-y-6 py-4">
      {data && (
        <>
          <header className="flex flex-wrap items-center justify-between gap-4">
            <a
              href={data.profile.profileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex min-w-0 items-center gap-3"
            >
              {data.profile.avatarUrl ? (
                <img
                  src={createHpoiImageProxyUrl(data.profile.avatarUrl)}
                  alt=""
                  className="size-12 shrink-0 rounded-full border border-border object-cover"
                />
              ) : (
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Icon icon="ri:user-line" className="size-5" />
                </span>
              )}
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 font-semibold transition-colors group-hover:text-primary">
                  {data.profile.name}
                  <Icon icon="ri:external-link-line" className="size-3.5 opacity-50" />
                </span>
                {data.profile.signature && (
                  <span className="mt-0.5 block truncate text-muted-foreground text-sm">{data.profile.signature}</span>
                )}
              </span>
            </a>
            <span className="text-muted-foreground text-xs">{t('hpoi.updatedAt', { time: updatedAt ?? '' })}</span>
          </header>

          <dl className="grid desktop:grid-cols-6 grid-cols-3 border-border border-y md:grid-cols-2">
            {PROFILE_STATS.map((stat) => (
              <div
                key={stat.field}
                className="flex min-w-0 items-center gap-2.5 border-border border-r px-3 py-3 last:border-r-0"
              >
                <Icon icon={stat.icon} className="size-4 shrink-0 text-primary" />
                <div className="min-w-0">
                  <dt className="truncate text-muted-foreground text-xs">{t(stat.label)}</dt>
                  <dd className="truncate font-semibold text-sm tabular-nums">{data.profile.stats[stat.field] ?? '—'}</dd>
                </div>
              </div>
            ))}
          </dl>
        </>
      )}
      {data && data.warnings.length > 0 && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-800 text-sm dark:text-amber-300">
          <Icon icon="ri:error-warning-line" className="mt-0.5 size-4 shrink-0" />
          <span>{t('hpoi.partialWarning')}</span>
        </div>
      )}

      {manualError && (
        <button
          type="button"
          className="block text-muted-foreground text-sm underline"
          onClick={() => setManualAttempt((n) => n + 1)}
        >
          {t('hpoi.manualRetry')}
        </button>
      )}
      <div className="flex items-stretch gap-2">
        <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-background px-3 focus-within:border-primary">
          <Icon icon="ri:search-line" className="shrink-0 text-muted-foreground" />
          <input
            type="search"
            value={query}
            aria-label={t('hpoi.search')}
            placeholder={t('hpoi.search')}
            className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
            onChange={(event) => {
              const next = event.currentTarget.value;
              if (!query.trim() && next.trim()) setActiveState('all');
              setQuery(next);
              setRelease('');
              setVisibleCount(24);
            }}
          />
        </label>
        {owner && (
          <button
            type="button"
            data-manual-manage
            aria-haspopup="dialog"
            aria-label={t('hpoi.manualManage')}
            title={t('hpoi.manualManage')}
            onClick={(e) => onManage(e.currentTarget)}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-sm transition hover:border-primary/40 hover:text-primary focus-visible:outline-primary"
          >
            <Icon icon="ri:archive-stack-line" className="size-4" />
            <span className="max-[460px]:sr-only">{t('hpoi.manualManage')}</span>
          </button>
        )}
      </div>
      <div className="overflow-x-auto border-border border-b" role="tablist" aria-label={t('hpoi.title')}>
        <div className="flex min-w-max items-center gap-6">
          {HPOI_COLLECTION_STATES.map((state) => (
            <button
              key={state}
              type="button"
              role="tab"
              aria-selected={activeState === state}
              onClick={() => handleStateChange(state)}
              className={cn(
                'relative flex items-center gap-1.5 pb-2.5 font-medium text-sm transition-colors',
                activeState === state ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {state !== 'all' && (
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: stateColor[state] }}
                />
              )}
              {t(STATE_LABELS[state])}
              {state === activeState && combinedComplete && (
                <span className="text-xs tabular-nums opacity-60">{activeItems.length}</span>
              )}
              {activeState === state && <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary" />}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-expanded={calendar}
            className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border px-3 text-sm"
            onClick={() => {
              setRelease('');
              setVisibleCount(24);
              setCalendar((v) => !v);
            }}
          >
            <Icon icon="ri:calendar-line" />
            {t('hpoi.calendar')}
          </button>
          <StyleGalleryLayoutToggle masonry={masonry} onChange={() => setMasonry((value) => !value)} locale={locale} />
        </div>
        <div className="flex gap-2">
          <label htmlFor="hpoi-sort" className="sr-only">
            {t('hpoi.sortBy')}
          </label>
          <div className="relative">
            <Icon
              icon="ri:sort-alphabet-asc"
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <select
              id="hpoi-sort"
              value={sortKey}
              onChange={(event) => handleSortChange(event.target.value as HpoiSortKey)}
              className="h-9 appearance-none rounded-md border border-border bg-background pr-8 pl-8 text-sm outline-none transition-colors hover:border-primary/40 focus:border-primary"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.key} value={option.key}>
                  {t(option.label)}
                </option>
              ))}
            </select>
            <Icon
              icon="ri:arrow-down-s-line"
              className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted-foreground"
            />
          </div>
          <button
            type="button"
            title={sortDirection === 'asc' ? t('hpoi.sortAscending') : t('hpoi.sortDescending')}
            aria-label={sortDirection === 'asc' ? t('hpoi.sortAscending') : t('hpoi.sortDescending')}
            onClick={toggleSortDirection}
            className="flex size-9 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            <Icon icon={sortDirection === 'asc' ? 'ri:sort-asc' : 'ri:sort-desc'} className="size-4" />
          </button>
        </div>
      </div>

      {calendar && (
        <HpoiReleaseCalendar
          key={activeState}
          selected={release}
          onSelect={(value) => {
            setRelease(value);
            setVisibleCount(24);
          }}
          failed={error || manualError}
          retry={retrySources}
          items={matches}
          state={activeState}
          membership={membership}
          complete={combinedComplete}
        />
      )}
      {waitingForComplete && (
        <output
          className="flex items-center gap-2 text-muted-foreground text-sm"
          aria-busy={collection.loading || ratings.loading}
        >
          {(collection.loading || ratings.loading) && <InlineSpinner />}
          {locale.startsWith('zh')
            ? '正在读取当前分类，以完成完整排序…'
            : locale.startsWith('ja')
              ? '並べ替えのために読み込み中…'
              : 'Loading this category for complete sorting…'}
        </output>
      )}
      <StyleGalleryGrid masonry={masonry}>
        {visibleItems.map((item) =>
          item.manual ? (
            <ManualFigureCard key={item.id} figure={item.manual} masonry={masonry} onManage={owner ? onManage : undefined} />
          ) : (
            <HpoiCard
              key={item.id}
              item={item}
              state={activeState === 'all' ? (membership.get(item.id) ?? 'all') : activeState}
              specs={ratings.details[item.id]?.specs}
              purchases={purchases}
              masonry={masonry}
              ratingLoading={!item.score && ratings.pendingIds.has(item.id)}
            />
          ),
        )}
      </StyleGalleryGrid>
      {manualLoading && !activeItems.length && <output>{t('common.loading')}</output>}
      {combinedComplete && activeItems.length === 0 && (
        <p className="py-8 text-center text-muted-foreground">{t(query.trim() ? 'hpoi.noMatches' : 'hpoi.noItems')}</p>
      )}
      <CollectionLoadMore
        more={!collection.complete || visibleCount < activeItems.length}
        loading={collection.loading && visibleCount >= activeItems.length}
        error={error}
        onLoad={error ? collection.loadMore : loadMore}
        locale={locale}
        rootMargin="600px"
      />

      {data && (
        <footer className="flex justify-end border-border border-t pt-3">
          <a
            href={data.profile.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-muted-foreground text-xs transition-colors hover:text-primary"
          >
            {t('hpoi.source')}
            <Icon icon="ri:external-link-line" className="size-3" />
          </a>
        </footer>
      )}
    </div>
  );
}

function HpoiCollectionSkeleton() {
  return (
    <div className="space-y-6 py-4" aria-hidden="true">
      <div className="flex items-center gap-3">
        <div className="size-12 animate-pulse rounded-full bg-muted" />
        <div className="space-y-2">
          <div className="h-4 w-28 animate-pulse rounded bg-muted" />
          <div className="h-3 w-44 animate-pulse rounded bg-muted" />
        </div>
      </div>
      <div className="grid desktop:grid-cols-6 grid-cols-3 gap-px border-border border-y md:grid-cols-2">
        {PROFILE_STATS.map((stat) => (
          <div key={stat.field} className="h-16 animate-pulse bg-muted/70" />
        ))}
      </div>
      <div className="grid desktop:grid-cols-4 grid-cols-3 gap-3 md:grid-cols-2">
        {Array.from({ length: 8 }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed skeleton placeholders have no domain identifier
          <div key={index} className="overflow-hidden rounded-lg border border-border">
            <div className="aspect-square animate-pulse bg-muted" />
            <div className="space-y-2 p-3">
              <div className="h-4 animate-pulse rounded bg-muted" />
              <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
