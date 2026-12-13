import { cn } from '@lib/utils';
import { RiFocus3Line } from 'react-icons/ri';

/** Explicit, keyboard-accessible exit from filtered results to the card's full-list neighborhood. */
export default function GalleryLocateButton({
  locale,
  title,
  onLocate,
  compact = false,
  className,
}: {
  locale: string;
  title: string;
  onLocate: () => void;
  compact?: boolean;
  className?: string;
}) {
  const zh = locale.startsWith('zh');
  const ja = locale.startsWith('ja');
  const label = zh ? '查看原始位置' : ja ? '元の位置を表示' : 'Show original position';
  const help = zh
    ? '清除筛选，定位到完整列表中的这张卡片；保留当前排序和布局。'
    : ja
      ? '絞り込みを解除し、一覧の元の位置へ移動します。並び順とレイアウトは維持します。'
      : 'Clear filters and locate this card in the full list, keeping the current sort and layout.';
  return (
    <button
      type="button"
      onClick={onLocate}
      aria-label={`${label}: ${title}`}
      title={`${label} — ${help}`}
      className={cn(
        'absolute z-10 flex text-white transition focus-visible:outline-none',
        compact
          ? 'gallery-matrix-locate top-0 right-0 size-[30px] items-start justify-end p-[3px]'
          : 'glass-image-action size-9 items-center justify-center rounded-lg hover:bg-black/70 focus-visible:ring-2 focus-visible:ring-white',
        className,
      )}
    >
      <RiFocus3Line aria-hidden="true" className={compact ? 'size-[24px] rounded-[5px] bg-black/65 p-[4px]' : 'size-4'} />
    </button>
  );
}
