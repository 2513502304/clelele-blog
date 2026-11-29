import { load } from 'cheerio';
import type { HpoiCollectionItem, HpoiFigureDetail, HpoiFigureSpecs, HpoiProfile, HpoiProfileStats } from '@/types/hpoi';
import { createHpoiProfileUrl, HPOI_ORIGIN } from './constants';

const STAT_FIELDS: Record<string, keyof HpoiProfileStats> = {
  已入手: 'owned',
  历史消费: 'totalSpent',
  日亚涨跌: 'amazonChange',
  想买: 'wanted',
  预订: 'preordered',
  预定: 'preordered',
  待补款: 'pendingPayment',
};

const EMPTY_STATS: HpoiProfileStats = {
  owned: null,
  totalSpent: null,
  amazonChange: null,
  wanted: null,
  preordered: null,
  pendingPayment: null,
};

function cleanText(value: string | undefined): string | null {
  const cleaned = value?.replace(/\s+/g, ' ').trim();
  return cleaned || null;
}

function toAbsoluteUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value, HPOI_ORIGIN).toString();
  } catch {
    return null;
  }
}

function toHighResolutionCoverUrl(value: string | undefined): string | null {
  const absoluteUrl = toAbsoluteUrl(value);
  if (!absoluteUrl) return null;

  const url = new URL(absoluteUrl);
  if (url.hostname === 'rfx.hpoi.net' && url.pathname.startsWith('/gk/cover/s/')) {
    url.pathname = url.pathname.replace('/gk/cover/s/', '/gk/cover/n/');
  }
  return url.toString();
}

function parseReleaseDate(value: string | null): string | null {
  const match = value?.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  if (!match) return null;
  const [, year, month, day] = match;
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

/** Reject HTTP-200 block pages before interpreting an absent rating as an unrated figure. */
export function isHpoiDetailPage(html: string): boolean {
  const $ = load(html);
  if ($('.hpoi-entry-score-num-box').length > 0) return true;
  return $('script[type="application/ld+json"]')
    .toArray()
    .some((script) => {
      try {
        const root = JSON.parse($(script).text());
        const nodes = Array.isArray(root) ? root : [root, ...(root?.['@graph'] ?? [])];
        return nodes.some((node) => (node?.mainEntity ?? node)?.['@type'] === 'Product');
      } catch {
        return false;
      }
    });
}

/** Collection pages now omit ratings; the public detail page retains its Product aggregate rating. */
export function parseHpoiDetailScore(html: string): string | null {
  return detailScore(load(html));
}

/** Whitelist public catalogue rows. Personal collection forms share this domain but have a different data contract. */
export function parseHpoiFigureDetail(html: string): HpoiFigureDetail {
  const $ = load(html);
  const fields: Record<string, keyof HpoiFigureSpecs> = {
    制作: 'maker',
    系列: 'series',
    角色: 'character',
    作品: 'work',
    比例: 'scale',
    尺寸: 'size',
    材质: 'material',
  };
  const specs: HpoiFigureSpecs = {};
  $('.hpoi-infoList-item').each((_, row) => {
    const field = fields[$(row).children('span').first().text().trim()];
    if (!field) return;
    const cell = $(row).children('p').first();
    const links = cell
      .find('a')
      .toArray()
      .map((a) => cleanText($(a).text()))
      .filter(Boolean);
    const value = links.length ? links.join('、') : cleanText(cell.text());
    if (value) specs[field] = value;
  });
  return { score: detailScore($), specs };
}

function detailScore($: ReturnType<typeof load>): string | null {
  const validScore = (value: unknown): string | null => {
    const score = typeof value === 'number' || typeof value === 'string' ? String(value).trim() : '';
    return /^\d(?:\.\d+)?$/.test(score) && Number(score) <= 5 ? score : null;
  };
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    try {
      const root = JSON.parse($(script).text());
      const nodes = Array.isArray(root) ? root : [root, ...(root['@graph'] ?? [])];
      for (const node of nodes) {
        const product = node?.mainEntity ?? node;
        if (product?.['@type'] !== 'Product') continue;
        const rating = product.aggregateRating;
        if (rating?.bestRating && Number(rating.bestRating) !== 5) continue;
        const ratingCount = Number(rating?.ratingCount);
        if (!Number.isFinite(ratingCount) || ratingCount <= 0) continue;
        const score = validScore(rating?.ratingValue);
        if (score) return score;
      }
    } catch {
      // Unrelated or malformed structured data must not hide a valid visible rating.
    }
  }
  return validScore($('.hpoi-entry-score-num-box > div > div > span').first().text());
}

