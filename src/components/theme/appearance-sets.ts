import type { Appearance } from './appearance';
import type { ReadingPreferences } from './reading-preferences';
import { READING_PRESETS, type ReadingLayout, readingLayout } from './reading-presets';

type PageStyle = Pick<ReadingPreferences, 'cards' | 'texture' | 'density' | 'corners' | 'chapter'>;
export type AppearanceSet = { palette: Appearance; reading: ReadingLayout & PageStyle };

/** A set changes the printed page. Toolbar, motion, contrast and scenery stay independent. */
export function captureSet(palette: Appearance, reading: ReadingPreferences): AppearanceSet {
  const { cards, texture, density, corners, chapter } = reading;
  return { palette, reading: { ...readingLayout(reading), cards, texture, density, corners, chapter } };
}

/** Derive selection from the live controls, including manual edits and changes in another tab. */
export function matchesSet(a: AppearanceSet, b: AppearanceSet) {
  return (
    a.palette === b.palette &&
    Object.entries(a.reading).every(([key, value]) => b.reading[key as keyof AppearanceSet['reading']] === value)
  );
}

function compose(
  palette: Appearance,
  type: (typeof READING_PRESETS)[number]['id'],
  style: Omit<PageStyle, 'chapter'> & { chapter?: PageStyle['chapter'] },
): AppearanceSet {
  const preset = READING_PRESETS.find(({ id }) => type === id);
  if (!preset) throw new Error(`Unknown reading layout: ${type}`);
  return { palette, reading: { ...preset.layout, chapter: 'theme', ...style } };
}

export const APPEARANCE_SETS = [
  {
    zh: '青花书房',
    en: 'Porcelain library',
    ja: '染付の書斎',
    set: compose('porcelain', 'book', { cards: 'text', texture: 'theme', density: 'normal', corners: 'rounded' }),
  },
  {
    zh: '山茶手帐',
    en: 'Camellia journal',
    ja: '椿の手帳',
    set: compose('camellia', 'journal', { cards: 'album', texture: 'ruled', density: 'spacious', corners: 'soft' }),
  },
  {
    zh: '港湾晚报',
    en: 'Harbor gazette',
    ja: '港の夕刊',
    set: compose('harbor', 'digest', { cards: 'compact', texture: 'plain', density: 'compact', corners: 'square' }),
  },
  {
    zh: '茶山大字本',
    en: 'Tea garden',
    ja: '茶畑の大活字本',
    set: compose('grove', 'large', { cards: 'text', texture: 'plain', density: 'spacious', corners: 'rounded' }),
  },
  {
    zh: '蜜柑相册',
    en: 'Citrus album',
    ja: 'みかんの写真帳',
    set: compose('citrus', 'daily', { cards: 'album', texture: 'theme', density: 'normal', corners: 'soft' }),
  },
  {
    zh: '星图终端',
    en: 'Star atlas',
    ja: '星図の端末',
    set: compose('orbit', 'tech', { cards: 'compact', texture: 'grid', density: 'compact', corners: 'rounded' }),
  },
  {
    zh: '月下文库',
    en: 'Moonrise',
    ja: '月夜の文庫',
    set: compose('moonlight', 'book', {
      cards: 'text',
      texture: 'plain',
      density: 'spacious',
      corners: 'soft',
      chapter: 'folio',
    }),
  },
  {
    zh: '咖啡随笔',
    en: 'Café notes',
    ja: '珈琲手帳',
    set: compose('amber', 'journal', {
      cards: 'theme',
      texture: 'ruled',
      density: 'normal',
      corners: 'rounded',
      chapter: 'marker',
    }),
  },
  {
    zh: '铅字周刊',
    en: 'Weekly',
    ja: '活版週報',
    set: compose('graphite', 'digest', {
      cards: 'text',
      texture: 'plain',
      density: 'compact',
      corners: 'square',
      chapter: 'press',
    }),
  },
  {
    zh: '海边来信',
    en: 'Airmail',
    ja: '海辺の手紙',
    set: compose('ocean', 'large', {
      cards: 'theme',
      texture: 'plain',
      density: 'spacious',
      corners: 'soft',
      chapter: 'bookmark',
    }),
  },
  {
    zh: '蓝晒笔记',
    en: 'Blue pencil',
    ja: '青焼きノート',
    set: compose('blueprint', 'tech', {
      cards: 'compact',
      texture: 'grid',
      density: 'normal',
      corners: 'square',
      chapter: 'plain',
    }),
  },
  {
    zh: '花间影集',
    en: 'Blossoms',
    ja: '桜の写真集',
    set: compose('sakura', 'daily', {
      cards: 'album',
      texture: 'dots',
      density: 'spacious',
      corners: 'soft',
      chapter: 'folio',
    }),
  },
] as const;
