import { RiArrowGoBackLine, RiArrowLeftSLine, RiArrowRightSLine } from 'react-icons/ri';
import type { HelpLanguage } from './setting-help-copy';
import './compact-presets.css';

export const compactCopy = {
  zh: {
    hint: '折叠后可在页面上试换预设',
    previous: '上一个预设',
    next: '下一个预设',
    restore: '回到试换前',
    custom: '自定义',
  },
  en: {
    hint: 'Collapse to try presets on the page',
    previous: 'Previous preset',
    next: 'Next preset',
    restore: 'Restore starting settings',
    custom: 'Custom',
  },
  ja: {
    hint: '折りたたんでページ上で試す',
    previous: '前のプリセット',
    next: '次のプリセット',
    restore: '試す前の設定に戻す',
    custom: 'カスタム',
  },
};

/** Follow the same order as the full grid. A custom choice sits between
 * the two ends until the reader picks a direction. */
export function presetSequence<T extends Record<HelpLanguage, string>>(
  items: readonly T[],
  active: (item: T) => boolean,
  apply: (item: T) => void,
  restore?: () => void,
) {
  const index = items.findIndex(active);
  return {
    current: items[index],
    position: index === -1 ? '' : `${index + 1} / ${items.length}`,
    step(direction: -1 | 1) {
      const start = index < 0 && direction < 0 ? 0 : index;
      apply(items[(start + direction + items.length) % items.length]);
    },
    restore,
  };
}

/** Move only the inner list when unfolding after a comparison. Calling
 * scrollIntoView here can scroll the article behind the panel as well. */
export function revealPreset(panel: HTMLElement | null) {
  const scroller = panel?.querySelector<HTMLElement>('.appearance-scroll');
  const active = scroller?.querySelector(
    ':is([data-palette-id], [data-appearance-set], [data-reading-preset])[aria-pressed="true"]',
  );
  if (scroller && active) {
    scroller.scrollTop += active.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12;
  }
}

type Props = {
  lang: HelpLanguage;
  status: string;
  step: (direction: -1 | 1) => void;
  restore?: () => void;
};

/** Keep all three targets stable for rapid taps and keyboard comparison. */
export function CompactPresets({ lang, status, step, restore }: Props) {
  const copy = compactCopy[lang];
  return (
    <div className="compact-presets">
      <output className="sr-only">{status}</output>
      <div className="compact-arrows">
        <button type="button" title={copy.previous} aria-label={copy.previous} onClick={() => step(-1)}>
          <RiArrowLeftSLine aria-hidden="true" />
        </button>
        <button type="button" title={copy.next} aria-label={copy.next} onClick={() => step(1)}>
          <RiArrowRightSLine aria-hidden="true" />
        </button>
      </div>
      <button
        type="button"
        title={copy.restore}
        aria-label={copy.restore}
        aria-disabled={!restore}
        onClick={restore}
        className="compact-restore"
      >
        <RiArrowGoBackLine aria-hidden="true" />
      </button>
    </div>
  );
}
