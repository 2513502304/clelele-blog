import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { HfS3ConflictError } from '../hf-s3';
import { type ManualEntry, type ManualSubmission, manualEntry, manualFields, maxPhotos } from './manual-schema';
import { hpoiPurchaseStorage } from './purchases-store';

const catalog = z.object({ version: z.literal(1), items: z.array(manualEntry).max(4000) });
const indexKey = 'manual-figures/v1.json';
const maxIndexBytes = 8_000_000;
export class ManualConflict extends Error {}
export class ManualInputError extends Error {}

type Storage = Pick<ReturnType<typeof hpoiPurchaseStorage>, 'head' | 'get' | 'put'>;
export type PreparedPhoto = { bytes: Uint8Array; width: number; height: number; key: string };

type Snapshot = { items: ManualEntry[]; etag: string | null };
let sharedStore: ReturnType<typeof createManualStore> | undefined;

/** A container may reuse parsed metadata. Each photo request still validates its revision at the private origin. */
export function getManualStore() {
  sharedStore ??= createManualStore(hpoiPurchaseStorage());
  return sharedStore;
}

export function createManualStore(storage: Storage) {
  let cached: Snapshot | undefined;
  let loading: { etag: string; snapshot: Promise<Snapshot> } | undefined;
  async function read(): Promise<Snapshot> {
    const object = await storage.get(indexKey);
    if (!object) return { items: [], etag: null };
    if (!object.etag || object.bytes.length > maxIndexBytes) throw new Error('Invalid manual catalog');
    const snapshot = { items: catalog.parse(JSON.parse(new TextDecoder().decode(object.bytes))).items, etag: object.etag };
    cached = snapshot;
    return snapshot;
  }
  async function readForPhoto() {
    const head = await storage.head(indexKey);
    if (!head.exists) return null;
    if (!head.etag) throw new Error('Missing manual catalog revision');
    if (cached?.etag === head.etag) return cached;
    // Coalesce cold misses for the same revision without letting an older read authorize a newer one.
    const request = loading?.etag === head.etag ? loading : { etag: head.etag, snapshot: read() };
    loading = request;
    try {
      const snapshot = await request.snapshot;
      if (snapshot.etag === head.etag) return snapshot;
      // A save can finish between HEAD and GET. Verify that the retrieved version is now current.
      const latest = await storage.head(indexKey);
      return latest.exists && latest.etag && latest.etag === snapshot.etag ? snapshot : null;
    } finally {
      if (loading === request) loading = undefined;
    }
  }
  function imageKey(id: string, key: string) {
    return `manual-figures/photos/${id}/${key}.webp`;
  }
  return {
    read,
    async photo(id: string, key: string, owner: boolean) {
      const entry = (await readForPhoto())?.items.find((x) => x.id === id && (x.published || owner));
      if (!entry?.photos.some((photo) => photo.key === key)) return null;
      return storage.get(imageKey(id, key));
    },
    /** Commit the index only after photo writes. Re-read after conflicts or an ambiguous acknowledgement. */
    async save(input: ManualSubmission, uploads: PreparedPhoto[]) {
      const fields = manualFields.parse(input);
      let uploaded = false;
      for (let attempt = 0; attempt < 4; attempt++) {
        const { items, etag } = await read();
        const prior = items.find((x) => x.id === input.id);
        const byKey = new Map<string, ManualEntry['photos'][number]>();
        for (const key of input.keep) {
          const retained = prior?.photos.find((photo) => photo.key === key);
          if (!retained) throw new ManualConflict();
          byKey.set(key, retained);
        }
        for (const { key, width, height } of uploads) byKey.set(key, { key, width, height });
        const photos = [...byKey.values()];
        if (photos.length > maxPhotos) throw new ManualInputError('照片过多');
        const next = manualEntry.parse({ ...fields, id: input.id, revision: randomUUID(), photos });
        if (prior && JSON.stringify({ ...next, revision: prior.revision }) === JSON.stringify(prior)) return prior;
        if ((prior?.revision ?? null) !== input.baseRevision) throw new ManualConflict();
        const updated = prior ? items.map((x) => (x.id === prior.id ? next : x)) : [next, ...items];
        const bytes = Buffer.from(JSON.stringify({ version: 1, items: updated }));
        if (updated.length > 4000 || bytes.length > maxIndexBytes) throw new ManualInputError('手动藏品目录已满');
        if (!uploaded) {
          for (const photo of uploads) await storage.put(imageKey(input.id, photo.key), photo.bytes, 'image/webp');
          uploaded = true;
        }
        try {
          await storage.put(indexKey, bytes, 'application/json', etag ? { ifMatch: etag } : { ifNoneMatch: '*' });
          return next;
        } catch (error) {
          const saved = (await read()).items.find((x) => x.id === input.id);
          if (saved?.revision === next.revision) return saved;
          if (!(error instanceof HfS3ConflictError)) throw error;
        }
      }
      throw new ManualConflict();
    },
  };
}

/** Decode real raster input, apply camera orientation and omit private metadata from the display copy. */
export async function prepareManualPhoto(file: File): Promise<PreparedPhoto> {
  const { default: sharp } = await import('sharp');
  const input = Buffer.from(await file.arrayBuffer());
  try {
    const source = sharp(input, { limitInputPixels: 50_000_000, failOn: 'error' });
    const meta = await source.metadata();
    if (!['jpeg', 'png', 'webp'].includes(meta.format ?? '')) throw new Error();
    const { data, info } = await source
      .rotate()
      .resize({ width: 2200, height: 2200, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer({ resolveWithObject: true });
    return { bytes: data, key: createHash('sha256').update(data).digest('hex'), width: info.width, height: info.height };
  } catch {
    throw new ManualInputError('请选择有效的 JPEG、PNG 或 WebP 图片（最多 5000 万像素）');
  }
}
