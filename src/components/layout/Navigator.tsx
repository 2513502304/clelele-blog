/**
 * Navigator Component
 *
 * Navigation header with scroll-based visibility control.
 * Uses useScrollTrigger hook for optimized scroll handling.
 */

import { ErrorBoundary } from '@components/common';
import ThemeToggle from '@components/theme/ThemeToggle';
import { useIsTablet } from '@hooks/useMediaQuery';
import { useScrollTrigger } from '@hooks/useScrollTrigger';
import { navigationItems } from '@lib/navigation';
import { cn } from '@lib/utils';
import { lazy, memo, Suspense, useEffect, useRef } from 'react';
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
    <div className="tablet:flex hidden tablet:grow items-center justify-center">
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

const Navigator = memo(function Navigator({ currentPath, locale = defaultLocale, mobilePost }: NavigatorProps) {
  const { isBeyond, direction } = useScrollTrigger({
    triggerDistance: 0.45,
    throttleMs: 80,
  });

  const isTablet = useIsTablet();
  const strippedPath = stripLocaleFromPath(currentPath);
  const isPostPageMobile = isTablet && strippedPath.startsWith('/post/');

  const scrollEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isScrollingRef = useRef(false);
  const firstScrollRef = useRef(true);

  // Apply with-background class based on scroll position
  useEffect(() => {
    document.getElementById('site-header')?.classList.toggle('with-background', isBeyond);
  }, [isBeyond]);

  // Handle header visibility based on scroll
  useEffect(() => {
    const siteHeader = document.getElementById('site-header');
    const mobileMenuContainer = document.getElementById('mobile-menu-container');

    // Skip first scroll
    if (firstScrollRef.current) {
      firstScrollRef.current = false;
      return;
    }

    // Post page mobile: keep header visible during scroll
    if (isPostPageMobile) {
      if (scrollEndTimerRef.current) {
        clearTimeout(scrollEndTimerRef.current);
      }
      isScrollingRef.current = true;

      // Ensure header is visible
      siteHeader?.classList.remove('-translate-y-full');
      mobileMenuContainer?.classList.remove('-translate-y-full');

      scrollEndTimerRef.current = setTimeout(() => {
        isScrollingRef.current = false;
      }, 800);
      return;
    }

    // Normal behavior: hide on scroll down, show on scroll up
    if (direction === 'down') {
      siteHeader?.classList.add('-translate-y-full');
      mobileMenuContainer?.classList.add('-translate-y-full');
    } else if (direction === 'up') {
      siteHeader?.classList.remove('-translate-y-full');
      mobileMenuContainer?.classList.remove('-translate-y-full');
    }
  }, [direction, isPostPageMobile]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (scrollEndTimerRef.current) {
        clearTimeout(scrollEndTimerRef.current);
      }
    };
  }, []);

  return (
    <>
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
