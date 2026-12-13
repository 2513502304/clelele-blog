import { ErrorBoundary, InlineErrorFallback } from '@components/common';
import StyleGalleryDateRangeFilter from '@components/style-gallery/StyleGalleryDateRangeFilter';
import StyleGalleryVisualFilter, {
  type StyleGalleryVisualFilterLabels,
} from '@components/style-gallery/StyleGalleryVisualFilter';
import { GALLERY_INITIAL_CARD_COUNT } from '@constants/pagination';
import { createStyleGalleryDateRangeMatcher, getStyleGalleryDateKey } from '@lib/style-gallery-date-range';
import type { StyleGalleryDateRangeLabels } from '@lib/style-gallery-date-range-labels';
import { getReusableStyleGalleryImageUrl } from '@lib/style-gallery-image-client';
import { getStyleGalleryImagePreviewSource } from '@lib/style-gallery-image-key';
import {
  createStyleGallerySourceLightboxData,
  getStyleGalleryLightboxElementId,
  locateStyleGalleryElement,
  type StyleGalleryLightboxCopyLabels,
} from '@lib/style-gallery-lightbox-actions';
import {
  getCachedStyleGalleryPromptChoices,
  loadStyleGalleryDefaultPrompt,
  loadStyleGalleryPromptChoices,
  type StyleGalleryPromptChoice,
} from '@lib/style-gallery-prompt-client';
import { getStyleGalleryPromptCacheKey, getStyleGalleryPromptChooserKey } from '@lib/style-gallery-prompt-groups';
import { getSelectedStyleGalleryPrompt } from '@lib/style-gallery-prompt-selection';
import {
  getStyleGalleryDefaultSortDirection,
  STYLE_GALLERY_SORT_DIRECTIONS,
  STYLE_GALLERY_SORT_KEYS,
  type StyleGallerySortKey,
} from '@lib/style-gallery-sort';
import { galleryTagMatches, normalizeGalleryTag } from '@lib/style-gallery-tags';
import { useGalleryTags } from '@store/gallery-tags';
import { $activeModal, $imageLightboxData, openModal } from '@store/modal';
import { $backgroundPagePaused } from '@store/page-activity';
import { useReducedMotion } from 'motion/react';
import { parseAsString, parseAsStringLiteral, useQueryState, useQueryStates } from 'nuqs';
import { NuqsAdapter } from 'nuqs/adapters/react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  RiArrowDownSLine,
  RiCheckLine,
  RiErrorWarningLine,
  RiFileCopyLine,
  RiSearchLine,
  RiSortAlphabetAsc,
  RiSortAsc,
  RiSortDesc,
} from 'react-icons/ri';
import { type GalleryCardPage, useGalleryCardPages } from '@/hooks/useGalleryCardPages';
import { useGalleryOriginalPosition } from '@/hooks/useGalleryOriginalPosition';
import { useGallerySearchPages } from '@/hooks/useGallerySearchPages';
import { useProgressiveList } from '@/hooks/useProgressiveList';
import type { StyleGalleryImageDimensions } from '@/types/style-gallery';
import { Dialog, DialogContent } from '../ui/dialog';
import GalleryLocateButton from './GalleryLocateButton';
import { GalleryTileIcon, GalleryTileSymbols } from './GalleryTileIcon';
import StyleGalleryCuration from './StyleGalleryCuration';
import StyleGalleryGrid, { StyleGalleryLayoutToggle, useStyleGalleryLayout } from './StyleGalleryGrid';
import { StyleGalleryPromptChooser } from './StyleGalleryPromptChooser';
import StyleGallerySharedImage from './StyleGallerySharedImage';
import { useGalleryTagSelection } from './StyleGalleryTagSelection';
import { GalleryTagEditor, GalleryTagFilter, GalleryTagPills } from './StyleGalleryTags';

export interface StyleGalleryBrowserItem {
  dimensions?: StyleGalleryImageDimensions;
  slug: string;
  title: string;
  promptExcerpt: string;
  promptCount: number;
  promptRevision: string;
  date: string;
  sourceImage: string;
  sourceImageAlt?: string;
  imageHash: string;
  imageCount: number;
  exampleCount: number;
  likeCount: number;
}

