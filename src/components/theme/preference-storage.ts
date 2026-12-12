type PreferenceKey = 'appearance' | 'appearance-reading' | 'appearance-scenery';

declare global {
  interface Window {
    /** Also read by the pre-paint scripts when Astro replaces the page's root attributes. */
    __unsavedAppearance?: Map<string, string>;
  }
}

/** Prefer the live choice over an older saved value until the next successful write or cross-tab update. */
export function saveAppearancePreference(key: PreferenceKey, value: string) {
  try {
    localStorage.setItem(key, value);
    window.__unsavedAppearance?.delete(key);
  } catch {
    window.__unsavedAppearance ??= new Map();
    window.__unsavedAppearance.set(key, value);
  }
}
