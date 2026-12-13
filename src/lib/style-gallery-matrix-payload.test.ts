import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StyleGalleryCardData } from '@/types/style-gallery';
import { getMatrixDates } from './style-gallery';
import { packMatrix, unpackMatrix } from './style-gallery-matrix-payload';

const group = {
  imageHash: 'e'.repeat(64),
  slug: '2026-10-01-eeeeeeeeeeee',
  title: '秋日散步 · "水彩" & <封面>',
  date: '2026-10-01T16:00:00.001Z',
  sourceImage: '/api/style-gallery/image/source/012345abcdef.webp',
  sourceImageAlt: '立ち絵 </script> 雨のち晴れ',
  dimensions: { width: 1280, height: 840 },
  promptRevision: 'f'.repeat(64),
  promptCount: 3,
  imageCount: 2,
  exampleCount: 11,
  likeCount: 17,
} satisfies Omit<StyleGalleryCardData, 'promptExcerpt'>;

test('the matrix keeps ordered display and lightbox fields without transmitting prompt excerpts', () => {
  const single = {
    ...group,
    slug: '2026-09-20-012345abcdef',
    imageHash: '012345abcdef'.padEnd(64, '1'),
    imageCount: 1,
    exampleCount: 0,
    likeCount: 0,
    sourceImageAlt: undefined,
    dimensions: undefined,
  };
  const items = [group, single];
  const payload = packMatrix(items.map((item) => ({ ...item, promptExcerpt: 'only for the preview list' })));
  assert.doesNotMatch(payload, /only for the preview list/);
  assert.deepEqual(unpackMatrix(payload), items);
  assert.deepEqual(unpackMatrix(packMatrix([])), []);
});

test('calendar days follow the catalog snapshot and the Shanghai midnight boundary', () => {
  const item = { ...group, promptExcerpt: 'preview' };
  const entries = [item, { ...item, date: '2026-10-01T15:59:59Z' }, { ...item, date: '2026-10-02T02:30:00Z' }];
  const dates = getMatrixDates(entries);
  assert.deepEqual(dates, ['2026-10-02', '2026-10-01']);
  assert.equal(getMatrixDates(entries), dates);
  assert.deepEqual(getMatrixDates([{ ...item, date: '2026-11-03T16:00:00Z' }]), ['2026-11-04']);
  assert.deepEqual(getMatrixDates([]), []);
});
