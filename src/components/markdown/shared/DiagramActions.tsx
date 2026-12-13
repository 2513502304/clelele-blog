import { useTranslation } from '@hooks/useTranslation';
import { type DiagramFullscreenData, openModal } from '@store/modal';
import { RiFullscreenLine } from 'react-icons/ri';
import { CopyButton } from './CopyButton';
import { MacToolbar } from './MacToolbar';
import { ViewSourceToggle } from './ViewSourceToggle';

interface Props {
  language: DiagramFullscreenData['diagramType'];
  source: string;
  graphic?: HTMLElement | null;
  failed: boolean;
  showingSource: boolean;
  onToggle: () => void;
}

/** Keep copy available during loading and on failure. Only a real rendered
 * graphic can open the viewer, even while the reader is looking at source. */
export function DiagramActions({ language, source, graphic, failed, showingSource, onToggle }: Props) {
  const { t } = useTranslation();
  const fullscreen = graphic
    ? () => openModal('diagramFullscreen', { diagramType: language, svg: graphic.innerHTML, source })
    : undefined;

  return (
    <MacToolbar language={language} onFullscreen={fullscreen} className="print:hidden">
      {failed ? (
        <output className="text-muted-foreground text-xs">{t('diagram.sourceFallback')}</output>
      ) : (
        <button
          type="button"
          onClick={fullscreen}
          disabled={!fullscreen}
          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground active:scale-95 disabled:opacity-50"
          aria-label={t('diagram.fullscreen')}
          title={t('diagram.fullscreen')}
        >
          <RiFullscreenLine aria-hidden="true" className="size-4" />
        </button>
      )}
      <CopyButton text={source} />
      {!failed && <ViewSourceToggle isSourceView={showingSource} onToggle={onToggle} disabled={!graphic || !source} />}
    </MacToolbar>
  );
}
