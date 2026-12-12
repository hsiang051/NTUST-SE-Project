import { z } from 'zod'
import { normalizeIsbn } from '../utils/isbn'

/**
 * Shared Zod 4 ISBN validation schema (DR-03, DR-10).
 * Validates ISBN-10 / ISBN-13 and transforms valid input into canonical 13-digit ISBN-13.
 */
export const IsbnSchema = z
  .string()
  .trim()
  .min(1, '請輸入 ISBN')
  .transform((value, ctx) => {
    const normalized = normalizeIsbn(value)
    if (normalized === null) {
      ctx.addIssue({
        code: 'custom',
        message: 'ISBN 格式或校驗碼無效，請輸入有效的 ISBN-10 或 ISBN-13',
      })
      return z.NEVER
    }
    return normalized
  })

export const IsbnFormSchema = z.object({
  isbn: IsbnSchema,
})

export type IsbnFormInput = z.input<typeof IsbnFormSchema>
export type IsbnFormOutput = z.output<typeof IsbnFormSchema>
