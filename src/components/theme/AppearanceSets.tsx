import { RiCheckboxCircleFill } from 'react-icons/ri';
import { APPEARANCE_SETS, type AppearanceSet, matchesSet } from './appearance-sets';
import { CardLayoutSample } from './CardLayoutSample';
import { PaletteIllustration } from './PaletteIllustration';
import { cardLayoutLabel, chapterLabel } from './ReadingControls';
import { matchesLayout, READING_PRESETS } from './reading-presets';
import { SavedSets } from './SavedSets';
import type { HelpLanguage } from './setting-help-copy';
import './appearance-sets.css';

const captions = {
  zh: ['整套搭配', `${APPEARANCE_SETS.length} 套配色、排版和卡片，保留横幅与动效。`],
  en: ['Reading sets', `Choose from ${APPEARANCE_SETS.length} sets. Your banner and effects stay the same.`],
  ja: ['読書セット', `配色、文字、紙、カードの全${APPEARANCE_SETS.length}組。バナーや効果はそのままです。`],
};

type Props = {
  lang: HelpLanguage;
  current: AppearanceSet;
  onApply: (set: AppearanceSet) => void;
  onUndo?: () => void;
};

/** Pair a miniature book cover with the actual text scale and post layout before applying a set. */
export function AppearanceSets({ lang, current, onApply, onUndo }: Props) {
  const [title, hint] = captions[lang];
  return (
    <>
      <SavedSets title={title} lang={lang} current={current} onApply={onApply} onUndo={onUndo} />
      <p className="set-hint">{hint}</p>
      <fieldset className="set-grid" aria-label={title}>
        {APPEARANCE_SETS.map(({ set, ...name }) => {
          const { palette, reading } = set;
          const active = matchesSet(set, current);
          const type = READING_PRESETS.find(({ layout }) => matchesLayout(reading, layout));
          return (
            <button
              key={palette}
              type="button"
              className="appearance-preset set-choice"
              data-appearance-set={palette}
              aria-pressed={active}
              onClick={() => onApply(set)}
            >
              <span
                className="appearance-swatch set-cover"
                aria-hidden="true"
                data-appearance={palette}
                data-set-texture={reading.texture}
              >
                <PaletteIllustration id={palette} />
                <b
                  className="reading-sample"
                  data-reading-font={reading.font}
                  style={{ fontSize: (23 * reading.fontSize) / 100 }}
                >
                  {reading.font === 'mono' ? '{ }' : lang === 'en' ? 'Aa' : name[lang][0]}
                </b>
                <CardLayoutSample layout={reading.cards} />
                {active && <RiCheckboxCircleFill className="palette-check" />}
              </span>
              <span className="set-caption">
                <strong>
                  {name[lang]}
                  {reading.chapter !== 'theme' && <small>{chapterLabel(lang, reading.chapter)}</small>}
                </strong>
                <span>
                  {type?.[lang]} · {reading.fontSize}% · {cardLayoutLabel(lang, reading.cards)}
                </span>
              </span>
            </button>
          );
        })}
      </fieldset>
    </>
  );
}
