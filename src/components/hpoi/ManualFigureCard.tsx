import { Icon } from '@iconify/react';
import { useState } from 'react';
import { useTranslation } from '@/hooks/useTranslation';
import type { ManualFigure } from '@/lib/hpoi/manual-schema';
import { manualPhotoUrl } from '@/types/hpoi';

/** Manual records expand in the collection grid and never link to a fabricated Hpoi page. */
export function ManualFigureCard({
  figure,
  masonry,
  onManage,
}: {
  figure: ManualFigure;
  masonry: boolean;
  onManage?: (trigger: HTMLElement, id: string) => void;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState(0);
  const photo = figure.photos[selected] ?? figure.photos[0];
  return (
    <details className="group min-w-0 overflow-hidden rounded-lg border border-border bg-card">
      <summary className="cursor-pointer list-none focus-visible:outline-primary">
        <div
          className="relative grid max-h-[28rem] w-full place-items-center overflow-hidden bg-muted/60"
          style={{ aspectRatio: photo && masonry ? photo.width / photo.height : 1 }}
        >
          {photo ? (
            <img
              src={manualPhotoUrl(figure.id, photo.key)}
              width={photo.width}
              height={photo.height}
              loading="lazy"
              decoding="async"
              className="block size-full object-contain"
              alt={figure.title}
            />
          ) : (
            <Icon icon="ri:archive-stack-line" className="size-8 text-muted-foreground" />
          )}
          <span className="absolute top-2 left-2 rounded bg-black/70 px-2 py-1 text-white text-xs">
            {t('hpoi.manualBadge')}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 p-3">
          <div className="min-w-0">
            <h2 className="font-semibold text-sm [overflow-wrap:anywhere]">{figure.title}</h2>
            <p className="mt-1 text-muted-foreground text-xs">
              {[figure.maker, figure.kind, figure.scale].filter(Boolean).join(' · ')}
            </p>
          </div>
          <Icon icon="ri:arrow-down-s-line" className="shrink-0 text-muted-foreground group-open:rotate-180" />
        </div>
      </summary>
      <div className="space-y-3 border-border border-t p-3 text-sm">
        <p className="text-muted-foreground">{t(`hpoi.${figure.state}`)}</p>
        {onManage && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={(e) => onManage(e.currentTarget, figure.id)}
            className="inline-flex min-h-11 items-center text-primary underline"
          >
            {t('hpoi.manualManage')}
          </button>
        )}
        {figure.description && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{figure.description}</p>}
        {figure.photos.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {figure.photos.map((p, i) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setSelected(i)}
                aria-pressed={i === selected}
                aria-label={`${figure.title} · ${i + 1}/${figure.photos.length}`}
                className="size-12 overflow-hidden rounded border border-border aria-pressed:ring-2 aria-pressed:ring-primary"
              >
                <img src={manualPhotoUrl(figure.id, p.key)} alt="" loading="lazy" className="size-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}
