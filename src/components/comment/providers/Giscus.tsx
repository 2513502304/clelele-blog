import GiscusComponent from '@giscus/react';
import { useTranslation } from '@hooks/useTranslation';
import { useEffect, useState } from 'react';
import { commentConfig } from '@/constants/site-config';
import { getHtmlLang } from '@/i18n/utils';

type GiscusTheme = 'light' | 'dark';

function sendMessage<T>(message: T) {
  const iframe = document.querySelector<HTMLIFrameElement>('iframe.giscus-frame');
  if (!iframe) return;
  iframe.contentWindow?.postMessage({ giscus: message }, 'https://giscus.app');
}

function getTheme(): GiscusTheme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export default function Giscus() {
  const config = commentConfig.giscus;
  const { locale, t } = useTranslation();
  const [theme, setTheme] = useState<GiscusTheme>('light');
  const [canEmbed, setCanEmbed] = useState<boolean | null>(null);

  useEffect(() => {
    try {
      // The Giscus custom element reads storage in its constructor, before React can display the thread.
      localStorage.getItem('theme');
    } catch {
      setCanEmbed(false);
      return;
    }
    setCanEmbed(true);
    setTheme(getTheme());

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
          const newTheme = getTheme();
          setTheme(newTheme);
          sendMessage({ setConfig: { theme: newTheme } });
        }
      }
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => observer.disconnect();
  }, []);

  if (canEmbed === null || !config?.repo) return null;

  const [owner, repo] = config.repo.split('/');
  if (!owner || !repo) {
    console.error('[Giscus] Invalid repo format. Expected "owner/repo"');
    return null;
  }

  if (!canEmbed) {
    return (
      <p className="text-center text-muted-foreground text-sm">
        {t('comment.storageBlocked')}{' '}
        <a className="text-primary underline underline-offset-4" href={`https://github.com/${owner}/${repo}/discussions`}>
          {t('comment.openDiscussions')}
        </a>
      </p>
    );
  }

  return (
    <GiscusComponent
      host={config?.host}
      repo={config.repo}
      repoId={config.repoId}
      category={config?.category}
      categoryId={config?.categoryId}
      mapping={config?.mapping ?? 'pathname'}
      term={config?.term}
      strict={config?.strict}
      reactionsEnabled={config?.reactionsEnabled}
      emitMetadata={config?.emitMetadata}
      inputPosition={config?.inputPosition ?? 'top'}
      theme={config?.theme ?? theme}
      lang={config?.lang ?? getHtmlLang(locale)}
      loading={config?.loading ?? 'lazy'}
    />
  );
}
