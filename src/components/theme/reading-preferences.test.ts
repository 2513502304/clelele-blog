import assert from 'node:assert/strict';
import test from 'node:test';
import { APPEARANCE_SETS, captureSet, matchesSet } from './appearance-sets';
import { DEFAULT_READING, normalizeReadingPreferences } from './reading-preferences';
import { matchesLayout, READING_PRESETS, readingLayout } from './reading-presets';

test('invalid persisted settings cannot introduce invalid CSS values or unknown choices', () => {
  assert.deepEqual(normalizeReadingPreferences(null), DEFAULT_READING);
  assert.deepEqual(normalizeReadingPreferences({ fontSize: 'large', lineHeight: Infinity, font: 'unknown' }), DEFAULT_READING);
  assert.deepEqual(normalizeReadingPreferences({ fontSize: NaN, density: '__proto__', motion: {} }), DEFAULT_READING);
});

test('reading scale and line height clamp and round independently', () => {
  const result = normalizeReadingPreferences({ fontSize: 999, lineHeight: -10, font: 'serif', density: 'compact' });
  assert.equal(result.fontSize, 130);
  assert.equal(result.lineHeight, 1.4);
  assert.equal(result.font, 'serif');
  assert.equal(result.density, 'compact');
  assert.equal(normalizeReadingPreferences({ lineHeight: 1.86 }).lineHeight, 1.9);
  assert.equal(normalizeReadingPreferences({ fontSize: 101.4 }).fontSize, 101);
});

test('old profiles retain their scale and new layout fields default to the existing page', () => {
  const previous = {
    scaleVersion: 2,
    fontSize: 114,
    lineHeight: 2.1,
    font: 'mono',
    density: 'compact',
    corners: 'square',
    motion: 'reduced',
    transparency: 'solid',
  };
  const { scaleVersion, ...expected } = previous;
  assert.deepEqual(normalizeReadingPreferences(previous), {
    ...expected,
    measure: 'full',
    paragraphs: 'normal',
    tracking: 'normal',
    sheet: 'clear',
    texture: 'theme',
    cards: 'theme',
    toolbar: 'expanded',
  });
  assert.deepEqual(
    normalizeReadingPreferences({
      measure: '10px',
      paragraphs: -1,
      tracking: 'initial',
      sheet: {},
      texture: 'url(example)',
      cards: 'unknown',
      toolbar: 123,
    }),
    DEFAULT_READING,
  );
});

test('reading presets are unique, bounded and reversible without changing independent controls', () => {
  const custom = normalizeReadingPreferences({
    fontSize: 114,
    motion: 'reduced',
    corners: 'square',
    density: 'spacious',
    transparency: 'solid',
    texture: 'dots',
    cards: 'album',
    toolbar: 'mobile',
  });
  assert.equal(new Set(READING_PRESETS.map(({ id }) => id)).size, READING_PRESETS.length);
  assert.equal(matchesLayout(DEFAULT_READING, READING_PRESETS[0].layout), true);
  for (const { id, layout } of READING_PRESETS) {
    const applied = normalizeReadingPreferences({ ...custom, ...layout });
    assert.deepEqual(readingLayout(applied), layout, id);
    assert.deepEqual(
      READING_PRESETS.filter((preset) => matchesLayout(applied, preset.layout)).map((preset) => preset.id),
      [id],
    );
    assert.equal(matchesLayout({ ...applied, fontSize: 114 }, layout), false);
    assert.deepEqual({ ...applied, ...readingLayout(custom) }, custom);
  }
});

test('reading sets are distinct and round-trip without adopting toolbar or accessibility choices', () => {
  const previous = { ...DEFAULT_READING, toolbar: 'compact', transparency: 'solid', motion: 'reduced' } as const;
  for (const { set } of APPEARANCE_SETS) {
    const next = normalizeReadingPreferences({ ...previous, ...set.reading });
    assert.deepEqual(captureSet(set.palette, next), set);
    assert.equal(next.motion, 'reduced');
    assert.equal(next.toolbar, 'compact');
    assert.equal(next.transparency, 'solid');
    assert.equal(APPEARANCE_SETS.filter((other) => matchesSet(other.set, set)).length, 1);
    assert.equal(READING_PRESETS.filter(({ layout }) => matchesLayout(next, layout)).length, 1);
  }
});
