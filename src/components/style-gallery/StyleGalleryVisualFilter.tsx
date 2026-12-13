import Popover from '@components/ui/popover';
import { getRangeValueAtPointer } from '@lib/range-input';
import { getStyleGalleryClipboardImage } from '@lib/style-gallery-visual-clipboard';
import {
  STYLE_GALLERY_VISUAL_DEFAULT_RANGE,
  type StyleGalleryVisualFeature,
  type StyleGalleryVisualFilterLabels,
  type StyleGalleryVisualSearchMode,
  type StyleGalleryVisualSearchScope,
} from '@lib/style-gallery-visual-types';
import { cn } from '@lib/utils';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  RiArrowDownSLine,
  RiClipboardLine,
  RiErrorWarningLine,
  RiImageAddLine,
  RiLoader4Line,
  RiScan2Line,
  RiSearchEyeLine,
} from 'react-icons/ri';

export type { StyleGalleryVisualFilterLabels } from '@lib/style-gallery-visual-types';

interface Props {
  scope: StyleGalleryVisualSearchScope;
  labels: StyleGalleryVisualFilterLabels;
  onResults: (identities: Set<string> | null) => void;
  triggerClassName?: string;
}

type VisualTab = 'image' | 'palette';

async function computeVisualFeature(nextFile: File): Promise<StyleGalleryVisualFeature> {
  // 视觉模型属于纯浏览器能力。保持这个 import 在用户选图后的调用边界内，避免 Transformers.js
  // 及 onnxruntime-node 被 Astro SSR 追踪进 Vercel Function；普通浏览 Gallery 不应承担其冷启动成本。
  if (import.meta.env.SSR) throw new Error('Visual feature extraction is only available in the browser.');
  const { computeStyleGalleryVisualFeatureFromFile } = await import('@lib/style-gallery-visual-feature-browser');
  return computeStyleGalleryVisualFeatureFromFile(nextFile);
}

const IMAGE_MODES = ['combined', 'near-duplicate', 'semantic'] as const;

/**
 * 三个 Gallery 列表页共用的视觉筛选器。原图只在浏览器本地解码和推理，API 收到的是固定宽度特征；
 * 结果集继续与页面已有 prompt/平台/日期筛选做交集，不另建一套列表状态或分页实现。
 */
