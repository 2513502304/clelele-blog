import assert from 'node:assert/strict';
import test from 'node:test';
import { APPEARANCE_SETS, captureSet, matchesSet } from './appearance-sets';
import { DEFAULT_READING, normalizeReadingPreferences } from './reading-preferences';
import { matchesLayout, READING_PRESETS, readingLayout } from './reading-presets';
import { parseSavedSets } from './saved-sets';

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
    code: 'scroll',
    tracking: 'normal',
    sheet: 'clear',
    texture: 'theme',
    chapter: 'theme',
    cards: 'theme',
    toolbar: 'expanded',
  });
  assert.deepEqual(
    normalizeReadingPreferences({
      measure: '10px',
      paragraphs: -1,
      code: 'pre-wrap',
      tracking: 'initial',
      sheet: {},
      texture: 'url(example)',
      chapter: 'url(example)',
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
    chapter: 'folio',
    cards: 'album',
    toolbar: 'mobile',
    code: 'wrap',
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
  const previous = {
    ...DEFAULT_READING,
    code: 'mobile',
    toolbar: 'compact',
    transparency: 'solid',
    motion: 'reduced',
  } as const;
  for (const { set } of APPEARANCE_SETS) {
    const next = normalizeReadingPreferences({ ...previous, ...set.reading });
    assert.deepEqual(captureSet(set.palette, next), set);
    assert.equal(next.motion, 'reduced');
    assert.equal(next.code, 'mobile');
    assert.equal(next.toolbar, 'compact');
    assert.equal(next.transparency, 'solid');
    assert.equal(APPEARANCE_SETS.filter((other) => matchesSet(other.set, set)).length, 1);
    assert.equal(READING_PRESETS.filter(({ layout }) => matchesLayout(next, layout)).length, 1);
  }
});

test('personal sets use the same bounded preferences and never accept a partial or ambiguous shelf', () => {
  const set = captureSet('ocean', { ...DEFAULT_READING, fontSize: 112, cards: 'text' });
  const item = { name: 'Sea', set };
  const pack = (items: unknown[]) => JSON.stringify({ version: 2, items });
  const raw = pack([item]);
  assert.deepEqual(parseSavedSets(null), []);
  assert.deepEqual(parseSavedSets(raw), [item]);
  assert.equal(parseSavedSets('{'), undefined);
  assert.equal(parseSavedSets(raw.replace('112', '131')), undefined);
  assert.equal(parseSavedSets(raw.replace('ocean', 'moon')), undefined);
  assert.equal(parseSavedSets(raw.replace('text"', 'other"')), undefined);
  assert.equal(parseSavedSets(pack([item, item])), undefined);
  assert.equal(parseSavedSets(pack([{ name: 'Test', set: { palette: 'original' } }])), undefined);
  assert.equal(parseSavedSets(pack([{ name: '', set }])), undefined);
  const extra = { ...item, set: { ...set, reading: { ...set.reading, toolbar: 'compact', motion: 'full' } } };
  assert.deepEqual(parseSavedSets(pack([extra])), [item]);
});

test('only old shelves can omit the chapter style and all other fields are still required', () => {
  const set = captureSet('paper', DEFAULT_READING);
  const { chapter, ...legacy } = set.reading;
  const pack = (version: number, reading: unknown) =>
    JSON.stringify({ version, items: [{ name: 'Book', set: { palette: set.palette, reading } }] });
  assert.deepEqual(parseSavedSets(pack(1, legacy)), [{ name: 'Book', set }]);
  assert.equal(parseSavedSets(pack(1, { ...legacy, texture: undefined })), undefined);
  assert.equal(parseSavedSets(pack(1, { ...legacy, chapter: null })), undefined);
  assert.equal(parseSavedSets(pack(2, legacy)), undefined);
  assert.equal(parseSavedSets(pack(2, { ...legacy, chapter: 'bad' })), undefined);
  assert.equal(parseSavedSets(pack(3, set.reading)), undefined);
  const folio = captureSet(set.palette, { ...DEFAULT_READING, chapter: 'folio' });
  assert.equal(matchesSet(set, folio), false);
  assert.deepEqual(parseSavedSets(pack(2, folio.reading)), [{ name: 'Book', set: folio }]);
});
