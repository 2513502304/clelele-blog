import { load } from 'cheerio';
import { escapeHtml } from './shoka-renderers';

// Cheerio's parse5 parser also records attribute ranges. The common
// domhandler type exposes only the element's start and end tags.
type AttributeLocations = { attrs?: { href?: { startOffset: number; endOffset: number } } };

/** Localize root-relative post links at build time. Patch just their attribute
 * spans so code samples, math, serialized data and scripts keep their bytes. */
export function localizePostLinks(html: string, postRoot: string): string {
  const root = '/post/';
  if (postRoot === root) return html;
  const $ = load(html, { sourceCodeLocationInfo: true }, false);
  const edits = $('a[href^="/post/"]:not([hreflang], [download])')
    .toArray()
    .flatMap((anchor) => {
      const source = anchor.sourceCodeLocation as typeof anchor.sourceCodeLocation & AttributeLocations;
      const location = source?.attrs?.href;
      const path = anchor.attribs.href.slice(root.length);
      if (!location || !path) return [];
      return [{ ...location, href: escapeHtml(postRoot + path) }];
    })
    .sort((a, b) => a.startOffset - b.startOffset);
  if (!edits.length) return html;
  const parts: string[] = [];
  let cursor = 0;
  for (const { startOffset, endOffset, href } of edits) {
    // HTML error recovery can split a single unclosed anchor across paragraphs.
    if (startOffset < cursor) continue;
    parts.push(html.slice(cursor, startOffset), `href="${href}"`);
    cursor = endOffset;
  }
  parts.push(html.slice(cursor));
  return parts.join('');
}
