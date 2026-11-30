import { useTranslation } from '@hooks/useTranslation';
import { useEffect, useState } from 'react';
import { InlineSpinner } from '@/components/ui/InlineSpinner';
import type { OwnerPurchaseIndex } from '@/hooks/useHpoiOwnerPurchases';
import { isAcquisition } from '@/lib/hpoi/purchases-export';
import type { HpoiPurchase } from '@/lib/hpoi/purchases-schema';

/** A warmed record is visible on the very first render. Only a real cache miss contacts the owner API. */
export default function HpoiPurchaseDetail({ figureId, index }: { figureId: string; index: OwnerPurchaseIndex }) {
  const { t } = useTranslation();
  const [result, setResult] = useState<{ index: OwnerPurchaseIndex; records?: HpoiPurchase[]; error?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const records = index.peek(figureId) ?? (result?.index === index ? result.records : undefined);
  const error = result?.index === index && result.error;
  // biome-ignore lint/correctness/useExhaustiveDependencies: retry a failed lookup without changing the figure.
  useEffect(() => {
    if (index.peek(figureId)) return;
    let active = true;
    void index.read(figureId).then(
      (rows) => {
        if (active) setResult({ index, records: rows });
      },
      () => {
        if (active) setResult({ index, error: true });
      },
    );
    return () => {
      active = false;
    };
  }, [figureId, index, attempt]);
  return (
    <section
      aria-label={t('hpoi.purchaseDetails')}
      className="space-y-3 rounded-lg border border-border bg-muted/30 p-3 text-xs"
    >
      {error ? (
        <p role="alert">
          {t('hpoi.purchaseError')}{' '}
          <button
            type="button"
            className="min-h-11 rounded px-2 font-medium underline underline-offset-4"
            onClick={() => {
              setResult(undefined);
              setAttempt(attempt + 1);
            }}
          >
            {t('hpoi.purchaseRetry')}
          </button>{' '}
          <a
            className="inline-flex min-h-11 items-center underline"
            href={`/hpoi/admin?figureId=${encodeURIComponent(figureId)}#purchases`}
          >
            {t('hpoi.purchaseAdmin')}
          </a>
        </p>
      ) : !records ? (
        <InlineSpinner label={t('common.loading')} />
      ) : records.filter(isAcquisition).length === 0 ? (
        <p className="text-muted-foreground">{t('hpoi.purchaseEmpty')}</p>
      ) : (
        records.filter(isAcquisition).map((record) => (
          <dl key={record.collectionId} className="space-y-2.5">
            {(
              [
                [
                  'hpoi.purchaseAmount',
                  record.orderMoney === null
                    ? null
                    : [record.orderMoney, record.currencyLabel || record.orderMoneyCurrency].filter(Boolean).join(' '),
                ],
                ['hpoi.purchaseDate', record.orderTime],
                ['hpoi.purchaseChannel', record.orderWay],
                ['hpoi.purchaseForm', record.orderFormLabel || record.orderForm],
                ['hpoi.purchaseNotes', [record.tags, record.comment].filter(Boolean).join('\n')],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex flex-wrap justify-between gap-x-2 gap-y-1">
                <dt className="text-muted-foreground">{t(label)}</dt>
                <dd className="min-w-0 whitespace-pre-wrap break-words text-end font-medium tabular-nums [overflow-wrap:anywhere]">
                  {value || t('hpoi.purchaseMissing')}
                </dd>
              </div>
            ))}
          </dl>
        ))
      )}
    </section>
  );
}
