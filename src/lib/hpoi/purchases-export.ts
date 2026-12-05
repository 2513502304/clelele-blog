import type { ManualEntry } from './manual-schema';
import type { HpoiPurchase } from './purchases-schema';

const manualCurrencyLabels = { CNY: '人民币', JPY: '日元', HKD: '港币', USD: '美元', EUR: '欧元', TWD: '新台币' };

/** A ledger-only row. The prefixed ID is never used as an upstream figure or collection ID. */
export function manualPurchaseRow(entry: ManualEntry): HpoiPurchase {
  const id = `manual-${entry.id}`;
  return {
    figureId: id,
    collectionId: id,
    itemId: '',
    title: entry.title,
    state: entry.state,
    stateLabel: { buy: '已入', preorder: '预定', resell: '有过' }[entry.state],
    orderTime: entry.boughtAt || null,
    orderWay: entry.channel || null,
    orderMoney: entry.price || null,
    orderMoneyCurrency: entry.currency,
    currencyLabel: manualCurrencyLabels[entry.currency],
    orderForm: null,
    orderFormLabel: null,
    tags: null,
    comment: entry.note || null,
  };
}

/** Currency codes are authoritative. A label alone stays a distinct group when the source omits its code. */
export function purchaseCurrency(record: HpoiPurchase) {
  const code = record.orderMoneyCurrency?.trim().toUpperCase();
  if (code === 'RMB' || code === 'CNY') return 'code:rmb';
  if (code && Object.hasOwn(manualCurrencyLabels, code)) return `code:${code.toLowerCase()}`;
  return record.orderMoneyCurrency
    ? `code:${record.orderMoneyCurrency}`
    : record.currencyLabel
      ? `label:${record.currencyLabel}`
      : 'unknown';
}

/** Interest-only collection states do not represent an acquisition, even if Hpoi supplies default form values. */
export function isAcquisition(record: HpoiPurchase) {
  return record.state !== 'care' && record.state !== 'want';
}

/** Sum the original decimal strings at their highest precision within each month/currency pair. */
export function monthlyPurchases(records: HpoiPurchase[]) {
  const groups = new Map<
    string,
    {
      month: string;
      currency: string;
      amount: bigint;
      precision: number;
      priced: number;
      missing: number;
      records: HpoiPurchase[];
    }
  >();
  for (const record of records.filter(isAcquisition)) {
    const date = record.orderTime?.match(/^(\d{4})[-/年](\d{1,2})(?=[-/月\s]|$)/);
    const month = date && Number(date[2]) >= 1 && Number(date[2]) <= 12 ? date[1] + '-' + date[2].padStart(2, '0') : '';
    const key = month + '|' + purchaseCurrency(record);
    const group = groups.get(key) ?? {
      month,
      currency: record.currencyLabel || record.orderMoneyCurrency || '币种未填写',
      amount: BigInt(0),
      precision: 0,
      priced: 0,
      missing: 0,
      records: [],
    };
    // Keep the exact contributing rows so drill-down and CSV share the subtotal's grouping rules.
    group.records.push(record);
    if (record.orderMoney === null) group.missing++;
    else {
      const [whole, fraction = ''] = record.orderMoney.split('.');
      const precision = Math.max(group.precision, fraction.length);
      group.amount =
        group.amount * BigInt(10) ** BigInt(precision - group.precision) + BigInt(whole + fraction.padEnd(precision, '0'));
      group.precision = precision;
      group.priced++;
    }
    groups.set(key, group);
  }
  return [...groups.entries()]
    .sort(([aKey, a], [bKey, b]) => b.month.localeCompare(a.month) || aKey.localeCompare(bKey))
    .map(([key, g]) => {
      const digits = g.amount.toString().padStart(g.precision + 1, '0');
      const total = g.precision ? digits.slice(0, -g.precision) + '.' + digits.slice(-g.precision) : digits;
      return {
        key,
        month: g.month || '日期未填写',
        currency: g.currency,
        total: g.priced ? total : '—',
        priced: g.priced,
        missing: g.missing,
        records: g.records,
      };
    });
}

export function selectPurchases(records: HpoiPurchase[], currency: string, missingOnly: boolean) {
  return records.filter(
    (record) => (!currency || purchaseCurrency(record) === currency) && (!missingOnly || record.orderMoney === null),
  );
}

/** Quote every cell, preserving commas and newlines and keeping user-supplied spreadsheet formulas inert. */
export function purchaseCsv(records: HpoiPurchase[]) {
  const quoteCell = (value: string | null) => {
    const raw = value ?? '';
    const text = /^\s*[=+@-]|^[\t\r\n]/.test(raw) ? `'${raw}` : raw;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const rows = [
    [
      records.some((r) => r.figureId.startsWith('manual-')) ? '藏品编号' : 'Hpoi ID',
      '商品',
      '状态',
      '入手日期',
      '购买渠道',
      '金额',
      '币种代码',
      '币种',
      '购买方式',
      '标签',
      '备注',
    ],
    ...records.map((r) => [
      r.figureId,
      r.title,
      r.stateLabel || r.state,
      r.orderTime,
      r.orderWay,
      r.orderMoney,
      r.orderMoneyCurrency,
      r.currencyLabel,
      r.orderFormLabel || r.orderForm,
      r.tags,
      r.comment,
    ]),
  ];
  return `\uFEFF${rows.map((row) => row.map(quoteCell).join(',')).join('\r\n')}\r\n`;
}
