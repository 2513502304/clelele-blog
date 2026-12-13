import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { DiagramActions } from './shared/DiagramActions';

/** Leave the rendered diagram in the DOM while viewing its source. A theme
 * change can refresh the hidden graphic without replacing the source view. */
export function MermaidToolbar({ preElement }: { preElement: HTMLElement }) {
  const [status, setStatus] = useState(preElement.dataset.processed);
  const [showingSource, showSource] = useState(false);
  const source = useMemo(() => preElement.dataset.diagram ?? (preElement.textContent ?? '').replace(/\n$/, ''), [preElement]);

  useEffect(() => {
    const readStatus = () => setStatus(preElement.dataset.processed);
    const observer = new MutationObserver(readStatus);
    observer.observe(preElement, { attributes: true, attributeFilter: ['data-processed'] });
    readStatus();
    return () => observer.disconnect();
  }, [preElement]);

  useLayoutEffect(() => {
    preElement.hidden = showingSource;
    return () => {
      preElement.hidden = false;
    };
  }, [preElement, showingSource]);

  return (
    <>
      <DiagramActions
        language="mermaid"
        source={source}
        graphic={status === 'true' ? preElement : null}
        failed={status === 'failed'}
        showingSource={showingSource}
        onToggle={() => showSource(!showingSource)}
      />
      {showingSource && (
        <pre className="mermaid-source" data-react-enhanced="true">
          <code className="language-mermaid">{source}</code>
        </pre>
      )}
    </>
  );
}
