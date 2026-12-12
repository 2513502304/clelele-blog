import { RESERVED_ROUTES } from '@constants/router';
import { configuredSeriesSlugs, enabledSeriesSlugs, routers } from '@constants/site-config';
import { filterNavItems } from '@lib/utils';
import { t } from '@/i18n';

/** Keep disabled series out of the header, sidebar and search shortcuts alike. */
export const navigationItems = filterNavItems(routers, configuredSeriesSlugs, enabledSeriesSlugs, RESERVED_ROUTES);

const collectionPaths = ['/music', '/bangumi', '/hpoi', '/image-style-prompt-gallery'];
const connectionPaths = ['/friends', '/about'];

/** Use the same ordering as the sidebar, translating labels for the page being rendered. */
export function navigationSections(locale: string) {
  return [
    {
      key: 'reading',
      label: t(locale, 'homeInfo.reading'),
      items: navigationItems.filter((item) => ![...collectionPaths, ...connectionPaths].includes(item.path ?? '')),
    },
    {
      key: 'collections',
      label: t(locale, 'homeInfo.collections'),
      items: collectionPaths.flatMap((path) => navigationItems.filter((item) => item.path === path)),
    },
    {
      key: 'connections',
      label: t(locale, 'homeInfo.connections'),
      items: navigationItems.filter((item) => connectionPaths.includes(item.path ?? '')),
    },
  ];
}
