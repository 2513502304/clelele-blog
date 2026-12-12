import { useCallback, useSyncExternalStore } from 'react';
import { defaultLocale } from '@/i18n/config';
import type { TranslationKey, TranslationParams } from '@/i18n/types';
import { t } from '@/i18n/utils';
import { $locale } from '@/store/locale';

/**
 * React hook for accessing translations in client components.
 *
 * Use the same per-page snapshot for SSR and hydration, even when the browser
 * store already points at a different locale. Never mutate a shared SSR atom.
 * Client-only components and subsequent navigations use the live store.
 *
 * @example
 * ```tsx
 * const { t, locale } = useTranslation();
 * return <button>{t('common.copy')}</button>;
 * ```
 */
export function useTranslation(initialLocale = defaultLocale) {
  const locale = useSyncExternalStore($locale.listen, $locale.get, () => initialLocale);

  const translate = useCallback(
    (key: TranslationKey, params?: TranslationParams): string => {
      return t(locale, key, params);
    },
    [locale],
  );

  return { t: translate, locale };
}
