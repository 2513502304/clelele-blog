/**
 * Rehype plugin to enhance images with lazy loading and placeholder containers
 * Wraps images in figure elements with placeholder styling for CLS prevention
 */
import { realpath } from 'node:fs/promises';
import path from 'node:path';
import type { Element, Root, Text } from 'hast';
import sharp from 'sharp';
import { SKIP, visit } from 'unist-util-visit';

/** Read only the metadata of published local images. A failed lookup leaves
 * the original lazy image, fallback ratio and retry control intact. */
async function reserveImageSpace(image: Element, figure: Element, directory: string, relativeUrl: string) {
  try {
    // Allow encoded filenames, including Chinese and Japanese characters,
    // without following hidden directories, parent segments or symlinks out.
    const name = decodeURIComponent(relativeUrl.split(/[?#]/, 1)[0]);
    if (!/\.(?:avif|gif|jpe?g|png|webp)$/i.test(name) || name.includes('\\')) return;
    if (name.split('/').some((part) => !part || part.startsWith('.'))) return;
    const file = await realpath(path.join(directory, name));
    if (!file.startsWith(directory + path.sep)) return;
    const size = (await sharp(file).metadata()).autoOrient;
    if (!size.width || !size.height) return;
    image.properties.width = size.width;
    image.properties.height = size.height;
    // The caption is size-contained and the image is fluid. Before decode,
    // the shrink-to-fit figure needs an explicit preferred width as well.
    figure.properties.style = `--image-width:${size.width}px;--image-ratio:${size.width} / ${size.height}`;
  } catch {
    // Missing and unsupported files can still be supplied by the public host.
  }
}

/** Opt in to local metadata for a subdirectory of public/, never for remote URLs. */
export function rehypeImagePlaceholder({ publicImageDir }: { publicImageDir?: string } = {}) {
  const prefix = `/${publicImageDir}/`;
  const directory = publicImageDir && path.resolve('public', publicImageDir);
  return async (tree: Root) => {
    const dimensions: Promise<void>[] = [];
    visit(tree, 'element', (node: Element, index, parent) => {
      if (node.tagName !== 'img') return;
      if (index === undefined || !parent) return;

      // Skip if already wrapped (e.g., in a figure or custom component)
      if (parent.type === 'element' && parent.tagName === 'figure') return;

      // Images inside <a> links: apply lazy/async but skip figure wrapping —
      // wrapping would break the link and the image lacks a standalone caption context
      if (parent.type === 'element' && parent.tagName === 'a') {
        node.properties = {
          ...node.properties,
          loading: 'lazy',
          decoding: 'async',
        };
        return;
      }

      // Get existing class (handle both string and array formats per HAST spec)
      const existingClass = Array.isArray(node.properties?.class)
        ? node.properties.class.join(' ')
        : (node.properties?.class ?? '');

      // Add lazy loading attributes and class
      node.properties = {
        ...node.properties,
        loading: 'lazy',
        decoding: 'async',
        class: `${existingClass} markdown-image`.trim(),
      };

      const alt = typeof node.properties?.alt === 'string' ? node.properties.alt.trim() : '';
      const caption: Element | null = alt
        ? {
            type: 'element',
            tagName: 'figcaption',
            properties: { class: 'markdown-image-caption' },
            children: [{ type: 'text', value: alt }],
          }
        : null;

      // Wrap in figure container
      const wrapper: Element = {
        type: 'element',
        tagName: 'figure',
        properties: { class: 'markdown-image-wrapper' },
        children: caption ? [node, caption] : [node],
      };

      // Replace img with wrapper
      parent.children[index] = wrapper;
      const { src, width, height } = node.properties;
      if (directory && typeof src === 'string' && src.startsWith(prefix) && width == null && height == null) {
        dimensions.push(reserveImageSpace(node, wrapper, directory, src.slice(prefix.length)));
      }
    });
    await Promise.all(dimensions);

    // Second pass: unwrap <p> that only contains <figure> elements
    // Fixes invalid <p><figure> nesting that breaks portrait image grouping
    visit(tree, 'element', (node, index, parent) => {
      if (node.tagName !== 'p' || index === undefined || !parent) return;

      const meaningful = node.children.filter((c) => !(c.type === 'text' && (c as Text).value.trim() === ''));
      if (meaningful.length > 0 && meaningful.every((c) => c.type === 'element' && (c as Element).tagName === 'figure')) {
        parent.children.splice(index, 1, ...node.children);
        return [SKIP, index] as const;
      }
    });
  };
}
