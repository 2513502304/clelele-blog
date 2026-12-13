import { rememberReadingPosition } from '@components/theme/reading-position';
import { onDiagramApproach } from './diagram-visibility';

const bound = new WeakSet<HTMLElement>();
let nextId = 0;

/** Use Astro's escaped Markdown text on direct visits, swaps and decrypted
 * articles. Rendering also works without the optional React code toolbars. */
export function prepareMermaid(content: Element) {
  const diagrams = [
    ...content.querySelectorAll<HTMLElement>('pre.mermaid, pre:not(.mermaid-source):has(> code.language-mermaid)'),
  ].filter((pre) => !bound.has(pre));
  if (!diagrams.length) return;

  const active = new Set<HTMLElement>();
  let generation = 0;
  let dark = document.documentElement.classList.contains('dark');

  // The engine reads a shared configuration. Serialize this article's renders
  // and skip work superseded by a new color mode or a different document.
  let queue = Promise.resolve();
  function draw(pre: HTMLElement) {
    const current = generation;
    const valid = () => current === generation && pre.isConnected;
    queue = queue.then(async () => {
      if (!valid()) return;
      try {
        const { default: mermaid } = await import('mermaid');
        if (!valid()) return;
        mermaid.initialize({
          startOnLoad: false,
          suppressErrorRendering: true,
          theme: dark ? 'dark' : 'default',
          gitGraph: { mainBranchName: 'main', showCommitLabel: true, showBranches: true, rotateCommitLabel: true },
        });
        const { svg } = await mermaid.render(`mermaid-${++nextId}`, pre.dataset.diagram ?? '');
        if (!valid()) return;
        // A reader who jumped past a chart should stay on the same paragraph
        // when the SVG replaces several lines of source above the viewport.
        const restore = rememberReadingPosition();
        pre.innerHTML = svg;
        pre.dataset.processed = 'true';
        restore?.();
        window.dispatchEvent(new Event('mermaid:rendered'));
      } catch {
        // Leave the original escaped text (or the last good image) in place.
        if (valid() && !pre.dataset.processed) pre.dataset.processed = 'failed';
      }
    });
  }

  const cancel = diagrams.map((pre) => {
    bound.add(pre);
    pre.classList.add('mermaid');
    pre.dataset.diagram ??= (pre.textContent ?? '').replace(/\n$/, '');
    return onDiagramApproach(pre, () => {
      active.add(pre);
      draw(pre);
    });
  });
  const theme = new MutationObserver(() => {
    const next = document.documentElement.classList.contains('dark');
    if (dark === next) return;
    dark = next;
    generation++;
    active.forEach(draw);
  });
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener(
    'astro:before-swap',
    () => {
      generation++;
      theme.disconnect();
      for (const stop of cancel) stop();
    },
    { once: true },
  );
}
