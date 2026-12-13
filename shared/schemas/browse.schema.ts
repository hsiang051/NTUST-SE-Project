import { z } from 'zod'
import { BROWSE_MAX_PAGE } from '../constants/browse'
import { BOOK_CATEGORIES, LISTING_PRICE_MAX, LISTING_PRICE_MIN } from '../constants/listing'
import type { BrowseSearchQuery } from '../types/browse'

const BlankOptionalQueryString = z.string()
  .transform(value => value.trim() ? value : undefined)
  .optional()

const KeywordSchema = BlankOptionalQueryString.pipe(
  z.string()
    .trim()
    .refine(value => !value.includes('\0'), '關鍵字不可含 NUL 字元')
    .refine(value => [...value].length <= 200, '關鍵字不可超過 200 字')
    .optional(),
)

const PriceSchema = BlankOptionalQueryString.pipe(
  z.string()
    .trim()
    .regex(/^\d+$/, '價格須為十進位整數')
    .transform(Number)
    .pipe(z.number().int().min(LISTING_PRICE_MIN).max(LISTING_PRICE_MAX))
    .optional(),
)

const PageSchema = z.string()
  .regex(/^\d+$/, '頁碼須為十進位正整數')
  .transform(Number)
  .pipe(z.number().int().min(1).max(BROWSE_MAX_PAGE))
  .default(1)

export const BrowseSearchQuerySchema = z.strictObject({
  q: KeywordSchema,
  category: BlankOptionalQueryString.pipe(z.enum(BOOK_CATEGORIES).optional()),
  minPrice: PriceSchema,
  maxPrice: PriceSchema,
  page: PageSchema,
})
  .refine(
    ({ minPrice, maxPrice }) => minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice,
    { path: ['maxPrice'], message: '最高價格不可低於最低價格' },
  )
  .transform(({ q, category, minPrice, maxPrice, page }): BrowseSearchQuery => ({
    page,
    ...(q !== undefined && { q }),
    ...(category !== undefined && { category }),
    ...(minPrice !== undefined && { minPrice }),
    ...(maxPrice !== undefined && { maxPrice }),
  }))

export const BookIdParamSchema = z.strictObject({
  id: z.uuid('書目 ID 格式不正確'),
})
