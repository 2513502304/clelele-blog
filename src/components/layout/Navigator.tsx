/**
 * Navigator Component
 *
 * Navigation header with scroll-based visibility control.
 */

import { ErrorBoundary } from '@components/common';
import ThemeToggle from '@components/theme/ThemeToggle';
import { useIsTablet } from '@hooks/useMediaQuery';
import { pageScroll } from '@hooks/useScrollTrigger';
import { navigationItems } from '@lib/navigation';
import { cn } from '@lib/utils';
import { lazy, memo, Suspense, useEffect, useSyncExternalStore } from 'react';
import { defaultLocale, localizedPath, resolveNavName, stripLocaleFromPath, t } from '@/i18n';
import DropdownNav from './DropdownNav';
import LanguageSwitcher from './LanguageSwitcher';
import { NavigationIcon } from './NavigationIcon';
import { SearchTrigger } from './SearchDialog';

const MobilePostHeader = lazy(() => import('./MobilePostHeader'));

interface NavigatorProps {
  currentPath: string;
  locale?: string;
  mobilePost?: {
    homeHref: string;
    logoSrc?: string;
    logoText: string;
    enableNumbering: boolean;
  };
}

/** Keep the home link usable during loading, failed imports and desktop resizing. */
function ArticleIdentity({ article, active }: { article: NonNullable<NavigatorProps['mobilePost']>; active: boolean }) {
  const logo = (
    <a href={article.homeHref} className="flex items-center gap-1">
      {article.logoSrc ? (
        <img src={article.logoSrc} alt="clelele" className="h-8 w-auto" width={89} height={32} />
      ) : (
        <span className="logo-text">{article.logoText}</span>
      )}
    </a>
  );
  return (
    <div className="tablet:flex hidden min-w-0 flex-1 items-center justify-center px-[5px]">
      {active ? (
        <ErrorBoundary fallback={logo}>
          <Suspense fallback={logo}>
            <MobilePostHeader logo={logo} enableNumbering={article.enableNumbering} />
          </Suspense>
        </ErrorBoundary>
      ) : (
        logo
      )}
    </div>
  );
}

// Button link component
interface ButtonLinkProps {
  url: string;
  label: string;
  isActive: boolean;
  children: React.ReactNode;
}

function ButtonLink({ url, label, isActive, children }: ButtonLinkProps) {
  return (
    <a
      href={url}
      aria-label={label}
      aria-current={isActive ? 'page' : undefined}
      className={cn(
        'relative flex items-center px-3 py-2 text-base tracking-wider',
        'after:absolute after:bottom-1 after:left-1/2 after:block after:h-0.5 after:w-0 after:-translate-x-1/2 after:transition-all after:duration-300',
        'hover:after:w-9/12',
        isActive && 'after:w-9/12',
      )}
    >
      {children}
    </a>
  );
}

/** Isolate high-frequency scroll updates from the menus, search and article title. */
function HeaderVisibility({ pinned }: { pinned: boolean }) {
  const { isBeyond, direction } = useSyncExternalStore(
    pageScroll.subscribe,
    pageScroll.getSnapshot,
    pageScroll.getServerSnapshot,
  );
  useEffect(() => {
    document.getElementById('site-header')?.classList.toggle('with-background', isBeyond);
  }, [isBeyond]);

  useEffect(() => {
    if (!pinned && direction === 'none') return;
    const hide = !pinned && direction === 'down';
    document.getElementById('site-header')?.classList.toggle('-translate-y-full', hide);
    document.getElementById('mobile-menu-container')?.classList.toggle('-translate-y-full', hide);
  }, [direction, pinned]);
  return null;
}

const Navigator = memo(function Navigator({ currentPath, locale = defaultLocale, mobilePost }: NavigatorProps) {
  const isTablet = useIsTablet();
  const strippedPath = stripLocaleFromPath(currentPath);

  return (
    <>
      <HeaderVisibility pinned={isTablet && strippedPath.startsWith('/post/')} />
      {mobilePost && <ArticleIdentity article={mobilePost} active={isTablet} />}
      <div className="flex min-w-0 grow tablet:grow-0 items-center">
        {/* Desktop navigation */}
        <nav
          aria-label={t(locale, 'drawer.navMenu')}
          className="desktop-navigation flex tablet:hidden min-w-0 flex-1 items-center overflow-x-auto"
        >
          {navigationItems.map((item) => {
            const displayName = resolveNavName(item.nameKey, item.name, locale);
            if (item.children?.length) {
              return <DropdownNav key={item.path ?? item.name} item={item} currentPath={currentPath} locale={locale} />;
            }
            if (!item.path || !displayName) return null;
            const localizedUrl = localizedPath(item.path, locale);
            return (
              <ButtonLink key={item.path} url={localizedUrl} label={displayName} isActive={item.path === strippedPath}>
                {item.icon && <NavigationIcon name={item.icon} className="mr-1.5 size-4" />}
                {displayName}
              </ButtonLink>
            );
          })}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <SearchTrigger locale={locale} />
          <div className="tablet:hidden flex-center">
            <LanguageSwitcher initialPath={currentPath} />
          </div>
          <ThemeToggle locale={locale} />
        </div>
      </div>
    </>
  );
});

export default Navigator;
