import type { APIRoute } from 'astro';
import { z } from 'zod';
import { photoKey } from '@/lib/hpoi/manual-schema';
import { createManualStore } from '@/lib/hpoi/manual-store';
import { isSiteAdmin } from '@/lib/site-admin-auth';

export const prerender = false;
const headers = {
  'Cache-Control': 'private, no-store',
  'CDN-Cache-Control': 'no-store',
  Vary: 'Cookie',
  'X-Content-Type-Options': 'nosniff',
};
export const GET: APIRoute = async ({ params, cookies }) => {
  const id = z.string().uuid().safeParse(params.id),
    key = photoKey.safeParse(params.key);
  if (!id.success || !key.success) return new Response(null, { status: 404, headers });
  try {
    const photo = await createManualStore().photo(id.data, key.data, isSiteAdmin(cookies));
    return photo
      ? new Response(new Uint8Array(photo.bytes), { headers: { ...headers, 'Content-Type': 'image/webp' } })
      : new Response(null, { status: 404, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
};
