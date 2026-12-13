import { ErrorBoundary, InlineErrorFallback } from '@components/common';
import StyleGalleryDateRangeFilter from '@components/style-gallery/StyleGalleryDateRangeFilter';
import StyleGalleryVisualFilter, {
  type StyleGalleryVisualFilterLabels,
} from '@components/style-gallery/StyleGalleryVisualFilter';
import { createStyleGalleryDateRangeMatcher, getStyleGalleryDateKey } from '@lib/style-gallery-date-range';
import type { StyleGalleryDateRangeLabels } from '@lib/style-gallery-date-range-labels';
import { generationCaption } from '@lib/style-gallery-generation-settings';
import { getReusableStyleGalleryImageUrl } from '@lib/style-gallery-image-client';
import { getStyleGalleryImagePreviewSource } from '@lib/style-gallery-image-key';
import {
  createStyleGalleryCopyAction,
  createStyleGalleryDeleteAction,
  deleteStyleGalleryExample,
  getStyleGalleryLightboxElementId,
  locateStyleGalleryElement,
  type StyleGalleryLightboxActionLabels,
} from '@lib/style-gallery-lightbox-actions';
import { STYLE_GALLERY_EXAMPLE_LIGHTBOX_PREFETCH } from '@lib/style-gallery-lightbox-prefetch';
import { getStyleGalleryManagementToken, STYLE_GALLERY_TOKEN_CHANGED_EVENT } from '@lib/style-gallery-management-token';
import type { OverviewPage } from '@lib/style-gallery-overview-payload';
import { STYLE_GALLERY_PLATFORMS } from '@lib/style-gallery-platforms';
import { loadStyleGalleryDefaultPrompt, loadStyleGalleryPromptChoices } from '@lib/style-gallery-prompt-client';
import {
  getStyleGalleryDefaultSortDirection,
  STYLE_GALLERY_SORT_DIRECTIONS,
  STYLE_GALLERY_SORT_KEYS,
  type StyleGallerySortKey,
} from '@lib/style-gallery-sort';
import { galleryTagMatches, normalizeGalleryTag } from '@lib/style-gallery-tags';
import { useGalleryTags } from '@store/gallery-tags';
import { openModal } from '@store/modal';
import { parseAsBoolean, parseAsString, parseAsStringLiteral, useQueryState, useQueryStates } from 'nuqs';
import { NuqsAdapter } from 'nuqs/adapters/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RiArrowDownSLine,
  RiLoader4Line,
  RiRefreshLine,
  RiSearchLine,
  RiSortAsc,
  RiSortDesc,
  RiStackLine,
} from 'react-icons/ri';
import { useGalleryOriginalPosition } from '@/hooks/useGalleryOriginalPosition';
import { useProgressiveList } from '@/hooks/useProgressiveList';
import { getStyleGallerySourceCards, getStyleGallerySourceHash } from '@/lib/style-gallery-source-groups';
import type { StyleGalleryExampleOverviewItem } from '@/types/style-gallery';
import GalleryLocateButton from './GalleryLocateButton';
import StyleGalleryGrid, { StyleGalleryLayoutToggle, useStyleGalleryLayout } from './StyleGalleryGrid';
import {
  createStyleGalleryLightboxLikeAction,
  StyleGalleryLikeButton,
  type StyleGalleryLikeLabels,
  useStyleGalleryLikes,
} from './StyleGalleryLikeButton';
import StyleGallerySharedImage from './StyleGallerySharedImage';
import StyleGallerySourceStack from './StyleGallerySourceStack';
import { useGalleryTagSelection } from './StyleGalleryTagSelection';
import { GalleryTagEditor, GalleryTagFilter, GalleryTagPills } from './StyleGalleryTags';
import { useOverviewPages } from './useOverviewPages';

interface Props {
  initial: OverviewPage;
  galleryBasePath: string;
  locale: string;
  labels: StyleGalleryExamplesOverviewLabels;
  uploadsEnabled: boolean;
  lightboxActionLabels: StyleGalleryLightboxActionLabels;
}

