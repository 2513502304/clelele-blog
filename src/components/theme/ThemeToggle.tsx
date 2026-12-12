import { useIsDarkTheme } from '@hooks/useIsDarkTheme';
import { t } from '@/i18n';
import { transitionAppearance } from './appearance-transition';
import './theme-toggle.css';

/** The pre-paint listener owns the choice across navigation, storage changes and system theme changes. */
function toggleTheme() {
  transitionAppearance('theme', () => window.dispatchEvent(new Event('theme:toggle')));
}

/** Sun/moon artwork inspired by https://codepen.io/aaroniker/pen/raaMMGx. */
export default function ThemeToggle({ locale }: { locale: string }) {
  const isDark = useIsDarkTheme();
  return (
    <button
      className="theme-toggle scale-80 cursor-pointer transition duration-300 hover:scale-90"
      aria-label={t(locale, 'common.darkMode')}
      aria-pressed={isDark}
      title={t(locale, 'common.toggleTheme')}
      onClick={toggleTheme}
      type="button"
    >
      <span className="toggle-indicator block" aria-hidden="true" />
    </button>
  );
}