interface StyleGalleryBrowserProps {
  initial: GalleryCardPage;
  galleryBasePath: string;
  locale: string;
  labels: StyleGalleryBrowserLabels;
  lightboxCopyLabels: StyleGalleryLightboxCopyLabels;
}

export interface StyleGalleryBrowserLabels {
  searchPlaceholder: string;
  sortItems: string;
  sortDefault: string;
  sortImportedAt: string;
  sortImageId: string;
  sortExampleCount: string;
  sortLikeCount: string;
  sortAscending: string;
  sortDescending: string;
  imageCount: string;
  exampleCount: string;
  likeCount: string;
  copy: string;
  copied: string;
  copyRetry: string;
  promptOption: string;
  promptModelUnknown: string;
  promptChooserTitle: string;
  promptChooserDescription: string;
  promptLoading: string;
  promptLoadFailed: string;
  view: string;
  loadMore: string;
  noMatches: string;
  openImage: string;
  dateRange: StyleGalleryDateRangeLabels;
  visualFilter: StyleGalleryVisualFilterLabels;
}

interface PromptPickerState {
  item: StyleGalleryBrowserItem;
  prompts: StyleGalleryPromptChoice[] | null;
  failed: boolean;
}
// 桌面端四列：前两行主动加载，但只让首行占用高网络优先级。
const EAGER_CARD_COUNT = 8;
const HIGH_PRIORITY_CARD_COUNT = 4;
const CARD_BATCH_SIZE = 24;

function normalize(value: string) {
  return value.toLowerCase().trim();
}

function reportUrlStateError(error: unknown) {
  console.error('Failed to update style gallery URL state:', error);
}

function createPromptPickerState(
  item: StyleGalleryBrowserItem,
  prompts: StyleGalleryPromptChoice[] | null,
  failed = false,
): PromptPickerState {
  return { item, prompts, failed };
}

/**
 * Gallery 主预览页：普通浏览和全文搜索按页读取卡片。
 * 复制从详情接口读取完整文本；只有多 prompt 候选值得在 hover/focus 时提前请求并缓存。
 */
