import { CardLayoutSample } from './CardLayoutSample';
import { NumericSetting } from './NumericSetting';
import { PresetUndo } from './PresetUndo';
import { READING_RULES, type ReadingPreferences } from './reading-preferences';
import { matchesLayout, READING_PRESETS, type ReadingLayout } from './reading-presets';
import { SettingHelp } from './SettingHelp';
import type { HelpLanguage } from './setting-help-copy';
import './theme-settings.css';

const readingLabels = {
  zh: {
    presets: '阅读排版',
    interface: '界面',
    chapter: ['章节标题', '跟随主题', '素排', '书签', '荧光笔', '扉页', '报刊'],
    title: '春日',
    cards: ['文章列表', '交错', '画册', '小图', '纯文'],
    fontSize: '字号',
    lineHeight: '正文行距',
    sample: ['把喜欢的事物，', '收进日常。'],
    choices: {
      font: ['字体', '跟随主题', '系统黑体', '宋体 / 衬线', '等宽'],
      measure: ['正文宽度', '自适应', '书页', '窄栏'],
      tracking: ['正文字距', '常规', '舒展', '疏朗'],
      paragraphs: ['段落间距', '紧凑', '常规', '宽松'],
      code: ['代码长行', '横向滚动', '小屏换行', '始终换行'],
      sheet: ['阅读底色', '透出背景', '半透纸面', '实色纸面'],
      texture: ['纸张纹理', '跟随主题', '素面', '横线', '方格', '点阵'],
      toolbar: ['悬浮工具栏', '默认展开', '手机收起', '默认收起', '随阅读隐去'],
      density: ['界面密度', '紧凑', '常规', '宽松'],
      corners: ['卡片圆角', '利落', '圆润', '柔和'],
      transparency: ['控制面板', '毛玻璃', '实色'],
      motion: ['主题动效', '对角线展开', '立即切换'],
    },
  },
  en: {
    presets: 'Reading layouts',
    interface: 'Interface',
    chapter: ['Section headings', 'Theme', 'Plain', 'Ribbon', 'Marker', 'Folio', 'Press'],
    title: 'Notes',
    cards: ['Post layout', 'Classic', 'Album', 'List', 'Text'],
    fontSize: 'Text size',
    lineHeight: 'Reading line height',
    sample: ['Keep the things', 'you love close.'],
    choices: {
      font: ['Typeface', 'Theme', 'System sans', 'Serif', 'Monospace'],
      measure: ['Text width', 'Auto', 'Book', 'Narrow'],
      tracking: ['Letter spacing', 'Normal', 'Relaxed', 'Wide'],
      paragraphs: ['Paragraph gap', 'Tight', 'Normal', 'Open'],
      code: ['Long code lines', 'Scroll sideways', 'Wrap on phones', 'Always wrap'],
      sheet: ['Reading surface', 'Transparent', 'Translucent', 'Paper'],
      texture: ['Paper texture', 'Theme', 'Plain', 'Ruled', 'Grid', 'Dots'],
      toolbar: ['Toolbar', 'Start open', 'Fold on phones', 'Start folded', 'Auto-hide on scroll'],
      density: ['Density', 'Compact', 'Normal', 'Spacious'],
      corners: ['Card corners', 'Square', 'Rounded', 'Soft'],
      transparency: ['Control surfaces', 'Glass', 'Solid'],
      motion: ['Theme motion', 'Diagonal reveal', 'Instant'],
    },
  },
  ja: {
    presets: '組み方',
    interface: '表示設定',
    chapter: ['見出し', 'テーマ', 'シンプル', 'しおり', 'マーカー', '中扉', '新聞'],
    title: '春風',
    cards: ['記事一覧', '標準', '写真帳', '小画像', '文字'],
    fontSize: '文字サイズ',
    lineHeight: '本文の行間',
    sample: ['好きなものを、', '日常に。'],
    choices: {
      font: ['書体', 'テーマに従う', 'ゴシック', '明朝', '等幅'],
      measure: ['本文の幅', '自動', '書籍', '狭め'],
      tracking: ['文字間隔', '標準', 'やや広め', '広め'],
      paragraphs: ['段落の間隔', '狭め', '標準', '広め'],
      code: ['コードの長い行', '横スクロール', 'スマホで折り返す', '常に折り返す'],
      sheet: ['本文の背景', '透明', '半透明の紙', '不透明な紙'],
      texture: ['紙の模様', 'テーマに従う', '無地', '横罫', '方眼', 'ドット'],
      toolbar: ['ツールバー', '展開', 'スマホで閉じる', '折りたたむ', '読書中は隠す'],
      density: ['表示密度', 'コンパクト', '標準', 'ゆったり'],
      corners: ['カードの角', '角形', '丸み', '柔らか'],
      transparency: ['パネル', 'すりガラス', '不透明'],
      motion: ['テーマの動き', '斜めに展開', '即時切替'],
    },
  },
};

/** Reuse the exact option names in the set captions. */
export function cardLayoutLabel(lang: HelpLanguage, layout: ReadingPreferences['cards']) {
  return readingLabels[lang].cards[READING_RULES.cards.values.indexOf(layout) + 1];
}