export default function StyleGalleryVisualFilter({ scope, labels, onResults, triggerClassName }: Props) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<VisualTab>('image');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mode, setMode] = useState<Exclude<StyleGalleryVisualSearchMode, 'palette'>>('combined');
  const [color, setColor] = useState('#ef7894');
  const [range, setRange] = useState(STYLE_GALLERY_VISUAL_DEFAULT_RANGE);
  const [loading, setLoading] = useState(false);
  const [matchCount, setMatchCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const preparedFeature = useRef<{ file: File; promise: Promise<StyleGalleryVisualFeature> } | null>(null);
  const searchGeneration = useRef(0);
  const searchController = useRef<AbortController | null>(null);
  const rangePointerId = useRef<number | null>(null);
  const pasteZoneActive = useRef(false);
  const rangeHelpId = useId();

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(
    () => () => {
      searchGeneration.current += 1;
      searchController.current?.abort();
    },
    [],
  );

  const cancelPendingSearch = useCallback(() => {
    searchGeneration.current += 1;
    searchController.current?.abort();
    searchController.current = null;
    setLoading(false);
    setError(null);
  }, []);

  const prepareFeature = useCallback((nextFile: File): Promise<StyleGalleryVisualFeature> => {
    if (preparedFeature.current?.file === nextFile) return preparedFeature.current.promise;
    const entry = { file: nextFile, promise: computeVisualFeature(nextFile) };
    preparedFeature.current = entry;
    // 选图后立即后台准备；失败项必须丢弃，点击重试时才能重新初始化模型和特征计算。
    void entry.promise.catch(() => {
      if (preparedFeature.current === entry) preparedFeature.current = null;
    });
    return entry.promise;
  }, []);

  const selectFile = useCallback(
    (nextFile: File | null) => {
      cancelPendingSearch();
      setFile(nextFile);
      preparedFeature.current = null;
      if (nextFile) void prepareFeature(nextFile);
    },
    [cancelPendingSearch, prepareFeature],
  );

  useEffect(() => {
    if (!open || tab !== 'image') {
      pasteZoneActive.current = false;
      return;
    }
    const handlePaste = (event: ClipboardEvent) => {
      if (!pasteZoneActive.current || !event.clipboardData) return;
      const result = getStyleGalleryClipboardImage(event.clipboardData);
      if (result.status === 'empty') return;
      event.preventDefault();
      if (result.status === 'unsupported') {
        cancelPendingSearch();
        setError(labels.unsupportedImage);
        return;
      }
      selectFile(result.file);
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [cancelPendingSearch, labels.unsupportedImage, open, selectFile, tab]);

  async function runSearch() {
    if (loading || (tab === 'image' && !file)) return;
    const generation = searchGeneration.current + 1;
    searchGeneration.current = generation;
    searchController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    setLoading(true);
    setError(null);
    try {
      const body =
        tab === 'image' && file
          ? { mode, scope, range, feature: await prepareFeature(file) }
          : { mode: 'palette' as const, scope, color, range };
      if (generation !== searchGeneration.current) return;
      const response = await fetch('/api/style-gallery/visual-search', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error((await response.text()) || `HTTP ${response.status}`);
      const data = (await response.json()) as { matches?: unknown } | null;
      if (generation !== searchGeneration.current) return;
      // A missing or malformed result is not a successful search with zero matches.
      if (!Array.isArray(data?.matches) || !data.matches.every((id) => typeof id === 'string' && id.length > 0))
        throw new Error('Invalid visual search result');
      const identities = new Set<string>(data.matches);
      setMatchCount(identities.size);
      onResults(identities);
      setOpen(false);
    } catch (searchError) {
      if (generation !== searchGeneration.current || (searchError as { name?: string })?.name === 'AbortError') return;
      console.error('[style-gallery] Visual search failed.', searchError);
      setError(labels.failed);
    } finally {
      if (generation === searchGeneration.current) {
        searchController.current = null;
        setLoading(false);
      }
    }
  }

  function reset() {
    cancelPendingSearch();
    setMatchCount(null);
    onResults(null);
  }

  // Closing the popover lets a search finish in the background. Editing its
  // inputs supersedes that work while preserving the last applied results.
  function changeRange(next: number) {
    if (next !== range && (searchController.current || error)) cancelPendingSearch();
    setRange(next);
  }

  function applyRange(input: HTMLInputElement, next: number) {
    input.valueAsNumber = next;
    changeRange(next);
  }

  const modeLabels: Record<Exclude<StyleGalleryVisualSearchMode, 'palette'>, string> = {
    combined: labels.combined,
    'near-duplicate': labels.nearDuplicate,
    semantic: labels.semantic,
  };
  const modeHelp: Record<Exclude<StyleGalleryVisualSearchMode, 'palette'>, string> = {
    combined: labels.combinedHelp,
    'near-duplicate': labels.nearDuplicateHelp,
    semantic: labels.semanticHelp,
  };

  const SearchIcon = loading ? RiLoader4Line : RiSearchEyeLine;
  const TriggerIcon = loading ? RiLoader4Line : error ? RiErrorWarningLine : RiScan2Line;
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      placement="bottom-end"
      offset={6}
      dismissOnAncestorScroll={false}
      constrainToAvailableHeight
      className="w-[min(28rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-border bg-background/95 shadow-xl backdrop-blur-xl"
      render={() => (
        <div className="p-4">
          <div className="mb-4 grid grid-cols-2 rounded-md bg-muted p-1">
            {(['image', 'palette'] as const).map((candidate) => (
              <button
                type="button"
                key={candidate}
                aria-pressed={tab === candidate}
                onClick={() => {
                  if (candidate !== tab) cancelPendingSearch();
                  setTab(candidate);
                }}
                className={cn(
                  'h-9 rounded-sm font-bold text-sm transition',
                  tab === candidate ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {candidate === 'image' ? labels.imageTab : labels.paletteTab}
              </button>
            ))}
          </div>

          {tab === 'image' ? (
            <div className="space-y-4">
              <label
                onPointerEnter={() => {
                  pasteZoneActive.current = true;
                }}
                onPointerLeave={() => {
                  pasteZoneActive.current = false;
                }}
                className="grid cursor-pointer grid-cols-[5rem_1fr] items-center gap-3 rounded-md border border-border p-3 transition hover:border-primary/60"
              >
                <span className="flex aspect-square items-center justify-center overflow-hidden rounded-sm bg-muted">
                  {previewUrl ? (
                    <img src={previewUrl} alt="" className="size-full object-cover" />
                  ) : (
                    <RiImageAddLine aria-hidden="true" className="size-6 text-muted-foreground" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block font-bold text-sm">{labels.chooseImage}</span>
                  <span className="block truncate text-muted-foreground text-xs">{file?.name ?? 'PNG / JPEG / WebP'}</span>
                  <span className="mt-1 flex items-center gap-1 text-muted-foreground text-xs">
                    <RiClipboardLine aria-hidden="true" className="size-3.5 shrink-0" />
                    <span>{labels.pasteImageHint}</span>
                  </span>
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(event) => selectFile(event.currentTarget.files?.[0] ?? null)}
                />
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {IMAGE_MODES.map((candidate) => (
                  <button
                    type="button"
                    key={candidate}
                    title={modeHelp[candidate]}
                    aria-label={`${modeLabels[candidate]}: ${modeHelp[candidate]}`}
                    aria-pressed={mode === candidate}
                    onClick={() => {
                      if (candidate !== mode) cancelPendingSearch();
                      setMode(candidate);
                    }}
                    className={cn(
                      'min-h-9 rounded-md border px-2 font-medium text-xs transition',
                      mode === candidate
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {modeLabels[candidate]}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <label className="flex items-center gap-3 rounded-md border border-border p-3">
                <input
                  type="color"
                  aria-label={labels.paletteTab}
                  value={color}
                  onChange={(event) => {
                    cancelPendingSearch();
                    setColor(event.currentTarget.value);
                  }}
                  className="size-12 cursor-pointer rounded-sm border-0 bg-transparent p-0"
                />
                <span className="font-mono text-sm uppercase tabular-nums">{color}</span>
              </label>
            </div>
          )}

          <div className="mt-4 block border-border border-t pt-3" title={labels.rangeHelp}>
            <span className="mb-2 flex items-center justify-between gap-3 text-xs">
              <span className="font-bold text-foreground">{labels.range}</span>
              <output className="font-mono text-primary tabular-nums">{range}%</output>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={range}
              aria-label={labels.range}
              aria-describedby={rangeHelpId}
              // 原生 input 作为键盘与浏览器回退；Pointer Capture 负责连续拖动，移出滑轨后也不会中断。
              onInput={(event) => {
                if (rangePointerId.current === null) changeRange(event.currentTarget.valueAsNumber);
              }}
              onPointerDown={(event) => {
                if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
                event.preventDefault();
                event.currentTarget.focus();
                rangePointerId.current = event.pointerId;
                event.currentTarget.setPointerCapture(event.pointerId);
                applyRange(event.currentTarget, getRangeValueAtPointer(event.currentTarget, event.clientX));
              }}
              onPointerMove={(event) => {
                if (rangePointerId.current !== event.pointerId) return;
                applyRange(event.currentTarget, getRangeValueAtPointer(event.currentTarget, event.clientX));
              }}
              onPointerUp={(event) => {
                if (rangePointerId.current !== event.pointerId) return;
                applyRange(event.currentTarget, getRangeValueAtPointer(event.currentTarget, event.clientX));
                rangePointerId.current = null;
              }}
              onPointerCancel={() => {
                rangePointerId.current = null;
              }}
              onLostPointerCapture={() => {
                rangePointerId.current = null;
              }}
              onBlur={() => {
                rangePointerId.current = null;
              }}
              className="block h-6 w-full cursor-ew-resize accent-primary"
              style={{ touchAction: 'none' }}
            />
            <span id={rangeHelpId} className="mt-2 flex justify-between text-muted-foreground text-xs">
              <span>{labels.rangePrecise}</span>
              <span>{labels.rangeBroad}</span>
            </span>
          </div>

          {error && (
            <p role="alert" className="mt-3 text-red-600 text-xs dark:text-red-300">
              {error}
            </p>
          )}
          <div className="mt-4 flex items-center justify-between gap-2 border-border border-t pt-3">
            <button
              type="button"
              onClick={loading ? cancelPendingSearch : reset}
              disabled={!loading && matchCount === null}
              className="h-9 px-2 text-muted-foreground text-xs disabled:opacity-40"
            >
              {loading ? labels.cancel : labels.reset}
            </button>
            <button
              type="button"
              onClick={() => void runSearch()}
              disabled={loading || (tab === 'image' && !file)}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 font-bold text-primary-foreground text-xs disabled:opacity-50"
            >
              <SearchIcon aria-hidden="true" className={cn('size-4', loading && 'motion-safe:animate-spin')} />
              {loading ? labels.searching : labels.search}
            </button>
          </div>
        </div>
      )}
    >
      <button
        type="button"
        aria-busy={loading}
        title={error ?? (loading ? labels.searching : undefined)}
        className={cn(
          'gallery-visual-filter inline-flex h-10 min-w-0 items-center gap-2 rounded-md border border-border bg-background px-3 font-bold text-sm transition hover:border-primary/60',
          matchCount !== null && 'border-primary text-primary',
          triggerClassName,
        )}
      >
        <TriggerIcon aria-hidden="true" className={cn('size-4 shrink-0', loading && 'motion-safe:animate-spin')} />
        <span>{matchCount === null ? labels.trigger : labels.matches.replace('{count}', String(matchCount))}</span>
        <RiArrowDownSLine aria-hidden="true" className="size-4 shrink-0" />
      </button>
    </Popover>
  );
}
