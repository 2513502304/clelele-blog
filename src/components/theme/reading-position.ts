/**
 * Text reflow can move a paragraph by several screens. Sample a block at the
 * reading line, including content behind the open panel. Only use this around
 * layout changes such as typography edits or late diagram renders, never on scroll.
 */
export function rememberReadingPosition() {
  if (window.scrollY < 1) return;
  const line = Math.min(128, window.innerHeight / 3);
  const content = document.querySelector('article.prose > .custom-content');
  if (!content) return rememberPostPosition(line);
  const rect = content.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  if (rect.top > line || rect.bottom < line) return;

  // Try a second point for gaps between blocks. Prefer a list item, row or
  // highlighted code line over the top of a potentially very long container.
  for (const y of [line, line + 48]) {
    const block = document
      .elementsFromPoint(x, y)
      .find(
        (el) => content.contains(el) && el.matches('p, li, tr, pre .line, pre, h1, h2, h3, h4, h5, h6, .custom-content > *'),
      );
    if (block) return rememberOffset(block);
  }
}

/** A title survives all four arrangements. Sample the first column rather than the album gutter. */
function rememberPostPosition(line: number) {
  for (const list of document.querySelectorAll('[data-post-list]')) {
    const rect = list.getBoundingClientRect();
    if (rect.top > line + 48 || rect.bottom < line) continue;
    const x = rect.left + rect.width / 4;
    for (const y of [line, line + 48]) {
      const item = document.elementsFromPoint(x, y).find((el) => el.parentElement === list && el.matches('.post-item-card'));
      const title = item?.querySelector('.post-title');
      if (title) return rememberOffset(title);
    }
  }
}

function rememberOffset(block: Element) {
  const top = block.getBoundingClientRect().top;
  return () => {
    // The sampled line may itself have been replaced by a rendered diagram.
    if (!block.isConnected || !block.getClientRects().length) return;
    // Measure the residual displacement after any native scroll anchoring.
    // Some engines truncate fractional deltas, accumulating a drift across slider steps.
    const delta = Math.round(block.getBoundingClientRect().top - top);
    if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
  };
}
