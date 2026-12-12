import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RiCheckboxCircleFill, RiCloseLine, RiDragMove2Line, RiPaletteLine } from 'react-icons/ri';
import { useDraggablePanel } from '@/hooks/useDraggablePanel';
import { useTranslation } from '@/hooks/useTranslation';
import { APPEARANCES, type Appearance, resetAppearance, setAppearance } from './appearance';
import { PaletteIllustration } from './PaletteIllustration';
import { PresetUndo } from './PresetUndo';
import { ReadingControls } from './ReadingControls';
import { DEFAULT_READING, getReadingPreferences, type ReadingPreferences, setReadingPreferences } from './reading-preferences';
import { type ReadingLayout, readingLayout } from './reading-presets';
import { SceneryControls } from './SceneryControls';
import { SettingHelp } from './SettingHelp';

const labels = {
  zh: {
    title: '主题与阅读',
    subtitle: '换一种心情，继续阅读',
    palette: '外观预设',
    reading: '阅读与界面',
    banner: '横幅',
    effects: '氛围',
    close: '关闭主题设置',
    fold: '折叠主题设置',
    unfold: '展开主题设置',
    reset: '恢复默认',
    hint: '拖动面板 · Alt + 方向键移动',
    saved: '仅保存在此浏览器',
    temporary: '部分设置仅本次生效',
    light: '明暗模式仍由顶部日月按钮控制',
  },
  en: {
    title: 'Appearance',
    subtitle: 'A different mood, the same place',
    palette: 'Color palette',
    reading: 'Reading & layout',
    banner: 'Banner',
    effects: 'Effects',
    close: 'Close appearance settings',
    fold: 'Collapse appearance settings',
    unfold: 'Expand appearance settings',
    reset: 'Reset',
    hint: 'Drag · Alt + arrows to move',
    saved: 'Saved in this browser',
    temporary: 'Some changes are temporary',
    light: 'Use the sun/moon button for light or dark mode',
  },
  ja: {
    title: 'テーマと文字',
    subtitle: '気分を変えて、読みつづける',
    palette: 'カラーテーマ',
    reading: '文字と表示',
    banner: 'バナー',
    effects: '効果',
    close: 'テーマ設定を閉じる',
    fold: 'テーマ設定を折りたたむ',
    unfold: 'テーマ設定を開く',
    reset: '初期設定に戻す',
    hint: 'ドラッグ / Alt + 矢印で移動',
    saved: 'このブラウザーに保存',
    temporary: '一部の設定は一時的です',
    light: '明暗は上部の日月ボタンで切り替えます',
  },
};

/** Keep palette intent separate from reading updates while a delayed snapshot callback is pending. */
function ThemePanel({ onClose }: { onClose: () => void }) {
  const { locale } = useTranslation();
  const lang = locale === 'ja' ? 'ja' : locale === 'en' ? 'en' : 'zh';
  const text = labels[lang];
  const [appearance, select] = useState<Appearance>('original');
  const [reading, updateReading] = useState(DEFAULT_READING);
  const [previousColor, rememberColor] = useState<Appearance>();
  const [previousLayout, rememberLayout] = useState<ReadingLayout>();
  const [temporary, setTemporary] = useState(false);
  const [tab, setTab] = useState<'palette' | 'reading' | 'banner' | 'effects'>('palette');
  const [expanded, expand] = useState(true);
  const heading = useRef<HTMLButtonElement>(null);
  const drag = useDraggablePanel();
  function choose(next: Appearance, undo = false) {
    if (next === appearance) return;
    rememberColor(undo ? undefined : appearance);
    select(next);
    setAppearance(next);
  }
  function configure<K extends keyof ReadingPreferences>(key: K, value: ReadingPreferences[K]) {
    const current = getReadingPreferences();
    if (current[key] === value) return;
    if (key in readingLayout(current)) rememberLayout(undefined);
    setReadingPreferences({ ...current, [key]: value });
  }
  function applyLayout(layout: ReadingLayout, undo = false) {
    // Read at click time so undo cannot overwrite a later change to an unrelated setting.
    const current = getReadingPreferences();
    rememberLayout(undo ? undefined : readingLayout(current));
    setReadingPreferences({ ...current, ...layout });
  }
  function reset() {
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
      const root = document.documentElement;
      select((root.dataset.appearance ?? 'original') as Appearance);
      syncReading();
    };
    const invalidateUndo = ({ key }: StorageEvent) => {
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
      aria-label={text.title}
      data-live2d-exclusion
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
            {(['palette', 'reading', 'banner', 'effects'] as const).map((key) => (
              <button key={key} type="button" aria-label={text[key]} aria-pressed={tab === key} onClick={() => setTab(key)}>
                {lang === 'en' && key === 'palette' ? 'Color' : lang === 'en' && key === 'reading' ? 'Reading' : text[key]}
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

/** Portal the panel out of the animated toolbar so its fixed-position drag coordinates remain viewport-relative. */
export default function ThemeSettings() {
  const { locale } = useTranslation();
  const text = labels[locale === 'ja' ? 'ja' : locale === 'en' ? 'en' : 'zh'];
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="glass-surface glass-float rounded-full p-2"
        aria-label={text.title}
        title={text.title}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-appearance-toggle
      >
        <RiPaletteLine aria-hidden="true" className="h-5 w-5" />
      </button>
      {open &&
        createPortal(
          <ThemePanel
            onClose={() => {
              setOpen(false);
              document.querySelector<HTMLButtonElement>('[data-appearance-toggle]')?.focus();
            }}
          />,
          document.body,
        )}
    </>
  );
}
