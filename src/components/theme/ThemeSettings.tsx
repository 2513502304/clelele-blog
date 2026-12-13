import { useIsPresent } from 'motion/react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ErrorBoundary } from 'react-error-boundary';
import { RiCloseLine, RiPaletteLine } from 'react-icons/ri';
import { useTranslation } from '@/hooks/useTranslation';
import { labels } from './theme-settings-copy';

type PanelModule = typeof import('./ThemePanel');
let ready: PanelModule | undefined;
let pending: Promise<PanelModule> | undefined;

// Share the pointer/focus warm-up with the click. A resolved module can mount
// synchronously on subsequent opens without another loading announcement.
function loadPanel() {
  pending ??= import('./ThemePanel').then(
    (module) => {
      ready = module;
      return module;
    },
    (error) => {
      pending = undefined;
      throw error;
    },
  );
  return pending;
}

// A warm-up is optional. Only an explicit open should display loading or failure UI.
function preparePanel() {
  void loadPanel().catch(() => {});
}

function PanelNotice({ failed, onClose }: { failed?: boolean; onClose: () => void }) {
  const { locale } = useTranslation();
  const text = labels[locale === 'ja' ? 'ja' : locale === 'en' ? 'en' : 'zh'];
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [onClose]);

  return (
    <div
      data-live2d-exclusion
      data-panel-notice={failed ? 'failed' : 'loading'}
      className="fixed right-16 bottom-6 z-60 flex max-w-[min(19rem,calc(100vw-5rem))] items-center gap-2 rounded-2xl border bg-card py-2 pr-2 pl-4 text-foreground shadow-lg"
    >
      <output className="text-sm">{failed ? text.failed : text.loading}</output>
      <button
        type="button"
        className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-muted"
        onClick={onClose}
        aria-label={text.close}
      >
        <RiCloseLine aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}

function DeferredPanel({ onClose }: { onClose: () => void }) {
  const [module, resolve] = useState<PanelModule | null | undefined>(() => ready);
  useEffect(() => {
    if (module !== undefined) return;
    let active = true;
    void loadPanel().then(
      (value) => {
        if (active) resolve(value);
      },
      () => {
        if (active) resolve(null);
      },
    );
    return () => {
      active = false;
    };
  }, [module]);
  if (!module) return <PanelNotice failed={module === null} onClose={onClose} />;
  const Panel = module.default;
  return (
    <ErrorBoundary fallback={<PanelNotice failed onClose={onClose} />}>
      <Panel onClose={onClose} />
    </ErrorBoundary>
  );
}

/** Portal the panel out of the animated toolbar so its fixed-position drag coordinates remain viewport-relative. */
export default function ThemeSettings({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const present = useIsPresent();
  const { locale } = useTranslation();
  const text = labels[locale === 'ja' ? 'ja' : locale === 'en' ? 'en' : 'zh'];
  return (
    <>
      <button
        onPointerEnter={preparePanel}
        onPointerDown={preparePanel}
        onFocus={preparePanel}
        type="button"
        className="glass-surface glass-float rounded-full p-2"
        aria-label={text.title}
        title={text.title}
        data-tooltip-placement="left"
        data-tooltip-trigger={open ? 'hover' : undefined}
        data-tooltip-interactive="false"
        aria-expanded={open}
        onClick={onToggle}
        data-appearance-toggle
      >
        <RiPaletteLine aria-hidden="true" className="h-5 w-5" />
      </button>
      {open && present && createPortal(<DeferredPanel onClose={onToggle} />, document.body)}
    </>
  );
}
