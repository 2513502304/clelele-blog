import { type CSSProperties, useEffect, useId, useState } from 'react';
import {
  RiAddLine,
  RiImage2Line,
  RiPauseCircleLine,
  RiRestartLine,
  RiSunLine,
  RiZoomInLine,
  RiZoomOutLine,
} from 'react-icons/ri';
import { AmbientLightControls } from './AmbientLightControls';
import { isSiteCover, retryCoverPhoto } from './cover-photo';
import { NumericSetting } from './NumericSetting';
import { PresetUndo } from './PresetUndo';
import { SettingHelp } from './SettingHelp';
import { sceneryCopy } from './scenery-copy';
import {
  DEFAULT_SCENERY,
  getSceneryPreferences,
  SCENERY_RULES,
  type SceneryPreferences,
  setSceneryPreferences,
} from './scenery-preferences';
import { useSceneryPreset } from './useSceneryPreset';
import './scenery-controls.css';

// Presets affect light and color only; framing, typography and ambient effects remain independent.
const neutral = {
  imageOpacity: 100,
  mask: 40,
  maskStyle: 'uniform',
  tone: 'neutral',
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blur: 0,
} as const;
type BannerLook = Pick<SceneryPreferences, keyof typeof neutral>;
const looks: BannerLook[] = [
  neutral,
  { ...neutral, mask: 18, maskStyle: 'gradient', brightness: 110, contrast: 88, saturation: 85 },
  { ...neutral, mask: 26, maskStyle: 'gradient', tone: 'warm', contrast: 108, saturation: 88 },
  { ...neutral, mask: 32, maskStyle: 'gradient', tone: 'cool', brightness: 95, contrast: 105, saturation: 85 },
  { ...neutral, mask: 24, maskStyle: 'gradient', contrast: 115, saturation: 0 },
  { ...neutral, mask: 65, maskStyle: 'vignette', contrast: 112, saturation: 80 },
  { ...neutral, mask: 24, maskStyle: 'top', tone: 'cool', brightness: 108, contrast: 103, saturation: 135 },
  { ...neutral, mask: 35, maskStyle: 'mist', tone: 'warm', brightness: 108, contrast: 83, saturation: 55 },
  { ...neutral, mask: 78, maskStyle: 'spotlight', tone: 'cool', brightness: 84, contrast: 122, saturation: 125 },
];

/** Inherit live framing, but scope each candidate's filters and mask to its own miniature. */
function lookStyle(look: BannerLook) {
  return {
    '--scene-image-opacity': look.imageOpacity,
    '--scene-mask': look.mask,
    '--scene-brightness': look.brightness,
    '--scene-contrast': look.contrast,
    '--scene-saturation': look.saturation,
    '--scene-blur': look.blur,
  } as CSSProperties;
}

const effectKeys = ['effect', 'density', 'speed', 'effectOpacity', 'idleSeconds', 'particleFps'] as const;
type NumericKey = {
  [K in keyof SceneryPreferences]: SceneryPreferences[K] extends number ? K : never;
}[keyof SceneryPreferences];
type ChoiceKey = keyof typeof sceneryCopy.zh.choices;

