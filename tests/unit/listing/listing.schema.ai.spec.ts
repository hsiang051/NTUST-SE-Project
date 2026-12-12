/**
 * [FR-006][FR-007][BR-010][UT-LST-03] ISBN check-digit validation and canonical ISBN-13 normalization.
 * [FR-005][FR-007][BR-001][UT-LST-05] Manual book metadata, price, and condition description bounds.
 * [FR-005][FR-008][UT-LST-06] Listing photo count, uniqueness, declaration, and replacement rules.
 */
import { describe, expect, it } from 'vitest'
import {
  BOOK_CATEGORIES,
  BOOK_TEXT_MAX_LENGTH,
  CONDITION_DESCRIPTION_MAX_LENGTH,
  LISTING_PHOTOS_MAX,
  LISTING_PRICE_MAX,
  LISTING_PRICE_MIN,
} from '#shared/constants/listing'
import {
  BookInputSchema,
  CreateListingSchema,
  EditListingSchema,
  IsbnLookupSchema,
  ListingIdSchema,
  RelistListingSchema,
} from '#shared/schemas/listing.schema'

const OWNER_UUID = '11111111-1111-4111-8111-111111111111'

function makeUploadPath(
  index: number,
  options: { purpose?: 'listing_photo' | 'dispute_evidence'; ext?: 'jpg' | 'png' | 'webp' } = {},
): string {
  const purpose = options.purpose ?? 'listing_photo'
  const ext = options.ext ?? 'jpg'
  const suffix = String(index).padStart(12, '0')
  return `${purpose}/${OWNER_UUID}/22222222-2222-4222-8222-${suffix}.${ext}`
}

function withoutKey(obj: Record<string, unknown>, omittedKey: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([key]) => key !== omittedKey))
}

function validBookInput(overrides: Record<string, unknown> = {}) {
  return {
    isbn: '9780804429573',
    title: '測試書甲',
    author: '作者甲',
    publisher: '測試出版社',
    edition: '初版',
    category: 'COMPUTER_IT',
    coverUrl: 'https://example.test/cover.jpg',
    ...overrides,
  }
}

function validCreateInput(overrides: Record<string, unknown> = {}) {
  return {
    book: validBookInput(),
    conditionDescription: '封面折痕',
    price: 250,
    photoPaths: [makeUploadPath(1)],
    photoDeclaration: true,
    ...overrides,
  }
}

function validRelistInput(overrides: Record<string, unknown> = {}) {
  return {
    inStockConfirmed: true,
    conditionDescription: '重新確認書況：書角微磨損',
    price: 250,
    photoPaths: [makeUploadPath(1)],
    photoDeclaration: true,
    ...overrides,
  }
}

describe('[FR-006][FR-007][BR-010][UT-LST-03] ISBN 校驗與等價表示', () => {
  it.each([
    ['0-8044-2957-X', '9780804429573'],
    ['9780804429573', '9780804429573'],
    ['979-10-90636-07-1', '9791090636071'],
  ])('[FR-006][FR-007][BR-010][UT-LST-03] 查詢與書目欄位均將 %s 正規化為 %s', (rawIsbn, expectedIsbn13) => {
    expect(IsbnLookupSchema.parse({ isbn: rawIsbn })).toStrictEqual({ isbn: expectedIsbn13 })
    expect(BookInputSchema.parse(validBookInput({ isbn: rawIsbn })).isbn).toBe(expectedIsbn13)
  })

  it('[FR-006][FR-007][BR-010][UT-LST-03] 查詢與書目欄位皆拒絕錯誤校驗碼 9780804429574', () => {
    const lookupResult = IsbnLookupSchema.safeParse({ isbn: '9780804429574' })
    expect(lookupResult.success).toBe(false)
    if (!lookupResult.success) {
      expect(lookupResult.error.issues).toContainEqual(expect.objectContaining({ path: ['isbn'] }))
    }

    const bookResult = BookInputSchema.safeParse(validBookInput({ isbn: '9780804429574' }))
    expect(bookResult.success).toBe(false)
    if (!bookResult.success) {
      expect(bookResult.error.issues).toContainEqual(expect.objectContaining({ path: ['isbn'] }))
    }
  })

  it.each(['', '   '])(
    '[FR-006][UT-LST-03] 查詢端點拒絕空白 ISBN（%j）',
    (blankIsbn) => {
      const result = IsbnLookupSchema.safeParse({ isbn: blankIsbn })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues).toContainEqual(expect.objectContaining({ path: ['isbn'] }))
      }
    },
  )

  it.each([undefined, null, '', '   '])(
    '[FR-007][BR-010][UT-LST-03] 書目選填 ISBN 接受空值（%j）並正規化為 null',
    (emptyIsbn) => {
      const input = validBookInput()
      if (emptyIsbn === undefined) {
        delete (input as Record<string, unknown>).isbn
      }
      else {
        input.isbn = emptyIsbn
      }
      expect(BookInputSchema.parse(input).isbn).toBeNull()
    },
  )
})

