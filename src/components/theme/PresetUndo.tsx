import { RiArrowGoBackLine } from 'react-icons/ri';
import type { HelpLanguage } from './setting-help-copy';

/** Keep a stable keyboard target when the last preset change has just been undone. */
export function PresetUndo({ lang, undo, label }: { lang: HelpLanguage; undo?: () => void; label?: string }) {
  const text = lang === 'zh' ? '撤销' : lang === 'ja' ? '元に戻す' : 'Undo';
  return (
    <button
      type="button"
      className="appearance-undo"
      aria-disabled={!undo}
      aria-label={label ? `${text} · ${label}` : undefined}
      onClick={undo}
    >
      <RiArrowGoBackLine aria-hidden="true" />
      {text}
    </button>
  );
}
