import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { getStyleGalleryObjectBytes } from '@/lib/hf-s3-presign';
import { GALLERY_SHARE_EDGE, galleryShareSource } from '@/lib/seo/gallery-share';

export const prerender = false;

/** Social crawlers get stable JPEG bytes directly. Ordinary detail-page views never request this derivative. */
export const GET: APIRoute = async ({ params }) => {
  const key = galleryShareSource(params.source ?? '');
  if (!key) return new Response(null, { status: 404 });
  try {
    const source = await getStyleGalleryObjectBytes(key);
    if (!source) return new Response(null, { status: 404 });
    const jpeg = await sharp(source)
      .rotate()
      .resize(GALLERY_SHARE_EDGE, GALLERY_SHARE_EDGE, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#fff' })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
    return new Response(new Uint8Array(jpeg), {
      headers: {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(jpeg.length),
        'Cache-Control': 'public, max-age=86400',
        'Vercel-CDN-Cache-Control': 'public, s-maxage=2592000',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
};