export interface StyleGalleryExamplesOverviewLabels {
  searchPlaceholder: string;
  platform: string;
  allPlatforms: string;
  otherPlatform: string;
  noMatches: string;
  loadMore: string;
  loading: string;
  retry: string;
  sortItems: string;
  sortDefault: string;
  sortImportedAt: string;
  sortImageId: string;
  sortExampleCount: string;
  sortLikeCount: string;
  refreshLikeSort: string;
  sortAscending: string;
  sortDescending: string;
  likes: StyleGalleryLikeLabels;
  dateRange: StyleGalleryDateRangeLabels;
  visualFilter: StyleGalleryVisualFilterLabels;
}

const INITIAL_EXAMPLE_COUNT = 24;
const EXAMPLE_BATCH_SIZE = 24;
// 与 Gallery 主预览保持一致：桌面端前两行主动加载，只有首行使用高网络优先级。
const EAGER_EXAMPLE_COUNT = 8;
const HIGH_PRIORITY_EXAMPLE_COUNT = 4;

function reportUrlStateError(error: unknown) {
  console.error('Failed to update sub-gallery overview URL state:', error);
}

/**
 * 跨 item 的 Sub-gallery 总览。数据来自轻量示例索引，并采用预留图片比例的卡片与渐进挂载，
 * 因此慢图片只会在预留区域内补齐，不会把已经显示的卡片重新排位。
 */