describe('[FR-005][FR-007][BR-001][UT-LST-05] 手填書目、價格及書況上下限', () => {
  it.each(BOOK_CATEGORIES)(
    '[FR-007][UT-LST-05] 接受預設分類白名單：%s',
    (category) => {
      const parsed = BookInputSchema.parse(validBookInput({ category }))
      expect(parsed.category).toBe(category)
    },
  )

  it.each([
    ['未知分類', 'UNKNOWN'],
    ['缺少分類', undefined],
  ])('[FR-007][UT-LST-05] 拒絕%s並標示 category 欄位', (_, category) => {
    const input = validBookInput()
    if (category === undefined) {
      delete (input as Record<string, unknown>).category
    }
    else {
      input.category = category
    }
    const result = BookInputSchema.safeParse(input)
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues).toContainEqual(expect.objectContaining({ path: ['category'] }))
    }
  })

  it.each(['title', 'author'] as const)(
    '[FR-007][UT-LST-05] %s 接受修剪後 1～200 個 Unicode 字元（含 emoji）並拒絕空白、缺欄或 201 字',
    (field) => {
      const maxCodePoints = `${'書'.repeat(BOOK_TEXT_MAX_LENGTH - 1)}📚`
      expect(Array.from(maxCodePoints).length).toBe(BOOK_TEXT_MAX_LENGTH)

      expect(BookInputSchema.parse(validBookInput({ [field]: `  ${maxCodePoints}  ` }))[field]).toBe(maxCodePoints)
      expect(BookInputSchema.parse(validBookInput({ [field]: '  書  ' }))[field]).toBe('書')

      for (const badValue of ['   ', `${'書'.repeat(BOOK_TEXT_MAX_LENGTH)}📚`, undefined]) {
        const input = badValue === undefined
          ? withoutKey(validBookInput(), field)
          : validBookInput({ [field]: badValue })
        const result = BookInputSchema.safeParse(input)
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.issues).toContainEqual(expect.objectContaining({ path: [field] }))
        }
      }
    },
  )

  it.each(['publisher', 'edition'] as const)(
    '[FR-007][UT-LST-05] 選填 %s 空值轉 null、接受 200 個 Unicode 字元並拒絕 201 字',
    (field) => {
      for (const emptyValue of [undefined, null, '   ']) {
        const input = emptyValue === undefined
          ? withoutKey(validBookInput(), field)
          : validBookInput({ [field]: emptyValue })
        expect(BookInputSchema.parse(input)[field]).toBeNull()
      }

      const maxCodePoints = `${'版'.repeat(BOOK_TEXT_MAX_LENGTH - 1)}📚`
      expect(BookInputSchema.parse(validBookInput({ [field]: ` ${maxCodePoints} ` }))[field]).toBe(maxCodePoints)

      const overResult = BookInputSchema.safeParse(
        validBookInput({ [field]: `${'版'.repeat(BOOK_TEXT_MAX_LENGTH)}📚` }),
      )
      expect(overResult.success).toBe(false)
      if (!overResult.success) {
        expect(overResult.error.issues).toContainEqual(expect.objectContaining({ path: [field] }))
      }
    },
  )

  it('[FR-007][UT-LST-05] 選填 coverUrl 空值轉 null，僅接受 HTTP(S) URL', () => {
    for (const emptyValue of [undefined, null, '   ']) {
      const input = validBookInput()
      if (emptyValue === undefined) {
        delete (input as Record<string, unknown>).coverUrl
      }
      else {
        input.coverUrl = emptyValue
      }
      expect(BookInputSchema.parse(input).coverUrl).toBeNull()
    }

    expect(BookInputSchema.parse(validBookInput({ coverUrl: ' https://example.test/cover.jpg ' })).coverUrl)
      .toBe('https://example.test/cover.jpg')
    expect(BookInputSchema.parse(validBookInput({ coverUrl: 'http://example.test/cover.png' })).coverUrl)
      .toBe('http://example.test/cover.png')

    for (const badUrl of ['ftp://example.test/cover.jpg', 'javascript:alert(1)', 'not-a-url']) {
      const result = BookInputSchema.safeParse(validBookInput({ coverUrl: badUrl }))
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues).toContainEqual(expect.objectContaining({ path: ['coverUrl'] }))
      }
    }
  })

  it('[FR-005][BR-001][UT-LST-05] 價格僅接受整數 1～100,000（含端點）', () => {
    expect(CreateListingSchema.parse(validCreateInput({ price: LISTING_PRICE_MIN })).price).toBe(1)
    expect(CreateListingSchema.parse(validCreateInput({ price: LISTING_PRICE_MAX })).price).toBe(100_000)

    for (const badPrice of [0, 100_001, 1.5, '250', undefined]) {
      const input = validCreateInput()
      if (badPrice === undefined) {
        delete (input as Record<string, unknown>).price
      }
      else {
        input.price = badPrice
      }
      const result = CreateListingSchema.safeParse(input)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues).toContainEqual(expect.objectContaining({ path: ['price'] }))
      }
    }
  })

  it('[FR-005][UT-LST-05] 書況說明接受修剪後 1 與 2,000 個 Unicode 字元（含 emoji）並拒絕空白、缺欄或 2,001 字', () => {
    const maxCondition = `${'況'.repeat(CONDITION_DESCRIPTION_MAX_LENGTH - 1)}📚`
    expect(Array.from(maxCondition).length).toBe(CONDITION_DESCRIPTION_MAX_LENGTH)

    expect(CreateListingSchema.parse(validCreateInput({ conditionDescription: '  近全新  ' })).conditionDescription)
      .toBe('近全新')
    expect(CreateListingSchema.parse(validCreateInput({ conditionDescription: `  ${maxCondition}  ` })).conditionDescription)
      .toBe(maxCondition)

    for (const badCondition of ['   ', `${'況'.repeat(CONDITION_DESCRIPTION_MAX_LENGTH)}📚`, undefined]) {
      const input = validCreateInput()
      if (badCondition === undefined) {
        delete (input as Record<string, unknown>).conditionDescription
      }
      else {
        input.conditionDescription = badCondition
      }
      const result = CreateListingSchema.safeParse(input)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues).toContainEqual(expect.objectContaining({ path: ['conditionDescription'] }))
      }
    }
  })

  it('[FR-005][UT-LST-05] 嚴格拒絕額外未知鍵與無效 Listing UUID', () => {
    for (const extraKey of ['sellerId', 'actorId', 'status']) {
      const result = CreateListingSchema.safeParse(validCreateInput({ [extraKey]: 'tampered' }))
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues).toContainEqual(expect.objectContaining({
          code: 'unrecognized_keys',
          keys: [extraKey],
        }))
      }
    }

    const extraBookResult = BookInputSchema.safeParse(validBookInput({ extraField: 'nope' }))
    expect(extraBookResult.success).toBe(false)
    if (!extraBookResult.success) {
      expect(extraBookResult.error.issues).toContainEqual(expect.objectContaining({
        code: 'unrecognized_keys',
        keys: ['extraField'],
      }))
    }

    expect(ListingIdSchema.parse({ id: OWNER_UUID })).toStrictEqual({ id: OWNER_UUID })
    const badId = ListingIdSchema.safeParse({ id: 'not-a-uuid' })
    expect(badId.success).toBe(false)
    if (!badId.success) {
      expect(badId.error.issues).toContainEqual(expect.objectContaining({ path: ['id'] }))
    }
  })
})

