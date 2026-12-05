import assert from 'node:assert/strict';
import { test } from 'node:test';
import { galleryShareImage, galleryShareSource } from './gallery-share';

test('publish the full reference with matching share dimensions for portrait and landscape cards', () => {
  const sourceImage = '/api/style-gallery/image/source/2cd2043baa34.png';
  for (const [width, height, expectedWidth, expectedHeight] of [
    [1122, 1402, 1122, 1402],
    [2400, 1500, 1600, 1000],
    [1400, 2800, 800, 1600],
  ]) {
    const image = galleryShareImage({ sourceImage, dimensions: { width, height }, sourceImageAlt: '作品原图' }, '标题');
    assert.deepEqual(image, {
      src: '/share/gallery/2cd2043baa34-png.jpg',
      type: 'image/jpeg',
      alt: '作品原图',
      width: expectedWidth,
      height: expectedHeight,
    });
    assert.equal(galleryShareSource('2cd2043baa34-png'), 'source/2cd2043baa34.png');
  }
  assert.equal(galleryShareImage({ sourceImage }, '标题').width, undefined);
  assert.equal(galleryShareImage({ sourceImage }, '标题').alt, '标题');
  assert.equal(galleryShareImage({ sourceImage: '/legacy/ref.jpg' }, '标题').src, '/legacy/ref.jpg');
});

test('the share endpoint only resolves public original filenames', () => {
  for (const value of ['../private', 'examples/2cd2043baa34-jpg', 'https://example.test/a.png', '2cd2043baa34-svg']) {
    assert.equal(galleryShareSource(value), undefined);
  }
});
