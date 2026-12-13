import { useEffect, useState } from 'react';

// Header and sidebar controls share one in-flight check per document body.
// Astro replaces the body on navigation even when an avatar is retained.
const pending = new WeakMap<HTMLElement, Promise<boolean>>();
/** Authorization is checked separately from cacheable page HTML, so CDN caches never leak admin controls. */
export function useSiteAdminAccess({ persistAcrossPages = false } = {}) {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let active = true;
    function check() {
      const page = document.body;
      let checked = pending.get(page);
      if (!checked) {
        checked = fetch('/api/site-profile/access', { cache: 'no-store' })
          .then((r) => r.ok)
          .catch(() => false)
          .finally(() => pending.delete(page));
        pending.set(page, checked);
      }
      void checked.then((value) => {
        if (active && page === document.body) setAdmin(value);
      });
    }
    check();
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) check();
    };
    const revalidate = () => {
      // Reusing an avatar must not reuse its editor permission across pages.
      setAdmin(false);
      check();
    };
    if (persistAcrossPages) document.addEventListener('astro:after-swap', revalidate);
    window.addEventListener('pageshow', restore);
    return () => {
      document.removeEventListener('astro:after-swap', revalidate);
      window.removeEventListener('pageshow', restore);
      active = false;
    };
  }, [persistAcrossPages]);
  return admin;
}
