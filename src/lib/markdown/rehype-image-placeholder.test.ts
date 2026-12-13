import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { Element, Root } from 'hast';
import { rehypeImagePlaceholder } from './rehype-image-placeholder';

async function wrap(properties: Element['properties']) {
  const image: Element = { type: 'element', tagName: 'img', properties, children: [] };
  const tree: Root = { type: 'root', children: [image] };
  await rehypeImagePlaceholder({ publicImageDir: 'img' })(tree);
  const figure = tree.children[0] as Element;
  assert.equal(figure.tagName, 'figure');
  assert.equal(image.properties.loading, 'lazy');
  return { image: image.properties, style: figure.properties.style };
}

it('reserves a local image using its decoded filename without rewriting its address', async () => {
  const src = '/img/cover/%33.webp?v=2#sample';
  const { image, style } = await wrap({ src });
  assert.equal(image.src, src);
  assert.ok(Number(image.width) > 0 && Number(image.height) > 0);
  assert.equal(style, `--image-width:${image.width}px;--image-ratio:${image.width} / ${image.height}`);
});

it('leaves author sizing and unknown, remote or out-of-scope assets alone', async () => {
  for (const src of [
    'https://example.test/img/cover/3.webp',
    '//example.test/img/cover/3.webp',
    '/img/cover/missing.webp',
    '/img/cover/%xx.webp',
    '/img/%2e%2e/img/cover/3.webp',
    '/img/cover/../cover/3.webp',
  ]) {
    const { image, style } = await wrap({ src });
    assert.equal(image.width, undefined);
    assert.equal(image.height, undefined);
    assert.equal(style, undefined);
  }
  const { image, style } = await wrap({ src: '/img/cover/3.webp', width: 320 });
  assert.equal(image.width, 320);
  assert.equal(image.height, undefined);
  assert.equal(style, undefined);
});
