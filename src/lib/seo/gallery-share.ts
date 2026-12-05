import type { StyleGalleryImageRef } from '@/types/style-gallery';

export const GALLERY_SHARE_EDGE = 1600;
const sourceFile = /^([a-f0-9]{12})-(jpe?g|png|webp)$/;

/** Resolve only original public Gallery photos. The share route never accepts a remote URL or a storage path. */
export function galleryShareSource(file: string) {
  const match = sourceFile.exec(file);
  return match ? `source/${match[1]}.${match[2]}` : undefined;
}

/** Use the first displayed reference and its EXIF-oriented size, including on older single-image items. */
export function galleryShareImage(ref: Partial<StyleGalleryImageRef> & { sourceImage: string }, title: string) {
  const { sourceImage, dimensions } = ref;
  const original = /^\/api\/style-gallery\/image\/source\/([a-f0-9]{12})\.(jpe?g|png|webp)$/.exec(sourceImage);
  const ratio = original && dimensions ? Math.min(1, GALLERY_SHARE_EDGE / Math.max(dimensions.width, dimensions.height)) : 1;
  return {
    src: original ? `/share/gallery/${original[1]}-${original[2]}.jpg` : sourceImage,
    type: original ? 'image/jpeg' : undefined,
    width: dimensions && Math.max(1, Math.round(dimensions.width * ratio)),
    height: dimensions && Math.max(1, Math.round(dimensions.height * ratio)),
    alt: ref.sourceImageAlt?.trim() || title,
  };
}
