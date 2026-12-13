import { RiAddLine, RiRainbowLine } from 'react-icons/ri';
import { NumericSetting } from './NumericSetting';
import { PresetUndo } from './PresetUndo';
import { SettingHelp } from './SettingHelp';
import { sceneryCopy } from './scenery-copy';
import { SCENERY_RULES, type SceneryPreferences } from './scenery-preferences';
import { useSceneryPreset } from './useSceneryPreset';

/** Static projection recipes never change the cover, palette, typography or particle preferences. */
const projection = {
  ambientLight: 'wash',
  lightDirection: 'all',
  lightBrightness: 100,
  lightContrast: 100,
  lightFeather: 30,
  lightTextShadow: 20,
} as const;
const looks = [
  {
    label: 'ambientSoft',
    values: {
      ...projection,
      lightOpacity: 55,
      lightBlur: 65,
      lightSpread: 45,
      lightSaturation: 85,
      lightThemeBlend: 25,
      lightSurface: 60,
    },
  },
  {
    label: 'ambientImmersive',
    values: {
      ...projection,
      lightOpacity: 90,
      lightBlur: 35,
      lightSpread: 55,
      lightSaturation: 100,
      lightThemeBlend: 5,
      lightSurface: 25,
    },
  },
  {
    label: 'ambientVivid',
    values: {
      ...projection,
      lightOpacity: 100,
      lightBlur: 25,
      lightSpread: 85,
      lightSaturation: 135,
      lightThemeBlend: 0,
      lightSurface: 15,
    },
  },
  {
    label: 'ambientStudy',
    values: {
      ...projection,
      lightOpacity: 32,
      lightBlur: 82,
      lightSpread: 22,
      lightSaturation: 58,
      lightThemeBlend: 70,
      lightSurface: 85,
    },
  },
  {
    label: 'ambientSides',
    values: {
      ...projection,
      lightDirection: 'sides',
      lightOpacity: 82,
      lightBlur: 58,
      lightSpread: 35,
      lightSaturation: 110,
      lightThemeBlend: 12,
      lightSurface: 70,
    },
  },
  {
    label: 'ambientDaybreak',
    values: {
      ...projection,
      lightDirection: 'top',
      lightOpacity: 72,
      lightBlur: 36,
      lightSpread: 74,
      lightSaturation: 118,
      lightThemeBlend: 8,
      lightSurface: 54,
    },
  },
] as const;
type LightNumber = {
  [K in keyof SceneryPreferences]: K extends `light${string}` ? (SceneryPreferences[K] extends number ? K : never) : never;
}[keyof SceneryPreferences];

/** Keep frequently used controls visible and disclose the independent projection/surface settings in place. */
export function AmbientLightControls({
  value,
  change,
  lang,
  image,
}: {
  value: SceneryPreferences;
  change: (patch: Partial<SceneryPreferences>) => void;
  lang: 'zh' | 'en' | 'ja';
  image: string;
}) {
  const copy = sceneryCopy[lang];
  const ambient = useSceneryPreset(value, change);
  // Keep its undo history mounted while the local illustration is active.
  if (value.artwork !== 'site') return null;
  const numeric = (key: LightNumber) => (
    <NumericSetting
      key={key}
      name={copy[key]}
      help={{ setting: key, lang }}
      value={value[key]}
      {...SCENERY_RULES[key]}
      suffix={key === 'lightShadowRadius' ? 'px' : '%'}
      onChange={(v) => change({ [key]: v })}
    />
  );
  return (
    <section className="scenery-group scenery-light-group">
      <h3>
        <RiRainbowLine aria-hidden="true" />
        {copy.ambientHeading}
        <SettingHelp label={copy.ambientLight} setting="ambientLight" lang={lang} />
      </h3>
      <p className="appearance-caption">{copy.ambientHint}</p>
      <fieldset className="scenery-light-modes" aria-label={copy.ambientLight}>
        {SCENERY_RULES.ambientLight.values.map((mode, i) => (
          <button
            key={mode}
            type="button"
            aria-pressed={value.ambientLight === mode}
            onClick={() => change({ ambientLight: mode })}
          >
            <span className={`scenery-light-art scenery-light-${mode}`} aria-hidden="true">
              {image && <img src={image} alt="" />}
              <i />
            </span>
            <span>{copy.choices.ambientLight[i]}</span>
          </button>
        ))}
      </fieldset>
      {value.ambientLight !== 'off' && (
        <>
          <p className="appearance-section-label">
            <span className="setting-label">
              {copy.ambientLooks}
              <SettingHelp label={copy.ambientLooks} setting="ambientLooks" lang={lang} />
            </span>
            <PresetUndo lang={lang} label={copy.ambientLooks} undo={ambient.undo} />
          </p>
          <fieldset className="ambient-recipes" aria-label={copy.ambientLooks}>
            {looks.map(({ label, values }) => (
              <button key={label} type="button" aria-pressed={ambient.active(values)} onClick={() => ambient.apply(values)}>
                <span className="ambient-sample" data-direction={values.lightDirection} aria-hidden="true">
                  {image && (
                    <img
                      alt=""
                      src={image}
                      style={{
                        filter: `blur(${values.lightBlur * 0.13}px) saturate(${values.lightSaturation}%)`,
                        opacity: (values.lightOpacity / 100) * (1 - values.lightThemeBlend / 100),
                      }}
                    />
                  )}
                  <i style={{ opacity: values.lightSurface / 100 }} />
                </span>
                {copy[label]}
              </button>
            ))}
          </fieldset>
          {numeric('lightOpacity')}
          {numeric('lightBlur')}
          <details className="scenery-group">
            <summary>
              {copy.ambientProjection}
              <RiAddLine aria-hidden="true" />
            </summary>
            <div className="scenery-group-body">
              {numeric('lightSpread')}
              {numeric('lightBrightness')}
              {numeric('lightContrast')}
              {numeric('lightSaturation')}
              {numeric('lightThemeBlend')}
              {numeric('lightFeather')}
              <div className="appearance-choice">
                <span className="setting-label">
                  {copy.lightDirection}
                  <SettingHelp label={copy.lightDirection} setting="lightDirection" lang={lang} />
                </span>
                <select
                  aria-label={copy.lightDirection}
                  value={value.lightDirection}
                  onChange={(e) => change({ lightDirection: e.currentTarget.value as SceneryPreferences['lightDirection'] })}
                >
                  {SCENERY_RULES.lightDirection.values.map((direction, i) => (
                    <option key={direction} value={direction}>
                      {copy.choices.lightDirection[i]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </details>
          <details className="scenery-group">
            <summary>
              {copy.ambientSurfaces}
              <RiAddLine aria-hidden="true" />
            </summary>
            <div className="scenery-group-body">
              <p className="appearance-caption">{copy.ambientSurfaceHint}</p>
              {numeric('lightSurface')}
              {numeric('lightCardFloor')}
              {numeric('lightThumbnailOpacity')}
              {numeric('lightTextShadow')}
              {numeric('lightShadowRadius')}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