describe('[FR-005][FR-008][UT-LST-06] 實拍數量、聲明與替換', () => {
  it('[FR-008][UT-LST-06] 建立與重新上架接受 1 與 5 張互異照片且 photoDeclaration=true 並保留順序', () => {
    const onePhoto = [makeUploadPath(1, { ext: 'jpg' })]
    const fivePhotos = [
      makeUploadPath(1, { ext: 'jpg' }),
      makeUploadPath(2, { ext: 'png' }),
      makeUploadPath(3, { ext: 'webp' }),
      makeUploadPath(4, { ext: 'jpg' }),
      makeUploadPath(5, { ext: 'png' }),
    ]
    expect(fivePhotos).toHaveLength(LISTING_PHOTOS_MAX)

    expect(CreateListingSchema.parse(validCreateInput({ photoPaths: onePhoto })).photoPaths).toStrictEqual(onePhoto)
    expect(CreateListingSchema.parse(validCreateInput({ photoPaths: fivePhotos })).photoPaths).toStrictEqual(fivePhotos)

    expect(RelistListingSchema.parse(validRelistInput({ photoPaths: onePhoto })).photoPaths).toStrictEqual(onePhoto)
    expect(RelistListingSchema.parse(validRelistInput({ photoPaths: fivePhotos })).photoPaths).toStrictEqual(fivePhotos)
  })

  it('[FR-008][UT-LST-06] 建立與重新上架接受共用上傳格式的跨用途形狀路徑（交由 Service 回 403）', () => {
    const crossPurposePath = [makeUploadPath(1, { purpose: 'dispute_evidence', ext: 'webp' })]
    expect(CreateListingSchema.parse(validCreateInput({ photoPaths: crossPurposePath })).photoPaths)
      .toStrictEqual(crossPurposePath)
    expect(RelistListingSchema.parse(validRelistInput({ photoPaths: crossPurposePath })).photoPaths)
      .toStrictEqual(crossPurposePath)
  })

  it.each([
    ['0 張照片', []],
    ['6 張照片', Array.from({ length: 6 }, (_, i) => makeUploadPath(i + 1))],
    ['重複路徑', [makeUploadPath(1), makeUploadPath(1)]],
    ['修剪空白後重複路徑', [makeUploadPath(1), ` ${makeUploadPath(1)} `]],
    ['路徑穿越 ../', ['../secret.jpg']],
    ['前導斜線 /', [`/${makeUploadPath(1)}`]],
    ['查詢字串 ?a=1', [`${makeUploadPath(1)}?a=1`]],
    ['不支援副檔名 .gif', [makeUploadPath(1).replace('.jpg', '.gif')]],
  ])('[FR-008][UT-LST-06] 建立與重新上架拒絕 %s 並標示 photoPaths 欄位', (_, photoPaths) => {
    const createResult = CreateListingSchema.safeParse(validCreateInput({ photoPaths }))
    expect(createResult.success).toBe(false)
    if (!createResult.success) {
      expect(createResult.error.issues.some(issue => issue.path[0] === 'photoPaths')).toBe(true)
    }

    const relistResult = RelistListingSchema.safeParse(validRelistInput({ photoPaths }))
    expect(relistResult.success).toBe(false)
    if (!relistResult.success) {
      expect(relistResult.error.issues.some(issue => issue.path[0] === 'photoPaths')).toBe(true)
    }
  })

  it('[FR-008][UT-LST-06] 缺少聲明、photoDeclaration=false 或重新上架缺少庫存確認皆拒絕', () => {
    for (const declaration of [false, undefined]) {
      const createInput = validCreateInput()
      const relistInput = validRelistInput()
      if (declaration === undefined) {
        delete (createInput as Record<string, unknown>).photoDeclaration
        delete (relistInput as Record<string, unknown>).photoDeclaration
      }
      else {
        createInput.photoDeclaration = false
        relistInput.photoDeclaration = false
      }

      const createResult = CreateListingSchema.safeParse(createInput)
      expect(createResult.success).toBe(false)
      if (!createResult.success) {
        expect(createResult.error.issues).toContainEqual(expect.objectContaining({ path: ['photoDeclaration'] }))
      }

      const relistResult = RelistListingSchema.safeParse(relistInput)
      expect(relistResult.success).toBe(false)
      if (!relistResult.success) {
        expect(relistResult.error.issues).toContainEqual(expect.objectContaining({ path: ['photoDeclaration'] }))
      }
    }

    for (const confirmed of [false, undefined]) {
      const relistInput = validRelistInput()
      if (confirmed === undefined) {
        delete (relistInput as Record<string, unknown>).inStockConfirmed
      }
      else {
        relistInput.inStockConfirmed = false
      }
      const result = RelistListingSchema.safeParse(relistInput)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues).toContainEqual(expect.objectContaining({ path: ['inStockConfirmed'] }))
      }
    }
  })

  it('[FR-005][FR-008][UT-LST-06] 編輯替換照片須同送 photoDeclaration=true；只改價格可保留舊聲明且不可夾帶聲明', () => {
    const newPhotos = [makeUploadPath(2, { ext: 'png' })]
    expect(EditListingSchema.parse({ photoPaths: newPhotos, photoDeclaration: true })).toStrictEqual({
      photoPaths: newPhotos,
      photoDeclaration: true,
    })

    for (const badDecl of [undefined, false]) {
      const payload: Record<string, unknown> = { photoPaths: newPhotos }
      if (badDecl !== undefined) payload.photoDeclaration = badDecl
      const result = EditListingSchema.safeParse(payload)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues).toContainEqual(expect.objectContaining({ path: ['photoDeclaration'] }))
      }
    }

    expect(EditListingSchema.parse({ price: 300 })).toStrictEqual({ price: 300 })

    for (const unexpectedDecl of [true, false]) {
      const result = EditListingSchema.safeParse({ price: 300, photoDeclaration: unexpectedDecl })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues).toContainEqual(expect.objectContaining({ path: ['photoDeclaration'] }))
      }
    }

    const emptyResult = EditListingSchema.safeParse({})
    expect(emptyResult.success).toBe(false)
    if (!emptyResult.success) {
      expect(emptyResult.error.issues).toContainEqual(
        expect.objectContaining({ message: expect.stringMatching(/至少/) }),
      )
    }
  })
})