/** Live browser preferences with presets, progressive disclosure and an actual current-cover preview. */
export function SceneryControls({ tab, lang }: { tab: 'banner' | 'effects'; lang: 'zh' | 'en' | 'ja' }) {
  const copy = sceneryCopy[lang];
  const artworkId = useId();
  const [value, setValue] = useState(getSceneryPreferences);
  const [reduced, setReduced] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const [preview, setPreview] = useState({
    src: '',
    title: '',
    ratio: 3,
    cropX: false,
    cropY: false,
    failed: false,
    retryable: false,
    loading: false,
  });
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setValue(getSceneryPreferences());
      setReduced(motion.matches || document.documentElement.dataset.readingMotion === 'reduced');
      setLoadFailed(document.querySelector('#ambient-effects')?.getAttribute('data-error') === 'load');
    };
    const image = document.querySelector<HTMLImageElement>('.site-banner .banner-image');
    const title = document.querySelector('.site-banner .banner-copy h1')?.cloneNode(true) as HTMLElement | undefined;
    title?.querySelectorAll('svg').forEach((icon) => {
      icon.remove();
    });
    // Use the actual cover ratio: a decorative thumbnail with a different crop is misleading.
    const updatePreview = () => {
      const ratio = image?.clientHeight ? image.clientWidth / image.clientHeight : 3;
      const naturalRatio = image?.naturalHeight ? image.naturalWidth / image.naturalHeight : ratio;
      setPreview({
        src: image?.complete && image.naturalWidth ? image.currentSrc || image.src : '',
        failed: image?.complete ? !image.naturalWidth : Boolean(image?.closest('[data-cover-failed]')),
        retryable: !image?.srcset && isSiteCover(image?.getAttribute('src') ?? ''),
        loading: Boolean(image && !image.complete),
        title: title?.textContent?.trim() || 'clelele',
        ratio,
        cropX: naturalRatio > ratio + 0.01,
        cropY: naturalRatio < ratio - 0.01,
      });
    };
    const resize = new ResizeObserver(updatePreview);
    const source = new MutationObserver(updatePreview);
    if (image) {
      resize.observe(image);
      source.observe(image, { attributes: true, attributeFilter: ['src', 'srcset'] });
      image.addEventListener('load', updatePreview);
      image.addEventListener('error', updatePreview);
    }
    updatePreview();
    sync();
    window.addEventListener('scenery-change', sync);
    window.addEventListener('scenery-status', sync);
    window.addEventListener('reading-change', sync);
    motion.addEventListener('change', sync);
    return () => {
      resize.disconnect();
      source.disconnect();
      image?.removeEventListener('load', updatePreview);
      image?.removeEventListener('error', updatePreview);
      window.removeEventListener('scenery-change', sync);
      window.removeEventListener('scenery-status', sync);
      window.removeEventListener('reading-change', sync);
      motion.removeEventListener('change', sync);
    };
  }, []);
  function change(patch: Partial<SceneryPreferences>) {
    setSceneryPreferences({ ...getSceneryPreferences(), ...patch });
  }
  const banner = useSceneryPreset(value, change);
  const compact = preview.ratio < 1.6;
  const previewName =
    copy.lookNames[looks.findIndex(banner.active)] ??
    copy.choices.maskStyle[SCENERY_RULES.maskStyle.values.indexOf(value.maskStyle)];
  function reset() {
    const defaults = Object.fromEntries(
      Object.entries(DEFAULT_SCENERY).filter(
        ([key]) => effectKeys.includes(key as (typeof effectKeys)[number]) === (tab === 'effects'),
      ),
    );
    change(defaults);
  }
  function numeric(key: NumericKey, suffix = '%') {
    return (
      <NumericSetting
        key={key}
        name={copy[key]}
        help={{ setting: key, lang }}
        value={value[key]}
        {...SCENERY_RULES[key]}
        suffix={suffix}
        onChange={(v) => change({ [key]: v })}
      />
    );
  }
  function choice(key: Exclude<ChoiceKey, 'artwork'>) {
    return (
      <div className="appearance-choice" key={key}>
        <span className="setting-label">
          {copy[key]}
          <SettingHelp label={copy[key]} setting={key} lang={lang} />
        </span>
        <select aria-label={copy[key]} value={value[key]} onChange={(e) => change({ [key]: e.currentTarget.value })}>
          {SCENERY_RULES[key].values.map((v, i) => (
            <option key={v} value={v}>
              {copy.choices[key][i]}
            </option>
          ))}
        </select>
      </div>
    );
  }
  // A failed photo temporarily uses the lake. Explicit artwork wins even
  // when the hidden site image cannot be decoded.
  const illustration = value.artwork === 'site' ? (preview.failed ? 'lake' : null) : value.artwork;
  // Keep a sample beside the typography controls, even after the full crop
  // preview has scrolled away. Both use the same decoded image and CSS.
  const artwork = (
    <>
      {illustration ? (
        <i className="banner-image banner-landscape" data-artwork={illustration} />
      ) : (
        preview.src && <img className="banner-image" src={preview.src} alt="" />
      )}
      <div className="banner-mask" />
      <div className="banner-tint" />
      <div className="banner-copy">
        <h1>{preview.title}</h1>
      </div>
    </>
  );
  return (
    <div className="scenery-controls">
      {tab === 'banner' ? (
        <>
          <div className="scenery-frames">
            <span className="setting-label">
              {copy.frame}
              <SettingHelp label={copy.frame} setting="frame" lang={lang} />
            </span>
            <fieldset aria-label={copy.frame}>
              {SCENERY_RULES.frame.values.map((frame) => {
                const height = { full: 12, medium: 8, compact: 4 }[frame];
                return (
                  <button
                    key={frame}
                    type="button"
                    data-banner-frame={frame}
                    aria-pressed={frame === value.frame}
                    onClick={() => change({ frame })}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <rect x="1" y="1" width="22" height="22" rx="4" fill="none" stroke="currentColor" />
                      <rect x="3.5" y="3.5" width="17" height={height} rx="1.5" />
                      <path d={`M4 ${height + 6}h16m-16 3h10`} stroke="currentColor" strokeLinecap="round" opacity=".75" />
                    </svg>
                    {copy.frameNames[frame]}
                  </button>
                );
              })}
            </fieldset>
          </div>
          <div className="scenery-preview-strip" data-compact={compact} data-enlarged={enlarged}>
            <div
              id="scenery-preview"
              className="scenery-preview scenery-miniature"
              aria-hidden="true"
              style={{ aspectRatio: preview.ratio, '--preview-ratio': preview.ratio } as CSSProperties}
            >
              {artwork}
              <div className="banner-edge-preview" />
              {!compact && preview.ratio < 4 && <span className="scenery-preview-label">{copy.preview}</span>}
            </div>
            <div className="scenery-preview-meta">
              <div className="appearance-section-label">
                <span className="setting-label">
                  {copy.artwork}
                  <SettingHelp label={copy.artwork} setting="artwork" lang={lang} />
                </span>
                {compact && (
                  <button
                    type="button"
                    className="scenery-zoom"
                    aria-controls="scenery-preview"
                    aria-expanded={enlarged}
                    aria-label={enlarged ? copy.shrink : copy.enlarge}
                    title={enlarged ? copy.shrink : copy.enlarge}
                    onClick={() => setEnlarged(!enlarged)}
                  >
                    {enlarged ? <RiZoomOutLine aria-hidden="true" /> : <RiZoomInLine aria-hidden="true" />}
                    <span>{enlarged ? copy.shrink : copy.enlarge}</span>
                  </button>
                )}
              </div>
              <fieldset className="scenery-artworks" aria-label={copy.artwork}>
                {SCENERY_RULES.artwork.values.map((key, index) => (
                  <label key={key}>
                    <input
                      type="radio"
                      name={artworkId}
                      value={key}
                      checked={key === value.artwork}
                      onChange={() => change({ artwork: key })}
                    />
                    <span aria-hidden="true" className="scenery-look">
                      {key === 'site' ? (
                        preview.src ? (
                          <img src={preview.src} alt="" />
                        ) : (
                          <RiImage2Line />
                        )
                      ) : (
                        <i className="banner-landscape" data-artwork={key} />
                      )}
                    </span>
                    <span>{copy.choices.artwork[index]}</span>
                  </label>
                ))}
              </fieldset>
            </div>
          </div>
          {preview.failed && value.artwork === 'site' && (
            <div className="scenery-recovery">
              <p className="appearance-caption">{copy.failedPhoto}</p>
              {preview.retryable && (
                <button
                  type="button"
                  disabled={preview.loading}
                  aria-busy={preview.loading}
                  onClick={() => retryCoverPhoto(document.querySelector<HTMLImageElement>('.site-banner img.banner-image'))}
                >
                  <RiRestartLine aria-hidden="true" />
                  {copy.retryPhoto}
                </button>
              )}
            </div>
          )}
          <p className="appearance-section-label">
            <span className="setting-label">
              {copy.looks}
              <SettingHelp label={copy.looks} setting="looks" lang={lang} />
            </span>
            <span className="appearance-presets-info">
              <span title={copy.preview}>{previewName}</span>
              <PresetUndo lang={lang} label={copy.looks} undo={banner.undo} />
            </span>
          </p>
          <fieldset className="scenery-looks" aria-label={copy.looks}>
            {looks.map((look, i) => (
              <button
                type="button"
                key={copy.lookNames[i]}
                aria-pressed={banner.active(look)}
                onClick={() => banner.apply(look)}
              >
                <span
                  className="scenery-look"
                  aria-hidden="true"
                  style={lookStyle(look)}
                  data-scene-mask-style={look.maskStyle}
                  data-scene-tone={look.tone}
                >
                  {!illustration && preview.src ? (
                    <img className="banner-image" src={preview.src} alt="" />
                  ) : (
                    <i className="banner-image banner-landscape" data-artwork={illustration ?? 'lake'} />
                  )}
                  <span className="banner-mask" />
                  <span className="banner-tint" />
                </span>
                <span>{copy.lookNames[i]}</span>
              </button>
            ))}
          </fieldset>
          <section className="scenery-group">
            <h3>
              <RiSunLine aria-hidden="true" />
              {copy.image}
            </h3>
            {value.artwork !== 'site' && <p className="appearance-caption">{copy.artworkHint}</p>}
            {numeric('imageOpacity')}
            {numeric('mask')}
            {choice('maskStyle')}
            {choice('edge')}
          </section>
          <AmbientLightControls value={value} change={change} lang={lang} image={preview.src} />
          <details className="scenery-group">
            <summary>
              {copy.advanced}
              <RiAddLine aria-hidden="true" />
            </summary>
            <div className="scenery-group-body">
              {choice('tone')}
              {numeric('brightness')}
              {numeric('contrast')}
              {numeric('saturation')}
              {numeric('blur', 'px')}
              {value.artwork === 'site' && (
                <>
                  <p className="appearance-caption">{copy.framingHint}</p>
                  <div>
                    {numeric('focusX')}
                    <p className="scenery-axis-labels">
                      <span>{copy.left}</span>
                      <span>{copy.right}</span>
                    </p>
                    {!preview.cropX && <p className="appearance-caption">{copy.noCropX}</p>}
                  </div>
                  <div>
                    {numeric('focusY')}
                    <p className="scenery-axis-labels">
                      <span>{copy.top}</span>
                      <span>{copy.bottom}</span>
                    </p>
                    {!preview.cropY && <p className="appearance-caption">{copy.noCropY}</p>}
                  </div>
                </>
              )}
            </div>
          </details>
          <details className="scenery-group">
            <summary>
              {copy.text}
              <RiAddLine aria-hidden="true" />
            </summary>
            <div className="scenery-group-body">
              <div className="scenery-miniature scenery-type-sample" aria-hidden="true">
                {artwork}
              </div>
              {choice('textBackdrop')}
              {numeric('textOpacity')}
              {numeric('textSize')}
              {choice('textFont')}
              {choice('textWeight')}
              {choice('textColor')}
              {numeric('textSpacing', '/100 em')}
              {numeric('textShadow')}
            </div>
          </details>
          <p className="appearance-caption">{copy.bannerHint}</p>
        </>
      ) : (
        <>
          <div className="scenery-effect-heading">
            <span>ATMOSPHERE</span>
            <h3 className="setting-label">
              {copy.effects[SCENERY_RULES.effect.values.indexOf(value.effect)]}
              <SettingHelp
                label={lang === 'zh' ? '页面特效' : lang === 'ja' ? 'ページ効果' : 'Page effects'}
                setting="effect"
                lang={lang}
              />
            </h3>
            <p>{copy.effectHint}</p>
          </div>
          <fieldset
            className="scenery-effects"
            aria-label={lang === 'zh' ? '页面特效' : lang === 'ja' ? 'ページ効果' : 'Page effects'}
          >
            {SCENERY_RULES.effect.values.map((effect, i) => (
              <button key={effect} type="button" aria-pressed={value.effect === effect} onClick={() => change({ effect })}>
                <span className={`scenery-effect-art scenery-effect-${effect}`} aria-hidden="true">
                  <EffectMark effect={effect} />
                </span>
                <span>{copy.effects[i]}</span>
              </button>
            ))}
          </fieldset>
          {numeric('idleSeconds', ' s')}
          {value.effect !== 'none' && (
            <div className="scenery-group">
              {numeric('particleFps', ' fps')}
              {numeric('density')}
              {numeric('speed')}
              {numeric('effectOpacity')}
            </div>
          )}
          {value.effect !== 'none' && reduced && (
            <output className="scenery-notice">
              <RiPauseCircleLine aria-hidden="true" />
              {copy.reduced}
            </output>
          )}
          {value.effect !== 'none' && loadFailed && <output className="scenery-notice">{copy.loadFailed}</output>}
        </>
      )}
      <button type="button" className="scenery-reset" onClick={reset}>
        <RiRestartLine aria-hidden="true" />
        {tab === 'banner' ? copy.resetBanner : copy.resetEffects}
      </button>
    </div>
  );
}

