/**
 * TableOfContents Component (Refactored with Sub-components)
 *
 * Displays a hierarchical table of contents with active heading detection and accordion behavior.
 * Uses custom hooks for state management and sub-components for better organization.
 */

import { useActiveHeading, useExpandedState, useHeadingClickHandler, useHeadingTree, useIsTablet } from '@hooks/index';
import { useTranslation } from '@hooks/useTranslation';
import { useStore } from '@nanostores/react';
import { $isDrawerOpen } from '@store/modal';
import { HeadingList } from './HeadingList';

interface TableOfContentsProps {
  /** Whether headings should be expanded by default */
  defaultExpanded?: boolean;
  /** Whether to enable CSS counter numbering (default: true) */
  enableNumbering?: boolean;
}

/** The desktop rail and phone drawer share markup but only the visible one needs to track headings. */
export function TableOfContents({ isDrawer = false, ...props }: TableOfContentsProps & { isDrawer?: boolean }) {
  const isTablet = useIsTablet();
  const drawerOpen = useStore($isDrawerOpen);
  if (isDrawer !== isTablet || (isDrawer && !drawerOpen)) return null;
  return <ArticleContents {...props} />;
}

function ArticleContents({ defaultExpanded = false, enableNumbering = true }: TableOfContentsProps) {
  const { t } = useTranslation();
  // Use custom hooks for heading tree, active heading, and expand/collapse state
  const headings = useHeadingTree();
  const activeId = useActiveHeading();
  const { expandedIds, setExpandedIds } = useExpandedState({
    headings,
    activeId,
    defaultExpanded,
  });

  // Handle heading click - scroll to heading and update expand state with accordion behavior
  const handleHeadingClick = useHeadingClickHandler({ headings, setExpandedIds });

  // Empty state
  if (headings.length === 0) {
    return (
      <div className="py-6 text-center text-muted-foreground">
        <div className="text-sm">{t('toc.empty')}</div>
      </div>
    );
  }

  return (
    <nav
      className={`toc-container vertical-scrollbar scroll-gutter-stable flex h-full flex-col gap-2 overflow-auto pr-1 md:pb-3 md:pl-1 ${enableNumbering ? '' : 'toc-no-numbering'}`}
      aria-label={t('toc.title')}
    >
      <HeadingList
        headings={headings}
        depth={0}
        activeId={activeId}
        expandedIds={expandedIds}
        onHeadingClick={handleHeadingClick}
      />
    </nav>
  );
}
