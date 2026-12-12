import { RiArrowGoBackLine } from 'react-icons/ri';
import type { HelpLanguage } from './setting-help-copy';

/** Keep a stable keyboard target when the last preset change has just been undone. */
export function PresetUndo({ lang, undo }: { lang: HelpLanguage; undo?: () => void }) {
  return (
    <button type="button" className="appearance-undo" aria-disabled={!undo} onClick={undo}>
      <RiArrowGoBackLine aria-hidden="true" />
      {lang === 'zh' ? '撤销' : lang === 'ja' ? '元に戻す' : 'Undo'}
    </button>
  );
}