/** Inline silhouettes keep the small effect previews available without a remote icon request. */
function EffectMark({ effect }: { effect: SceneryPreferences['effect'] }) {
  return (
    <svg viewBox="0 0 80 50" fill="none" stroke="currentColor" strokeWidth="1.1" aria-hidden="true">
      {effect === 'none' && (
        <>
          <circle cx="40" cy="25" r="11" />
          <path d="m32 33 16-16" />
        </>
      )}
      {(effect === 'sakura' || effect === 'leaves') && (
        <g fill="currentColor" stroke="none" opacity=".8">
          <path d="M28 10C44 10 42 26 29 32C18 23 18 14 28 10Z" />
          <path d="M54 27C66 30 60 39 50 41C44 32 47 27 54 27Z" />
          <path d="M59 8C68 11 64 16 57 17C53 11 54 8 59 8Z" />
        </g>
      )}
      {effect === 'snow' && (
        <>
          <path d="M40 9v32M26 17l28 16M26 33l28-16M35 12l5 5 5-5M35 38l5-5 5 5" />
          <circle cx="19" cy="34" r="2" fill="currentColor" />
          <circle cx="64" cy="14" r="2" fill="currentColor" />
        </>
      )}
      {effect === 'rain' && <path d="m27 9-8 25m23-23-8 25m23-28-8 25m22-20-8 25" />}
      {(effect === 'fireflies' || effect === 'bokeh') && (
        <g fill="currentColor" stroke="none">
          <circle cx="28" cy="18" r={effect === 'bokeh' ? 10 : 2} opacity=".6" />
          <circle cx="52" cy="31" r={effect === 'bokeh' ? 8 : 3} opacity=".8" />
          <circle cx="61" cy="12" r="2" />
          <circle cx="18" cy="39" r="1.5" />
        </g>
      )}
      {effect === 'stars' && (
        <>
          <path d="M38 8Q38 24 51 24Q38 24 38 41Q38 24 25 24Q38 24 38 8Z" fill="currentColor" />
          <path d="m61 10 0 10m-5-5h10M19 34v6m-3-3h6" />
        </>
      )}
      {effect === 'aurora' && (
        <g opacity=".85">
          <path d="M10 36C23 30 24 10 41 15S58 29 71 10M10 40C23 34 24 14 41 19S58 33 71 14M10 44C23 38 24 18 41 23S58 37 71 18" />
        </g>
      )}
    </svg>
  );
}
