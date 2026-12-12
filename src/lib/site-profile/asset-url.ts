import type { SiteAssetSlot, SiteProfile } from './schema';

/** Public URLs only need the slot name. Keep upload validation out of the sidebar's client bundle. */
export function siteAssetUrl(slot: SiteAssetSlot, revision?: string): string {
  return `/api/site-assets/${slot}${revision ? `?v=${encodeURIComponent(revision)}` : ''}`;
}

type AvatarReference = Pick<SiteProfile, 'assets' | 'revision'>;

/**
 * The slot already follows the current avatar, including on prerendered pages
 * with no build-time profile. A revision can change for text or a banner.
 * Only bypass the short-lived alias cache for a known image change or a retry.
 */
export function avatarUrl(initial: AvatarReference, current: AvatarReference, failed?: string): string {
  const changed = initial.assets.avatar && current.assets.avatar && initial.assets.avatar !== current.assets.avatar;
  return siteAssetUrl('avatar', changed || failed ? current.revision : initial.revision);
}
