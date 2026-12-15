import { z } from 'zod'

const evidencePathsSchema = z.array(z.string().trim().min(1, '圖片路徑不可為空').max(300))
const hasUniquePaths = (paths: string[]) => new Set(paths).size === paths.length
const duplicatePathError = '不可傳入重複的圖片路徑'

export const CreateDisputeSchema = z.object({
  orderId: z.string().uuid('訂單編號格式不正確'),
  reason: z.literal('CONDITION_MISMATCH', { error: '爭議原因僅限「書況不符」' }),
  description: z.string().trim()
    .min(1, '請填寫爭議文字說明')
    .max(2000, '爭議說明不可超過 2,000 字'),
  evidencePhotoPaths: evidencePathsSchema
    .min(1, '提出爭議須至少上傳 1 張證據圖片')
    .max(10, '單次最多上傳 10 張證據圖片')
    .refine(hasUniquePaths, { error: duplicatePathError }),
}).strict()

export const SellerDisputeResponseSchema = z.object({
  response: z.string().trim()
    .min(1, '請填寫回應說明')
    .max(2000, '回應說明不可超過 2,000 字'),
  evidencePhotoPaths: evidencePathsSchema
    .max(10, '單次最多上傳 10 張證據圖片')
    .refine(hasUniquePaths, { error: duplicatePathError })
    .default([]),
}).strict()

export const AdjudicateDisputeSchema = z.object({
  ruling: z.enum(['BUYER_FAVORED', 'SELLER_FAVORED'], {
    error: '裁決結果僅限「買家有理」或「賣家有理」',
  }),
}).strict()

export const CreateReviewSchema = z.object({
  orderId: z.string().uuid('訂單編號格式不正確'),
  rating: z.number({ error: issue => issue.input === undefined ? '請選擇 1～5 顆星等' : undefined })
    .int('星等必須為 1～5 的整數')
    .min(1, '星等最低為 1 顆星')
    .max(5, '星等最高為 5 顆星'),
  comment: z.string().trim().max(500, '評價文字內容不可超過 500 字').optional(),
}).strict()

export const ListReviewsQuerySchema = z.object({
  userId: z.string().uuid('使用者編號格式不正確').optional(),
  orderId: z.string().uuid('訂單編號格式不正確').optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
}).strict().refine(query => Boolean(query.userId) !== Boolean(query.orderId), '請擇一指定 userId 或 orderId')

export const DisputeIdParamSchema = z.object({
  id: z.uuid('爭議編號格式不正確'),
})

export const DisputeOrderIdParamSchema = z.object({
  orderId: z.uuid('訂單編號格式不正確'),
})
