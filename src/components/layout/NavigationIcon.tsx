import { Icon } from '@iconify/react';
import type { IconType } from 'react-icons';
import { FaRegCircleUser, FaTags } from 'react-icons/fa6';
import {
  RiArchive2Fill,
  RiArchiveStackFill,
  RiBilibiliFill,
  RiGalleryView2,
  RiGridFill,
  RiHomeHeartFill,
  RiLinksLine,
  RiMusic2Fill,
  RiNewspaperLine,
  RiQuillPenAiFill,
} from 'react-icons/ri';

// Bundle only the built-in destinations. Keep Iconify as a fallback for custom YAML icons.
const siteIcons = new Map<string, IconType>([
  ['ri:home-heart-fill', RiHomeHeartFill],
  ['ri:newspaper-line', RiNewspaperLine],
  ['ri:quill-pen-ai-fill', RiQuillPenAiFill],
  ['ri:grid-fill', RiGridFill],
  ['fa6-solid:tags', FaTags],
  ['ri:archive-2-fill', RiArchive2Fill],
  ['ri:links-line', RiLinksLine],
  ['fa6-regular:circle-user', FaRegCircleUser],
  ['ri:music-2-fill', RiMusic2Fill],
  ['ri:bilibili-fill', RiBilibiliFill],
  ['ri:archive-stack-fill', RiArchiveStackFill],
  ['ri:gallery-view-2', RiGalleryView2],
]);

/** Render an icon alongside a translated link label, including on the first server render. */
export function NavigationIcon({ name, className }: { name: string; className?: string }) {
  const LocalIcon = siteIcons.get(name);
  return LocalIcon ? (
    <LocalIcon aria-hidden="true" className={className} />
  ) : (
    <Icon icon={name} aria-hidden="true" className={className} />
  );
}
