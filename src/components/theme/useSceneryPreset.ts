import { useEffect, useState } from 'react';
import type { SceneryPreferences } from './scenery-preferences';

type Patch = Partial<SceneryPreferences>;

function matches(value: SceneryPreferences, patch: Patch) {
  return Object.entries(patch).every(([key, next]) => value[key as keyof SceneryPreferences] === next);
}

/** Keep just the fields touched by one preset. Unrelated edits remain reversible independently. */
export function useSceneryPreset(value: SceneryPreferences, change: (patch: Patch) => void) {
  const [last, setLast] = useState<{ before: Patch; after: Patch }>();
  const active = (patch: Patch) => matches(value, patch);
  function apply(patch: Patch) {
    if (active(patch)) return;
    const before = Object.fromEntries(Object.keys(patch).map((key) => [key, value[key as keyof SceneryPreferences]]));
    setLast({ before, after: patch });
    change(patch);
  }
  // A manual adjustment or another tab can replace the combination while this panel is open.
  useEffect(() => {
    if (last && !matches(value, last.after)) setLast(undefined);
  }, [value, last]);
  const undo =
    last && active(last.after)
      ? () => {
          setLast(undefined);
          change(last.before);
        }
      : undefined;
  return { active, apply, undo };
}