function StyleGalleryBrowserContent({
  initial,
  galleryBasePath,
  locale,
  labels,
  lightboxCopyLabels,
}: StyleGalleryBrowserProps) {
  const directory = useGalleryCardPages(initial);
  const totalCount = directory.total;
  const [calendarUsed, setCalendarUsed] = useState(false);
  const viewerId = useId();
  const shouldReduceMotion = useReducedMotion();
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
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [copyErrorSlug, setCopyErrorSlug] = useState<string | null>(null);
  const [promptPicker, setPromptPicker] = useState<PromptPickerState | null>(null);
  const [visualMatches, setVisualMatches] = useState<Set<string> | null>(null);
  const [visualRevision, setVisualRevision] = useState(0);
  const [composing, setComposing] = useState(false);
  const textSearch = Boolean(query.trim()) && !tagQuery;
  const searchKey =
    textSearch && !composing
      ? new URLSearchParams({ q: normalize(query), sort: sortKey, dir: sortDirection, from: dateFrom, to: dateTo }).toString()
      : '';
  const search = useGallerySearchPages(searchKey);
  const items = textSearch && search.result ? search.result.items : directory.items;
  const complete = textSearch ? search.complete : directory.complete;
  const error = textSearch ? search.error : directory.error;
  const load = textSearch ? search.load : directory.load;
  const requestNextPage = useCallback(() => {
    void load('next');
  }, [load]);
  const [layout, setLayout] = useStyleGalleryLayout();
  const masonry = layout === 'masonry';
  const loadedSourceImages = useRef(new Set<string>()).current;
  const dateFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Shanghai' }), [locale]);
  const SortIcon = sortDirection === 'asc' ? RiSortAsc : RiSortDesc;
  const sortLabels: Record<StyleGallerySortKey, string> = {
    default: labels.sortDefault,
    date: labels.sortImportedAt,
    id: labels.sortImageId,
    examples: labels.sortExampleCount,
    likes: labels.sortLikeCount,
  };
  const availableDateKeys = useMemo(
    () =>
      calendarUsed
        ? [
            ...new Set(
              directory.items.map((item) => getStyleGalleryDateKey(item.date)).filter((date): date is string => date !== null),
            ),
          ]
        : [],
    [directory.items, calendarUsed],
  );
  const matchesDateRange = useMemo(
    () => createStyleGalleryDateRangeMatcher({ from: dateFrom, to: dateTo }),
    [dateFrom, dateTo],
  );

  const globalFilter = Boolean(
    query.trim() || tag || dateFrom || dateTo || visualMatches !== null || sortKey !== 'default' || sortDirection !== 'asc',
  );
  const filteredItems = useMemo(() => {
    if (!globalFilter) return items;
    const q = normalize(query);
    const filtered = items.filter((item) => {
      const itemTags = tagIndex.items[item.slug] ?? [];
      if (tag && !itemTags.includes(normalizeGalleryTag(tag))) return false;
      const matchesQuery = tagQuery
        ? galleryTagMatches(itemTags, q)
        : !q || normalize(`${item.title} ${item.imageHash} ${item.slug}`).includes(q) || Boolean(textSearch && search.result);
      const matchesDate = matchesDateRange(item.date);
      const matchesVisual = visualMatches === null || visualMatches.has(item.slug);
      return matchesQuery && matchesDate && matchesVisual;
    });

    const sorted = filtered;
    if (textSearch && search.result) return filtered;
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
    globalFilter,
    tagIndex,
    tag,
    tagQuery,
    items,
    matchesDateRange,
    textSearch,
    search.result,
    query,
    sortDirection,
    sortKey,
    visualMatches,
  ]);
  const { hasMore, loadMore, loadMoreRef, revealThrough, visibleItems } = useProgressiveList(filteredItems, {
    initialCount: GALLERY_INITIAL_CARD_COUNT,
    batchSize: CARD_BATCH_SIZE,
    requestNextPage:
      !complete && !error && (!globalFilter || (textSearch && search.result && !tag && !visualMatches))
        ? requestNextPage
        : undefined,
    // “全部显示”仍必须按滚动渐进挂载；全量 Catalog 在客户端不等于一次创建全部图片节点。
    resetKey: `${tag}\u0000${query.trim().toLowerCase()}\u0000${dateFrom}\u0000${dateTo}\u0000${sortKey}\u0000${sortDirection}\u0000${visualRevision}`,
  });
  const originalPosition = useGalleryOriginalPosition({
    items: filteredItems,
    visibleCount: visibleItems.length,
    revealThrough,
    matchesTarget: (item, slug) => item.slug === slug,
    elementId: (item) => getStyleGalleryLightboxElementId('preview-source', item.slug),
    hasVisualFilter: visualMatches !== null,
    clearVisualFilter: () => setVisualMatches(null),
    loadMissingTarget: !directory.complete && !directory.error ? directory.load : undefined,
  });

  /** 复用 hover 预取与点击请求，避免同一 item 在请求尚未完成时重复访问 Vercel/HF。 */
  const loadPromptChoices = useCallback(
    (item: StyleGalleryBrowserItem) => loadStyleGalleryPromptChoices(item.slug, item.promptRevision),
    [],
  );

  const prefetchPromptChoices = useCallback(
    (item: StyleGalleryBrowserItem) => {
      // 单 prompt 的复制本身只需一次按需读取；仅候选选择器值得在 hover/focus 时提前准备。
      // 否则用户滚动经过大量卡片会制造无意义的详情请求，反向增加 Vercel Function CPU。
      if (!document.hidden && !$backgroundPagePaused.get() && item.promptCount > 1)
        void loadPromptChoices(item).catch(() => undefined);
    },
    [loadPromptChoices],
  );

  function handleQueryChange(value: string) {
    void setQuery(value).catch(reportUrlStateError);
  }

  function handleSortChange(key: StyleGallerySortKey) {
    void setSortState({ sort: key, dir: getStyleGalleryDefaultSortDirection(key) }).catch(reportUrlStateError);
  }

  function toggleSortDirection() {
    void setSortState({ dir: sortDirection === 'asc' ? 'desc' : 'asc' }).catch(reportUrlStateError);
  }

  const sourceViewerData = useCallback(
    (slug: string) =>
      createStyleGallerySourceLightboxData(
        filteredItems.map((candidate) => ({
          id: candidate.slug,
          gallerySourceSlug: candidate.slug,
          src: candidate.sourceImage,
          sourceLoaded: loadedSourceImages.has(candidate.sourceImage),
          previewSrc:
            getReusableStyleGalleryImageUrl(
              getStyleGalleryImagePreviewSource(candidate.sourceImage),
              loadedSourceImages.has(getStyleGalleryImagePreviewSource(candidate.sourceImage)),
            ) ?? getStyleGalleryImagePreviewSource(candidate.sourceImage),
          dimensions: candidate.dimensions,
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
            const targetIndex = filteredItems.findIndex((entry) => entry.slug === candidate.slug);
            revealThrough(targetIndex);
            locateStyleGalleryElement(getStyleGalleryLightboxElementId('preview-source', candidate.slug));
          },
        })),
        slug,
        lightboxCopyLabels,
      ),
    [filteredItems, lightboxCopyLabels, loadedSourceImages, revealThrough],
  );

  async function copyPromptText(item: StyleGalleryBrowserItem, prompt: string): Promise<boolean> {
    setCopyErrorSlug(null);
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedSlug(item.slug);
      window.setTimeout(() => setCopiedSlug((current) => (current === item.slug ? null : current)), 1800);
      return true;
    } catch {
      setCopyErrorSlug(item.slug);
      window.setTimeout(() => setCopyErrorSlug((current) => (current === item.slug ? null : current)), 2400);
      return false;
    }
  }

  async function copyPrompt(item: StyleGalleryBrowserItem) {
    if (item.promptCount <= 1) {
      try {
        await copyPromptText(item, await loadStyleGalleryDefaultPrompt(item.slug, item.promptRevision));
      } catch {
        setCopyErrorSlug(item.slug);
        window.setTimeout(() => setCopyErrorSlug((current) => (current === item.slug ? null : current)), 2400);
      }
      return;
    }

    const cacheKey = getStyleGalleryPromptCacheKey(item.slug, item.promptRevision);
    const cached = getCachedStyleGalleryPromptChoices(item.slug, item.promptRevision);
    setPromptPicker(createPromptPickerState(item, cached ?? null));
    if (cached) return;
    try {
      const prompts = await loadPromptChoices(item);
      setPromptPicker((current) =>
        current && getStyleGalleryPromptCacheKey(current.item.slug, current.item.promptRevision) === cacheKey
          ? createPromptPickerState(item, prompts)
          : current,
      );
    } catch {
      setPromptPicker((current) =>
        current && getStyleGalleryPromptCacheKey(current.item.slug, current.item.promptRevision) === cacheKey
          ? createPromptPickerState(item, null, true)
          : current,
      );
    }
  }

  async function copySelectedPrompt(prompt: StyleGalleryPromptChoice): Promise<boolean> {
    if (!promptPicker) return false;
    return copyPromptText(promptPicker.item, prompt.prompt);
  }

  const slugs = useMemo(() => filteredItems.map((item) => item.slug), [filteredItems]);
  const tagSelection = useGalleryTagSelection(
    slugs,
    locale,
    (textSearch && search.error && !search.result ? !directory.complete : !complete) ||
      ((tagQuery || Boolean(tag)) && tagStatus !== 'ready'),
    items,
  );

  const browserRef = tagSelection.rootRef;
  useEffect(() => {
    // Astro can report hydration before React commits its concurrent update on WebKit.
    // Only replay early controls once React has installed this gallery's handlers.
    browserRef.current?.dispatchEvent(new Event('gallery:interactive', { bubbles: true }));
  }, [browserRef]);

  const needsFullList = textSearch
    ? Boolean(tag || visualMatches || tagSelection.enabled)
    : globalFilter || tagSelection.enabled;
  const { load: loadDirectory, complete: fullDirectory, error: directoryError } = directory;
  useEffect(() => {
    if ((calendarUsed || (textSearch && error && tagSelection.enabled)) && !fullDirectory && !directoryError)
      void loadDirectory('all');
  }, [calendarUsed, textSearch, error, tagSelection.enabled, fullDirectory, directoryError, loadDirectory]);
  useEffect(() => {
    if (needsFullList && !complete && !error && (!textSearch || search.result)) void load('all');
  }, [needsFullList, complete, error, load, textSearch, search.result]);

  // Open from the cards already on screen. Extend navigation in the background, preserving
  // the current image and zoom even if the visitor navigates or closes during the fetch.
  function openSourceLightbox(slug: string) {
    openModal('imageLightbox', { ...sourceViewerData(slug), ownerId: viewerId });
    if (!complete) void load('all');
  }
  useEffect(() => {
    const viewer = $imageLightboxData.get();
    if (!complete || viewer?.ownerId !== viewerId || !filteredItems.length) return;
    const current = viewer.images[viewer.currentIndex];
    if (!current.id || !filteredItems.some((item) => item.slug === current.id)) return;
    const data = sourceViewerData(current.id);
    data.images[data.currentIndex].resolvedSrc = current.resolvedSrc;
    $activeModal.set({ type: 'imageLightbox', data: { ...data, ownerId: viewerId } });
  }, [complete, filteredItems, sourceViewerData, viewerId]);
  const waiting = search.waiting || composing || (needsFullList && !complete && !error);
  const language = locale.startsWith('zh') ? 'zh' : locale.startsWith('ja') ? 'ja' : 'en';

  // Keep a failed filter beside its controls, and a failed scroll page beside its retry button.
  const pageStatus = error ? (
    <p role="alert" className="flex items-center justify-center gap-2 text-sm">
      {{ zh: '图库目录加载失败', ja: 'ギャラリーを読み込めませんでした', en: 'Could not load the gallery' }[language]}
      <button type="button" className="underline" onClick={() => void load(needsFullList ? 'all' : error)}>
        {{ zh: '重试', ja: '再試行', en: 'Retry' }[language]}
      </button>
    </p>
  ) : waiting ? (
    <output className="block text-center text-muted-foreground text-sm">
      {{ zh: '正在加载图库目录…', ja: 'ギャラリーを読み込み中…', en: 'Loading gallery…' }[language]}
    </output>
  ) : null;

  return (
    <section
      data-gallery-browser
      ref={browserRef}
      className="space-y-6"
      aria-label="Image style prompt gallery browser"
      aria-busy={waiting}
    >
      <GalleryTileSymbols />
      {tagSelection.overlays}
      <GalleryTagEditor locale={locale} />
      <div className="glass-surface glass-toolbar p-4">
        <div>
          <label className="relative block">
            <RiSearchLine aria-hidden="true" className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-rose-400" />
            <input
              value={query}
              onChange={(event) => handleQueryChange(event.currentTarget.value)}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              aria-busy={search.waiting}
              placeholder={labels.searchPlaceholder}
              className="h-11 w-full rounded-lg border border-rose-100 bg-card pr-3 pl-10 text-sm outline-none transition focus:border-rose-300 focus:ring-4 focus:ring-rose-100 dark:border-gray-800 dark:focus:border-rose-700 dark:focus:ring-rose-950"
            />
          </label>
        </div>

        {/* 三个 Gallery 工具栏保持同一信息顺序：筛选与实时结果数在左，排序在右；不能因删减控件把整组筛选推到右侧。 */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-rose-100 border-t pt-4 dark:border-gray-800">
          <StyleGalleryVisualFilter
            key={originalPosition.visualResetKey}
            scope="source"
            labels={labels.visualFilter}
            triggerClassName="h-10"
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
            onOpen={() => setCalendarUsed(true)}
            triggerClassName="h-10"
            onApply={(range) => {
              void setDateRange(range).catch(reportUrlStateError);
            }}
          />
          <StyleGalleryLayoutToggle
            masonry={masonry}
            locale={locale}
            onChange={() => void setLayout(masonry ? 'grid' : 'masonry').catch(reportUrlStateError)}
          />
          <GalleryTagFilter
            value={tag}
            onChange={(value) => {
              void setTag(value).catch(reportUrlStateError);
            }}
            locale={locale}
          />
          <span className="shrink-0 text-muted-foreground text-sm tabular-nums">
            {textSearch && !tag && !visualMatches
              ? (search.result?.total ?? '…')
              : globalFilter
                ? complete
                  ? filteredItems.length
                  : '…'
                : totalCount}{' '}
            / {totalCount}
          </span>
          <div className="ml-auto flex items-center gap-2 md:ml-0">
            <label htmlFor="style-gallery-sort" className="sr-only">
              {labels.sortItems}
            </label>
            <div className="relative">
              <RiSortAlphabetAsc
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <select
                id="style-gallery-sort"
                value={sortKey}
                onChange={(event) => handleSortChange(event.currentTarget.value as StyleGallerySortKey)}
                className="h-10 appearance-none rounded-md border border-border bg-background pr-8 pl-8 text-sm outline-none transition-colors hover:border-primary/40 focus:border-primary"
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
            <button
              type="button"
              title={sortDirection === 'asc' ? labels.sortAscending : labels.sortDescending}
              aria-label={sortDirection === 'asc' ? labels.sortAscending : labels.sortDescending}
              onClick={toggleSortDirection}
              className="flex size-10 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              <SortIcon aria-hidden="true" className="size-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3" data-gallery-management>
        <div className="min-w-0 flex-1">{tagSelection.toolbar}</div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <StyleGalleryCuration locale={locale} />
          {tagSelection.mergeButton}
        </div>
      </div>
      {(needsFullList || textSearch) && pageStatus}
      <StyleGalleryGrid masonry={masonry}>
        {visibleItems.map((item, index) => (
          <article
            key={item.slug}
            data-gallery-selection-id={item.slug}
            data-selected={tagSelection.selected.has(item.slug)}
            id={getStyleGalleryLightboxElementId('preview-source', item.slug)}
            tabIndex={-1}
            onPointerEnter={() => prefetchPromptChoices(item)}
            onFocusCapture={() => prefetchPromptChoices(item)}
            className="group overflow-hidden rounded-lg border border-rose-100 bg-card shadow-sm transition hover:-translate-y-1 hover:border-rose-200 hover:shadow-lg dark:border-gray-800"
          >
            <div className={`relative overflow-hidden bg-muted ${masonry ? '' : 'aspect-[4/5]'}`}>
              <a href={`${galleryBasePath}/${item.slug}`} data-astro-prefetch="false" className="block h-full w-full">
                <StyleGallerySharedImage
                  source={item.sourceImage}
                  previewSource={getStyleGalleryImagePreviewSource(item.sourceImage)}
                  dimensions={item.dimensions}
                  naturalAspect={masonry}
                  loadedSources={loadedSourceImages}
                  alt={item.sourceImageAlt ?? item.title}
                  width={4}
                  height={5}
                  loading={index < EAGER_CARD_COUNT ? 'eager' : 'lazy'}
                  fetchPriority={index < HIGH_PRIORITY_CARD_COUNT ? 'high' : 'auto'}
                  decoding="async"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
                <span className="absolute right-2 bottom-2 flex items-center gap-1.5">
                  <span className="gallery-image-badge inline-flex min-w-8 items-center justify-center gap-1 rounded-md bg-gray-950/80 px-2 py-1 font-bold text-[11px] text-white tabular-nums shadow-sm backdrop-blur-sm">
                    <GalleryTileIcon name="example" className="size-3" />
                    <span className="sr-only">{labels.exampleCount.replace('{count}', String(item.exampleCount))}</span>
                    <span aria-hidden="true">{item.exampleCount}</span>
                  </span>
                  <span className="gallery-image-badge inline-flex min-w-8 items-center justify-center gap-1 rounded-md bg-rose-500/90 px-2 py-1 font-bold text-[11px] text-white tabular-nums shadow-sm backdrop-blur-sm">
                    <GalleryTileIcon name="like" className="size-3" />
                    <span className="sr-only">{labels.likeCount.replace('{count}', String(item.likeCount))}</span>
                    <span aria-hidden="true">{item.likeCount}</span>
                  </span>
                </span>
              </a>
              {tagSelection.checkbox(item.slug)}
              <GalleryTagPills
                slug={item.slug}
                locale={locale}
                basePath={galleryBasePath}
                overlay
                editable
                onSelect={(value) => {
                  void setTag(value).catch(reportUrlStateError);
                }}
              />
              <button
                type="button"
                onClick={() => openSourceLightbox(item.slug)}
                data-gallery-original={item.sourceImage}
                className="glass-image-action absolute top-2 left-2 z-10 flex size-9 cursor-zoom-in items-center justify-center rounded-lg text-white transition hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                aria-label={`${labels.openImage}: ${item.title}`}
                title={labels.openImage}
              >
                <GalleryTileIcon name="zoom" className="size-4" />
              </button>
              {originalPosition.hasFilters && !tagSelection.enabled && (
                <GalleryLocateButton
                  locale={locale}
                  title={item.title}
                  onLocate={() => originalPosition.locateOriginal(item.slug)}
                  className="top-2 left-13"
                />
              )}
              <button
                type="button"
                onClick={() => copyPrompt(item)}
                onPointerDown={() => prefetchPromptChoices(item)}
                className="glass-image-action absolute top-2 right-2 z-10 flex size-9 items-center justify-center rounded-lg text-white transition hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                aria-label={`${copyErrorSlug === item.slug ? labels.copyRetry : copiedSlug === item.slug ? labels.copied : labels.copy}: ${item.title}`}
                title={copyErrorSlug === item.slug ? labels.copyRetry : copiedSlug === item.slug ? labels.copied : labels.copy}
              >
                {copyErrorSlug === item.slug ? (
                  <RiErrorWarningLine aria-hidden="true" className="size-4" />
                ) : copiedSlug === item.slug ? (
                  <RiCheckLine aria-hidden="true" className="size-4" />
                ) : (
                  <RiFileCopyLine aria-hidden="true" className="size-4" />
                )}
              </button>
            </div>
            <div className="space-y-2 p-3">
              <div className="flex items-start justify-between gap-2">
                <a
                  href={`${galleryBasePath}/${item.slug}`}
                  data-astro-prefetch="false"
                  className="min-w-0"
                  aria-label={item.title}
                  title={item.title}
                >
                  <h2 className="line-clamp-1 font-semibold text-gray-900 text-sm leading-5 transition group-hover:text-rose-600 dark:text-white">
                    {item.imageHash.slice(0, 12)}
                  </h2>
                </a>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 font-medium text-[11px] text-rose-500 tabular-nums dark:bg-rose-950/50 dark:text-rose-200">
                    {dateFormatter.format(new Date(item.date))}
                  </span>
                  {item.imageCount > 1 && (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 font-medium text-[11px] text-sky-600 dark:bg-sky-950/50 dark:text-sky-200">
                      {labels.imageCount.replace('{count}', String(item.imageCount))}
                    </span>
                  )}
                </div>
              </div>
              <p className="line-clamp-3 text-pretty text-[13px] text-gray-600 leading-5 dark:text-gray-300">
                {item.promptExcerpt}
              </p>
            </div>
          </article>
        ))}
      </StyleGalleryGrid>

      {!needsFullList && !textSearch && pageStatus}
      {visibleItems.length === 0 && !waiting && !error && (
        <div className="rounded-lg border border-rose-200 border-dashed bg-card/70 p-10 text-center text-gray-500 dark:border-gray-800">
          {labels.noMatches}
        </div>
      )}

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

      <Dialog open={Boolean(promptPicker)} onOpenChange={(open) => !open && setPromptPicker(null)}>
        <DialogContent
          stableScroll
          className="flex max-h-[min(80dvh,44rem)] max-w-2xl flex-col gap-0 overflow-hidden bg-card p-0"
          overlayClassName="bg-black/65"
          onEscapeKeyDown={(event) => {
            event.preventDefault();
            setPromptPicker(null);
          }}
          onPointerDownOutside={(event) => {
            event.preventDefault();
            setPromptPicker(null);
          }}
        >
          {promptPicker && (
            <StyleGalleryPromptChooser
              key={getStyleGalleryPromptChooserKey(
                getStyleGalleryPromptCacheKey(promptPicker.item.slug, promptPicker.item.promptRevision),
                promptPicker.prompts,
                promptPicker.failed,
              )}
              prompts={promptPicker.prompts}
              failed={promptPicker.failed}
              labels={{
                title: labels.promptChooserTitle,
                description: labels.promptChooserDescription,
                promptOption: labels.promptOption,
                unknownModel: labels.promptModelUnknown,
                loading: labels.promptLoading,
                loadFailed: labels.promptLoadFailed,
                copy: labels.copy,
                copied: labels.copied,
              }}
              onRetry={() => void copyPrompt(promptPicker.item)}
              onCopy={copySelectedPrompt}
              reduceMotion={shouldReduceMotion}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** 将渐进列表和 prompt 选择器的渲染异常限制在 Gallery 主交互区。 */
export default function StyleGalleryBrowser(props: StyleGalleryBrowserProps) {
  return (
    <ErrorBoundary FallbackComponent={InlineErrorFallback}>
      <NuqsAdapter>
        <StyleGalleryBrowserContent {...props} />
      </NuqsAdapter>
    </ErrorBoundary>
  );
}
