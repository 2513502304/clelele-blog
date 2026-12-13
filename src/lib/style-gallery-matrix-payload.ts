import type { StyleGalleryCardData, StyleGalleryImageDimensions } from '@/types/style-gallery';

export type MatrixItem = Omit<StyleGalleryCardData, 'promptExcerpt'>;
type MatrixRow = [
  slug: string,
  title: string,
  date: string,
  imageHash: string,
  sourceImage: string,
  sourceImageAlt: string | null,
  promptRevision: string,
  promptCount: number,
  imageCount: number,
  exampleCount: number,
  likeCount: number,
  dimensions: StyleGalleryImageDimensions | null,
];

/**
 * The matrix needs every identity for local filters and selection, but never
 * renders excerpts. One ordinary Astro string prop avoids a serialization
 * wrapper per field. Keep the real source path separate from the card hash,
 * which represents the whole input group on multi-image cards.
 */
export function packMatrix(items: readonly StyleGalleryCardData[]): string {
  return JSON.stringify(
    items.map(
      (item): MatrixRow => [
        item.slug,
        item.title,
        item.date,
        item.imageHash,
        item.sourceImage,
        item.sourceImageAlt ?? null,
        item.promptRevision,
        item.promptCount,
        item.imageCount,
        item.exampleCount,
        item.likeCount,
        item.dimensions ?? null,
      ],
    ),
  );
}

/** Decode the same server-produced prop for SSR and client hydration. */
export function unpackMatrix(payload: string): MatrixItem[] {
  const rows: MatrixRow[] = JSON.parse(payload);
  return rows.map(
    ([
      slug,
      title,
      date,
      imageHash,
      sourceImage,
      alt,
      promptRevision,
      promptCount,
      imageCount,
      exampleCount,
      likeCount,
      dimensions,
    ]) => ({
      slug,
      title,
      date,
      imageHash,
      sourceImage,
      sourceImageAlt: alt ?? undefined,
      promptRevision,
      promptCount,
      imageCount,
      exampleCount,
      likeCount,
      dimensions: dimensions ?? undefined,
    }),
  );
}
