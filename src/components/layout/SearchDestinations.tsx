import { useTranslation } from '@hooks/useTranslation';
import { navigationSections } from '@lib/navigation';
import { RiArrowRightUpLine } from 'react-icons/ri';
import { localizedPath, resolveNavName } from '@/i18n';
import { NavigationIcon } from './NavigationIcon';

/** Offer quick paths even before the full-text index loads, including collections with dynamic content. */
export function SearchDestinations({ term }: { term: string }) {
  const { locale } = useTranslation();
  const needle = term.normalize('NFKC').toLowerCase();
  return navigationSections(locale).map(({ key, label, items }) => {
    if (!needle && key === 'connections') return null;
    const links = items
      .flatMap((item) => item.children ?? [item])
      .flatMap(({ name, nameKey, path, icon }) => {
        if (!path || (!needle && path === '/')) return [];
        const title = resolveNavName(nameKey, name, locale);
        const keywords = [title, name, path].join(' ').normalize('NFKC').toLowerCase();
        return title && keywords.includes(needle) ? [{ title, icon, href: localizedPath(path, locale) }] : [];
      });
    if (!links.length) return null;
    return (
      <section key={key} aria-label={label}>
        <h3 className="search-section-title">{label}</h3>
        <ul className="search-destinations">
          {links.map(({ title, icon, href }) => (
            <li key={href}>
              <a className="search-destination" href={href}>
                {icon && <NavigationIcon name={icon} className="size-4 shrink-0 text-primary" />}
                <span className="grow">{title}</span>
                <RiArrowRightUpLine aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}
