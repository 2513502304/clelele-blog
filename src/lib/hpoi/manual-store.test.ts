import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import sharp from 'sharp';
import { HfS3ConflictError } from '../hf-s3';
import { freshManualFields, manualSubmission, publicManualFigure } from './manual-schema';
import { createManualStore, ManualConflict, ManualInputError, prepareManualPhoto } from './manual-store';
import { manualPurchaseRow, monthlyPurchases } from './purchases-export';

function fixture() {
  const objects = new Map<string, { bytes: Uint8Array; etag: string; contentType: string }>();
  let loseAck = false;
  let failPhotos = false;
  let indexReads = 0;
  const storage: Parameters<typeof createManualStore>[0] = {
    async head(key) {
      const object = objects.get(key);
      return { exists: Boolean(object), etag: object?.etag ?? null, size: object?.bytes.length ?? null };
    },
    async get(key) {
      if (key.endsWith('.json')) indexReads++;
      const value = objects.get(key);
      return value ? { ...value, contentLength: value.bytes.length } : null;
    },
    async put(key, bytes, contentType, conditions = {}) {
      const current = objects.get(key);
      if ((conditions.ifNoneMatch && current) || (conditions.ifMatch && conditions.ifMatch !== current?.etag))
        throw new HfS3ConflictError('Concurrent write');
      if (failPhotos && contentType === 'image/webp') throw new Error('Upload unavailable');
      objects.set(key, { bytes, contentType, etag: randomUUID() });
      if (loseAck && contentType === 'application/json') {
        loseAck = false;
        throw new Error('Response interrupted');
      }
    },
  };
  const store = createManualStore(storage);
  return {
    store,
    secondStore: () => createManualStore(storage),
    indexReads: () => indexReads,
    loseAck: () => {
      loseAck = true;
    },
    failPhotos: () => {
      failPhotos = true;
    },
  };
}
const draft = () => ({ ...freshManualFields(), title: '合成测试藏品', id: randomUUID(), baseRevision: null, keep: [] });
it('preserves independent concurrent imports, recovers an interrupted response and refuses stale edits', async () => {
  const { store, loseAck } = fixture();
  const first = draft();
  const [a, b] = await Promise.all([store.save(first, []), store.save(draft(), [])]);
  assert.notEqual(a.id, b.id);
  assert.equal((await store.read()).items.length, 2);
  loseAck();
  const change = { ...first, title: '修改后的名称', baseRevision: a.revision };
  const edited = await store.save(change, []);
  assert.deepEqual(await store.save(change, []), edited);
  await assert.rejects(store.save({ ...first, title: '旧版本修改', baseRevision: a.revision }, []), ManualConflict);
});
it('checks raster contents, strips metadata and grants photo access only while its entry is published or owner-authorized', async () => {
  const { store, failPhotos, secondStore } = fixture();
  const input = await sharp({ create: { width: 19, height: 11, channels: 3, background: '#ccc' } })
    .jpeg()
    .withMetadata()
    .toBuffer();
  const photo = await prepareManualPhoto(new File([new Uint8Array(input)], 'cover.jpg'));
  assert.equal((await sharp(photo.bytes).metadata()).exif, undefined);
  assert.equal(photo.width, 19);
  await assert.rejects(prepareManualPhoto(new File(['invalid'], 'fake.jpg')), ManualInputError);
  const entry = {
    ...draft(),
    channel: 'private shop',
    price: '12.50',
    orderUrl: 'https://example.test/order',
    note: 'private note',
    boughtAt: '2026-12-01',
  };
  const saved = await store.save(entry, [photo]);
  assert.equal(await store.photo(saved.id, photo.key, false), null);
  assert.ok(await store.photo(saved.id, photo.key, true));
  const update = { ...entry, baseRevision: saved.revision, keep: [photo.key], published: true };
  const visible = await store.save(update, []);
  const viewer = secondStore();
  assert.ok(await viewer.photo(saved.id, photo.key, false));
  assert.deepEqual(
    Object.keys(publicManualFigure(visible)).sort(),
    ['id', 'title', 'kind', 'state', 'maker', 'scale', 'description', 'photos'].sort(),
  );
  const hidden = await store.save({ ...update, published: false, baseRevision: visible.revision }, []);
  assert.equal(await store.photo(saved.id, photo.key, false), null);
  assert.equal(await viewer.photo(saved.id, photo.key, false), null);
  failPhotos();
  await assert.rejects(store.save({ ...update, title: '失败更新', baseRevision: hidden.revision }, [photo]));
  assert.deepEqual((await store.read()).items, [hidden]);
  const row = manualPurchaseRow(hidden);
  assert.equal(row.orderMoney, '12.50');
  assert.equal(monthlyPurchases([row, { ...row, figureId: '7', orderMoneyCurrency: 'rmb' }]).length, 1);
  assert.equal(manualSubmission.safeParse({ ...entry, orderUrl: 'javascript:alert(1)' }).success, false);
});

it('validates each cover against the origin but reads the catalog only once for 24 different entries', async () => {
  const { store, secondStore, indexReads } = fixture();
  const photo = { key: 'f'.repeat(64), width: 12, height: 10, bytes: new Uint8Array([1, 2, 3]) };
  const ids: string[] = [];
  for (let i = 0; i < 24; i++) {
    const entry = await store.save({ ...draft(), published: true }, [photo]);
    ids.push(entry.id);
  }
  const viewer = secondStore();
  const before = indexReads();
  const results = await Promise.all(ids.map((id) => viewer.photo(id, photo.key, false)));
  assert.ok(results.every(Boolean));
  assert.equal(indexReads() - before, 1);
  assert.ok(await viewer.photo(ids[0], photo.key, false));
  assert.equal(indexReads() - before, 1);
});
