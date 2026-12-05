import type { APIRoute } from 'astro';
import { z } from 'zod';
import { manualSubmission, maxImportBytes, maxPhotoBytes, maxPhotos, publicManualFigure } from '@/lib/hpoi/manual-schema';
import {
  createManualStore,
  ManualConflict,
  ManualInputError,
  type PreparedPhoto,
  prepareManualPhoto,
} from '@/lib/hpoi/manual-store';
import { RequestTooLargeError, readBoundedBody } from '@/lib/read-bounded-body';
import { isSiteAdmin, rejectCrossOriginMutation } from '@/lib/site-admin-auth';

export const prerender = false;
const headers = { 'Cache-Control': 'private, no-store', 'CDN-Cache-Control': 'no-store', Vary: 'Cookie' };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });

export const GET: APIRoute = async ({ url, cookies }) => {
  const manage = url.searchParams.get('manage') === '1';
  if (manage && !isSiteAdmin(cookies)) return reply(null, 404);
  if (!process.env.HPOI_PURCHASES_BUCKET?.trim()) return manage ? reply(null, 503) : reply({ items: [] });
  try {
    const { items } = await createManualStore().read();
    return reply({ items: manage ? items : items.filter((item) => item.published).map(publicManualFigure) });
  } catch {
    return reply(null, 503);
  }
};

export const POST: APIRoute = async ({ request, url, cookies }) => {
  if (!isSiteAdmin(cookies)) return reply(null, 404);
  const rejected = rejectCrossOriginMutation(request, url);
  if (rejected) return rejected;
  try {
    const bytes = await readBoundedBody(request, maxImportBytes);
    let form: FormData;
    let input: z.infer<typeof manualSubmission>;
    try {
      form = await new Response(new Blob([new Uint8Array(bytes)]), {
        headers: { 'Content-Type': request.headers.get('content-type') ?? '' },
      }).formData();
      input = manualSubmission.parse(JSON.parse(String(form.get('entry'))));
    } catch {
      return reply({ error: '请检查商品名称、日期、金额与表单内容。' }, 400);
    }
    const files = form.getAll('photos');
    if (input.keep.length + files.length > maxPhotos) return reply({ error: '最多可保存 6 张照片。' }, 400);
    const photos: PreparedPhoto[] = [];
    for (const file of files) {
      if (typeof file === 'string' || !file.size || file.size > maxPhotoBytes) throw new RequestTooLargeError();
      photos.push(await prepareManualPhoto(file));
    }
    return reply({ item: await createManualStore().save(input, photos) });
  } catch (error) {
    if (error instanceof RequestTooLargeError) return reply({ error: '每张照片最多 8 MiB，整次上传最多 24 MiB。' }, 413);
    if (error instanceof ManualConflict)
      return reply({ error: '这件藏品已在其他页面修改，请刷新页面后依最新记录重新编辑。' }, 409);
    if (error instanceof ManualInputError || error instanceof z.ZodError)
      return reply({ error: error instanceof ManualInputError ? error.message : '商品信息无效。' }, 400);
    return reply({ error: '暂时无法保存，请保留当前表单并重试。' }, 503);
  }
};
