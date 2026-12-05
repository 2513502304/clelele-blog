import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@components/ui/dialog';
import { useGalleryDialogScrollLock } from '@hooks/useGalleryDialogScrollLock';
import { Icon } from '@iconify/react';
import { type ComponentProps, type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  freshManualFields,
  type ManualEntry,
  type ManualFields,
  manualFields,
  manualKinds,
  manualStates,
  maxImportBytes,
  maxPhotoBytes,
  maxPhotos,
} from '@/lib/hpoi/manual-schema';
import { manualPhotoUrl } from '@/types/hpoi';

const endpoint = '/api/hpoi/manual';
const control =
  'min-h-[44px] w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-[16px] focus-visible:outline-primary';
/** Retain the system picker while giving iOS the same tap area as the other fields. */
function FigureSelect(props: ComponentProps<'select'>) {
  return (
    <span className="relative block min-w-0">
      <select {...props} className={`${control} appearance-none pr-9`} />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-4 size-2 -translate-y-2/3 rotate-45 border-current border-r border-b"
      />
    </span>
  );
}
function Field({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: Each Field wraps its input, textarea or select.
    <label className={`grid min-w-0 content-start gap-1.5 text-sm ${wide ? 'col-span-full' : ''}`}>
      <span className="font-medium">{title}</span>
      {children}
    </label>
  );
}
function LocalPhoto({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const value = URL.createObjectURL(file);
    setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [file]);
  return url ? <img src={url} alt={file.name} className="size-full object-contain" /> : null;
}

