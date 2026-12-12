import { useEffect, useRef, useState } from 'react';
import { RiCheckboxCircleFill, RiCloseLine, RiDragMove2Line, RiPaletteLine } from 'react-icons/ri';
import { useDraggablePanel } from '@/hooks/useDraggablePanel';
import { useTranslation } from '@/hooks/useTranslation';
import { AppearanceSets } from './AppearanceSets';
import { APPEARANCES, type Appearance, resetAppearance, setAppearance } from './appearance';
import { type AppearanceSet, captureSet, matchesSet } from './appearance-sets';
import { PaletteIllustration } from './PaletteIllustration';
import { PresetUndo } from './PresetUndo';
import { ReadingControls } from './ReadingControls';
import { getReadingPreferences, type ReadingPreferences, setReadingPreferences } from './reading-preferences';
import { type ReadingLayout, readingLayout } from './reading-presets';
import { SceneryControls } from './SceneryControls';
import { SettingHelp } from './SettingHelp';
import { labels } from './theme-settings-copy';

const tabs = ['palette', 'reading', 'banner', 'effects', 'sets'] as const;
const currentPalette = () => (document.documentElement.dataset.appearance ?? 'original') as Appearance;

/** Keep palette intent separate from reading updates while a delayed snapshot callback is pending. */
export default function ThemePanel({ onClose }: { onClose: () => void }) {
  const { locale } = useTranslation();
  const lang = locale === 'ja' ? 'ja' : locale === 'en' ? 'en' : 'zh';
  const text = labels[lang];
  const [appearance, select] = useState(currentPalette);
  const [reading, updateReading] = useState(getReadingPreferences);
  const [previousColor, rememberColor] = useState<Appearance>();
  const [previousLayout, rememberLayout] = useState<ReadingLayout>();
  const [previousSet, rememberSet] = useState<AppearanceSet>();
  const [temporary, setTemporary] = useState(false);
  const [tab, setTab] = useState<(typeof tabs)[number]>('palette');
  const [expanded, expand] = useState(true);
  const heading = useRef<HTMLButtonElement>(null);
  const drag = useDraggablePanel();
  function choose(next: Appearance, undo = false) {
    if (next === appearance) return;
    rememberSet(undefined);
    rememberColor(undo ? undefined : appearance);
    select(next);
    setAppearance(next);
  }
  function configure<K extends keyof ReadingPreferences>(key: K, value: ReadingPreferences[K]) {
    const current = getReadingPreferences();
    if (current[key] === value) return;
    if (key in readingLayout(current)) rememberLayout(undefined);
    if (key in captureSet(appearance, current).reading) rememberSet(undefined);
    setReadingPreferences({ ...current, [key]: value });
  }
  function applyLayout(layout: ReadingLayout, undo = false) {
    // Read at click time so undo cannot overwrite a later change to an unrelated setting.
    const current = getReadingPreferences();
    rememberSet(undefined);
    rememberLayout(undo ? undefined : readingLayout(current));
    setReadingPreferences({ ...current, ...layout });
  }
  function applySet(next: AppearanceSet, undo = false) {
    const reading = getReadingPreferences();
    const current = captureSet(appearance, reading);
    if (matchesSet(current, next)) return;
    rememberSet(undo ? undefined : current);
    rememberColor(undefined);
    rememberLayout(undefined);
    // Commit both parts together. Do not let a delayed palette snapshot
    // overwrite the set, or restore unrelated controls from an old snapshot.
    setAppearance(next.palette, false);
    setReadingPreferences({ ...reading, ...next.reading });
  }
  function reset() {
    rememberSet(undefined);
    rememberColor(undefined);
    rememberLayout(undefined);
    resetAppearance();
  }
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const syncStatus = () => setTemporary(Boolean(window.__unsavedAppearance?.size));
    const syncReading = () => {
      updateReading(getReadingPreferences());
      syncStatus();
    };
    const sync = () => {
      select(currentPalette());
      syncReading();
    };
    const invalidateUndo = ({ key }: StorageEvent) => {
      if (key === null || key === 'appearance' || key === 'appearance-reading' || key === 'appearance-text-size')
        rememberSet(undefined);
      if (key === null || key === 'appearance') rememberColor(undefined);
      if (key === null || key === 'appearance-reading' || key === 'appearance-text-size') rememberLayout(undefined);
    };
    sync();
    window.addEventListener('storage', invalidateUndo);
    window.addEventListener('scenery-change', syncStatus);
    window.addEventListener('appearance-change', sync);
    window.addEventListener('reading-change', syncReading);
    return () => {
      window.removeEventListener('storage', invalidateUndo);
      window.removeEventListener('scenery-change', syncStatus);
      window.removeEventListener('appearance-change', sync);
      window.removeEventListener('reading-change', syncReading);
    };
  }, []);
  return (
    <aside
      {...drag}
      className="appearance-panel"
      data-expanded={expanded}
      tabIndex={-1}
      aria-label={text.title}
      data-live2d-exclusion
      onClick={(event) => {
        // WebKit may leave focus on the body after pressing a button. Keep
        // Escape and Alt+arrow scoped to the panel without trapping Tab.
        if (document.activeElement === document.body) event.currentTarget.focus({ preventScroll: true });
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        } else drag.onKeyDown(event);
      }}
    >
      <header className="appearance-header">
        <span className="appearance-emblem" aria-hidden>
          <RiPaletteLine aria-hidden="true" />
        </span>
        <button
          ref={heading}
          type="button"
          className="appearance-heading"
          onClick={() => expand(!expanded)}
          aria-expanded={expanded}
          aria-controls="appearance-options"
          aria-label={expanded ? text.fold : text.unfold}
        >
          <strong>{text.title}</strong>
          <span>{text.subtitle}</span>
        </button>
        <button type="button" className="appearance-icon" onClick={onClose} aria-label={text.close}>
          <RiCloseLine aria-hidden="true" />
        </button>
      </header>
      <div className="appearance-reveal" id="appearance-options" inert={!expanded} aria-hidden={!expanded}>
        <div className="appearance-content">
          <fieldset className="appearance-tabs" aria-label={text.title}>
            {tabs.map((key) => (
              <button key={key} type="button" aria-label={text[key]} aria-pressed={tab === key} onClick={() => setTab(key)}>
                {key === 'palette' || key === 'reading' ? text.short[key] : text[key]}
              </button>
            ))}
          </fieldset>
          <section
            key={tab}
            className="appearance-scroll"
            data-panel-scroll
            tabIndex={expanded ? 0 : -1}
            aria-label={text[tab]}
          >
            {tab === 'palette' && (
              <>
                <p className="appearance-section-label">
                  <span className="setting-label">
                    {text.palette}
                    <SettingHelp label={text.palette} setting="palette" lang={lang} />
                  </span>
                  <span className="appearance-presets-info">
                    01 — {APPEARANCES.length}
                    <PresetUndo lang={lang} undo={previousColor ? () => choose(previousColor, true) : undefined} />
                  </span>
                </p>
                <fieldset className="appearance-presets" aria-label={text.palette}>
                  {APPEARANCES.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="appearance-preset"
                      data-palette-id={preset.id}
                      aria-pressed={appearance === preset.id}
                      onClick={() => choose(preset.id)}
                    >
                      <span className="appearance-swatch" data-appearance={preset.id} aria-hidden>
                        <span className={['paper', 'graphite', 'camellia', 'porcelain'].includes(preset.id) ? 'serif' : ''}>
                          Aa
                        </span>
                        <i />
                        <i />
                        <PaletteIllustration id={preset.id} />
                        {appearance === preset.id && <RiCheckboxCircleFill className="palette-check" aria-hidden="true" />}
                      </span>
                      <span>{preset[lang]}</span>
                    </button>
                  ))}
                </fieldset>
              </>
            )}
            {tab === 'reading' && (
              <ReadingControls
                value={reading}
                onChange={configure}
                lang={lang}
                onApply={applyLayout}
                onUndo={previousLayout ? () => applyLayout(previousLayout, true) : undefined}
              />
            )}
            {(tab === 'banner' || tab === 'effects') && <SceneryControls tab={tab} lang={lang} />}
            {tab === 'sets' && (
              <AppearanceSets
                lang={lang}
                current={captureSet(appearance, reading)}
                onApply={applySet}
                onUndo={previousSet ? () => applySet(previousSet, true) : undefined}
              />
            )}
            {tab === 'reading' && <p className="appearance-caption">{text.light}</p>}
          </section>
          <footer className="appearance-footer">
            <span title={text.hint}>
              <RiDragMove2Line aria-hidden="true" />
              {temporary ? text.temporary : text.saved}
            </span>
            <button type="button" onClick={reset}>
              {text.reset}
            </button>
          </footer>
        </div>
      </div>
    </aside>
  );
}