function StyleGalleryExamplesOverviewContent({
  initial,
  galleryBasePath,
  locale,
  labels,
  uploadsEnabled,
  lightboxActionLabels,
}: Props) {
  const [layout, setLayout] = useStyleGalleryLayout();
  const masonry = layout === 'masonry';
  const [grouped, setGrouped] = useQueryState('grouped', parseAsBoolean.withDefault(true));
  const sourceThumbnails = useRef(new Map<string, string>());
  const groupLabel = locale.startsWith('zh')
    ? '同源折叠'
    : locale.startsWith('ja')
      ? '同じ元画像をまとめる'
      : 'Group by source';
  const { examples, page, progress, load, remove, removed } = useOverviewPages(initial);
  // 不放进 state：加载完成只影响下一次打开 Lightbox，不应让数千张卡片重新渲染。
  const loadedExampleSources = useRef(new Set<string>());
  const [uploadToken, setUploadToken] = useState('');
  const [platform, setPlatform] = useQueryState('platform', parseAsString.withDefault('all'));
  const [query, setQuery] = useQueryState('q', parseAsString.withDefault(''));
  const { index: tagIndex, status: tagStatus } = useGalleryTags();
  const [tag, setTag] = useQueryState('tag', parseAsString.withDefault(''));
  const tagQuery = query.trim().startsWith('#');
  const [{ sort: sortKey, dir: sortDirection }, setSortState] = useQueryStates({
    sort: parseAsStringLiteral(STYLE_GALLERY_SORT_KEYS).withDefault('default'),
    dir: parseAsStringLiteral(STYLE_GALLERY_SORT_DIRECTIONS).withDefault('asc'),
  });
  const [{ from: dateFrom, to: dateTo }, setDateRange] = useQueryStates({
    from: parseAsString.withDefault(''),
    to: parseAsString.withDefault(''),
  });
  const counts = useMemo(() => Object.fromEntries(examples.map((example) => [example.id, example.likeCount])), [examples]);
  const likes = useStyleGalleryLikes(counts);
  const [visualMatches, setVisualMatches] = useState<Set<string> | null>(null);
  const needsAll =
    !grouped ||
    Boolean(query.trim() || tag || dateFrom || dateTo || visualMatches) ||
    platform !== 'all' ||
    sortKey !== 'default' ||
    sortDirection !== 'asc';
  const waitingForAll = needsAll && !page.full;
  // Returning to source stacks after a failed filter can still page through the original list.
  const pageFailed = progress?.status === 'failed' && progress.cursor === (needsAll ? 'all' : page.next);
  const loading = progress?.status === 'loading';
  useEffect(() => {
    if (waitingForAll) void load('all');
  }, [waitingForAll, load]);
  const nextPage = useCallback(() => {
    if (page.next !== null) void load(page.next);
  }, [load, page.next]);
  const [visualRevision, setVisualRevision] = useState(0);
  const term = tagQuery ? '' : query.trim().toLowerCase();
  const [matches, setMatches] = useState<{ term: string; sources: Set<string>; ids: Set<string> } | null>(null);
  const [retrySearch, setRetrySearch] = useState(0);
  const [searchIndexStatus, setSearchIndexStatus] = useState<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  useEffect(() => {
    const syncToken = () => setUploadToken(getStyleGalleryManagementToken());
    syncToken();
    window.addEventListener(STYLE_GALLERY_TOKEN_CHANGED_EVENT, syncToken);
    return () => window.removeEventListener(STYLE_GALLERY_TOKEN_CHANGED_EVENT, syncToken);
  }, []);
  // 点赞计数实时更新，但排序快照由用户主动刷新，避免连续浏览或 popup 点赞时网格在背景中跳位。
  const [likeSortCounts, setLikeSortCounts] = useState<Record<string, number>>(counts);
  const sortLabels: Record<StyleGallerySortKey, string> = {
    default: labels.sortDefault,
    date: labels.sortImportedAt,
    id: labels.sortImageId,
    examples: labels.sortExampleCount,
    likes: labels.sortLikeCount,
  };
  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        timeZone: 'Asia/Shanghai',
      }),
    [locale],
  );
  const availableDateKeys = useMemo(
    () =>
      !page.full
        ? page.dates
        : [
            ...new Set(
              examples
                .map((example) => getStyleGalleryDateKey(example.uploadedAt))
                .filter((date): date is string => date !== null),
            ),
          ],
    [examples, page.full, page.dates],
  );
  const matchesDateRange = useMemo(
    () => createStyleGalleryDateRangeMatcher({ from: dateFrom, to: dateTo }),
    [dateFrom, dateTo],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: the retry counter explicitly repeats a failed request.
  useEffect(() => {
    if (!term) {
      setSearchIndexStatus('idle');
      return;
    }
    const ctrl = new AbortController();
    setSearchIndexStatus('loading');
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/style-gallery/example-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: term }),
          signal: ctrl.signal,
        });
        if (!response.ok) throw new Error('Search unavailable');
        const result: { sourceSlugs: string[]; ids: string[] } = await response.json();
        if (ctrl.signal.aborted) return;
        setMatches({ term, sources: new Set(result.sourceSlugs), ids: new Set(result.ids) });
        setSearchIndexStatus('ready');
      } catch {
        if (!ctrl.signal.aborted) setSearchIndexStatus('failed');
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [term, retrySearch]);
  const matchesTextQuery = useCallback(
    (example: StyleGalleryExampleOverviewItem) =>
      !term ||
      example.sourceTitle.toLowerCase().includes(term) ||
      (matches?.term === term && (matches.sources.has(example.sourceSlug) || matches.ids.has(example.id))),
    [term, matches],
  );
  const filtered = useMemo(() => {
    const matches = examples.filter((example) => {
      const sourceTags = tagIndex.items[example.sourceSlug] ?? [];
      if (tag && !sourceTags.includes(normalizeGalleryTag(tag))) return false;
      const matchesPlatform = platform === 'all' || example.model === platform;
      const matchesDate = matchesDateRange(example.uploadedAt);
      return (
        matchesPlatform &&
        (tagQuery ? galleryTagMatches(sourceTags, query) : matchesTextQuery(example)) &&
        matchesDate &&
        (visualMatches === null || visualMatches.has(example.id))
      );
    });
    const sorted = [...matches];
    if (sortKey !== 'default') {
      sorted.sort((a, b) => {
        if (sortKey === 'id') return a.id.localeCompare(b.id);
        if (sortKey === 'examples') return a.sourceExampleCount - b.sourceExampleCount || a.id.localeCompare(b.id);
        if (sortKey === 'likes')
          return (likeSortCounts[a.id] ?? a.likeCount) - (likeSortCounts[b.id] ?? b.likeCount) || a.id.localeCompare(b.id);
        return a.uploadedAt.localeCompare(b.uploadedAt) || a.id.localeCompare(b.id);
      });
    }
    return sortDirection === 'desc' ? sorted.reverse() : sorted;
  }, [
    tagIndex,
    tag,
    tagQuery,
    query,
    examples,
    likeSortCounts,
    matchesDateRange,
    matchesTextQuery,
    platform,
    sortDirection,
    sortKey,
    visualMatches,
  ]);
  const hasPendingLikeSort =
    sortKey === 'likes' &&
    examples.some((example) => (likeSortCounts[example.id] ?? example.likeCount) !== likes.getCount(example.id));
  const deleteOverviewExample = useCallback(
    async (sourceSlug: string, exampleId: string) => {
      const token = uploadToken.trim();
      if (!uploadsEnabled || !token) return false;
      await deleteStyleGalleryExample(sourceSlug, exampleId, token);
      remove(exampleId);
      return true;
    },
    [uploadToken, uploadsEnabled, remove],
  );
  const sourceCards = useMemo(() => getStyleGallerySourceCards(filtered, grouped), [filtered, grouped]);
  function rememberSourceThumbnail(slug: string, image: HTMLImageElement | null) {
    if (image?.complete && image.naturalWidth > 0) sourceThumbnails.current.set(slug, image.currentSrc || image.src);
  }
  function openLightbox(example: StyleGalleryExampleOverviewItem, navigation = filtered, revealPrompt = false) {
    // 仅在用户打开 popup 时构造导航动作；点赞状态更新不再重复映射数千个未打开的示例。
    const lightboxImages = navigation.map((candidate) => ({
      id: candidate.id,
      gallerySourceSlug: candidate.sourceSlug,
      generationPlatform: candidate.model,
      loadGenerationRecipe: async (signal: AbortSignal) => {
        const response = await fetch(
          `/api/style-gallery/examples/${encodeURIComponent(candidate.sourceSlug)}?recipe=${encodeURIComponent(candidate.id)}`,
          { signal },
        );
        if (!response.ok) throw new Error('Recipe unavailable');
        const entry: Pick<StyleGalleryExampleOverviewItem, 'note' | 'generation' | 'model'> = await response.json();
        return { prompt: entry.note, platform: entry.generation ? generationCaption(entry.generation) : entry.model };
      },
      generationPromptInitiallyExpanded: revealPrompt && candidate.id === example.id,
      src: candidate.src,
      dimensions: candidate.dimensions,
      resolvedSrc: getReusableStyleGalleryImageUrl(candidate.src, loadedExampleSources.current.has(candidate.src)),
      previewSrc:
        getReusableStyleGalleryImageUrl(
          getStyleGalleryImagePreviewSource(candidate.src),
          loadedExampleSources.current.has(getStyleGalleryImagePreviewSource(candidate.src)),
        ) ?? getStyleGalleryImagePreviewSource(candidate.src),
      alt: `${candidate.sourceTitle} ${candidate.model}`,
      source: {
        hash: getStyleGallerySourceHash(candidate),
        href: `${galleryBasePath}/${candidate.sourceSlug}`,
        thumbnail: sourceThumbnails.current.get(candidate.sourceSlug),
      },
      like: createStyleGalleryLightboxLikeAction(candidate.id, likes, labels.likes),
      copy: createStyleGalleryCopyAction(
        () => loadStyleGalleryDefaultPrompt(candidate.sourceSlug, candidate.sourcePromptRevision),
        lightboxActionLabels,
        candidate.sourcePromptCount > 1
          ? {
              promptCount: candidate.sourcePromptCount,
              getPrompts: () => loadStyleGalleryPromptChoices(candidate.sourceSlug, candidate.sourcePromptRevision),
            }
          : undefined,
      ),
      delete: createStyleGalleryDeleteAction(
        candidate.id,
        `${candidate.sourceTitle} ${candidate.model}`,
        uploadsEnabled && Boolean(uploadToken.trim()),
        () => deleteOverviewExample(candidate.sourceSlug, candidate.id),
        lightboxActionLabels,
      ),
      locate: {
        run: () => {
          const targetIndex = sourceCards.findIndex(
            (card) => card.example.id === candidate.id || card.stack?.some((item) => item.id === candidate.id),
          );
          revealThrough(targetIndex);
          locateStyleGalleryElement(
            getStyleGalleryLightboxElementId('overview-example', sourceCards[targetIndex]?.example.id ?? candidate.id),
          );
        },
      },
    }));
    const currentIndex = Math.max(
      0,
      navigation.findIndex((candidate) => candidate.id === example.id),
    );
    openModal('imageLightbox', {
      src: example.src,
      alt: `${example.sourceTitle} ${example.model}`,
      images: lightboxImages,
      currentIndex,
      prefetch: STYLE_GALLERY_EXAMPLE_LIGHTBOX_PREFETCH,
    });
  }
  const { hasMore, loadMore, loadMoreRef, revealThrough, visibleItems } = useProgressiveList(sourceCards, {
    initialCount: INITIAL_EXAMPLE_COUNT,
    batchSize: EXAMPLE_BATCH_SIZE,
    // Advancing the visible count re-observes the sentinel. Pause that observer
    // during the request so a fast failure cannot immediately retry itself.
    requestNextPage: !page.full && !needsAll && page.next !== null && !pageFailed && !loading ? nextPage : undefined,
    resetKey: `${tag}\u0000${platform}\u0000${query.trim().toLowerCase()}\u0000${dateFrom}\u0000${dateTo}\u0000${sortKey}\u0000${sortDirection}\u0000${visualRevision}`,
  });
  const showPageAction = hasMore || (page.next !== null && (loading || pageFailed));
  const originalPosition = useGalleryOriginalPosition({
    items: sourceCards,
    visibleCount: visibleItems.length,
    revealThrough,
    matchesTarget: (card, id) => card.example.id === id || Boolean(card.stack?.some((example) => example.id === id)),
    elementId: (card) => getStyleGalleryLightboxElementId('overview-example', card.example.id),
    hasVisualFilter: visualMatches !== null,
    clearVisualFilter: () => setVisualMatches(null),
  });

  function refreshLikeSortCounts() {
    setLikeSortCounts(Object.fromEntries(examples.map((example) => [example.id, likes.getCount(example.id)])));
  }

  function changeSortKey(nextSortKey: StyleGallerySortKey) {
    if (nextSortKey === 'likes') refreshLikeSortCounts();
    void setSortState({ sort: nextSortKey, dir: getStyleGalleryDefaultSortDirection(nextSortKey) }).catch(reportUrlStateError);
  }

  function toggleSortDirection() {
    if (sortKey === 'likes') refreshLikeSortCounts();
    setSortState({ dir: sortDirection === 'asc' ? 'desc' : 'asc' }).catch(reportUrlStateError);
  }

  const tagSelection = useGalleryTagSelection(
    !page.full && !needsAll ? page.slugs : filtered.map((item) => item.sourceSlug),
    locale,
    waitingForAll ||
      (Boolean(query.trim()) &&
        ((!tagQuery && (searchIndexStatus === 'idle' || searchIndexStatus === 'loading')) ||
          (tagQuery && tagStatus !== 'ready'))) ||
      (Boolean(tag) && tagStatus !== 'ready'),
  );

  const SortIcon = sortDirection === 'asc' ? RiSortAsc : RiSortDesc;
  function advance() {
    if (loading) return;
    if (waitingForAll) void load('all');
    else if (pageFailed) nextPage();
    else loadMore();
  }
  // Keep one focusable control in the grid while an append is pending, failed or retried.
  const pageAction = (
    <button
      type="button"
      aria-busy={loading}
      aria-disabled={loading}
      onClick={advance}
      className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border bg-background px-4 py-2 font-medium text-muted-foreground text-sm transition hover:border-primary/40 hover:text-foreground aria-disabled:cursor-wait"
    >
      {loading && <RiLoader4Line aria-hidden="true" className="size-4 motion-safe:animate-spin" />}
      {pageFailed && <RiRefreshLine aria-hidden="true" className="size-4" />}
      {loading ? labels.loading : pageFailed ? labels.retry : labels.loadMore}
    </button>
  );

  return (
    <section ref={tagSelection.rootRef} className="space-y-5" aria-label="Generated example overview">
      {tagSelection.overlays}
      <GalleryTagEditor locale={locale} />
      <div className="glass-surface glass-toolbar p-4">
        <label className="relative block w-full">
          <RiSearchLine aria-hidden="true" className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            aria-busy={searchIndexStatus === 'loading'}
            onChange={(event) => setQuery(event.currentTarget.value).catch(reportUrlStateError)}
            placeholder={labels.searchPlaceholder}
            className="h-10 w-full rounded-md border border-border bg-background pr-9 pl-9 text-sm outline-none focus:border-primary"
          />
          {searchIndexStatus === 'loading' && (
            <RiLoader4Line
              aria-hidden="true"
              className="absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground motion-safe:animate-spin"
            />
          )}
        </label>
        {term && searchIndexStatus === 'failed' && (
          <button type="button" className="mt-2 text-sm underline" onClick={() => setRetrySearch((n) => n + 1)}>
            {locale.startsWith('zh')
              ? '全文搜索未完成 · 重试'
              : locale.startsWith('ja')
                ? '全文検索を再試行'
                : 'Retry full-text search'}
          </button>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-border border-t pt-3">
          <StyleGalleryVisualFilter
            key={originalPosition.visualResetKey}
            scope="example"
            labels={labels.visualFilter}
            onResults={(matches) => {
              setVisualMatches(matches);
              setVisualRevision((revision) => revision + 1);
            }}
          />
          <label className="sr-only" htmlFor="example-platform-filter">
            {labels.platform}
          </label>
          <div className="relative">
            <select
              id="example-platform-filter"
              value={platform}
              onChange={(event) => setPlatform(event.currentTarget.value).catch(reportUrlStateError)}
              className="h-10 appearance-none rounded-md border border-border bg-background pr-8 pl-3 text-sm outline-none focus:border-primary"
            >
              <option value="all">{labels.allPlatforms}</option>
              {STYLE_GALLERY_PLATFORMS.map((item) => (
                <option key={item.slug} value={item.label}>
                  {item.label}
                </option>
              ))}
            </select>
            <RiArrowDownSLine
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted-foreground"
            />
          </div>
          <StyleGalleryDateRangeFilter
            value={{ from: dateFrom, to: dateTo }}
            locale={locale}
            labels={labels.dateRange}
            availableDateKeys={availableDateKeys}
            onApply={(range) => void setDateRange(range).catch(reportUrlStateError)}
          />
          <GalleryTagFilter
            value={tag}
            onChange={(value) => {
              void setTag(value).catch(reportUrlStateError);
            }}
            locale={locale}
          />
        </div>
        <div className="gallery-display-toolbar mt-3 flex flex-wrap items-center justify-between gap-2 border-border border-t pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <StyleGalleryLayoutToggle
              masonry={masonry}
              locale={locale}
              onChange={() => void setLayout(masonry ? 'grid' : 'masonry').catch(reportUrlStateError)}
            />
            <button
              type="button"
              aria-pressed={grouped}
              onClick={() => {
                void setGrouped(!grouped).catch(reportUrlStateError);
              }}
              className="gallery-view-toggle inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm"
            >
              <RiStackLine aria-hidden="true" className="size-4" />
              {groupLabel}
              <span className="gallery-toggle-status" aria-hidden="true">
                {grouped ? '✓' : ''}
              </span>
            </button>
            <span className="shrink-0 text-muted-foreground text-sm tabular-nums">
              {waitingForAll ? (pageFailed ? '—' : '…') : !page.full ? page.total - removed.size : filtered.length} /{' '}
              {page.full ? examples.length : page.total - removed.size}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="example-sort">
              {labels.sortItems}
            </label>
            <div className="relative min-w-44">
              <select
                id="example-sort"
                value={sortKey}
                onChange={(event) => changeSortKey(event.currentTarget.value as StyleGallerySortKey)}
                className="h-10 w-full appearance-none rounded-md border border-border bg-background pr-8 pl-3 text-sm outline-none focus:border-primary"
              >
                {STYLE_GALLERY_SORT_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {sortLabels[key]}
                  </option>
                ))}
              </select>
              <RiArrowDownSLine
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 right-2 size-4 -translate-y-1/2 text-muted-foreground"
              />
            </div>
            {hasPendingLikeSort && (
              <button
                type="button"
                onClick={refreshLikeSortCounts}
                className="inline-flex h-10 items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 font-medium text-rose-600 text-sm transition hover:border-rose-300 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <RiRefreshLine aria-hidden="true" className="size-4" />
                {labels.refreshLikeSort}
              </button>
            )}
            <button
              type="button"
              onClick={toggleSortDirection}
              title={sortDirection === 'asc' ? labels.sortAscending : labels.sortDescending}
              aria-label={sortDirection === 'asc' ? labels.sortAscending : labels.sortDescending}
              className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
            >
              <SortIcon aria-hidden="true" className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {tagSelection.toolbar}
      {waitingForAll ? (
        <div aria-live="polite" className="flex min-h-52 items-center justify-center text-muted-foreground text-sm">
          {pageFailed ? (
            pageAction
          ) : (
            <output aria-busy="true" className="inline-flex items-center gap-2">
              <RiLoader4Line aria-hidden="true" className="size-5 motion-safe:animate-spin" />
              {labels.loading}
            </output>
          )}
        </div>
      ) : filtered.length || showPageAction ? (
        <>
          <StyleGalleryGrid masonry={masonry}>
            {visibleItems.map(({ example, stack }, index) => (
              <figure
                key={example.id}
                data-gallery-selection-id={example.sourceSlug}
                data-selected={tagSelection.selected.has(example.sourceSlug)}
                id={getStyleGalleryLightboxElementId('overview-example', example.id)}
                data-source-slug={example.sourceSlug}
                data-source-stack={stack ? 'true' : undefined}
                tabIndex={-1}
                className="flex w-full min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-background shadow-sm"
              >
                <div className="relative">
                  {stack ? (
                    <StyleGallerySourceStack
                      examples={stack}
                      likeCount={stack.reduce((total, member) => total + likes.getCount(member.id), 0)}
                      likesLabel={
                        locale.startsWith('zh')
                          ? '组内点赞总数'
                          : locale.startsWith('ja')
                            ? 'グループのいいね合計'
                            : 'Total group likes'
                      }
                      loadedSources={loadedExampleSources.current}
                      onOpen={() => openLightbox(example, stack)}
                      label={`${getStyleGallerySourceHash(example)} · ${stack.length}`}
                      eager={index < EAGER_EXAMPLE_COUNT}
                    />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openLightbox(example)}
                        className="group block w-full cursor-zoom-in overflow-hidden bg-muted text-left"
                      >
                        <StyleGallerySharedImage
                          source={example.src}
                          previewSource={getStyleGalleryImagePreviewSource(example.src)}
                          dimensions={example.dimensions}
                          naturalAspect={masonry}
                          loadedSources={loadedExampleSources.current}
                          alt={`${example.sourceTitle} ${example.model}`}
                          width={4}
                          height={5}
                          loading={index < EAGER_EXAMPLE_COUNT ? 'eager' : 'lazy'}
                          fetchPriority={index < HIGH_PRIORITY_EXAMPLE_COUNT ? 'high' : 'auto'}
                          decoding="async"
                          className="aspect-[4/5] w-full object-cover transition duration-200 group-hover:scale-[1.02]"
                        />
                      </button>
                      <StyleGalleryLikeButton
                        exampleId={example.id}
                        controller={likes}
                        labels={labels.likes}
                        className="gallery-image-badge absolute right-2 bottom-2 z-10"
                      />
                    </>
                  )}
                  <span className="gallery-image-badge pointer-events-none absolute top-2 right-2 z-10 max-w-[70%] truncate rounded-full bg-black/65 px-2.5 py-1 font-semibold text-white text-xs backdrop-blur-sm">
                    {example.model || labels.otherPlatform}
                  </span>
                  {originalPosition.hasFilters && !tagSelection.enabled && (
                    <GalleryLocateButton
                      locale={locale}
                      title={example.sourceTitle}
                      onLocate={() => originalPosition.locateOriginal(example.id)}
                      className="top-2 left-2"
                    />
                  )}
                  {tagSelection.checkbox(example.sourceSlug)}
                  <GalleryTagPills
                    slug={example.sourceSlug}
                    locale={locale}
                    basePath={galleryBasePath}
                    overlay
                    editable
                    onSelect={(value) => {
                      void setTag(value).catch(reportUrlStateError);
                    }}
                  />
                </div>
                <figcaption className="mt-auto p-2.5">
                  <a
                    href={`${galleryBasePath}/${example.sourceSlug}`}
                    data-astro-prefetch="false"
                    className="flex min-w-0 items-center gap-2 text-sm transition hover:text-primary"
                  >
                    <img
                      src={example.sourceImage}
                      ref={(image) => rememberSourceThumbnail(example.sourceSlug, image)}
                      onLoad={(event) => rememberSourceThumbnail(example.sourceSlug, event.currentTarget)}
                      alt={example.sourceImageAlt ?? example.sourceTitle}
                      width={36}
                      height={36}
                      loading="lazy"
                      decoding="async"
                      className="size-9 shrink-0 rounded-md object-cover"
                    />
                    <span className="min-w-0 flex-1 truncate font-medium tabular-nums">
                      {getStyleGallerySourceHash(example)}
                    </span>
                    <time
                      dateTime={example.uploadedAt}
                      className="shrink-0 rounded-full bg-muted px-2 py-1 text-muted-foreground text-xs tabular-nums"
                    >
                      {dateFormatter.format(new Date(example.uploadedAt))}
                    </time>
                  </a>
                </figcaption>
              </figure>
            ))}
          </StyleGalleryGrid>
          {showPageAction && (
            <div ref={loadMoreRef} aria-live="polite" className="flex justify-center pt-2">
              {pageAction}
            </div>
          )}
        </>
      ) : (
        <div className="flex min-h-52 items-center justify-center rounded-lg border border-border border-dashed text-muted-foreground text-sm">
          {labels.noMatches}
        </div>
      )}
    </section>
  );
}

/** 为总览交互提供 URL 状态上下文，并将渲染异常限制在当前 Gallery 区域。 */
export default function StyleGalleryExamplesOverview(props: Props) {
  return (
    <ErrorBoundary FallbackComponent={InlineErrorFallback}>
      <NuqsAdapter>
        <StyleGalleryExamplesOverviewContent {...props} />
      </NuqsAdapter>
    </ErrorBoundary>
  );
}
