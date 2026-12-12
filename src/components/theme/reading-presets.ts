import { DEFAULT_READING, type ReadingPreferences } from './reading-preferences';

/** The same slice is used for applying, matching and undoing a layout. Never include motion, color or UI choices. */
export function readingLayout({ fontSize, lineHeight, font, measure, paragraphs, tracking, sheet }: ReadingPreferences) {
  return { fontSize, lineHeight, font, measure, paragraphs, tracking, sheet };
}

export type ReadingLayout = ReturnType<typeof readingLayout>;

/** A preset describes values, not a second source of truth. A manual edit can also match one. */
export function matchesLayout(current: ReadingPreferences, layout: ReadingLayout) {
  return Object.entries(layout).every(([key, value]) => current[key as keyof ReadingLayout] === value);
}

export const READING_PRESETS = [
  { id: 'daily', zh: '日常', en: 'Everyday', ja: 'いつもの', layout: readingLayout(DEFAULT_READING) },
  {
    id: 'book',
    zh: '书卷',
    en: 'Book',
    ja: '文庫',
    layout: {
      fontSize: 106,
      lineHeight: 1.9,
      font: 'serif',
      measure: 'book',
      paragraphs: 'normal',
      tracking: 'relaxed',
      sheet: 'paper',
    },
  },
  {
    id: 'journal',
    zh: '手记',
    en: 'Journal',
    ja: '手帳',
    layout: {
      fontSize: 102,
      lineHeight: 2,
      font: 'serif',
      measure: 'narrow',
      paragraphs: 'open',
      tracking: 'wide',
      sheet: 'soft',
    },
  },
  {
    id: 'tech',
    zh: '技术',
    en: 'Technical',
    ja: '技術書',
    layout: {
      fontSize: 96,
      lineHeight: 1.7,
      font: 'mono',
      measure: 'full',
      paragraphs: 'tight',
      tracking: 'normal',
      sheet: 'soft',
    },
  },
  {
    id: 'large',
    zh: '大字',
    en: 'Large print',
    ja: '大活字',
    layout: {
      fontSize: 120,
      lineHeight: 2,
      font: 'sans',
      measure: 'narrow',
      paragraphs: 'open',
      tracking: 'relaxed',
      sheet: 'paper',
    },
  },
  {
    id: 'digest',
    zh: '速览',
    en: 'Digest',
    ja: '速読',
    layout: {
      fontSize: 94,
      lineHeight: 1.5,
      font: 'sans',
      measure: 'book',
      paragraphs: 'tight',
      tracking: 'normal',
      sheet: 'clear',
    },
  },
] as const satisfies readonly { id: string; zh: string; en: string; ja: string; layout: ReadingLayout }[];
