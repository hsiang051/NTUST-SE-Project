import { z } from 'zod'
import {
  BOOK_CATEGORIES,
  BOOK_TEXT_MAX_LENGTH,
  CONDITION_DESCRIPTION_MAX_LENGTH,
  LISTING_PHOTOS_MAX,
  LISTING_PHOTOS_MIN,
  LISTING_PRICE_MAX,
  LISTING_PRICE_MIN,
  UPLOAD_IMAGE_PATH_PATTERN,
} from '../constants/listing'
import type {
  BookInput,
  CreateListingInput,
  EditListingInput,
  IsbnLookupInput,
  ListingIdInput,
  RelistListingInput,
} from '../types/listing'
import { normalizeIsbn } from '../utils/isbn'
import { IsbnSchema } from './isbn.schema'

function codePointLength(value: string): number {
  return Array.from(value).length
}

function requiredBoundedText(label: string, max: number) {
  return z
    .string({ message: `${label}不可為空` })
    .trim()
    .superRefine((value, ctx) => {
      const length = codePointLength(value)
      if (length < 1) {
        ctx.addIssue({
          code: 'custom',
          message: `${label}不可為空`,
        })
      }
      else if (length > max) {
        ctx.addIssue({
          code: 'custom',
          message: `${label}不可超過 ${max} 字`,
        })
      }
    })
}

function optionalNullableBoundedText(label: string, max: number) {
  return z
    .union([z.string(), z.null()])
    .optional()
    .transform((value, ctx): string | null => {
      if (value === undefined || value === null) return null
      const trimmed = value.trim()
      if (!trimmed) return null
      if (codePointLength(trimmed) > max) {
        ctx.addIssue({
          code: 'custom',
          message: `${label}不可超過 ${max} 字`,
        })
        return z.NEVER
      }
      return trimmed
    })
}

const OptionalIsbnSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value, ctx): string | null => {
    if (value === undefined || value === null) return null
    const trimmed = value.trim()
    if (!trimmed) return null
    const normalized = normalizeIsbn(trimmed)
    if (normalized === null) {
      ctx.addIssue({
        code: 'custom',
        message: 'ISBN 格式或校驗碼無效，請輸入有效的 ISBN-10 或 ISBN-13',
      })
      return z.NEVER
    }
    return normalized
  })

const OptionalCoverUrlSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((value, ctx): string | null => {
    if (value === undefined || value === null) return null
    const trimmed = value.trim()
    if (!trimmed) return null
    let parsed: URL
    try {
      parsed = new URL(trimmed)
    }
    catch {
      ctx.addIssue({
        code: 'custom',
        message: '封面網址格式不正確',
      })
      return z.NEVER
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      ctx.addIssue({
        code: 'custom',
        message: '封面網址僅接受 HTTP 或 HTTPS 協定',
      })
      return z.NEVER
    }
    return trimmed
  })

const BookCategorySchema = z.enum(BOOK_CATEGORIES, {
  message: '請選擇有效的書籍分類',
})

const ListingPriceSchema = z
  .number({ message: '價格必須為整數' })
  .int('價格必須為整數')
  .min(LISTING_PRICE_MIN, `價格不可低於 ${LISTING_PRICE_MIN} 元`)
  .max(LISTING_PRICE_MAX, `價格不可超過 ${LISTING_PRICE_MAX} 元`)

const ConditionDescriptionSchema = requiredBoundedText('書況說明', CONDITION_DESCRIPTION_MAX_LENGTH)

const PhotoPathItemSchema = z
  .string({ message: '照片路徑格式不正確' })
  .trim()
  .regex(UPLOAD_IMAGE_PATH_PATTERN, '照片路徑格式不正確')

const PhotoPathsSchema = z
  .array(PhotoPathItemSchema, { message: '實拍照片須為陣列' })
  .min(LISTING_PHOTOS_MIN, `至少須提供 ${LISTING_PHOTOS_MIN} 張實拍照片`)
  .max(LISTING_PHOTOS_MAX, `最多僅可提供 ${LISTING_PHOTOS_MAX} 張實拍照片`)
  .superRefine((paths, ctx) => {
    if (new Set(paths).size !== paths.length) {
      ctx.addIssue({
        code: 'custom',
        message: '實拍照片路徑不可重複',
      })
    }
  })

const PhotoDeclarationTrueSchema = z.literal(true, {
  message: '須聲明照片為待售實體書實拍',
})

export const ListingIdSchema: z.ZodType<ListingIdInput> = z.strictObject({
  id: z.uuid('刊登 ID 格式不正確'),
})

export const IsbnLookupSchema: z.ZodType<IsbnLookupInput> = z.strictObject({
  isbn: IsbnSchema,
})

export const BookInputSchema: z.ZodType<BookInput> = z.strictObject({
  isbn: OptionalIsbnSchema,
  title: requiredBoundedText('書名', BOOK_TEXT_MAX_LENGTH),
  author: requiredBoundedText('作者', BOOK_TEXT_MAX_LENGTH),
  publisher: optionalNullableBoundedText('出版社', BOOK_TEXT_MAX_LENGTH),
  edition: optionalNullableBoundedText('版次', BOOK_TEXT_MAX_LENGTH),
  category: BookCategorySchema,
  coverUrl: OptionalCoverUrlSchema,
})

export const CreateListingSchema: z.ZodType<CreateListingInput> = z.strictObject({
  book: BookInputSchema,
  conditionDescription: ConditionDescriptionSchema,
  price: ListingPriceSchema,
  photoPaths: PhotoPathsSchema,
  photoDeclaration: PhotoDeclarationTrueSchema,
})

export const EditListingSchema: z.ZodType<EditListingInput> = z
  .strictObject({
    conditionDescription: ConditionDescriptionSchema.optional(),
    price: ListingPriceSchema.optional(),
    photoPaths: PhotoPathsSchema.optional(),
    photoDeclaration: z.literal(true, {
      message: '替換實拍照片時須勾選實拍聲明',
    }).optional(),
  })
  .superRefine((val, ctx) => {
    const hasUpdatableField = val.conditionDescription !== undefined
      || val.price !== undefined
      || val.photoPaths !== undefined

    if (!hasUpdatableField) {
      ctx.addIssue({
        code: 'custom',
        message: '至少須提供一項可更新欄位（書況、價格或照片）',
      })
      return
    }

    if (val.photoPaths !== undefined && val.photoDeclaration !== true) {
      ctx.addIssue({
        code: 'custom',
        path: ['photoDeclaration'],
        message: '替換實拍照片時須勾選實拍聲明',
      })
    }

    if (val.photoPaths === undefined && val.photoDeclaration !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['photoDeclaration'],
        message: '未替換照片時不可提供實拍聲明',
      })
    }
  })

export const RelistListingSchema: z.ZodType<RelistListingInput> = z.strictObject({
  inStockConfirmed: z.literal(true, {
    message: '須確認仍持有該實體書',
  }),
  conditionDescription: ConditionDescriptionSchema,
  price: ListingPriceSchema,
  photoPaths: PhotoPathsSchema,
  photoDeclaration: PhotoDeclarationTrueSchema,
})
