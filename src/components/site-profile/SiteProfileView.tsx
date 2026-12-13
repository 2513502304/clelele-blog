import { Icon } from '@iconify/react';
import { useEffect, useState } from 'react';
import type { IconType } from 'react-icons';
import {
  RiBilibiliFill,
  RiBrushFill,
  RiGithubFill,
  RiLinkedinBoxFill,
  RiMailLine,
  RiRssLine,
  RiSparklingFill,
  RiTwitterFill,
  RiYoutubeFill,
} from 'react-icons/ri';
import { InlineSpinner } from '@/components/ui/InlineSpinner';
import { useTranslation } from '@/hooks/useTranslation';
import { avatarUrl } from '@/lib/site-profile/asset-url';
import { AVATAR_DISPLAY_SIZE } from '@/lib/site-profile/image-crop';
import type { SiteProfile } from '@/lib/site-profile/schema';
import { ProfileQuickEdit } from './ProfileQuickEdit';

export type PublicProfile = Omit<SiteProfile, 'history' | 'pendingDeletion'>;
// The public profile remains editable. Ship the current icons and let custom ones
// resolve via Iconify, with a visible initial when that service cannot be reached.
const socialIcons = new Map<string, IconType>([
  ['ri:github-fill', RiGithubFill],
  ['ri:bilibili-fill', RiBilibiliFill],
  ['ri:youtube-fill', RiYoutubeFill],
  ['ri:twitter-fill', RiTwitterFill],
  ['ri:sparkling-fill', RiSparklingFill],
  ['ri:brush-fill', RiBrushFill],
  ['ri:linkedin-box-fill', RiLinkedinBoxFill],
  ['ri:mail-line', RiMailLine],
  ['ri:rss-line', RiRssLine],
]);

function SocialIcon({ icon, label }: { icon: string; label: string }) {
  const Glyph = socialIcons.get(icon);
  return Glyph ? (
    <Glyph aria-hidden="true" className={icon === 'ri:github-fill' ? 'dark:text-white' : undefined} />
  ) : (
    <Icon icon={icon} aria-hidden="true" fallback={<span aria-hidden="true">{Array.from(label)[0]}</span>} />
  );
}

function Avatar({ initial, profile }: { initial: PublicProfile; profile: PublicProfile }) {
  const [failed, setFailed] = useState<string>();
  const src = avatarUrl(initial, profile, failed);
  if (failed === src)
    return (
      <span aria-hidden="true" className="sidebar-monogram">
        {Array.from(profile.name.trim())[0]}
      </span>
    );
  return (
    <img
      className="size-full rounded-full object-cover shadow-card-darker motion-safe:hover:animate-shake"
      key={src}
      src={src}
      alt=""
      width={AVATAR_DISPLAY_SIZE}
      height={AVATAR_DISPLAY_SIZE}
      fetchPriority="high"
      onError={() => setFailed(src)}
      ref={(image) => {
        // A cached failure may predate hydration and never fire another event.
        if (image?.complete && !image.naturalWidth) setFailed(src);
      }}
    />
  );
}

let request: Promise<PublicProfile> | undefined;
let expiresAt = 0;
/** One small cacheable read is shared by sidebar/mobile/About islands, including prerendered pages. */
function loadProfile() {
  if (Date.now() > expiresAt) {
    request = undefined;
    expiresAt = Date.now() + 30_000;
  }
  request ??= fetch('/api/site-profile')
    .then(async (response) => {
      if (!response.ok) throw new Error('Profile unavailable.');
      return response.json() as Promise<PublicProfile>;
    })
    .catch((error) => {
      request = undefined;
      throw error;
    });
  return request;
}
interface SiteProfileViewProps {
  initial: PublicProfile;
  locale: string;
  contactsOnly?: boolean;
}

/**
 * Keep the server profile visible during the shared background refresh, including on failure.
 * About uses the same data and loading lifecycle through the contacts-only presentation.
 */
export function SiteProfileView({ initial, locale, contactsOnly = false }: SiteProfileViewProps) {
  const [profile, setProfile] = useState(initial);
  const [loading, setLoading] = useState(true);
  const { t } = useTranslation(locale);
  useEffect(() => {
    let latest: Promise<PublicProfile> | undefined;
    function refresh() {
      const next = loadProfile();
      if (latest === next) return;
      latest = next;
      void next
        .then((value) => {
          if (latest === next) setProfile(value);
        })
        .catch(() => {})
        .finally(() => {
          if (latest === next) setLoading(false);
        });
    }
    refresh();
    // A retained sidebar still revalidates after the shared cache expires.
    if (!contactsOnly) document.addEventListener('astro:after-swap', refresh);
    return () => {
      latest = undefined;
      document.removeEventListener('astro:after-swap', refresh);
    };
  }, [contactsOnly]);
  if (contactsOnly)
    return (
      <ul aria-busy={loading}>
        {loading && (
          <li className="list-none">
            <InlineSpinner label={t('homeInfo.refreshing')} />
          </li>
        )}
        {profile.links.map((link) => (
          <li key={link.id}>
            {link.label}:{' '}
            <a href={link.url} rel="me noreferrer" target={link.url.startsWith('https:') ? '_blank' : undefined}>
              {link.text}
            </a>
          </li>
        ))}
      </ul>
    );
  return (
    <div className="sidebar-profile">
      <div className="sidebar-identity">
        <div data-profile-asset className="sidebar-avatar group/profile relative rounded-full">
          <Avatar initial={initial} profile={profile} />
          <ProfileQuickEdit slot="avatar" label={t('homeInfo.changeAvatar')} />
        </div>
        <div className="sidebar-identity-copy" aria-busy={loading}>
          <p className="sidebar-name">
            {profile.name}
            {loading && <InlineSpinner className="text-muted-foreground" label={t('homeInfo.refreshing')} />}
          </p>
          <p className="sidebar-signature">{profile.signature}</p>
        </div>
      </div>
      <nav className="sidebar-socials" aria-label={t('homeInfo.socialLinks')}>
        {profile.links.map((link) => (
          <a
            key={link.id}
            href={link.url}
            title={link.label}
            aria-label={link.label}
            rel="me noreferrer"
            target="_blank"
            className="sidebar-social-link"
            style={{ color: link.color }}
          >
            <SocialIcon icon={link.icon} label={link.label} />
          </a>
        ))}
      </nav>
    </div>
  );
}
