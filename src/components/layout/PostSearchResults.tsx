import { useTranslation } from '@hooks/useTranslation';
import { useEffect, useRef, useState } from 'react';
import { RiArrowRightSLine, RiFileTextLine, RiRefreshLine } from 'react-icons/ri';

interface PagefindMatch {
  id: string;
  data(): Promise<{ url: string; meta: { title?: string }; excerpt: string }>;
}

interface PagefindIndex {
  search(term: string): Promise<{ results: PagefindMatch[] }>;
}

const pageSize = 5;

async function readMatch(match: PagefindMatch) {
  const { meta, url, excerpt } = await match.data();
  const target = new URL(url, location.origin);
  if (target.origin !== location.origin) throw new Error('Unexpected search result origin');
  return { id: match.id, title: meta.title || target.pathname, href: target.href, excerpt };
}

// Render Pagefind's highlights as React nodes. Indexed article text never becomes HTML.
function Excerpt({ text }: { text: string }) {
  return text.split(/(<mark>[^<]*<\/mark>)/g).map((part, index) =>
    part.startsWith('<mark>') && part.endsWith('</mark>') ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: these immutable fragments have no independent identity
      <mark key={index}>{part.slice(6, -7)}</mark>
    ) : (
      part
    ),
  );
}

/** Mount one result list per language and term. A superseded search cannot publish into a new list. */
export function PostSearchResults({
  term,
  indexVersion,
  onRetry,
}: {
  term: string;
  indexVersion: number;
  onRetry: () => void;
}) {
  const { locale, t } = useTranslation();
  const [matches, setMatches] = useState<PagefindMatch[]>();
  const [items, setItems] = useState<Awaited<ReturnType<typeof readMatch>>[]>([]);
  const [failed, setFailed] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const list = useRef<HTMLUListElement>(null);
  const focusNext = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        // Pagefind reads the document language on first use. Isolate it across Astro locale swaps,
        // and give an explicit retry a fresh URL if the browser cached a failed module request.
        const base = import.meta.env.BASE_URL.replace(/\/$/, '');
        const path = `${base}/pagefind/pagefind.js?lang=${encodeURIComponent(locale)}&retry=${indexVersion}`;
        const index: PagefindIndex = await import(/* @vite-ignore */ path);
        if (cancelled) return;
        const result = await index.search(term);
        if (!cancelled) setMatches(result.results);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }, 160);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [term, locale, indexVersion]);

  const total = matches?.length ?? 0;
  const loaded = items.length;
  const loading = !failed && (!matches || loaded < Math.min(limit, total));

  useEffect(() => {
    if (!matches || loaded >= Math.min(limit, matches.length)) return;
    let cancelled = false;
    Promise.all(matches.slice(loaded, limit).map(readMatch)).then(
      (next) => {
        if (cancelled) return;
        // Do not steal focus if the reader moved elsewhere while the next page loaded.
        if (focusNext.current !== document.activeElement) focusNext.current = null;
        setItems((current) => [...current, ...next]);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [matches, limit, loaded]);

  // When the final page replaces the focused "load more" button, keep focus in the result list.
  useEffect(() => {
    if (!focusNext.current || loading || failed) return;
    focusNext.current = null;
    list.current?.querySelectorAll('a')[limit - pageSize]?.focus();
  }, [loading, limit, failed]);

  const message = failed
    ? t('search.failed')
    : loading
      ? t('search.searching')
      : total
        ? t(total === 1 ? 'search.oneResult' : 'search.manyResults', { count: total })
        : t('search.noResults');

  return (
    <section aria-label={t('search.dialogTitle')}>
      <p className="search-section-title" aria-live="polite" aria-atomic="true">
        {message}
      </p>
      <ul ref={list} className="flex flex-col gap-1">
        {items.map(({ id, title, href, excerpt }) => (
          <li key={id}>
            <a className="search-destination search-article" href={href}>
              <RiFileTextLine aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
              <span className="min-w-0 grow">
                <strong className="block font-medium">{title}</strong>
                <span className="mt-1 line-clamp-2 text-muted-foreground text-sm leading-relaxed">
                  <Excerpt text={excerpt} />
                </span>
              </span>
              <RiArrowRightSLine aria-hidden="true" className="size-4 shrink-0 self-center" />
            </a>
          </li>
        ))}
      </ul>
      {failed ? (
        <button
          type="button"
          className="search-more"
          onClick={() => {
            // Rebuild the current window together, as the index may have changed between deployments.
            focusNext.current = null;
            setMatches(undefined);
            setItems([]);
            setFailed(false);
            onRetry();
          }}
        >
          <RiRefreshLine aria-hidden="true" />
          {t('search.retry')}
        </button>
      ) : loaded > 0 && loaded < total ? (
        <button
          type="button"
          className="search-more"
          aria-disabled={loading}
          onClick={(event) => {
            if (loading) return;
            focusNext.current = event.detail === 0 ? event.currentTarget : null;
            setLimit((n) => n + pageSize);
          }}
        >
          {loading ? t('search.searching') : t('search.loadMore')}
        </button>
      ) : null}
    </section>
  );
}
