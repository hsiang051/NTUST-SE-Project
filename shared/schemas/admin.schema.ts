import { z } from 'zod'

const decimal = z.string().regex(/^[0-9]+$/).transform(Number).pipe(z.int().positive())
export const PageQuerySchema = z.strictObject({
  page: decimal.default(1),
  pageSize: decimal.pipe(z.number().max(50)).default(20),
}).refine(({ page, pageSize }) => Number.isSafeInteger((page - 1) * pageSize), {
  message: '分頁範圍過大',
})

export const IdParamSchema = z.uuid().toLowerCase()
export const EmptyBodySchema = z.strictObject({}).optional()
export const RecipientPiiContextSchema = z.discriminatedUnion('context', [
  z.strictObject({ context: z.literal('ORDER') }),
  z.strictObject({ context: z.literal('DISPUTE'), disputeId: IdParamSchema }),
])
export const AdjudicationBodySchema = z.strictObject({
  ruling: z.enum(['BUYER_FAVORED', 'SELLER_FAVORED']),
})
export const DeadlineKindSchema = z.enum(['ship', 'confirm', 'review'])
export const DeadlineHoursBodySchema = z.strictObject({
  hours: z.number().int().min(1).max(720),
})
