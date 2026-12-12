import { useMemo } from 'react';
import { findHeadingById, type Heading } from './useHeadingTree';

export interface CurrentHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface UseCurrentHeadingOptions {
  headings: Heading[];
  activeId: string;
}

/** Follow the nearest enclosing H2/H3 without observing the same article a second time. */
export function useCurrentHeading({ headings, activeId }: UseCurrentHeadingOptions): CurrentHeading | null {
  return useMemo(() => {
    let section = findHeadingById(headings, activeId);
    while (section && section.level > 3) section = section.parent ?? null;
    if (!section || (section.level !== 2 && section.level !== 3)) return null;
    return { id: section.id, text: section.text.trim(), level: section.level };
  }, [headings, activeId]);
}
