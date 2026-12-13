import { ErrorBoundary, InlineErrorFallback } from '@components/common';
import StyleGalleryDateRangeFilter from '@components/style-gallery/StyleGalleryDateRangeFilter';
import StyleGalleryVisualFilter, {
  type StyleGalleryVisualFilterLabels,
} from '@components/style-gallery/StyleGalleryVisualFilter';
import { createStyleGalleryDateRangeMatcher } from '@lib/style-gallery-date-range';
import type { StyleGalleryDateRangeLabels } from '@lib/style-gallery-date-range-labels';
import { getStyleGallerySourceThumbnail } from '@lib/style-gallery-image-key';
import {
  createStyleGallerySourceLightboxData,
  getStyleGalleryLightboxElementId,
  locateStyleGalleryElement,
  type StyleGalleryLightboxCopyLabels,
} from '@lib/style-gallery-lightbox-actions';
import { type MatrixItem, unpackMatrix } from '@lib/style-gallery-matrix-payload';
import { loadStyleGalleryDefaultPrompt, loadStyleGalleryPromptChoices } from '@lib/style-gallery-prompt-client';
import { loadStyleGalleryPromptSearchIndex } from '@lib/style-gallery-prompt-search-client';
import { getSelectedStyleGalleryPrompt } from '@lib/style-gallery-prompt-selection';
import {
  getStyleGalleryDefaultSortDirection,
  STYLE_GALLERY_SORT_DIRECTIONS,
  STYLE_GALLERY_SORT_KEYS,
  type StyleGallerySortKey,
} from '@lib/style-gallery-sort';
import { createGalleryTagMatcher, normalizeGalleryTag } from '@lib/style-gallery-tags';
import { useGalleryTags } from '@store/gallery-tags';
import { openModal } from '@store/modal';
import { parseAsString, parseAsStringLiteral, useQueryState, useQueryStates } from 'nuqs';
import { NuqsAdapter } from 'nuqs/adapters/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RiRefreshLine, RiSearchLine } from 'react-icons/ri';
import { InlineSpinner } from '@/components/ui/InlineSpinner';
import { useGalleryOriginalPosition } from '@/hooks/useGalleryOriginalPosition';
import { useProgressiveList } from '@/hooks/useProgressiveList';
import GalleryLocateButton from './GalleryLocateButton';
import GallerySortControls, { type GallerySortLabels } from './GallerySortControls';
import { GalleryTileIcon, GalleryTileSymbols } from './GalleryTileIcon';
import StyleGalleryCuration from './StyleGalleryCuration';
import { useGalleryTagSelection } from './StyleGalleryTagSelection';
import { GalleryTagEditor, GalleryTagFilter } from './StyleGalleryTags';

interface StyleGalleryImageIndexProps {
  matrix: string;
  availableDateKeys: readonly string[];
  galleryBasePath: string;
  locale: string;
  labels: StyleGalleryImageIndexLabels;
  lightboxCopyLabels: StyleGalleryLightboxCopyLabels;
}

export interface StyleGalleryImageIndexLabels extends GallerySortLabels {
  searchPlaceholder: string;
  limitedSearch: string;
  retry: string;
  loading: string;
  imageCount: string;
  exampleCount: string;
  likeCount: string;
  noMatches: string;
  view: string;
  loadMore: string;
  openImage: string;
  dateRange: StyleGalleryDateRangeLabels;
  visualFilter: StyleGalleryVisualFilterLabels;
}

const INITIAL_INDEX_ITEM_COUNT = 72;
const INDEX_ITEM_BATCH_SIZE = 72;
// 矩阵首批仍覆盖多个视口；仅首行 eager，避免几十个签名重定向同时争抢连接。
const EAGER_INDEX_ITEM_COUNT = 12;
const HIGH_PRIORITY_INDEX_ITEM_COUNT = 4;

function normalize(value: string) {
  return value.toLowerCase().trim();
}

function reportUrlStateError(error: unknown) {
  console.error('Failed to update style gallery image index URL state:', error);
}

/**
 * 高密度图片矩阵。筛选和排序后采用渐进挂载，未挂载的图片不会发出请求；已挂载卡片使用固定比例占位，
 * 防止后到图片改变网格位置。
 */
