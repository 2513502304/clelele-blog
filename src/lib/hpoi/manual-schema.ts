import { z } from 'zod';

export const manualKinds = ['工作室 GK', '个人 GK', '3D 打印', '其他'] as const;
export const manualStates = { buy: '已入', preorder: '预定', resell: '有过' } as const;
export const maxPhotos = 6;
export const maxPhotoBytes = 8 * 1024 * 1024;
export const maxImportBytes = 24 * 1024 * 1024;
const optionalDate = z.union([z.literal(''), z.string().date()]);
export const photoKey = z.string().regex(/^[0-9a-f]{64}$/);
export const manualFields = z.object({
  title: z.string().trim().min(1).max(160),
  kind: z.enum(manualKinds),
  maker: z.string().trim().max(100),
  state: z.enum(['buy', 'preorder', 'resell']),
  scale: z.string().trim().max(40),
  description: z.string().trim().max(2000),
  published: z.boolean(),
  boughtAt: optionalDate,
  channel: z.string().trim().max(120),
  orderUrl: z
    .union([
      z.literal(''),
      z
        .string()
        .trim()
        .max(2048)
        .url()
        .regex(/^https?:\/\//i),
    ])
    .default(''),
  price: z.string().regex(/^(?:\d{1,12}(?:\.\d{1,4})?)?$/),
  currency: z.enum(['CNY', 'JPY', 'HKD', 'USD', 'EUR', 'TWD']),
  note: z.string().trim().max(2000),
});
export type ManualFields = z.infer<typeof manualFields>;
export const manualPhoto = z.object({ key: photoKey, width: z.number().int().positive(), height: z.number().int().positive() });
export const manualEntry = manualFields.extend({
  id: z.string().uuid(),
  revision: z.string().uuid(),
  photos: z.array(manualPhoto).max(maxPhotos),
});
export type ManualEntry = z.infer<typeof manualEntry>;
export const manualSubmission = manualFields.extend({
  id: z.string().uuid(),
  baseRevision: z.string().uuid().nullable(),
  keep: z.array(photoKey).max(maxPhotos),
});
export type ManualSubmission = z.infer<typeof manualSubmission>;

export function freshManualFields(): ManualFields {
  return {
    title: '',
    kind: '工作室 GK',
    maker: '',
    state: 'buy',
    scale: '',
    description: '',
    published: false,
    boughtAt: '',
    channel: '',
    orderUrl: '',
    price: '',
    currency: 'CNY',
    note: '',
  };
}

/** Whitelist the fields shared with visitors; purchase information always stays in the owner projection. */
export function publicManualFigure({ id, title, kind, state, maker, scale, description, photos }: ManualEntry) {
  return { id, title, kind, state, maker, scale, description, photos };
}
export type ManualFigure = ReturnType<typeof publicManualFigure>;
