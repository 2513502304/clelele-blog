import { STYLE_GALLERY_SORT_KEYS, type StyleGallerySortDirection, type StyleGallerySortKey } from '@lib/style-gallery-sort';
import { RiArrowDownSLine, RiSortAsc, RiSortDesc } from 'react-icons/ri';

export interface GallerySortLabels {
  sortItems: string;
  sortDefault: string;
  sortImportedAt: string;
  sortImageId: string;
  sortExampleCount: string;
  sortLikeCount: string;
  sortAscending: string;
  sortDescending: string;
}

interface Props {
  id: string;
  labels: GallerySortLabels;
  sortKey: StyleGallerySortKey;
  direction: StyleGallerySortDirection;
  onChange: (key: StyleGallerySortKey) => void;
  onReverse: () => void;
}

/** Keep the sort field and direction together. Each view still owns its
 * URL state and decides when a like count snapshot should be refreshed. */
export default function GallerySortControls({ id, labels, sortKey, direction, onChange, onReverse }: Props) {
  const SortIcon = direction === 'asc' ? RiSortAsc : RiSortDesc;
  const directionLabel = direction === 'asc' ? labels.sortAscending : labels.sortDescending;
  const options: Record<StyleGallerySortKey, string> = {
    default: labels.sortDefault,
    date: labels.sortImportedAt,
    id: labels.sortImageId,
    examples: labels.sortExampleCount,
    likes: labels.sortLikeCount,
  };
  return (
    <div className="gallery-sort flex min-w-0 max-w-full items-center gap-2">
      <label htmlFor={id} className="sr-only">
        {labels.sortItems}
      </label>
      <div className="relative min-w-0 flex-1">
        <select
          id={id}
          value={sortKey}
          onChange={(event) => onChange(event.currentTarget.value as StyleGallerySortKey)}
          className="h-10 w-full appearance-none text-ellipsis rounded-md border border-border bg-background pr-8 pl-3 text-sm outline-none transition-colors hover:border-primary/40 focus:border-primary"
        >
          {STYLE_GALLERY_SORT_KEYS.map((key) => (
            <option key={key} value={key}>
              {options[key]}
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
        title={directionLabel}
        aria-label={directionLabel}
        onClick={onReverse}
        className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
      >
        <SortIcon aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
