/**
 * Code block toolbar rendered via portal into a wrapper created by ContentEnhancer.
 * Provides Mac-style toolbar with copy and fullscreen buttons.
 */

import { CopyButton } from '@components/markdown/shared/CopyButton';
import { MacToolbar } from '@components/markdown/shared/MacToolbar';
import { useTranslation } from '@hooks/useTranslation';
import { extractCode, extractCodeClassName, extractCodeHTML, extractLanguage } from '@lib/content-enhancer-utils';
import { openModal } from '@store/modal';
import { RiFullscreenLine } from 'react-icons/ri';
import './code-tools.css';

interface CodeBlockToolbarProps {
  preElement: HTMLElement;
  enableCopy?: boolean;
  enableFullscreen?: boolean;
}

export function CodeBlockToolbar({ preElement, enableCopy = true, enableFullscreen = true }: CodeBlockToolbarProps) {
  const { t } = useTranslation();
  const language = extractLanguage(preElement);
  const readCode = () => extractCode(preElement);

  // A guide can contain hundreds of blocks. Only serialize the highlighted
  // markup when the reader opens this particular block in the viewer.
  const handleFullscreen = () => {
    openModal('codeFullscreen', {
      language,
      code: readCode(),
      codeHTML: extractCodeHTML(preElement),
      preClassName: preElement.className,
      preStyle: preElement.getAttribute('style') || '',
      codeClassName: extractCodeClassName(preElement),
    });
  };

  return (
    <MacToolbar
      className="code-tools"
      language={language}
      title={preElement.dataset.title}
      url={preElement.dataset.url}
      linkText={preElement.dataset.linkText}
      onFullscreen={enableFullscreen ? handleFullscreen : undefined}
    >
      {enableFullscreen && (
        <button
          type="button"
          onClick={handleFullscreen}
          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground active:scale-95"
          aria-label={t('code.fullscreen')}
          title={t('code.fullscreen')}
        >
          <RiFullscreenLine aria-hidden="true" className="size-4" />
        </button>
      )}
      {enableCopy && <CopyButton text={readCode} />}
    </MacToolbar>
  );
}
