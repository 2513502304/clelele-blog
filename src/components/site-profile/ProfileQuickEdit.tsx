import { useSiteAdminAccess } from '@hooks/useSiteAdminAccess';
import type { SiteAssetSlot } from '@/lib/site-profile/schema';

export function ProfileQuickEdit({ slot, label }: { slot: SiteAssetSlot; label: string }) {
  const admin = useSiteAdminAccess({ persistAcrossPages: slot === 'avatar' });
  return admin ? (
    <a
      href={`/admin?asset=${slot}`}
      data-astro-reload
      onClick={(event) => {
        const frame = event.currentTarget.closest('[data-profile-asset]')?.getBoundingClientRect();
        if (frame) event.currentTarget.href = `/admin?asset=${slot}&frame=${frame.width / frame.height}`;
      }}
      className={`pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/40 px-4 text-white opacity-0 backdrop-blur-md transition-opacity focus:pointer-events-auto focus:opacity-100 group-focus-within/profile:pointer-events-auto group-focus-within/profile:opacity-100 group-hover/profile:pointer-events-auto group-hover/profile:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:opacity-100 ${slot === 'avatar' ? '-bottom-1 bg-black/60 py-2 text-sm hover:bg-black/80' : 'banner-edit bg-slate-950/85 hover:bg-slate-950'}`}
    >
      {label}
    </a>
  ) : null;
}
