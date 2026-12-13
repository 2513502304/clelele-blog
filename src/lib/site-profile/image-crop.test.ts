import assert from 'node:assert/strict';
import { it } from 'node:test';
import { cropExportSize, cropRectangle, profileFrameRatio } from './image-crop';
import { removeSiteAssetHistory, type SiteProfile } from './schema';

it('keeps pan and zoom inside portrait, landscape and tiny originals without empty strips', () => {
  for (const [width, height] of [
    [4096, 2763],
    [500, 3000],
    [1, 1],
  ])
    for (const ratio of [0.4, 1, 2.7, 6, 16])
      for (const zoom of [1, 2, 4])
        for (const x of [-10, -1, 0, 1, 10]) {
          const crop = cropRectangle(width, height, ratio, { zoom, x, y: -x });
          assert.ok(crop.x >= -1e-10 && crop.y >= -1e-10);
          assert.ok(crop.x + crop.width <= width + 1e-10 && crop.y + crop.height <= height + 1e-10);
          assert.ok(Math.abs(crop.width / crop.height - ratio) < 1e-10);
        }
});
it('matches a circular avatar and the live cover heights including the large-screen ceiling', () => {
  assert.equal(profileFrameRatio('avatar', 1512, 870), 1);
  assert.equal(profileFrameRatio('home', 1512, 870), 1512 / (870 * 0.6));
  assert.equal(profileFrameRatio('weekly', 1512, 870), 1512 / (870 * 0.7));
  assert.equal(profileFrameRatio('home', 3000, 2000), 3000 / 800);
});
it('keeps measured compact crops on wide screens and rejects invalid or unrepresentable values', () => {
  assert.equal(profileFrameRatio('avatar', 3440, 1440, 16), 1);
  for (const slot of ['weekly', 'posts'] as const) {
    assert.equal(profileFrameRatio(slot, 3440, 1440, 3440 / 238), 3440 / 238);
    for (const invalid of [0, -1, Number.NaN, Infinity, Number.MIN_VALUE, Number.MAX_VALUE]) {
      assert.equal(profileFrameRatio(slot, 3440, 1440, invalid), 3440 / 800);
    }
  }
});
it('cannot retire any active asset and keeps deletion idempotent without mutating the source', () => {
  const profile = {
    assets: { avatar: 'a', home: 'b', music: 'c' },
    history: ['a', 'b', 'c', 'd'].map((key) => ({ key })),
  } as SiteProfile;
  for (const key of ['a', 'b', 'c']) assert.throws(() => removeSiteAssetHistory(profile, key));
  assert.deepEqual(
    removeSiteAssetHistory(profile, 'd').map((asset) => asset.key),
    ['a', 'b', 'c'],
  );
  assert.equal(removeSiteAssetHistory(profile, 'missing').length, 4);
  assert.equal(profile.history.length, 4);
});

it('bounds both export axes without growing small originals or rounding one side from the other', () => {
  for (const [width, height, ratio, w, h] of [
    [1000, 20000, 1 / 2560, 1, 2560],
    [20000, 1000, 2560, 2560, 1],
    [800, 600, 16, 800, 50],
    [1, 2, 0.4, 1, 2],
    [720, 480, 2.2, 720, 327],
    [3000, 5200, 0.5, 1280, 2560],
  ]) {
    const crop = cropRectangle(width, height, ratio, { zoom: 1, x: 0, y: 0 });
    assert.deepEqual(cropExportSize(crop, false), { width: w, height: h });
  }
  assert.deepEqual(cropExportSize({ width: 900, height: 900 }, true), { width: 480, height: 480 });
});
