import { APPEARANCES } from './appearance';
import { type AppearanceSet, captureSet, matchesSet } from './appearance-sets';
import { normalizeReadingPreferences } from './reading-preferences';

export const SAVED_SETS_KEY = 'appearance-saved-sets';
export const MAX_SAVED_SETS = 6;
export const MAX_SET_NAME = 24;
const SHELF_VERSION = 2;
export type SavedSet = { name: string; set: AppearanceSet };

/** Never apply unrecognized settings or replace an unreadable shelf, including data from a newer client. */
export function parseSavedSets(raw: string | null): SavedSet[] | undefined {
  if (raw === null) return [];
  try {
    const data = JSON.parse(raw);
    if (data?.version !== 1 && data?.version !== SHELF_VERSION) return;
    if (!Array.isArray(data.items) || data.items.length > MAX_SAVED_SETS) return;
    const result: SavedSet[] = [];
    for (const item of data.items) {
      const palette = APPEARANCES.find(({ id }) => id === item?.set?.palette);
      if (!palette || typeof item.name !== 'string' || !item.name.trim() || item.name.length > MAX_SET_NAME) return;
      const { reading } = item.set;
      if (!reading || typeof reading !== 'object' || Array.isArray(reading)) return;
      // V1 predates chapter styles. Fill only that missing field in the parsed copy.
      // The original shelf stays untouched until the reader confirms an edit.
      if (data.version === 1 && !Object.hasOwn(reading, 'chapter')) reading.chapter = 'theme';
      const set = captureSet(palette.id, normalizeReadingPreferences(reading));
      if (!matchesSet(set, item.set) || result.some((entry) => matchesSet(set, entry.set))) return;
      result.push({ name: item.name, set });
    }
    return result;
  } catch {
    return;
  }
}

export function readSavedSets() {
  try {
    return parseSavedSets(localStorage.getItem(SAVED_SETS_KEY));
  } catch {
    return;
  }
}

/** Re-read at confirmation time. A tab may have changed the list while this form was open. */
function commit(previous: SavedSet[], next: SavedSet[]) {
  const latest = readSavedSets();
  if (!latest || next.length > MAX_SAVED_SETS) return 'failed';
  if (JSON.stringify(previous) !== JSON.stringify(latest)) return 'changed';
  // Older panels will leave a newer shelf alone instead of silently dropping the chapter style.
  const raw = JSON.stringify({ version: SHELF_VERSION, items: next });
  localStorage.setItem(SAVED_SETS_KEY, raw);
  return localStorage.getItem(SAVED_SETS_KEY) === raw ? 'saved' : 'changed';
}

/** Serialize competing confirmations where supported. The synchronous fallback
 * still checks the list immediately before and after the browser write. */
export async function writeSavedSets(previous: SavedSet[], next: SavedSet[]): Promise<'saved' | 'changed' | 'failed'> {
  try {
    if (!navigator.locks) return commit(previous, next);
    return await navigator.locks.request(SAVED_SETS_KEY, { ifAvailable: true }, (lock) =>
      lock ? commit(previous, next) : 'changed',
    );
  } catch {
    return 'failed';
  }
}
