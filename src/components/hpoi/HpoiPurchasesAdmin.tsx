import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/hooks/useTranslation';
import type { ManualEntry } from '@/lib/hpoi/manual-schema';
import {
  isAcquisition,
  manualPurchaseRow,
  monthlyPurchases,
  purchaseCsv,
  purchaseCurrency,
  selectPurchases,
} from '@/lib/hpoi/purchases-export';
import type { HpoiPurchase } from '@/lib/hpoi/purchases-schema';

interface PurchaseView {
  configured: boolean;
  canRefresh: boolean;
  snapshot: { partial?: boolean; fetchedAt: string; records: HpoiPurchase[] } | null;
  job: { id: string; done: number; total: number; phase: 'discovery' | 'details'; error: boolean; busy: boolean } | null;
}

const endpoint = '/api/hpoi/purchases';

/** Mounted only after the owner explicitly opens this panel; no private data enters browser storage. */
export default function HpoiPurchasesAdmin({ figureId }: { figureId?: string }) {
  const { t } = useTranslation();
  const [view, setView] = useState<PurchaseView | null>(null);
  const [manualRows, setManualRows] = useState<HpoiPurchase[]>([]);
  const [manualError, setManualError] = useState(false);
  const [manualLoading, setManualLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const active = useRef(false);
  const [connection, setConnection] = useState<'ready' | 'unconfigured' | 'unavailable'>();
  const [recovery, setRecovery] = useState<'reading' | 'complete' | 'error' | 'conflict'>();

  useEffect(() => {
    const request = new AbortController();
    controller.current = request;
    fetch('/api/hpoi/manual?manage=1', { cache: 'no-store', signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { items } = (await response.json()) as { items: ManualEntry[] };
        if (!request.signal.aborted) setManualRows(items.map(manualPurchaseRow));
      })
      .catch(() => {
        if (!request.signal.aborted) setManualError(true);
      })
      .finally(() => {
        if (!request.signal.aborted) setManualLoading(false);
      });
    fetch(endpoint, { cache: 'no-store', signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Purchase cache unavailable.');
        setView(await response.json());
      })
      .catch(() => {
        if (!request.signal.aborted) setError(true);
      });
    return () => request.abort();
  }, []);

  async function checkOrRetry(retry: boolean) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setRecovery('reading');
    const signal = controller.current?.signal;
    try {
      const post = (body: object) =>
        fetch(endpoint, {
          method: 'POST',
          cache: 'no-store',
          signal,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
      if (!retry) {
        const response = await post({ action: 'checkConnection' });
        if (!response.ok) throw new Error('Connection check failed.');
        const { connection: state } = await response.json();
        if (state !== 'ready' && state !== 'unconfigured') throw new Error('Unexpected connection state.');
        setConnection(state);
        setView((current) => current && { ...current, canRefresh: state === 'ready' });
        setRecovery(undefined);
        return;
      }
      if (!figureId) return;
      const response = await post({ action: 'refreshFigure', figureId });
      if (response.status === 409) {
        setRecovery('conflict');
        return;
      }
      if (!response.ok) throw new Error('Figure retry failed.');
      const { records } = (await response.json()) as { records: HpoiPurchase[] };
      // Confirm the durable snapshot independently; an upstream response alone is not a saved record.
      const read = await fetch(endpoint, { cache: 'no-store', signal });
      if (!read.ok) throw new Error('Snapshot read failed.');
      const latest: PurchaseView = await read.json();
      const saved = latest.snapshot?.records.filter((row) => row.figureId === figureId) ?? [];
      if (
        !records?.length ||
        !records.every(
          (r) =>
            r.figureId === figureId &&
            saved.some(
              (s) =>
                s.collectionId === r.collectionId &&
                (Object.keys(r) as (keyof HpoiPurchase)[]).every((key) => r[key] === s[key]),
            ),
        )
      )
        throw new Error('Record has not been confirmed.');
      setView(latest);
      setError(Boolean(latest.job?.error));
      setRecovery('complete');
    } catch {
      if (!signal?.aborted) {
        if (!retry) setConnection('unavailable');
        setRecovery(retry ? 'error' : undefined);
      }
    } finally {
      active.current = false;
      if (!signal?.aborted) setBusy(false);
    }
  }

  async function refresh(restart = false) {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError(false);
    setRecovery(undefined);
    try {
      async function post(body: { action: 'start' } | { action: 'advance' | 'restart'; jobId: string }): Promise<PurchaseView> {
        const response = await fetch(endpoint, {
          method: 'POST',
          cache: 'no-store',
          signal: controller.current?.signal,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!response.ok) throw new Error('Purchase sync paused.');
        const data = (await response.json()) as PurchaseView;
        setView(data);
        return data;
      }
      let data = await post(restart && view?.job ? { action: 'restart', jobId: view.job.id } : { action: 'start' });
      // Each request checkpoints a bounded slice; a later visit resumes the same durable job.
      while (data.job && !controller.current?.signal.aborted) {
        data = await post({ action: 'advance', jobId: data.job.id });
        if (data.job?.error) {
          setError(true);
          break;
        }
      }
    } catch {
      if (!controller.current?.signal.aborted) setError(true);
    } finally {
      active.current = false;
      if (!controller.current?.signal.aborted) setBusy(false);
    }
  }

  const [currency, setCurrency] = useState('');
  const [missingOnly, setMissingOnly] = useState(false);
  const [drill, setDrill] = useState<{ key: string; label: string; pricedOnly: boolean } | null>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const currencySelect = useRef<HTMLSelectElement>(null);
  const subtotalList = useRef<HTMLDetailsElement>(null);
  const lastSubtotal = useRef<HTMLButtonElement | null>(null);
  const all = [...(view?.snapshot?.records ?? []), ...manualRows].filter(isAcquisition);
  const currencies = new Map(
    all.map((record) => [purchaseCurrency(record), record.currencyLabel || record.orderMoneyCurrency || '币种未填写']),
  );
  const monthly = monthlyPurchases(selectPurchases(all, currency, false));
  const group = monthly.find((row) => row.key === drill?.key);
  // An update can move the last purchase out of the selected month. Keep its export empty until the owner returns.
  const scoped = drill ? (group?.records ?? []) : all;
  const rows = drill?.pricedOnly
    ? scoped.filter((row) => row.orderMoney !== null)
    : selectPurchases(scoped, currency, missingOnly);

  function showGroup(group: (typeof monthly)[number], subset: 'all' | 'priced' | 'missing', button: HTMLButtonElement) {
    lastSubtotal.current = button;
    setDrill({ key: group.key, label: `${group.month} · ${group.currency}`, pricedOnly: subset === 'priced' });
    setMissingOnly(subset === 'missing');
    requestAnimationFrame(() => detailHeading.current?.focus());
  }

  function download() {
    const url = URL.createObjectURL(new Blob([purchaseCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `hpoi-purchases-${new Date().toISOString().slice(0, 10)}.csv`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="space-y-4 rounded-lg border border-border p-4" aria-label="本人购买信息">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-semibold text-lg">本人购买信息</h2>
          <p className="text-muted-foreground text-sm">{t('hpoi.manualPurchasesIntro')}</p>
        </div>
        {view?.configured && (
          <button
            type="button"
            onClick={() => refresh()}
            disabled={busy || !view.canRefresh}
            className="rounded-md bg-primary px-3 py-2 text-primary-foreground text-sm disabled:opacity-50"
          >
            {busy && recovery !== 'reading' ? '正在同步…' : view.job ? '继续同步' : '刷新购买信息'}
          </button>
        )}
      </div>
      <div className="space-y-2 text-sm">
        <a
          href="https://www.hpoi.net/user/login"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex rounded-md border border-border px-3 py-2 hover:bg-muted"
        >
          前往 Hpoi 官网登录
        </a>
        <p className="text-muted-foreground">官网可沿用浏览器登录态。博客后台使用单独配置的同步会话。</p>
        {view?.configured && view.canRefresh && !connection && (
          <p className="text-muted-foreground">博客同步会话已配置，刷新时将核验本人身份。</p>
        )}
        {view?.configured && (
          <div className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{figureId ? `补取藏品 · Hpoi ${figureId}` : '服务器同步连接'}</strong>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => checkOrRetry(false)}
                  className="min-h-11 rounded-md border border-border px-3 hover:bg-muted disabled:opacity-50"
                >
                  检查同步连接
                </button>
                {figureId && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => checkOrRetry(true)}
                    className="min-h-11 rounded-md bg-primary px-3 text-primary-foreground disabled:opacity-50"
                  >
                    重试这件藏品
                  </button>
                )}
              </div>
            </div>
            <details className="text-muted-foreground">
              <summary className="w-fit cursor-pointer py-2">更新服务器登录态</summary>
              <p className="max-w-prose pb-2">
                在 Cloudflare 打开 clelele-blog-container 的设置，将 HPOI_PURCHASES_COOKIE 保存为
                Secret。新容器生效后，返回这里检查同步连接。
              </p>
              <a
                href="https://dash.cloudflare.com/?to=/:account/workers-and-pages"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
              >
                打开 Cloudflare 部署设置 ↗
              </a>
            </details>
            {(connection === 'unconfigured' || !view.canRefresh) && (
              <p className="text-muted-foreground">服务器缺少同步凭据。请展开「更新服务器登录态」完成配置。</p>
            )}
            <output className="block text-muted-foreground" aria-live="polite">
              {recovery === 'reading'
                ? '正在核验…'
                : recovery === 'complete'
                  ? '已在私有索引中核对这件藏品。'
                  : recovery === 'conflict'
                    ? '完整同步正在进行或快照已更新，请稍后重试这一件。'
                    : recovery === 'error'
                      ? '这件藏品尚未核对成功。请检查同步连接后重试。'
                      : connection === 'ready'
                        ? '已核验 Hpoi 本人账号。'
                        : connection === 'unavailable'
                          ? '暂时无法核验本人账号。请检查上游服务和服务器同步会话，再试一次。'
                          : ''}
            </output>
          </div>
        )}
      </div>
      {!view && !error && <output className="block text-muted-foreground text-sm">正在读取私有快照…</output>}
      {view && !view.configured && (
        <p className="text-muted-foreground text-sm">请先在服务器配置并确认私有存储，再启用购买信息同步。</p>
      )}
      {error && (
        <p className="text-red-600 text-sm dark:text-red-400" role="alert">
          读取或同步暂停。已保留上次快照与完成的检查点，可稍后继续重试。
        </p>
      )}
      {view?.job && (
        <div className="space-y-2">
          <output className="block text-muted-foreground text-sm">
            {view.job.phase === 'discovery' ? '正在发现本人收藏条目' : `已读取 ${view.job.done} / ${view.job.total} 条收藏记录`}
            {view.job.busy && !busy ? '，另一个窗口正在同步。' : '。'}
          </output>
          <button
            type="button"
            onClick={() => refresh(true)}
            disabled={busy || !view.canRefresh}
            title="重新读取收藏列表，保留上次完整快照"
            className="text-muted-foreground text-sm underline underline-offset-4 disabled:opacity-50"
          >
            重新开始同步
          </button>
        </div>
      )}
      {manualLoading && <output className="text-muted-foreground text-sm">{t('hpoi.manualPurchasesLoading')}</output>}
      {manualError && <p className="text-muted-foreground text-sm">{t('hpoi.manualPurchasesError')}</p>}
      {view?.snapshot || manualRows.length ? (
        <>
          <p className="text-muted-foreground text-xs">
            {view?.snapshot
              ? `${view.snapshot.partial ? '单条补取起始时间' : '上次完整更新'}：${new Date(view.snapshot.fetchedAt).toLocaleString()}`
              : t('hpoi.manualPurchasesSource')}{' '}
            · {all.length} 条入手记录
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-muted/40 px-3 py-2 text-sm">
            <label className="flex items-center gap-2">
              币种
              <select
                ref={currencySelect}
                value={currency}
                onChange={(event) => {
                  setCurrency(event.target.value);
                  setDrill(null);
                }}
                className="min-h-10 rounded border border-border bg-background px-2"
              >
                <option value="">全部币种</option>
                {Array.from(currencies, ([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="inline-flex min-h-10 items-center gap-2">
              <input
                type="checkbox"
                checked={missingOnly}
                onChange={(event) => {
                  setMissingOnly(event.target.checked);
                  if (drill) setDrill({ ...drill, pricedOnly: false });
                }}
              />
              仅看未填金额
            </label>
            <span className="text-muted-foreground text-xs" aria-live="polite">
              {rows.length} 条符合条件
            </span>
            <button
              type="button"
              disabled={!rows.length}
              onClick={download}
              className="min-h-10 rounded-md border border-border bg-background px-3 disabled:opacity-50"
            >
              导出当前结果 CSV
            </button>
          </div>
          {monthly.length > 0 && (
            <details open ref={subtotalList} className="rounded-lg border border-border px-3 py-2 text-sm">
              <summary className="cursor-pointer py-2 font-semibold">月度入手小计</summary>
              <table className="w-full text-left text-xs tabular-nums sm:text-sm">
                <thead>
                  <tr>
                    {['入手月份', '币种', '已知金额', '已填价', '未填价'].map((label) => (
                      <th key={label} scope="col" className="py-2 font-medium text-muted-foreground">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {monthly.map((row) => (
                    <tr key={row.key} className={`border-border border-t ${group?.key === row.key ? 'bg-primary/5' : ''}`}>
                      <th scope="row" className="font-medium">
                        <button
                          type="button"
                          aria-label={`${row.month} ${row.currency} 全部明细`}
                          className="min-h-11 text-left hover:underline"
                          onClick={(e) => showGroup(row, 'all', e.currentTarget)}
                        >
                          {row.month}
                        </button>
                      </th>
                      <td>{row.currency}</td>
                      <td>
                        {row.priced ? (
                          <button
                            type="button"
                            aria-label={`${row.month} ${row.currency} 已填金额明细`}
                            className="min-h-11 font-semibold text-primary underline decoration-dotted underline-offset-4"
                            onClick={(e) => showGroup(row, 'priced', e.currentTarget)}
                          >
                            {row.total}
                          </button>
                        ) : (
                          row.total
                        )}
                      </td>
                      <td>{row.priced}</td>
                      <td>
                        {row.missing ? (
                          <button
                            type="button"
                            aria-label={`${row.month} ${row.currency} 未填金额明细`}
                            className="min-h-11 min-w-8 text-primary underline decoration-dotted underline-offset-4"
                            onClick={(e) => showGroup(row, 'missing', e.currentTarget)}
                          >
                            {row.missing}
                          </button>
                        ) : (
                          0
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
          {drill && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-primary/40 border-l-2 pl-3">
              <h3 tabIndex={-1} ref={detailHeading} className="scroll-mt-20 font-semibold text-sm">
                {drill.label} · {missingOnly ? '未填金额' : drill?.pricedOnly ? '已填金额' : '全部明细'}（{rows.length}）
              </h3>
              <button
                type="button"
                className="min-h-11 text-primary text-sm hover:underline"
                onClick={() => {
                  setDrill(null);
                  setMissingOnly(false);
                  const list = subtotalList.current;
                  if (list) list.open = true;
                  const target = lastSubtotal.current?.isConnected ? lastSubtotal.current : list?.querySelector('summary');
                  (target ?? currencySelect.current)?.focus();
                }}
              >
                返回月度小计
              </button>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-border border-b text-muted-foreground">
                  {['商品', '状态', '购买时间', '购买渠道', '金额', '购买方式', '备注'].map((heading) => (
                    <th key={heading} scope="col" className="px-2 py-3 font-medium">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((record) => (
                  <tr key={record.collectionId} className="border-border border-b align-top">
                    <td className="max-w-64 break-words px-2 py-3">
                      <a
                        href={
                          record.figureId.startsWith('manual-')
                            ? `/hpoi/admin?manual=1&entry=${record.figureId.slice(7)}`
                            : `https://www.hpoi.net/hobby/${record.figureId}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-primary"
                      >
                        {record.title}
                      </a>
                    </td>
                    <td className="px-2 py-3">{record.stateLabel || record.state}</td>
                    <td className="px-2 py-3">{record.orderTime ?? '未填写'}</td>
                    <td className="px-2 py-3">{record.orderWay ?? '未填写'}</td>
                    <td className="px-2 py-3 tabular-nums">
                      {record.orderMoney === null
                        ? '未填写'
                        : `${record.orderMoney} ${record.currencyLabel ?? record.orderMoneyCurrency ?? ''}`}
                    </td>
                    <td className="px-2 py-3">{record.orderFormLabel ?? record.orderForm ?? '未填写'}</td>
                    <td className="max-w-64 whitespace-pre-wrap break-words px-2 py-3">
                      {[record.tags, record.comment].filter(Boolean).join('\n') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && (
            <p className="text-muted-foreground text-sm">
              {all.length ? '没有符合筛选条件的记录。' : '该次完整同步没有发现收藏购买记录。'}
            </p>
          )}
        </>
      ) : (
        view?.configured && <p className="text-muted-foreground text-sm">尚无完整快照。点击刷新后读取本人收藏资料。</p>
      )}
    </section>
  );
}
