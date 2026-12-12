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

interface CreateReviewInput {
  orderId: string
  rating: number
  comment?: string
}

interface ListReviewsQuery {
  userId?: string
  orderId?: string
  page: number
  pageSize: number
}

export const CreateReviewSchema = z.unknown().transform<CreateReviewInput>(() => {
  throw new Error('CreateReviewSchema is not implemented')
})

export const ListReviewsQuerySchema = z.unknown().transform<ListReviewsQuery>(() => {
  throw new Error('ListReviewsQuerySchema is not implemented')
})
