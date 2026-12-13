import { useEffect, useRef, useState } from 'react';
import { RiArrowDownSLine, RiCheckboxCircleFill, RiCloseLine, RiDragMove2Line, RiPaletteLine } from 'react-icons/ri';
import { useDraggablePanel } from '@/hooks/useDraggablePanel';
import { useTranslation } from '@/hooks/useTranslation';
import { AppearanceSets } from './AppearanceSets';
import { APPEARANCES, type Appearance, resetAppearance, setAppearance } from './appearance';
import { APPEARANCE_SETS, type AppearanceSet, captureSet, matchesSet } from './appearance-sets';
import { CompactPresets, compactCopy, presetSequence, revealPreset } from './CompactPresets';
import { PaletteIllustration } from './PaletteIllustration';
import { PresetUndo } from './PresetUndo';
import { ReadingControls } from './ReadingControls';
import { getReadingPreferences, type ReadingPreferences, setReadingPreferences } from './reading-preferences';
import { matchesLayout, READING_PRESETS, type ReadingLayout, readingLayout } from './reading-presets';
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
  const [comparing, compare] = useState(false);
  const heading = useRef<HTMLButtonElement>(null);
  const drag = useDraggablePanel();
  function choose(next: Appearance, undo = false) {
    if (next === appearance) return;
    rememberSet(undefined);
    // Many steps in the compact switcher are a single undoable choice.
    if (undo || !comparing || !previousColor) rememberColor(undo ? undefined : appearance);
    select(next);
    setAppearance(next, expanded);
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
    if (undo || !comparing || !previousLayout) rememberLayout(undo ? undefined : readingLayout(current));
    setReadingPreferences({ ...current, ...layout });
  }
  function applySet(next: AppearanceSet, undo = false) {
    const reading = getReadingPreferences();
    const current = captureSet(appearance, reading);
    if (matchesSet(current, next)) return;
    if (undo || !comparing || !previousSet) rememberSet(undo ? undefined : current);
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

  const currentSet = captureSet(appearance, reading);
  const undoColor = previousColor && previousColor !== appearance ? () => choose(previousColor, true) : undefined;
  const undoLayout =
    previousLayout && !matchesLayout(reading, previousLayout) ? () => applyLayout(previousLayout, true) : undefined;
  const undoSet = previousSet && !matchesSet(currentSet, previousSet) ? () => applySet(previousSet, true) : undefined;
  const browsable = tab === 'palette' || tab === 'reading' || tab === 'sets';
  function compactSequence() {
    if (expanded) return;
    if (tab === 'palette') {
      return presetSequence(
        APPEARANCES,
        (p) => p.id === appearance,
        (p) => choose(p.id),
        undoColor,
      );
    }
    if (tab === 'reading') {
      return presetSequence(
        READING_PRESETS,
        (p) => matchesLayout(reading, p.layout),
        (p) => applyLayout(p.layout),
        undoLayout,
      );
    }
    if (tab === 'sets') {
      return presetSequence(
        APPEARANCE_SETS,
        (p) => matchesSet(currentSet, p.set),
        (p) => applySet(p.set),
        undoSet,
      );
    }
  }
  const sequence = compactSequence();
  const label = sequence ? (sequence.current?.[lang] ?? compactCopy[lang].custom) : text.title;
  const caption = sequence
    ? [tab === 'reading' || tab === 'palette' ? text.short[tab] : text[tab], sequence.position].filter(Boolean).join(' · ')
    : browsable
      ? compactCopy[lang].hint
      : text.subtitle;

  function toggleExpanded() {
    if (comparing) revealPreset(drag.ref.current);
    compare(false);
    expand(!expanded);
  }
  function step(direction: -1 | 1) {
    sequence?.step(direction);
    compare(true);
  }
  function restoreStart() {
    sequence?.restore?.();
    compare(false);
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
        } else if (
          sequence &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
        ) {
          event.preventDefault();
          step(event.key === 'ArrowLeft' ? -1 : 1);
        } else drag.onKeyDown(event);
      }}
    >
      <header className="appearance-header" data-compact={sequence ? '' : undefined}>
        {sequence ? (
          <span className="appearance-swatch compact-art" data-appearance={appearance} aria-hidden="true">
            <PaletteIllustration id={appearance} />
          </span>
        ) : (
          <span className="appearance-emblem" aria-hidden>
            <RiPaletteLine aria-hidden="true" />
          </span>
        )}
        <button
          ref={heading}
          type="button"
          className="appearance-heading"
          onClick={toggleExpanded}
          aria-expanded={expanded}
          aria-controls="appearance-options"
          aria-label={expanded ? text.fold : text.unfold}
          title={expanded ? text.fold : text.unfold}
          data-tooltip-trigger="hover"
          data-tooltip-interactive="false"
        >
          <strong>
            {label} <RiArrowDownSLine className="appearance-chevron" aria-hidden="true" />
          </strong>
          <span>{caption}</span>
        </button>
        {sequence && (
          <CompactPresets
            lang={lang}
            status={`${label} · ${caption}`}
            step={step}
            restore={comparing && sequence.restore ? restoreStart : undefined}
          />
        )}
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
                    <PresetUndo lang={lang} undo={undoColor} />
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
              <ReadingControls value={reading} onChange={configure} lang={lang} onApply={applyLayout} onUndo={undoLayout} />
            )}
            {(tab === 'banner' || tab === 'effects') && <SceneryControls tab={tab} lang={lang} />}
            {tab === 'sets' && <AppearanceSets lang={lang} current={currentSet} onApply={applySet} onUndo={undoSet} />}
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