function StyleGalleryImageIndexContent({
  matrix,
  availableDateKeys,
  galleryBasePath,
  locale,
  labels,
  lightboxCopyLabels,
}: StyleGalleryImageIndexProps) {
  const items = useMemo(() => unpackMatrix(matrix), [matrix]);
  const [query, setQuery] = useQueryState('q', parseAsString.withDefault(''));
  const { index: tagIndex, status: tagStatus } = useGalleryTags();
  const [tag, setTag] = useQueryState('tag', parseAsString.withDefault(''));
  const matchTags = useMemo(() => createGalleryTagMatcher(query), [query]);
  const [{ sort: sortKey, dir: sortDirection }, setSortState] = useQueryStates({
    sort: parseAsStringLiteral(STYLE_GALLERY_SORT_KEYS).withDefault('default'),
    dir: parseAsStringLiteral(STYLE_GALLERY_SORT_DIRECTIONS).withDefault('asc'),
  });
  const [{ from: dateFrom, to: dateTo }, setDateRange] = useQueryStates({
    from: parseAsString.withDefault(''),
    to: parseAsString.withDefault(''),
  });
  const [visualMatches, setVisualMatches] = useState<Set<string> | null>(null);
  const [visualRevision, setVisualRevision] = useState(0);
  const [promptSearchIndex, setPromptSearchIndex] = useState<Record<string, string> | null>(null);
  const [promptSearchStatus, setPromptSearchStatus] = useState<'idle' | 'loading' | 'ready' | 'failed' | 'retrying'>('idle');
  const searchInput = useRef<HTMLInputElement>(null);
  const textSearch = Boolean(query.trim()) && !matchTags;
  const loadingIndex = promptSearchStatus === 'loading' || promptSearchStatus === 'retrying';
  // Keep known title/ID matches in place while retrying. A tag filter never
  // needs the prompt index, even if an earlier request is still running.
  const limitedSearch = textSearch && (promptSearchStatus === 'failed' || promptSearchStatus === 'retrying');
  const matchesDateRange = useMemo(
    () => createStyleGalleryDateRangeMatcher({ from: dateFrom, to: dateTo }),
    [dateFrom, dateTo],
  );

  const ensurePromptSearchIndex = useCallback(async () => {
    if (promptSearchIndex || loadingIndex) return;
    setPromptSearchStatus(promptSearchStatus === 'failed' ? 'retrying' : 'loading');
    try {
      setPromptSearchIndex(await loadStyleGalleryPromptSearchIndex());
      setPromptSearchStatus('ready');
      return true;
    } catch (error) {
      console.error('[style-gallery-index] Failed to load the prompt search index.', error);
      setPromptSearchStatus('failed');
    }
  }, [loadingIndex, promptSearchIndex, promptSearchStatus]);

  useEffect(() => {
    if (textSearch && promptSearchStatus === 'idle') void ensurePromptSearchIndex();
  }, [ensurePromptSearchIndex, promptSearchStatus, textSearch]);

  const visibleItems = useMemo(() => {
    const normalizedQuery = normalize(query);
    // The catalog already has the default order. Keep its identity through
    // tag hydration and never reverse the shared array in place.
    if (!normalizedQuery && !tag && !dateFrom && !dateTo && !visualMatches && sortKey === 'default') {
      return sortDirection === 'asc' ? items : [...items].reverse();
    }
    const normalizedTag = normalizeGalleryTag(tag);
    const sorted = items.filter((item) => {
      const itemTags = tagIndex.items[item.slug] ?? [];
      if (tag && !itemTags.includes(normalizedTag)) return false;
      const matchesQuery = matchTags
        ? matchTags(itemTags)
        : !normalizedQuery ||
          normalize(`${item.title} ${item.imageHash} ${item.slug}`).includes(normalizedQuery) ||
          (promptSearchIndex ? promptSearchIndex[item.slug]?.includes(normalizedQuery) : !limitedSearch);
      return matchesQuery && matchesDateRange(item.date) && (visualMatches === null || visualMatches.has(item.slug));
    });

    if (sortKey !== 'default') {
      sorted.sort((a, b) => {
        if (sortKey === 'id') return a.imageHash.localeCompare(b.imageHash);
        if (sortKey === 'examples') return a.exampleCount - b.exampleCount || a.date.localeCompare(b.date);
        if (sortKey === 'likes') return a.likeCount - b.likeCount || a.date.localeCompare(b.date);
        return a.date.localeCompare(b.date);
      });
    }

    return sortDirection === 'desc' ? sorted.reverse() : sorted;
  }, [
    dateFrom,
    dateTo,
    tagIndex,
    tag,
    matchTags,
    items,
    matchesDateRange,
    promptSearchIndex,
    limitedSearch,
    query,
    sortDirection,
    sortKey,
    visualMatches,
  ]);
  const {
    hasMore,
    loadMore,
    loadMoreRef,
    revealThrough,
    visibleItems: renderedItems,
  } = useProgressiveList(visibleItems, {
    initialCount: INITIAL_INDEX_ITEM_COUNT,
    batchSize: INDEX_ITEM_BATCH_SIZE,
    // revision 不能只用结果数量：两个不同查询可能恰好命中同样多的图片，仍必须重置渐进列表窗口。
    resetKey: `${tag}\u0000${query.trim().toLowerCase()}\u0000${dateFrom}\u0000${dateTo}\u0000${sortKey}\u0000${sortDirection}\u0000${visualRevision}`,
    rootMargin: '-120px 0px',
  });
  const originalPosition = useGalleryOriginalPosition({
    items: visibleItems,
    visibleCount: renderedItems.length,
    revealThrough,
    matchesTarget: (item, slug) => item.slug === slug,
    elementId: (item) => getStyleGalleryLightboxElementId('index-source', item.slug),
    hasVisualFilter: visualMatches !== null,
    clearVisualFilter: () => setVisualMatches(null),
  });

  function openSourceLightbox(item: MatrixItem) {
    const data = createStyleGallerySourceLightboxData(
      visibleItems.map((candidate) => ({
        id: candidate.slug,
        gallerySourceSlug: candidate.slug,
        src: candidate.sourceImage,
        dimensions: candidate.dimensions,
        previewSrc: getStyleGallerySourceThumbnail(candidate.sourceImage),
        alt: candidate.sourceImageAlt ?? candidate.title,
        getPrompt: () =>
          getSelectedStyleGalleryPrompt(candidate.slug) ??
          loadStyleGalleryDefaultPrompt(candidate.slug, candidate.promptRevision),
        promptOptions:
          candidate.promptCount > 1
            ? {
                promptCount: candidate.promptCount,
                getPrompts: () => loadStyleGalleryPromptChoices(candidate.slug, candidate.promptRevision),
              }
            : undefined,
        locate: () => {
          const targetIndex = visibleItems.findIndex((entry) => entry.slug === candidate.slug);
          revealThrough(targetIndex);
          locateStyleGalleryElement(getStyleGalleryLightboxElementId('index-source', candidate.slug));
        },
      })),
      item.slug,
      lightboxCopyLabels,
    );
    openModal('imageLightbox', data);
  }

  function changeSortKey(nextSortKey: StyleGallerySortKey) {
    void setSortState({ sort: nextSortKey, dir: getStyleGalleryDefaultSortDirection(nextSortKey) }).catch(reportUrlStateError);
  }

  const visibleSlugs = useMemo(() => visibleItems.map((item) => item.slug), [visibleItems]);
  const tagSelection = useGalleryTagSelection(
    visibleSlugs,
    locale,
    (textSearch && (promptSearchStatus === 'idle' || loadingIndex)) || (Boolean(matchTags || tag) && tagStatus !== 'ready'),
    items,
  );

  return (
    <section ref={tagSelection.rootRef} className="space-y-4" aria-label="Image style prompt gallery index">
      <GalleryTileSymbols />
      {tagSelection.overlays}
      <div className="glass-surface glass-toolbar p-3">
        <div className="gallery-matrix-filters">
          <label className="relative min-w-0">
            <RiSearchLine
              aria-hidden="true"
              className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              ref={searchInput}
              value={query}
              aria-label={labels.searchPlaceholder}
              aria-busy={textSearch && loadingIndex}
              onChange={(event) => setQuery(event.currentTarget.value).catch(reportUrlStateError)}
              onFocus={() => {
                if (textSearch) void ensurePromptSearchIndex();
              }}
              placeholder={labels.searchPlaceholder}
              className="h-10 w-full rounded-md border border-border bg-background pr-9 pl-9 text-sm outline-none transition-colors focus:border-primary"
            />
            {textSearch && loadingIndex && (
              <InlineSpinner className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground" />
            )}
          </label>

          <StyleGalleryVisualFilter
            key={originalPosition.visualResetKey}
            scope="source"
            labels={labels.visualFilter}
            onResults={(matches) => {
              setVisualMatches(matches);
              setVisualRevision((revision) => revision + 1);
            }}
          />

          <StyleGalleryDateRangeFilter
            value={{ from: dateFrom, to: dateTo }}
            locale={locale}
            labels={labels.dateRange}
            availableDateKeys={availableDateKeys}
            onApply={(range) => void setDateRange(range).catch(reportUrlStateError)}
          />

          <div className="gallery-matrix-order">
            <GalleryTagFilter
              value={tag}
              onChange={(value) => {
                void setTag(value).catch(reportUrlStateError);
              }}
              locale={locale}
            />
            <span className="shrink-0 text-muted-foreground text-sm tabular-nums">
              {visibleItems.length} / {items.length}
            </span>
            <GallerySortControls
              id="style-gallery-index-sort"
              labels={labels}
              sortKey={sortKey}
              direction={sortDirection}
              onChange={changeSortKey}
              onReverse={() => setSortState({ dir: sortDirection === 'asc' ? 'desc' : 'asc' }).catch(reportUrlStateError)}
            />
          </div>
        </div>
        {limitedSearch && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <output className="min-w-0 flex-[1_1_14rem] text-muted-foreground">{labels.limitedSearch}</output>
            <button
              type="button"
              aria-disabled={loadingIndex}
              className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 font-medium underline underline-offset-4 hover:bg-muted"
              onClick={async (event) => {
                if (loadingIndex) return;
                const button = event.currentTarget;
                const recovered = await ensurePromptSearchIndex();
                // Avoid dropping keyboard focus when the retry button disappears.
                if (recovered && document.activeElement === button) searchInput.current?.focus({ preventScroll: true });
              }}
            >
              <RiRefreshLine aria-hidden="true" className="size-4" />
              {loadingIndex ? labels.loading : labels.retry}
            </button>
          </div>
        )}
      </div>

      <GalleryTagEditor locale={locale} />
      <div className="gallery-source-actions flex flex-wrap items-start justify-between gap-2" data-gallery-management>
        <div className="max-w-full grow">{tagSelection.toolbar}</div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <StyleGalleryCuration locale={locale} />
          {tagSelection.mergeButton}
        </div>
      </div>
      {visibleItems.length ? (
        <>
          <div
            data-gallery-marquee-area
            className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2.5 md:grid-cols-[repeat(auto-fill,minmax(76px,1fr))] md:gap-2"
          >
            {renderedItems.map((item, index) => (
              <div
                key={item.slug}
                data-gallery-selection-id={item.slug}
                data-selected={tagSelection.selected.has(item.slug)}
                id={getStyleGalleryLightboxElementId('index-source', item.slug)}
                tabIndex={-1}
                className="group relative aspect-square min-w-0 overflow-hidden rounded-md border border-border bg-muted shadow-sm transition focus-within:z-10 focus-within:ring-2 focus-within:ring-primary hover:z-10 hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-md"
              >
                {tagSelection.checkbox(item.slug, true)}
                <a
                  href={`${galleryBasePath}/${item.slug}`}
                  data-astro-prefetch="false"
                  className="block h-full w-full focus-visible:outline-none"
                  aria-label={`${labels.view}: ${item.title}; ${labels.exampleCount.replace('{count}', String(item.exampleCount))}; ${labels.likeCount.replace('{count}', String(item.likeCount))}`}
                  title={item.title}
                >
                  <img
                    src={getStyleGallerySourceThumbnail(item.sourceImage)}
                    alt={item.sourceImageAlt ?? item.title}
                    width={1}
                    height={1}
                    loading={index < EAGER_INDEX_ITEM_COUNT ? 'eager' : 'lazy'}
                    fetchPriority={index < HIGH_PRIORITY_INDEX_ITEM_COUNT ? 'high' : 'auto'}
                    decoding="async"
                    className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                  />
                </a>
                {/* Dense cards reuse the zoom slot for selection to keep controls from overlapping. */}
                {!tagSelection.enabled && (
                  <button
                    type="button"
                    onClick={() => openSourceLightbox(item)}
                    data-gallery-original={item.sourceImage}
                    className="group/index-lightbox absolute top-1 left-1 z-10 flex min-h-5 min-w-7 cursor-zoom-in items-center justify-center rounded-sm bg-black/65 px-1 py-0.5 font-mono text-[9px] text-white tabular-nums transition hover:bg-black/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                    aria-label={`${labels.openImage}: ${item.title}`}
                    title={labels.openImage}
                  >
                    <span className="group-hover/index-lightbox:hidden group-focus-visible/index-lightbox:hidden">
                      {String(index + 1).padStart(3, '0')}
                    </span>
                    <GalleryTileIcon
                      name="zoom"
                      className="hidden size-3 group-hover/index-lightbox:block group-focus-visible/index-lightbox:block"
                    />
                  </button>
                )}
                {originalPosition.hasFilters && !tagSelection.enabled && (
                  <GalleryLocateButton
                    locale={locale}
                    title={item.title}
                    onLocate={() => originalPosition.locateOriginal(item.slug)}
                    compact
                    className="top-7 left-1"
                  />
                )}
                {item.imageCount > 1 && (
                  <span
                    className="pointer-events-none absolute top-1 right-1 flex min-w-5 items-center justify-center rounded-sm bg-sky-500/90 px-1 py-0.5 font-bold text-[9px] text-white"
                    title={labels.imageCount.replace('{count}', String(item.imageCount))}
                  >
                    ×{item.imageCount}
                  </span>
                )}
                <span className="pointer-events-none absolute right-1 bottom-6 flex items-center gap-1">
                  <span className="inline-flex min-w-7 items-center justify-center gap-0.5 rounded-sm bg-black/70 px-1 py-0.5 font-bold text-[9px] text-white tabular-nums">
                    <GalleryTileIcon name="example" className="size-2.5" />
                    <span className="sr-only">{labels.exampleCount.replace('{count}', String(item.exampleCount))}</span>
                    <span aria-hidden="true">{item.exampleCount}</span>
                  </span>
                  <span className="inline-flex min-w-7 items-center justify-center gap-0.5 rounded-sm bg-rose-500/90 px-1 py-0.5 font-bold text-[9px] text-white tabular-nums">
                    <GalleryTileIcon name="like" className="size-2.5" />
                    <span className="sr-only">{labels.likeCount.replace('{count}', String(item.likeCount))}</span>
                    <span aria-hidden="true">{item.likeCount}</span>
                  </span>
                </span>
                <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-black/70 px-1.5 py-1 font-mono text-[9px] text-white">
                  {item.imageHash.slice(0, 12)}
                </span>
              </div>
            ))}
          </div>
          {hasMore && (
            <div ref={loadMoreRef} className="flex justify-center pt-2">
              <button
                type="button"
                onClick={loadMore}
                className="rounded-md border border-border bg-background px-4 py-2 font-medium text-muted-foreground text-sm transition hover:border-primary/40 hover:text-foreground"
              >
                {labels.loadMore}
              </button>
            </div>
          )}
        </>
      ) : limitedSearch ? null : (
        <div className="flex min-h-52 items-center justify-center rounded-lg border border-border border-dashed px-6 text-center text-muted-foreground text-sm">
          {labels.noMatches}
        </div>
      )}
    </section>
  );
}

export default function StyleGalleryImageIndex(props: StyleGalleryImageIndexProps) {
  return (
    <ErrorBoundary FallbackComponent={InlineErrorFallback}>
      <NuqsAdapter>
        <StyleGalleryImageIndexContent {...props} />
      </NuqsAdapter>
    </ErrorBoundary>
  );
}