/** 解析 Hpoi 公开个人页中的基础资料和“我的收藏/我的预定”汇总统计。 */
export function parseHpoiProfile(html: string, userId: string): HpoiProfile {
  const $ = load(html);
  const stats = { ...EMPTY_STATS };

  $('.hpoi-item-top a').each((_, element) => {
    const label = cleanText($(element).find('.hpoi-stats-title').text());
    const value = cleanText($(element).find('.hpoi-stats-label').text());
    const field = label ? STAT_FIELDS[label] : undefined;
    if (field) stats[field] = value;
  });

  return {
    userId,
    name: cleanText($('.hpoi-user-nickname').first().text()) ?? 'Hpoi',
    avatarUrl: toAbsoluteUrl($('.hpoi-user-avatar img').first().attr('src')),
    signature: cleanText($('.hpoi-user-sign').first().text()),
    profileUrl: createHpoiProfileUrl(userId),
    stats,
  };
}

/**
 * 兼容 Hpoi 当前的大卡片和紧凑列表两种公开收藏视图。
 *
 * 小图路径 `/gk/cover/s/` 会提升为同源的普通清晰度 `/gk/cover/n/`；条目按 Hpoi ID 去重，
 * 同时保留原始出荷文案和供稳定排序使用的 ISO 日期。
 */
export function parseHpoiCollection(html: string): HpoiCollectionItem[] {
  const $ = load(html);
  const items = new Map<string, HpoiCollectionItem>();

  $('.collect-hobby-list-large .item, .collect-hobby-list-small .item').each((_, element) => {
    const item = $(element);
    const cover = item.find('a.cover[href]').first();
    const nameLink = item.find('a.name[href], .name a[href]').first();
    const href = cover.attr('href') ?? nameLink.attr('href');
    const id = href?.match(/(?:^|\/)hobby\/(\d+)/)?.[1];
    if (!id) return;

    const image = item.find('img').first();
    const title =
      cleanText(nameLink.attr('title')) ?? cleanText(nameLink.text()) ?? cleanText(image.attr('alt')) ?? `Hpoi #${id}`;

    const releaseText = cleanText(item.find('.pay').first().text());
    items.set(id, {
      id,
      title,
      imageUrl: toHighResolutionCoverUrl(image.attr('src')),
      detailUrl: `${HPOI_ORIGIN}/hobby/${id}`,
      releaseText,
      releaseDate: parseReleaseDate(releaseText),
      score: cleanText(item.find('.score small').first().text()),
    });
  });

  return [...items.values()];
}

/**
 * 读取 Hpoi 收藏页初始化脚本中的懒加载总页数。
 *
 * Hpoi 曾先后输出 `pageCount: '6'` 和 `pageCount: 6`，两种形式都需要兼容；缺失元数据不能证明只有一页。
 */
export function parseHpoiCollectionPageCount(html: string): number | null {
  const $ = load(html);
  for (const script of $('script').toArray()) {
    const match = $(script)
      .text()
      .match(/pageCount\s*:\s*(?:['"](\d+)['"]|(\d+))/);
    if (!match) continue;

    const pageCount = Number.parseInt(match[1] ?? match[2], 10);
    if (pageCount >= 0) return pageCount;
  }
  return null;
}

/** 通过页面容器区分“有效但为空的收藏页”和拦截页、错误页等非预期响应。 */
export function isHpoiCollectionPage(html: string): boolean {
  const $ = load(html);
  return $('.hpoi-collect-container').length > 0;
}

/** 通过公开昵称元素确认响应为有效的 Hpoi 个人页，而不是拦截页或错误页。 */
export function isHpoiProfilePage(html: string): boolean {
  const $ = load(html);
  return $('.hpoi-user-nickname').length > 0;
}

/** Hpoi 懒加载 POST 只返回列表片段，不包含首屏容器；至少需要保留一种已知列表结构。 */
export function isHpoiCollectionFragment(html: string): boolean {
  const $ = load(html);
  return $('.collect-hobby-list-large, .collect-hobby-list-small').length > 0;
}
