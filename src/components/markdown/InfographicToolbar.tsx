import type { Infographic } from '@antv/infographic';
import { rememberReadingPosition } from '@components/theme/reading-position';
import { useIsDarkTheme } from '@hooks/useIsDarkTheme';
import { useTranslation } from '@hooks/useTranslation';
import { extractInfographicSource } from '@lib/content-enhancer-utils';
import { onDiagramApproach } from '@lib/diagram-visibility';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DiagramActions } from './shared/DiagramActions';

function getFontConfig(locale: string) {
  const fontFamily = locale === 'ja' ? 'Gen Jyuu Gothic P' : '寒蝉全圆体';
  return `
theme
  base
    text
      font-family ${fontFamily}
  item
    label
      font-family ${fontFamily}
`;
}

/** The original pre stays available as the source view and the fallback if
 * the optional renderer fails. Never finish a delayed import into a stale page. */
export function InfographicToolbar({ preElement }: { preElement: HTMLElement }) {
  const { locale, t } = useTranslation();
  const isDark = useIsDarkTheme();
  const [showingSource, showSource] = useState(false);
  const [near, setNear] = useState(false);
  const [output, setOutput] = useState<'loading' | 'failed' | HTMLDivElement>('loading');
  const failed = output === 'failed';
  const target = useRef<HTMLDivElement | null>(null);
  const instance = useRef<Infographic | null>(null);
  const source = useMemo(() => extractInfographicSource(preElement), [preElement]);

  useLayoutEffect(() => {
    const wrapper = preElement.parentElement;
    if (!wrapper) return;
    const container = document.createElement('div');
    container.className = 'infographic-container';
    wrapper.appendChild(container);
    target.current = container;
    const stop = onDiagramApproach(wrapper, () => setNear(true));
    return () => {
      stop();
      instance.current?.destroy();
      instance.current = null;
      container.remove();
      target.current = null;
    };
  }, [preElement]);

  useLayoutEffect(() => {
    const container = target.current;
    if (!container) return;
    const visible = showingSource || failed;
    const restore = failed ? rememberReadingPosition() : undefined;
    container.dataset.loading = t('common.loading');
    // The renderer measures the SVG to set its viewBox. A hidden source preview
    // must not leave a new dark/light rendering with a zero-width viewport.
    container.classList.toggle('showing-source', visible);
    restore?.();
  }, [showingSource, failed, t]);

  useEffect(() => {
    const container = target.current;
    if (!near || !container || !source) return;
    let active = true;

    async function render() {
      try {
        const { Infographic } = await import('@antv/infographic');
        if (!active || !container?.isConnected) return;
        const restore = rememberReadingPosition();
        instance.current?.destroy();
        const chart = new Infographic({ container, width: '100%', height: 'auto', theme: isDark ? 'dark' : 'default' });
        instance.current = chart;
        chart.render(`${source}\n${getFontConfig(locale)}`);
        // AntV finalizes its viewBox in the mutation observer after insertion.
        // Measure that height before the browser paints or accepts another input.
        await Promise.resolve();
        if (!active || !container.isConnected) return;
        restore?.();
        setOutput(chart.rendered ? container : 'failed');
      } catch {
        if (active) setOutput('failed');
      }
    }
    void render();
    return () => {
      active = false;
    };
  }, [near, isDark, source, locale]);

  return (
    <DiagramActions
      language="infographic"
      source={source}
      graphic={typeof output === 'string' ? null : output}
      failed={failed}
      showingSource={showingSource}
      onToggle={() => showSource(!showingSource)}
    />
  );
}