/** Owner-only notebook. Keep the entry ID across retries so a lost response cannot duplicate a purchase. */
export default function ManualFigureAdmin({
  initialId,
  onClose,
  onSaved,
  onRestoreFocus,
}: {
  initialId?: string;
  onClose: () => void;
  onSaved: () => void;
  onRestoreFocus: () => void;
}) {
  const dialog = useGalleryDialogScrollLock(true);
  const [confirmClose, setConfirmClose] = useState(false);
  const [entries, setEntries] = useState<ManualEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [current, setCurrent] = useState<ManualEntry | null>(null);
  const [fields, setFields] = useState(freshManualFields);
  const [keep, setKeep] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const draftId = useRef('');
  const saving = useRef(false);
  const [pendingSave, setPendingSave] = useState<FormData | null>(null);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [feedback, setFeedback] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const open = useCallback((entry: ManualEntry | null, restoredId?: string) => {
    setConfirmClose(false);
    setCurrent(entry);
    setPendingSave(null);
    setConflict(false);
    draftId.current = entry?.id ?? restoredId ?? crypto.randomUUID();
    setFields(entry ? manualFields.parse(entry) : freshManualFields());
    setKeep(entry?.photos.map((p) => p.key) ?? []);
    setFiles([]);
    setDirty(false);
    setFeedback('');
    const url = new URL(location.href);
    if (entry || restoredId) url.searchParams.set('entry', draftId.current);
    else url.searchParams.delete('entry');
    history.replaceState(history.state, '', url);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: An explicit retry reloads the list after a failed request.
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${endpoint}?manage=1`, { cache: 'no-store', signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const { items } = (await r.json()) as { items: ManualEntry[] };
        if (controller.signal.aborted) return;
        setEntries(items);
        const target = items.find((e) => e.id === initialId) ?? null;
        open(target, initialId);
        setLoaded(true);
        if (initialId && !target) setFeedback('未找到指定藏品，可从已录入列表中选择。');
      })
      .catch(() => {
        if (!controller.signal.aborted) setFeedback('藏品列表读取失败。');
      });
    return () => controller.abort();
  }, [initialId, attempt, open]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function change<K extends keyof ManualFields>(key: K, value: ManualFields[K]) {
    setFields((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    setFeedback('');
  }
  function add(incoming: File[]) {
    if (!incoming.length || saving.current || pendingSave || conflict) return;
    if (
      incoming.some((f) => !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > maxPhotoBytes || !f.size)
    ) {
      setFeedback('请选择 JPEG、PNG 或 WebP，每张最多 8 MiB。');
      return;
    }
    if (
      keep.length + files.length + incoming.length > maxPhotos ||
      [...files, ...incoming].reduce((n, f) => n + f.size, 0) >= maxImportBytes
    ) {
      setFeedback('最多可保存 6 张照片，单次上传上限为 24 MiB。');
      return;
    }
    setFiles([...files, ...incoming]);
    setDirty(true);
    setFeedback('');
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving.current || !loaded || conflict) return;
    saving.current = true;
    setBusy(true);
    setFeedback('');
    const data = pendingSave ?? new FormData();
    if (!pendingSave) {
      data.set('entry', JSON.stringify({ ...fields, id: draftId.current, baseRevision: current?.revision ?? null, keep }));
      for (const file of files) data.append('photos', file);
      const url = new URL(location.href);
      url.searchParams.set('entry', draftId.current);
      history.replaceState(history.state, '', url);
    }
    try {
      const response = await fetch(endpoint, { method: 'POST', body: data });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        if (response.status >= 500) throw new Error();
        if (response.status === 400 || response.status === 413) setPendingSave(null);
        if (response.status === 409) {
          setPendingSave(null);
          setConflict(true);
        }
        setFeedback(body?.error || '未能保存，请检查登录状态或表单后重试。');
        return;
      }
      const { item } = (await response.json()) as { item: ManualEntry };
      setEntries((prev) => [item, ...prev.filter((p) => p.id !== item.id)]);
      open(item);
      onSaved();
      setFeedback(item.published ? '已保存，商品资料和照片已展示到收藏页。' : '已保存，仅本人可见。');
    } catch {
      // A lost acknowledgement may already have committed. Replay exactly the same ID, fields and files first.
      setPendingSave(data);
      setFeedback('尚未收到保存回执，已保留本次提交。重新确认后可继续编辑。');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function loadSavedVersion() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const response = await fetch(`${endpoint}?manage=1`, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const { items } = (await response.json()) as { items: ManualEntry[] };
      const saved = items.find((entry) => entry.id === draftId.current);
      if (!saved) throw new Error();
      setEntries(items);
      open(saved);
      setFeedback('已载入服务器上最新保存的版本。');
    } catch {
      setFeedback('暂时无法读取已保存版本，本页内容已保留。');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  function textField(key: 'title' | 'maker' | 'scale' | 'channel', title: string, placeholder: string, maxLength: number) {
    return (
      <Field title={title}>
        <input
          className={control}
          required={key === 'title'}
          value={fields[key]}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(e) => change(key, e.target.value)}
        />
      </Field>
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (next || saving.current) return;
        if (dirty) setConfirmClose(true);
        else onClose();
      }}
    >
      <DialogContent
        animated={false}
        stableScroll
        ref={dialog}
        showClose={!busy}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
        className="flex h-[90dvh] max-h-[52rem] w-[calc(100%-2rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-2xl p-0"
      >
        <header className="shrink-0 border-border border-b p-5 pr-12">
          <DialogTitle>手录藏品</DialogTitle>
          <DialogDescription className="mt-2">记录个人制作、工作室 GK 和其他未收录的手办。</DialogDescription>
        </header>
        {confirmClose && (
          <div className="flex flex-wrap items-center gap-2 border-border border-b bg-muted px-5 py-2 text-sm">
            <output className="mr-auto">
              {pendingSave ? '保存结果待确认，关闭后将无法在这里重试。' : '还有未保存的修改。'}
            </output>
            <button
              type="button"
              onClick={() => setConfirmClose(false)}
              className="min-h-10 rounded-lg px-3 hover:bg-background"
            >
              继续编辑
            </button>
            <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border px-3">
              {pendingSave ? '关闭编辑器' : '放弃并关闭'}
            </button>
          </div>
        )}
        {!loaded ? (
          <div className="p-5">
            <output>{feedback || '正在读取藏品…'}</output>{' '}
            {feedback && (
              <button onClick={() => setAttempt((n) => n + 1)} type="button" className="underline">
                重试
              </button>
            )}
          </div>
        ) : (
          <form onSubmit={save} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div
              data-manual-scroll
              className="vertical-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-5"
              style={{ scrollbarGutter: 'stable' }}
            >
              <fieldset disabled={busy || Boolean(pendingSave) || conflict} className="min-w-0 space-y-5">
                <div className="flex flex-wrap items-end gap-3">
                  <label htmlFor="manual-entries" className="grid min-w-0 flex-1 gap-1 text-sm">
                    已录入的藏品
                    <FigureSelect
                      id="manual-entries"
                      disabled={dirty}
                      value={current?.id ?? ''}
                      onChange={(e) => open(entries.find((x) => x.id === e.target.value) ?? null)}
                    >
                      <option value="">新增藏品</option>
                      {entries.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.title} · {e.published ? '已展示' : '仅本人'}
                        </option>
                      ))}
                    </FigureSelect>
                  </label>
                  {dirty ? (
                    <button type="button" onClick={() => open(current)} className="min-h-11 rounded-lg border px-3 text-sm">
                      撤回未保存修改
                    </button>
                  ) : (
                    current && (
                      <button type="button" onClick={() => open(null)} className="min-h-11 rounded-lg border px-3 text-sm">
                        新增藏品
                      </button>
                    )
                  )}
                </div>
                <section className="space-y-4 rounded-xl border border-border bg-card p-5 xs:p-4">
                  <h2 className="flex items-center gap-2 font-semibold">
                    <Icon icon="ri:archive-stack-line" className="text-primary" />
                    商品资料
                  </h2>
                  <div className="grid grid-cols-2 gap-4 max-[640px]:grid-cols-1">
                    {textField('title', '商品名称（必填）', '作品或手办的名称', 160)}
                    {textField('maker', '作者或工作室', '原型师、个人作者或工作室', 100)}
                    <Field title="制作类型">
                      <FigureSelect
                        value={fields.kind}
                        onChange={(e) => change('kind', e.target.value as ManualFields['kind'])}
                      >
                        {manualKinds.map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </FigureSelect>
                    </Field>
                    {textField('scale', '比例或尺寸', '例如 1/7、高约 24 cm', 40)}
                    <Field title="收藏状态">
                      <FigureSelect
                        value={fields.state}
                        onChange={(e) => change('state', e.target.value as ManualFields['state'])}
                      >
                        {Object.entries(manualStates).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </FigureSelect>
                    </Field>
                    <Field title="商品说明" wide>
                      <textarea
                        className={control}
                        rows={2}
                        maxLength={2000}
                        value={fields.description}
                        onChange={(e) => change('description', e.target.value)}
                      />
                    </Field>
                  </div>
                  {/* biome-ignore lint/a11y/noStaticElementInteractions: The file button also provides keyboard access. */}
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      add([...e.dataTransfer.files]);
                    }}
                    onPaste={(e) => {
                      if (e.clipboardData.files.length) {
                        e.preventDefault();
                        add([...e.clipboardData.files]);
                      }
                    }}
                    className="rounded-lg border border-border border-dashed bg-muted/30 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-medium text-sm">参考照片</h3>
                        <p className="text-muted-foreground text-xs">首张用作封面。支持拖入或粘贴，最多 6 张。</p>
                      </div>
                      <button
                        type="button"
                        className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm"
                        onClick={() => fileInput.current?.click()}
                      >
                        选择照片
                      </button>
                    </div>
                    <input
                      ref={fileInput}
                      aria-label="参考照片文件"
                      type="file"
                      className="hidden"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        add([...(e.target.files ?? [])]);
                        e.target.value = '';
                      }}
                    />
                    {(keep.length > 0 || files.length > 0) && (
                      <div className="mt-3 grid grid-cols-6 gap-2 max-[640px]:grid-cols-3">
                        {[...keep, ...files].map((v, i) => (
                          <div key={typeof v === 'string' ? v : i} className="min-w-0">
                            <div className="aspect-square overflow-hidden rounded bg-background">
                              {typeof v === 'string' ? (
                                <img
                                  src={manualPhotoUrl(draftId.current, v)}
                                  alt={`照片 ${i + 1}`}
                                  className="size-full object-contain"
                                />
                              ) : (
                                <LocalPhoto file={v} />
                              )}
                            </div>
                            <button
                              type="button"
                              aria-label={`移除照片 ${i + 1}`}
                              className="min-h-9 w-full text-muted-foreground text-xs"
                              onClick={() => {
                                if (typeof v === 'string') setKeep(keep.filter((x) => x !== v));
                                else setFiles(files.filter((_, j) => j !== i - keep.length));
                                setDirty(true);
                              }}
                            >
                              移除
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
                <section className="space-y-4 rounded-xl border border-border bg-card p-5 xs:p-4">
                  <h2 className="flex items-center gap-2 font-semibold">
                    <Icon icon="ri:lock-line" className="text-muted-foreground" />
                    私人入手记录
                  </h2>
                  <div className="grid grid-cols-2 gap-4 max-[640px]:grid-cols-1">
                    {textField('channel', '购买渠道', '闲鱼、淘宝店铺或作者直售', 120)}
                    <Field title="入手日期">
                      <input
                        className={control}
                        type="date"
                        value={fields.boughtAt}
                        onChange={(e) => change('boughtAt', e.target.value)}
                      />
                    </Field>
                    <Field title="入手金额">
                      <input
                        className={control}
                        inputMode="decimal"
                        pattern="[0-9]{1,12}([.][0-9]{1,4})?"
                        placeholder="可留空"
                        value={fields.price}
                        onChange={(e) => change('price', e.target.value)}
                      />
                    </Field>
                    <Field title="币种">
                      <FigureSelect
                        value={fields.currency}
                        onChange={(e) => change('currency', e.target.value as ManualFields['currency'])}
                      >
                        {['CNY', 'JPY', 'HKD', 'USD', 'EUR', 'TWD'].map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </FigureSelect>
                    </Field>
                    <Field title="商品或订单链接（仅本人可见）" wide>
                      <input
                        className={control}
                        type="url"
                        maxLength={2048}
                        placeholder="https://"
                        value={fields.orderUrl}
                        onChange={(e) => change('orderUrl', e.target.value)}
                      />
                    </Field>
                    <Field title="私人备注" wide>
                      <textarea
                        className={control}
                        rows={2}
                        maxLength={2000}
                        value={fields.note}
                        onChange={(e) => change('note', e.target.value)}
                      />
                    </Field>
                  </div>
                </section>
                <label className="flex min-h-11 items-start gap-3 text-sm">
                  <input
                    className="mt-1 accent-primary"
                    type="checkbox"
                    checked={fields.published}
                    onChange={(e) => change('published', e.target.checked)}
                  />
                  <span>
                    在收藏页展示商品资料和照片
                    <small className="block text-muted-foreground">入手记录和订单链接始终仅本人可见。</small>
                  </span>
                </label>
              </fieldset>
            </div>
            <footer className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-border border-t bg-background px-5 py-3">
              <output className="mr-auto text-muted-foreground text-sm" aria-live="polite">
                {feedback}
              </output>
              {conflict ? (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <a
                    className="underline"
                    href={`/hpoi/admin?manual=1&entry=${draftId.current}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    在新标签查看已保存版本
                  </a>
                  <button type="button" disabled={busy} onClick={loadSavedVersion} className="min-h-11 rounded-lg border px-3">
                    放弃本页修改，载入已保存版本
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={busy || !dirty}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground text-sm disabled:opacity-55"
                >
                  <Icon
                    icon={busy ? 'ri:loader-4-line' : 'ri:save-line'}
                    className={busy ? 'animate-spin motion-reduce:animate-none' : ''}
                  />
                  {busy ? '正在保存…' : pendingSave ? '重新确认这次保存' : '保存藏品'}
                </button>
              )}
            </footer>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
