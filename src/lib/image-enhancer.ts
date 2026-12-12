/**
 * Image loading enhancement
 * Adds loaded/error states, fullscreen button, and portrait image grouping.
 *
 * Lightbox functionality has been migrated to React (ImageLightbox.tsx).
 * This module dispatches 'open-image-lightbox' custom events instead.
 */

import { getLocaleFromUrl, t } from '@/i18n/utils';

// WeakSet to track enhanced images and avoid re-processing
const enhancedImages = new WeakSet<HTMLImageElement>();

/**
 * Create fullscreen button for images
 */
function createFullscreenButton(): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'markdown-image-fullscreen';
  button.setAttribute('type', 'button');
  button.title = t(getLocaleFromUrl(location.pathname), 'image.openLightbox');
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-haspopup', 'dialog');
  button.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>`;
  return button;
}

/**
 * Create accessible error placeholder for failed images
 */
function createErrorPlaceholder(img: HTMLImageElement): HTMLElement {
  const locale = getLocaleFromUrl(location.pathname);
  const placeholder = document.createElement('div');
  placeholder.className = 'markdown-image-error';

  const icon = document.createElement('span');
  icon.className = 'markdown-image-error-icon';
  icon.setAttribute('aria-hidden', 'true');

  const text = document.createElement('span');
  text.className = 'markdown-image-error-text';
  text.setAttribute('role', 'status');

  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = t(locale, 'image.retry');
  retry.addEventListener('click', () => {
    const source = img.getAttribute('src');
    if (!source || retry.getAttribute('aria-disabled') === 'true') return;
    // Keep focus on the button while retrying. A hidden lazy image may never
    // intersect the viewport, so explicitly request this one image now.
    retry.setAttribute('aria-disabled', 'true');
    text.textContent = t(locale, 'common.loading');
    img.loading = 'eager';
    // WebKit can replay a previous failure for a same-value assignment.
    // Clear it first without changing the URL or appending cache busters.
    img.removeAttribute('src');
    img.setAttribute('src', source);
  });
  placeholder.append(icon, text, retry);
  return placeholder;
}

/**
 * Open image in React lightbox via custom event
 */
function openImageLightbox(src: string, alt: string, images: { src: string; alt: string }[], currentIndex: number): void {
  window.dispatchEvent(
    new CustomEvent('open-image-lightbox', {
      detail: { src, alt, images, currentIndex },
    }),
  );
}

/**
 * Handle image click for lightbox (using event delegation).
 * Collects all loaded images from the content container to enable navigation.
 */
function handleImageClick(e: Event): void {
  const target = e.target as HTMLElement;
  let img: HTMLImageElement | null = null;

  if (target.classList.contains('markdown-image')) {
    img = target as HTMLImageElement;
  } else if (target.closest('.markdown-image-fullscreen')) {
    const wrapper = target.closest('.markdown-image-wrapper');
    img = wrapper?.querySelector('.markdown-image') as HTMLImageElement | null;
    if (img) e.stopPropagation();
  }

  if (!img?.classList.contains('loaded')) return;

  // Collect all loaded images from the nearest content container
  const container = img.closest('.custom-content') ?? document.body;
  const allImages = Array.from(container.querySelectorAll<HTMLImageElement>('.markdown-image.loaded'));
  const fallback = t(getLocaleFromUrl(location.pathname), 'image.fallback');
  const images = allImages.map((i) => ({ src: i.src, alt: i.alt || fallback }));
  const currentIndex = allImages.indexOf(img);
  if (currentIndex >= 0) openImageLightbox(img.src, img.alt || fallback, images, currentIndex);
}

export function enhanceImages(container: Element): void {
  const images = container.querySelectorAll<HTMLImageElement>('.markdown-image');

  // Event delegation for clicks
  container.addEventListener('click', handleImageClick);

  // Debounced grouping so lazy-loaded images get grouped as they load,
  // instead of waiting for every image on the page to finish.
  let groupTimer: ReturnType<typeof setTimeout> | undefined;
  const scheduleGrouping = () => {
    clearTimeout(groupTimer);
    groupTimer = setTimeout(() => groupPortraitImages(container), 100);
  };

  images.forEach((img) => {
    if (enhancedImages.has(img)) {
      return;
    }
    enhancedImages.add(img);

    // One listener pair handles the first request and any user-initiated
    // retries, including a cached failure that predates this enhancement.
    img.addEventListener('load', () => {
      handleImageLoaded(img);
      scheduleGrouping();
    });
    img.addEventListener('error', () => handleImageError(img));
    if (img.complete) {
      if (img.naturalWidth > 0) handleImageLoaded(img);
      else handleImageError(img);
    }
  });

  // Initial grouping for already-loaded images
  scheduleGrouping();
}

function handleImageLoaded(img: HTMLImageElement): void {
  img.classList.remove('error');
  img.classList.add('loaded');

  const isPortrait = img.naturalHeight > img.naturalWidth * 1.2;
  const wrapper = img.closest('.markdown-image-wrapper');
  if (isPortrait) {
    wrapper?.classList.add('portrait');
  }

  // Store aspect ratio for flex distribution in groupPortraitImages
  if (wrapper && img.naturalWidth && img.naturalHeight) {
    (wrapper as HTMLElement).dataset.aspectRatio = String(img.naturalWidth / img.naturalHeight);
  }
  if (!wrapper) return;
  const placeholder = wrapper.querySelector('.markdown-image-error');
  const restoreFocus = placeholder?.contains(document.activeElement);
  placeholder?.remove();
  const fullscreenBtn = wrapper.querySelector<HTMLButtonElement>('.markdown-image-fullscreen') ?? createFullscreenButton();
  if (!fullscreenBtn.parentElement) wrapper.appendChild(fullscreenBtn);
  img.style.cursor = 'zoom-in';
  if (restoreFocus) fullscreenBtn.focus({ preventScroll: true });
}

function handleImageError(img: HTMLImageElement): void {
  img.classList.remove('loaded');
  img.classList.add('error');
  const wrapper = img.closest('.markdown-image-wrapper');
  if (!wrapper) return;
  wrapper.querySelector('.markdown-image-fullscreen')?.remove();
  const placeholder = wrapper.querySelector('.markdown-image-error') ?? createErrorPlaceholder(img);
  if (!placeholder.parentElement) wrapper.appendChild(placeholder);
  const text = placeholder.querySelector('.markdown-image-error-text');
  const message = t(getLocaleFromUrl(location.pathname), 'image.previewFailed');
  if (text) text.textContent = img.alt ? `${message} · ${img.alt}` : message;
  placeholder.querySelector('button')?.removeAttribute('aria-disabled');
}

/**
 * Group consecutive portrait images side by side
 */
function groupPortraitImages(container: Element): void {
  const allWrappers = Array.from(container.querySelectorAll('.markdown-image-wrapper'));

  let currentGroup: Element[] = [];

  const flushGroup = () => {
    if (currentGroup.length >= 2) {
      const row = document.createElement('div');
      row.className = 'markdown-image-row';

      currentGroup[0].parentNode?.insertBefore(row, currentGroup[0]);

      const fragment = document.createDocumentFragment();
      currentGroup.forEach((wrapper) => {
        const el = wrapper as HTMLElement;
        // Proportional flex so all images in the row share the same rendered height
        const ratio = el.dataset.aspectRatio;
        if (ratio) {
          el.style.flex = ratio;
        }
        fragment.appendChild(wrapper);
      });
      row.appendChild(fragment);
    }
    currentGroup = [];
  };

  allWrappers.forEach((wrapper, index) => {
    const isPortrait = wrapper.classList.contains('portrait');
    if (wrapper.parentElement?.classList.contains('markdown-image-row')) return;

    if (isPortrait) {
      const prevWrapper = allWrappers[index - 1];

      if (
        currentGroup.length > 0 &&
        prevWrapper &&
        prevWrapper.classList.contains('portrait') &&
        isConsecutiveSibling(prevWrapper, wrapper)
      ) {
        currentGroup.push(wrapper);
      } else {
        flushGroup();
        currentGroup = [wrapper];
      }
    } else {
      flushGroup();
    }
  });

  flushGroup();
}

/**
 * Check if two elements are consecutive siblings (allowing text nodes between)
 */
function isConsecutiveSibling(el1: Element, el2: Element): boolean {
  let next = el1.nextSibling;
  while (next) {
    if (next.nodeType === Node.TEXT_NODE && next.textContent?.trim() === '') {
      next = next.nextSibling;
      continue;
    }
    return next === el2;
  }
  return false;
}