export function chapterLabel(lang: HelpLanguage, style: ReadingPreferences['chapter']) {
  return readingLabels[lang].chapter[READING_RULES.chapter.values.indexOf(style) + 1];
}

/** Presets only set their own typography fields. Each setting remains independently editable. */
export function ReadingControls({
  value,
  onChange,
  lang,
  onApply,
  onUndo,
}: {
  value: ReadingPreferences;
  onChange: <K extends keyof ReadingPreferences>(key: K, value: ReadingPreferences[K]) => void;
  lang: HelpLanguage;
  onApply: (layout: ReadingLayout) => void;
  onUndo?: () => void;
}) {
  const copy = readingLabels[lang];
  function choice(key: keyof typeof copy.choices) {
    const [name, ...options] = copy.choices[key];
    return (
      <div key={key} className="appearance-choice">
        <span className="setting-label">
          {name}
          <SettingHelp label={name} setting={key === 'density' ? 'readingDensity' : key} lang={lang} />
        </span>
        <select
          aria-label={name}
          value={value[key]}
          onChange={(event) => onChange(key, event.currentTarget.value as ReadingPreferences[typeof key])}
        >
          {READING_RULES[key].values.map((option, i) => (
            <option key={option} value={option}>
              {options[i]}
            </option>
          ))}
        </select>
      </div>
    );
  }
  return (
    <div className="appearance-reading">
      <div className="appearance-section-label">
        <span className="setting-label">
          {copy.presets}
          <SettingHelp label={copy.presets} setting="readingPresets" lang={lang} />
        </span>
        <PresetUndo lang={lang} undo={onUndo} />
      </div>
      <fieldset className="reading-presets" aria-label={copy.presets}>
        {READING_PRESETS.map(({ id, layout, ...label }) => {
          const active = matchesLayout(value, layout);
          return (
            <button
              key={id}
              type="button"
              data-reading-preset={id}
              aria-pressed={active}
              onClick={() => {
                if (!active) onApply(layout);
              }}
            >
              <span
                className="reading-sample"
                aria-hidden="true"
                data-reading-font={layout.font}
                data-measure={layout.measure}
                style={{ fontSize: layout.fontSize * 0.18, gap: layout.lineHeight * 2 }}
              >
                Aa
                <i style={{ gap: (layout.lineHeight - 1) * 4 }}>
                  <b />
                  <b />
                  <b />
                </i>
              </span>
              {label[lang]}
            </button>
          );
        })}
      </fieldset>
      <div className="appearance-specimen" aria-hidden="true">
        <p>
          {copy.sample[0]}
          <br />
          {copy.sample[1]}
        </p>
        <span>
          {value.fontSize}% · {value.lineHeight.toFixed(1)}
        </span>
      </div>
      <NumericSetting
        name={copy.fontSize}
        help={{ setting: 'fontSize', lang }}
        value={value.fontSize}
        {...READING_RULES.fontSize}
        suffix="%"
        onChange={(v) => onChange('fontSize', v)}
      />
      <NumericSetting
        name={copy.lineHeight}
        help={{ setting: 'lineHeight', lang }}
        value={value.lineHeight}
        {...READING_RULES.lineHeight}
        onChange={(v) => onChange('lineHeight', v)}
      />
      {choice('font')}
      {choice('measure')}
      {choice('tracking')}
      {choice('paragraphs')}
      {choice('code')}
      {choice('sheet')}
      {choice('texture')}
      <div className="appearance-section-label">
        <span className="setting-label">
          {copy.chapter[0]}
          <SettingHelp setting="chapter" lang={lang} label={copy.chapter[0]} />
        </span>
      </div>
      <fieldset className="chapter-presets" aria-label={copy.chapter[0]}>
        {READING_RULES.chapter.values.map((chapter, index) => (
          <button
            type="button"
            key={chapter}
            data-chapter-style={chapter}
            aria-pressed={chapter === value.chapter}
            onClick={() => onChange('chapter', chapter)}
          >
            <span aria-hidden="true" className="chapter-sample" data-style={chapter}>
              {copy.title}
            </span>
            {copy.chapter[index + 1]}
          </button>
        ))}
      </fieldset>
      <h3>{copy.interface}</h3>
      <div className="appearance-section-label">
        <span className="setting-label">
          {copy.cards[0]}
          <SettingHelp setting="cards" lang={lang} label={copy.cards[0]} />
        </span>
      </div>
      <fieldset className="card-layout-presets" aria-label={copy.cards[0]}>
        {READING_RULES.cards.values.map((layout, index) => (
          <button
            type="button"
            key={layout}
            data-card-layout={layout}
            aria-pressed={layout === value.cards}
            onClick={() => onChange('cards', layout)}
          >
            <CardLayoutSample layout={layout} />
            {copy.cards[index + 1]}
          </button>
        ))}
      </fieldset>
      {choice('toolbar')}
      {choice('density')}
      {choice('corners')}
      {choice('transparency')}
      {choice('motion')}
    </div>
  );
}
