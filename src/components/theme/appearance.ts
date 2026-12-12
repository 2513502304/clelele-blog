import { transitionAppearance } from './appearance-transition';
import { saveAppearancePreference } from './preference-storage';
import { rememberReadingPosition } from './reading-position';
import { DEFAULT_READING, setReadingPreferences } from './reading-preferences';
import { DEFAULT_SCENERY, setSceneryPreferences } from './scenery-preferences';
/** Palettes change color and typography only; navigation, image rendering and Gallery data stay untouched. */
export const APPEARANCES = [
  { id: 'original', zh: '原色日常', en: 'Original', ja: 'オリジナル' },
  { id: 'sakura', zh: '花间手记', en: 'Sakura', ja: '桜日記' },
  { id: 'paper', zh: '纸上画廊', en: 'Paper', ja: '紙の画廊' },
  { id: 'porcelain', zh: '青花小笺', en: 'Porcelain', ja: '染付の便り' },
  { id: 'camellia', zh: '山茶花信', en: 'Camellia', ja: '椿だより' },
  { id: 'harbor', zh: '海港暮色', en: 'Harbor dusk', ja: '港の夕暮れ' },
  { id: 'grove', zh: '雨后茶山', en: 'Tea hills', ja: '雨上がりの茶畑' },
  { id: 'citrus', zh: '蜜柑汽水', en: 'Citrus soda', ja: 'みかんソーダ' },
  { id: 'orbit', zh: '星野电台', en: 'Star radio', ja: '星空ラジオ' },
  { id: 'sage', zh: '林间书屋', en: 'Sage', ja: '森の書斎' },
  { id: 'ocean', zh: '海盐来信', en: 'Sea salt', ja: '海の便り' },
  { id: 'lavender', zh: '紫藤小院', en: 'Wisteria', ja: '藤の庭' },
  { id: 'amber', zh: '琥珀午后', en: 'Amber', ja: '琥珀の午後' },
  { id: 'rosewood', zh: '玫瑰木', en: 'Rosewood', ja: 'ローズウッド' },
  { id: 'graphite', zh: '铅笔与墨', en: 'Graphite', ja: '鉛筆と墨' },
  { id: 'blueprint', zh: '蓝调印刷', en: 'Blueprint', ja: '青い印刷' },
  { id: 'mint', zh: '薄荷汽水', en: 'Mint soda', ja: 'ミントソーダ' },
  { id: 'lemon', zh: '柠檬奶油', en: 'Lemon cream', ja: 'レモンクリーム' },
  { id: 'peach', zh: '桃杏果园', en: 'Peach orchard', ja: '桃の果樹園' },
  { id: 'ice', zh: '冰川清晨', en: 'Glacier', ja: '氷河の朝' },
  { id: 'mulberry', zh: '桑葚果酱', en: 'Mulberry', ja: '桑の実' },
  { id: 'sand', zh: '沙丘旅人', en: 'Dunes', ja: '砂丘の旅' },
  { id: 'pistachio', zh: '开心果绿', en: 'Pistachio', ja: 'ピスタチオ' },
  { id: 'moonlight', zh: '月下石阶', en: 'Moonstone', ja: '月下の石段' },
] as const;
export type Appearance = (typeof APPEARANCES)[number]['id'];

/** Save a palette independently from light/dark mode and reading preferences. */
export function setAppearance(appearance: Appearance, animate = true) {
  transitionAppearance(
    'palette',
    () => {
      const root = document.documentElement;
      const restore = root.dataset.readingFont === 'theme' ? rememberReadingPosition() : undefined;
      root.dataset.appearance = appearance;
      restore?.();
      saveAppearancePreference('appearance', appearance);
      window.dispatchEvent(new Event('appearance-change'));
    },
    animate,
  );
}

/** Reset reading independently of light/dark mode, without replaying an in-flight snapshot. */
export function resetAppearance() {
  setSceneryPreferences(DEFAULT_SCENERY);
  setReadingPreferences(DEFAULT_READING);
  setAppearance('original', false);
}
