/**
 * HTML renderers for Shoka preprocessor output.
 *
 * Generates HTML strings for friend links, audio players, and video embeds.
 * Separated from the preprocessor to keep parsing and rendering concerns distinct.
 */

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Validate and sanitize a CSS color value (hex, named, hsl, rgb only) */
export function sanitizeCssColor(color: string): string | null {
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^(rgb|hsl)a?\([\d\s,%./]+\)$/.test(trimmed)) return trimmed;
  if (/^[a-zA-Z]+$/.test(trimmed)) return trimmed;
  return null;
}

export interface FriendLinkData {
  site: string;
  url: string;
  owner?: string;
  desc?: string;
  image?: string;
  color?: string;
}

export interface MediaItem {
  name?: string;
  url?: string;
  title?: string;
  list?: string[];
}

interface AudioGroup {
  title?: string;
  list: string[];
}

export function renderFriendLinks(items: FriendLinkData[]): string {
  const jsonData = escapeHtml(JSON.stringify(items));
  const cards = items
    .map((item) => {
      const safeColor = item.color ? sanitizeCssColor(item.color) : null;
      const colorStyle = safeColor ? ` style="border-color: ${escapeHtml(safeColor)}"` : '';
      const image = item.image
        ? `<img class="avatar" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.site)}" loading="lazy" />`
        : '';
      const desc = item.desc ? `<div class="desc">${escapeHtml(item.desc)}</div>` : '';
      return `<a class="friend-link-card" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer"${colorStyle}>${image}<div class="info"><div class="name">${escapeHtml(item.site)}</div>${desc}</div></a>`;
    })
    .join('\n');
  return `<div class="friend-links-grid" data-links="${jsonData}">\n${cards}\n</div>`;
}

/** Use the author's stable page or video link, never a resolved stream URL.
 * These anchors also survive printing and a missing JavaScript runtime. */
function mediaSources(items: { name?: string; url: string }[]) {
  const links: string[] = [];
  for (const { name, url } of items) {
    if (typeof url !== 'string' || !url.trim()) continue;
    const href = url.trim();
    let parsed: URL;
    try {
      parsed = new URL(href, 'https://article.invalid/');
    } catch {
      continue;
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) continue;
    const fallback = parsed.hostname === 'article.invalid' ? parsed.pathname : parsed.hostname;
    const label = typeof name === 'string' && name.trim() ? name.trim() : fallback;
    links.push(
      `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" data-astro-prefetch="false">${escapeHtml(label)}</a>`,
    );
  }
  return links.length ? `<div class="media-sources">${links.join('')}</div>` : '';
}

export function renderAudioMedia(items: MediaItem[]): string {
  const groups: AudioGroup[] = [];
  const sources: { name?: string; url: string }[] = [];

  for (const item of items) {
    if (item.list && Array.isArray(item.list)) {
      groups.push({ title: item.title, list: item.list });
      const title = item.title || item.name;
      for (const [index, url] of item.list.entries()) {
        const name = title && item.list.length > 1 ? `${title} · ${index + 1}` : title;
        sources.push({ name, url });
      }
    } else if (item.url) {
      groups.push({ list: [item.url] });
      sources.push({ name: item.name || item.title, url: item.url });
    }
  }

  if (groups.length === 0) return '';

  const dataSrc = escapeHtml(JSON.stringify(groups));
  return `<div data-audio-player data-src="${dataSrc}">${mediaSources(sources)}</div>`;
}

export function renderVideoMedia(items: MediaItem[]): string {
  const tracks = items
    .filter((item): item is MediaItem & { url: string } => !!item.url)
    .map((item) => ({ name: item.name || '', url: item.url }));

  if (tracks.length === 0) return '';
  const dataSrc = escapeHtml(JSON.stringify(tracks));
  return `<div data-video-player data-src="${dataSrc}">${mediaSources(tracks)}</div>`;
}
