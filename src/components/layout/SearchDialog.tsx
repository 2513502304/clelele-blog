import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@components/ui/dialog';
import { useIsMounted } from '@hooks/useIsMounted';
import { isMac, useKeyboardShortcut } from '@hooks/useKeyboardShortcut';
import { useTranslation } from '@hooks/useTranslation';
import { cn } from '@lib/utils';
import { useStore } from '@nanostores/react';
import { $activeModal, $isSearchOpen, closeModal, openSearch } from '@store/modal';
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { RiCloseCircleFill, RiCloseLine, RiSearchLine } from 'react-icons/ri';
import { PostSearchResults } from './PostSearchResults';
import { SearchDestinations } from './SearchDestinations';

/** Search the current language without mounting a second UI or moving live DOM between portals. */
export default function SearchDialog() {
  const { t, locale } = useTranslation();
  const isOpen = useStore($isSearchOpen);
  const [query, setQuery] = useState('');
  const [composing, setComposing] = useState(false);
  const term = composing ? '' : query.trim();
  const [indexVersion, setIndexVersion] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useKeyboardShortcut({
    key: 'k',
    modifiers: ['meta'],
    preventDefault: false,
    handler: (event) => {
      if (event.defaultPrevented || event.isComposing || $activeModal.get().type) return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      event.preventDefault();
      openSearch();
    },
  });

  useEffect(() => {
    const onNavigate = () => {
      returnFocus.current = null;
      if ($isSearchOpen.get()) closeModal();
      setQuery('');
      setComposing(false);
    };
    document.addEventListener('astro:before-preparation', onNavigate);
    return () => document.removeEventListener('astro:before-preparation', onNavigate);
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!isOpen || !viewport) return;
    // Software keyboards often resize only the visual viewport, leaving dvh unchanged.
    const fitViewport = () => {
      dialog.current?.style.setProperty('--search-height', `${viewport.height}px`);
      dialog.current?.style.setProperty('--search-offset', `${viewport.offsetTop}px`);
    };
    fitViewport();
    viewport.addEventListener('resize', fitViewport);
    viewport.addEventListener('scroll', fitViewport);
    return () => {
      viewport.removeEventListener('resize', fitViewport);
      viewport.removeEventListener('scroll', fitViewport);
    };
  }, [isOpen]);

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    // Some IMEs end composition just before sending the final keydown (legacy code 229).
    if (composing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.defaultPrevented) return;
    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || (target !== input.current && !results.current?.contains(target))) return;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = Array.from(results.current?.querySelectorAll<HTMLElement>('a[href],button:enabled') ?? []);
    if (!items.length) return;
    event.preventDefault();
    // Move real focus so Enter, Tab, context menus and modified clicks retain browser behavior.
    const index = items.indexOf(target);
    const next = event.key === 'ArrowDown' ? Math.min(index + 1, items.length - 1) : index - 1;
    const destination = items[next] ?? input.current;
    destination?.focus({ preventScroll: true });
    destination?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && $isSearchOpen.get()) {
          setComposing(false);
          closeModal();
        }
      }}
    >
      <DialogContent
        ref={dialog}
        stableScroll
        animated={false}
        showClose={false}
        className="site-search gap-0 overflow-hidden rounded-2xl p-0 text-foreground"
        overlayClassName="bg-black/45 backdrop-blur-sm"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          input.current?.focus({ preventScroll: true });
          input.current?.select();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (!$activeModal.get().type) returnFocus.current?.focus({ preventScroll: true });
        }}
        onEscapeKeyDown={(event) => {
          if (composing || event.isComposing || event.keyCode === 229) event.preventDefault();
        }}
        onKeyDown={navigate}
      >
        <DialogTitle className="sr-only">{t('search.label')}</DialogTitle>
        <DialogDescription className="sr-only">{t('search.dialogHint')}</DialogDescription>
        <div className="search-field">
          <RiSearchLine aria-hidden="true" className="size-6 shrink-0 text-primary" />
          <input
            ref={input}
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            aria-label={t('search.label')}
            aria-controls="site-search-results"
            placeholder={t('search.placeholder')}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={() => setComposing(false)}
          />
          {query && (
            <button
              type="button"
              aria-label={t('search.clear')}
              onClick={() => {
                setQuery('');
                input.current?.focus();
              }}
            >
              <RiCloseCircleFill aria-hidden="true" />
            </button>
          )}
          <DialogClose aria-label={t('search.dialogClose')}>
            <RiCloseLine aria-hidden="true" className="size-6" />
          </DialogClose>
        </div>
        <div key={term} ref={results} id="site-search-results" className="vertical-scrollbar search-results">
          <SearchDestinations term={term} />
          {term && (
            <PostSearchResults
              key={locale}
              term={term}
              indexVersion={indexVersion}
              onRetry={() => setIndexVersion((version) => version + 1)}
            />
          )}
        </div>
        <div className="search-keyboard-hints" aria-hidden="true">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> {t('search.dialogSelect')}
          </span>
          <span>
            <kbd>Enter</kbd> {t('search.dialogOpen')}
          </span>
          <span>
            <kbd>Esc</kbd> {t('search.dialogClose')}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Keep the toolbar trigger and platform shortcut available without loading the search index. */
export function SearchTrigger({ className, locale }: { className?: string; locale: string }) {
  const isMounted = useIsMounted();
  const { t } = useTranslation(locale);
  const trigger = useRef<HTMLButtonElement>(null);
  const showSearch = useCallback(() => {
    // A pointer tap may leave focus on the body in WebKit. Give the
    // dialog a real return target, including a tap queued before hydration.
    trigger.current?.focus({ preventScroll: true });
    openSearch();
  }, []);

  useEffect(() => {
    const header = document.querySelector('#site-header[data-pending-search]');
    if (!header) return;
    header.removeAttribute('data-pending-search');
    if (!$activeModal.get().type) showSearch();
  }, [showSearch]);

  const shortcut = isMounted ? (isMac() ? 'Meta+K' : 'Control+K') : undefined;

  return (
    <button
      type="button"
      ref={trigger}
      data-search-trigger
      onClick={showSearch}
      className={cn('cursor-pointer transition duration-300 hover:scale-125', className)}
      aria-label={t('common.search')}
      aria-haspopup="dialog"
      aria-keyshortcuts={shortcut}
      title={shortcut && t('search.searchShortcut', { shortcut: shortcut === 'Meta+K' ? '⌘K' : 'Ctrl+K' })}
    >
      <RiSearchLine className="size-8" aria-hidden="true" />
    </button>
  );
}
