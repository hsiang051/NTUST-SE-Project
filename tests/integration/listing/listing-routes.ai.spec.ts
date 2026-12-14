/**
 * [FR-006][FR-007][FR-008][NFR-005][NFR-007][INT-LST-02] Listing and book ISBN HTTP route handlers, auth guards, Zod schemas, and error sanitization.
 * Exercises real Nitro route handlers, auth guards, Zod schemas, ListingService, and sendHttpError with injected repository and shared-infra stubs.
 * Live PostgreSQL concurrency, RLS, and RPC constraints are verified separately in the database integration specs.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError, ERROR_CODES } from '#shared/constants/error-codes'
import { ISBN_NOT_FOUND_MESSAGE } from '#shared/constants/listing'
import type { AuthContext } from '#shared/types/auth'
import type { BookDto, ListingDto, ListingStatus } from '#shared/types/listing'
import type { ListingRecord, ListingRepository } from '~~/server/modules/listing/listing.ports'
import type { ExternalBookClient } from '~~/server/modules/shared-infra/external-book.client'
import type { ImageUploadService } from '~~/server/modules/shared-infra/image-upload.service'
import { createListingError } from '~~/server/modules/listing/listing.errors'

const { getInfra, createListingRepository } = vi.hoisted(() => ({
  getInfra: vi.fn(),
  createListingRepository: vi.fn(),
}))

vi.mock('~~/server/modules/shared-infra/container', () => ({ getInfra }))
vi.mock('~~/server/modules/listing/listing.repository', () => ({ createListingRepository }))

const SELLER_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222'
const BOOK_ID = '44444444-4444-4444-8444-444444444444'
const LISTING_ID = '55555555-5555-4555-8555-555555555555'
const REQUEST_ID = 'req_listing_route_test'
const SUPABASE_URL = 'https://supabase.example.test'

const PHOTO_PATH_1 = `listing_photo/${SELLER_ID}/aaaaaaaa-aaaa-4aaa-8aaa-000000000001.jpg`
const PHOTO_PATH_2 = `listing_photo/${SELLER_ID}/aaaaaaaa-aaaa-4aaa-8aaa-000000000002.png`
const CREATED_AT = '2026-12-12T00:00:00.000Z'
const UPDATED_AT = '2026-12-12T01:00:00.000Z'

const verifiedSeller: AuthContext = {
  userId: SELLER_ID,
  email: 'seller@example.test',
  role: 'MEMBER',
  isEmailVerified: true,
  isActive: true,
}
const unverifiedSeller: AuthContext = { ...verifiedSeller, isEmailVerified: false }
const suspendedSeller: AuthContext = { ...verifiedSeller, isActive: false }
const otherUser: AuthContext = { ...verifiedSeller, userId: OTHER_USER_ID, email: 'other@example.test' }

const readBodyMock = vi.fn()
const getQueryMock = vi.fn()
const getRouterParamMock = vi.fn()
const setResponseStatusMock = vi.fn()
const setResponseHeaderMock = vi.fn()

let getBookByIsbn: typeof import('~~/server/api/books/isbn.get').default
let getListings: typeof import('~~/server/api/listings/index.get').default
let postListing: typeof import('~~/server/api/listings/index.post').default
let getListing: typeof import('~~/server/api/listings/[id]/index.get').default
let patchListing: typeof import('~~/server/api/listings/[id]/index.patch').default
let postDelist: typeof import('~~/server/api/listings/[id]/delist.post').default
let postRelist: typeof import('~~/server/api/listings/[id]/relist.post').default

let repository: { [K in keyof ListingRepository]: ReturnType<typeof vi.fn<ListingRepository[K]>> }
let bookClient: { lookupByIsbn: ReturnType<typeof vi.fn<ExternalBookClient['lookupByIsbn']>> }
let imageUpload: { verifyOwnedImages: ReturnType<typeof vi.fn<ImageUploadService['verifyOwnedImages']>> }

function photoUrl(path: string): string {
  return `${SUPABASE_URL}/storage/v1/object/public/listing-photos/${path}`
}

function makeBook(overrides: Partial<BookDto> = {}): BookDto {
  return {
    id: BOOK_ID,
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

function makeRecord(overrides: Partial<ListingRecord> = {}): ListingRecord {
  return {
    id: LISTING_ID,
    book: makeBook(),
    sellerId: SELLER_ID,
    price: 250,
    conditionDescription: '封面折痕',
    status: 'ACTIVE',
    photoDeclaration: true,
    photoPaths: [PHOTO_PATH_1],
    createdAt: CREATED_AT,
    updatedAt: UPDATED_AT,
    ...overrides,
  }
}

function makeEvent(auth: AuthContext | null) {
  return {
    context: {
      auth,
      requestId: REQUEST_ID,
    },
  } as Parameters<typeof postListing>[0]
}

function createMockRepository(): { [K in keyof ListingRepository]: ReturnType<typeof vi.fn<ListingRepository[K]>> } {
  return {
    findOwnedListings: vi.fn<ListingRepository['findOwnedListings']>().mockResolvedValue([makeRecord()]),
    findOwnedListing: vi.fn<ListingRepository['findOwnedListing']>().mockResolvedValue(makeRecord()),
    createListing: vi.fn<ListingRepository['createListing']>().mockResolvedValue(makeRecord()),
    editListing: vi.fn<ListingRepository['editListing']>().mockResolvedValue(makeRecord()),
    delistListing: vi.fn<ListingRepository['delistListing']>().mockResolvedValue(makeRecord({ status: 'INACTIVE' })),
    relistListing: vi.fn<ListingRepository['relistListing']>().mockResolvedValue(makeRecord({ status: 'ACTIVE' })),
    countListingsBySeller: vi.fn<ListingRepository['countListingsBySeller']>().mockResolvedValue(1),
    listListingsForAdmin: vi.fn<ListingRepository['listListingsForAdmin']>(),
    findListingForAdmin: vi.fn<ListingRepository['findListingForAdmin']>(),
    forceDelistForAdmin: vi.fn<ListingRepository['forceDelistForAdmin']>(),
  }
}

const validCreateBody = {
  book: {
    isbn: '0-8044-2957-X',
    title: '測試書甲',
    author: '作者甲',
    publisher: '測試出版社',
    edition: '初版',
    category: 'COMPUTER_IT' as const,
    coverUrl: 'https://example.test/cover.jpg',
  },
  conditionDescription: '封面折痕',
  price: 250,
  photoPaths: [PHOTO_PATH_1],
  photoDeclaration: true as const,
}

const validRelistBody = {
  inStockConfirmed: true as const,
  conditionDescription: '重新確認書況',
  price: 280,
  photoPaths: [PHOTO_PATH_1],
  photoDeclaration: true as const,
}

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', <T>(handler: T) => handler)
  vi.stubGlobal('readBody', readBodyMock)
  vi.stubGlobal('getQuery', getQueryMock)
  vi.stubGlobal('getRouterParam', getRouterParamMock)
  vi.stubGlobal('setResponseStatus', setResponseStatusMock)
  vi.stubGlobal('setResponseHeader', setResponseHeaderMock)
  vi.stubGlobal('useRuntimeConfig', () => ({
    public: {
      supabase: {
        url: SUPABASE_URL,
      },
    },
  }))

  getBookByIsbn = (await import('~~/server/api/books/isbn.get')).default
  getListings = (await import('~~/server/api/listings/index.get')).default
  postListing = (await import('~~/server/api/listings/index.post')).default
  getListing = (await import('~~/server/api/listings/[id]/index.get')).default
  patchListing = (await import('~~/server/api/listings/[id]/index.patch')).default
  postDelist = (await import('~~/server/api/listings/[id]/delist.post')).default
  postRelist = (await import('~~/server/api/listings/[id]/relist.post')).default
})

beforeEach(() => {
  vi.resetAllMocks()
  repository = createMockRepository()
  bookClient = {
    lookupByIsbn: vi.fn<ExternalBookClient['lookupByIsbn']>().mockResolvedValue({
      isbn: '9780804429573',
      title: '測試書甲',
      author: '作者甲',
      publisher: '測試出版社',
      coverUrl: 'https://example.test/cover.jpg',
      source: 'GOOGLE_BOOKS',
    }),
  }
  imageUpload = {
    verifyOwnedImages: vi.fn<ImageUploadService['verifyOwnedImages']>(async ({ paths }) =>
      paths.map(path => ({
        bucket: 'listing-photos',
        path,
        publicUrl: photoUrl(path),
      })),
    ),
  }

  getInfra.mockResolvedValue({
    clients: {},
    bookClient,
    imageUpload,
  })
  createListingRepository.mockReturnValue(repository)
  getRouterParamMock.mockReturnValue(LISTING_ID)
  getQueryMock.mockReturnValue({})
  readBodyMock.mockResolvedValue({})
})

afterAll(() => {
  vi.unstubAllGlobals()
})

describe('[FR-006][NFR-005] GET /api/books/isbn', () => {
  it.each([
    { label: '匿名訪客', auth: null, http: 401, code: ERROR_CODES.UNAUTHORIZED },
    { label: '未驗證 Email', auth: unverifiedSeller, http: 403, code: ERROR_CODES.EMAIL_NOT_VERIFIED },
    { label: '停用帳號', auth: suspendedSeller, http: 403, code: ERROR_CODES.ACCOUNT_SUSPENDED },
  ])('[FR-006][NFR-005] 拒絕$label查詢 ISBN 並回傳 $http $code', async ({ auth, http, code }) => {
    const res = await getBookByIsbn(makeEvent(auth))

    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), http)
    expect(res).toMatchObject({ error: { code, requestId: REQUEST_ID } })
    expect(bookClient.lookupByIsbn).not.toHaveBeenCalled()
  })

  it.each([
    {},
    { isbn: 'invalid-isbn' },
    { isbn: ['9780804429573', '9780804429574'] },
    { isbn: '9780804429573', extra: '1' },
  ])('[FR-006][NFR-005] 拒絕非法查詢參數 %j 回 400 VALIDATION_ERROR', async (query) => {
    getQueryMock.mockReturnValueOnce(query)

    const res = await getBookByIsbn(makeEvent(verifiedSeller))

    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 400)
    expect(res).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })
    expect(bookClient.lookupByIsbn).not.toHaveBeenCalled()
  })

  it('[FR-006] 正規化 ISBN-10 命中外部書目並回傳候選與 no-store 標頭', async () => {
    getQueryMock.mockReturnValueOnce({ isbn: '0-8044-2957-X' })

    const res = await getBookByIsbn(makeEvent(verifiedSeller))

    expect(setResponseHeaderMock).toHaveBeenCalledWith(expect.anything(), 'Cache-Control', 'private, no-store')
    expect(bookClient.lookupByIsbn).toHaveBeenCalledExactlyOnceWith('9780804429573')
    expect(res).toStrictEqual({
      found: true,
      book: {
        title: '測試書甲',
        author: '作者甲',
        publisher: '測試出版社',
        coverUrl: 'https://example.test/cover.jpg',
      },
    })
  })

  it('[FR-006] 查無或外部降級時回傳 200 found=false 與手動填寫提示', async () => {
    getQueryMock.mockReturnValueOnce({ isbn: '979-10-90636-07-1' })
    bookClient.lookupByIsbn.mockResolvedValueOnce(null)

    const res = await getBookByIsbn(makeEvent(verifiedSeller))

    expect(bookClient.lookupByIsbn).toHaveBeenCalledExactlyOnceWith('9791090636071')
    expect(res).toStrictEqual({
      found: false,
      message: ISBN_NOT_FOUND_MESSAGE,
    })
  })
})

describe('[FR-005][NFR-005][INT-LST-02] GET /api/listings 與 GET /api/listings/:id', () => {
  it.each([
    { label: '匿名訪客', auth: null, http: 401, code: ERROR_CODES.UNAUTHORIZED },
    { label: '停用帳號', auth: suspendedSeller, http: 403, code: ERROR_CODES.ACCOUNT_SUSPENDED },
  ])('[NFR-005][INT-LST-02] GET /api/listings 拒絕$label並回傳 $http $code', async ({ auth, http, code }) => {
    const res = await getListings(makeEvent(auth))

    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), http)
    expect(res).toMatchObject({ error: { code } })
    expect(repository.findOwnedListings).not.toHaveBeenCalled()
  })

  it('[FR-005][INT-LST-02] 已登入會員（含未驗證）取得本人刊登清單與公開照片網址', async () => {
    const res = await getListings(makeEvent(unverifiedSeller)) as ListingDto[]

    expect(setResponseHeaderMock).toHaveBeenCalledWith(expect.anything(), 'Cache-Control', 'private, no-store')
    expect(repository.findOwnedListings).toHaveBeenCalledExactlyOnceWith(SELLER_ID)
    expect(res).toHaveLength(1)
    expect(res[0]).toMatchObject({
      id: LISTING_ID,
      photos: [{ path: PHOTO_PATH_1, url: photoUrl(PHOTO_PATH_1) }],
    })
  })

  it('[FR-005][NFR-005][INT-LST-02] GET /api/listings/:id 拒絕未登入、停用、非法 UUID、查無與他人刊登', async () => {
    const unauthRes = await getListing(makeEvent(null))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 401)
    expect(unauthRes).toMatchObject({ error: { code: ERROR_CODES.UNAUTHORIZED } })

    const suspendedRes = await getListing(makeEvent(suspendedSeller))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 403)
    expect(suspendedRes).toMatchObject({ error: { code: ERROR_CODES.ACCOUNT_SUSPENDED } })

    getRouterParamMock.mockReturnValueOnce('not-a-uuid')
    const invalidRes = await getListing(makeEvent(verifiedSeller))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 400)
    expect(invalidRes).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })
    expect(repository.findOwnedListing).not.toHaveBeenCalled()

    repository.findOwnedListing.mockResolvedValueOnce(null)
    const missingRes = await getListing(makeEvent(otherUser))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 404)
    expect(missingRes).toMatchObject({ error: { code: ERROR_CODES.NOT_FOUND, message: '找不到刊登' } })

    repository.findOwnedListing.mockResolvedValueOnce(makeRecord({ sellerId: SELLER_ID }))
    const otherOwnerRes = await getListing(makeEvent(otherUser))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 404)
    expect(otherOwnerRes).toMatchObject({ error: { code: ERROR_CODES.NOT_FOUND, message: '找不到刊登' } })
  })

  it('[FR-005][INT-LST-02] GET /api/listings/:id 本人可讀取各狀態刊登詳情並設 private, no-store', async () => {
    repository.findOwnedListing.mockResolvedValueOnce(makeRecord({ status: 'INACTIVE' }))

    const res = await getListing(makeEvent(unverifiedSeller)) as ListingDto

    expect(setResponseHeaderMock).toHaveBeenCalledWith(expect.anything(), 'Cache-Control', 'private, no-store')
    expect(repository.findOwnedListing).toHaveBeenCalledExactlyOnceWith(SELLER_ID, LISTING_ID)
    expect(res.status).toBe('INACTIVE')
    expect(res.photos).toStrictEqual([{ path: PHOTO_PATH_1, url: photoUrl(PHOTO_PATH_1) }])
  })
})

describe('[FR-005][FR-007][FR-008][BR-001][BR-010][NFR-005][NFR-007][INT-LST-02] POST /api/listings', () => {
  it.each([
    { label: '匿名訪客', auth: null, http: 401, code: ERROR_CODES.UNAUTHORIZED },
    { label: '未驗證 Email', auth: unverifiedSeller, http: 403, code: ERROR_CODES.EMAIL_NOT_VERIFIED },
    { label: '停用帳號', auth: suspendedSeller, http: 403, code: ERROR_CODES.ACCOUNT_SUSPENDED },
  ])('[FR-005][NFR-005] 拒絕$label建立刊登並回傳 $http $code', async ({ auth, http, code }) => {
    const res = await postListing(makeEvent(auth))

    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), http)
    expect(res).toMatchObject({ error: { code } })
    expect(repository.createListing).not.toHaveBeenCalled()
  })

  it('[FR-005][NFR-005][INT-LST-02] 拒絕畸形 JSON 與夾帶 sellerId／actorId／status 欄位（步驟 3）', async () => {
    readBodyMock.mockRejectedValueOnce(new Error('invalid json'))
    const malformedRes = await postListing(makeEvent(verifiedSeller))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 400)
    expect(malformedRes).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    for (const forbiddenExtra of [
      { sellerId: OTHER_USER_ID },
      { actorId: OTHER_USER_ID },
      { status: 'SOLD' },
    ]) {
      readBodyMock.mockResolvedValueOnce({ ...validCreateBody, ...forbiddenExtra })
      const res = await postListing(makeEvent(verifiedSeller))
      expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 400)
      expect(res).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })
    }

    expect(imageUpload.verifyOwnedImages).not.toHaveBeenCalled()
    expect(repository.createListing).not.toHaveBeenCalled()
  })

  it.each([
    { code: ERROR_CODES.VALIDATION_ERROR, http: 400 },
    { code: ERROR_CODES.FORBIDDEN, http: 403 },
    { code: ERROR_CODES.IMAGE_NOT_FOUND, http: 422 },
    { code: ERROR_CODES.EXTERNAL_SERVICE_UNAVAILABLE, http: 503 },
  ])('[FR-008][NFR-007] 照片查驗失敗 $code 映射 HTTP $http 且停止寫入', async ({ code, http }) => {
    readBodyMock.mockResolvedValueOnce(validCreateBody)
    imageUpload.verifyOwnedImages.mockRejectedValueOnce(new AppError(code))

    const res = await postListing(makeEvent(verifiedSeller))

    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), http)
    expect(res).toMatchObject({ error: { code } })
    expect(repository.createListing).not.toHaveBeenCalled()
  })

  it('[FR-007][BR-010] 同 ISBN 版次衝突回傳 409 CONFLICT 並保留訊息', async () => {
    readBodyMock.mockResolvedValueOnce(validCreateBody)
    repository.createListing.mockRejectedValueOnce(
      createListingError(409, ERROR_CODES.CONFLICT, '請確認 ISBN 與版次'),
    )

    const res = await postListing(makeEvent(verifiedSeller))

    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 409)
    expect(res).toMatchObject({
      error: {
        code: ERROR_CODES.CONFLICT,
        message: '請確認 ISBN 與版次',
      },
    })
  })

  it('[FR-005][FR-008][BR-001][BR-010] 合法建立回傳 201 Created、正規化 ISBN 與 no-store 標頭', async () => {
    readBodyMock.mockResolvedValueOnce(validCreateBody)

    const res = await postListing(makeEvent(verifiedSeller)) as ListingDto

    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 201)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(expect.anything(), 'Cache-Control', 'private, no-store')
    expect(imageUpload.verifyOwnedImages).toHaveBeenCalledWith({
      actorId: SELLER_ID,
      purpose: 'listing_photo',
      paths: [PHOTO_PATH_1],
    })
    expect(repository.createListing).toHaveBeenCalledWith(SELLER_ID, {
      ...validCreateBody,
      book: {
        ...validCreateBody.book,
        isbn: '9780804429573',
      },
    })
    expect(res.id).toBe(LISTING_ID)
    expect(res.photos).toStrictEqual([{ path: PHOTO_PATH_1, url: photoUrl(PHOTO_PATH_1) }])
  })
})

describe('[FR-005][FR-008][BR-001][BR-002][BR-013][NFR-005] PATCH /api/listings/:id、delist 與 relist', () => {
  it('[FR-005][NFR-005] PATCH /api/listings/:id 檢查權限、參數、額外鍵與照片聲明規則', async () => {
    const unauth = await patchListing(makeEvent(null))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 401)
    expect(unauth).toMatchObject({ error: { code: ERROR_CODES.UNAUTHORIZED } })

    const suspended = await patchListing(makeEvent(suspendedSeller))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 403)
    expect(suspended).toMatchObject({ error: { code: ERROR_CODES.ACCOUNT_SUSPENDED } })

    getRouterParamMock.mockReturnValueOnce('bad-id')
    const badId = await patchListing(makeEvent(verifiedSeller))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 400)
    expect(badId).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockRejectedValueOnce(new Error('bad json'))
    const badJson = await patchListing(makeEvent(verifiedSeller))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 400)
    expect(badJson).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    for (const invalidBody of [
      {},
      { price: 300, sellerId: OTHER_USER_ID },
      { photoPaths: [PHOTO_PATH_2] },
    ]) {
      readBodyMock.mockResolvedValueOnce(invalidBody)
      const invalidRes = await patchListing(makeEvent(verifiedSeller))
      expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 400)
      expect(invalidRes).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })
    }

    expect(repository.editListing).not.toHaveBeenCalled()
  })

  it('[FR-005][FR-008][BR-002] PATCH /api/listings/:id 支援純改價與換照更新，鎖定狀態與衝突皆回 409', async () => {
    readBodyMock.mockResolvedValueOnce({ price: 320 })
    repository.findOwnedListing.mockResolvedValueOnce(makeRecord({ status: 'ACTIVE' }))
    repository.editListing.mockResolvedValueOnce(makeRecord({ price: 320 }))

    const priceRes = await patchListing(makeEvent(unverifiedSeller)) as ListingDto
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 200)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(expect.anything(), 'Cache-Control', 'private, no-store')
    expect(imageUpload.verifyOwnedImages).not.toHaveBeenCalled()
    expect(priceRes.price).toBe(320)

    readBodyMock.mockResolvedValueOnce({ photoPaths: [PHOTO_PATH_2], photoDeclaration: true })
    repository.findOwnedListing.mockResolvedValueOnce(makeRecord({ status: 'INACTIVE' }))
    repository.editListing.mockResolvedValueOnce(makeRecord({ status: 'INACTIVE', photoPaths: [PHOTO_PATH_2] }))

    const photoRes = await patchListing(makeEvent(verifiedSeller)) as ListingDto
    expect(imageUpload.verifyOwnedImages).toHaveBeenCalledWith({
      actorId: SELLER_ID,
      purpose: 'listing_photo',
      paths: [PHOTO_PATH_2],
    })
    expect(photoRes.photos).toStrictEqual([{ path: PHOTO_PATH_2, url: photoUrl(PHOTO_PATH_2) }])

    for (const lockedStatus of ['LOCKED', 'SOLD'] as ListingStatus[]) {
      readBodyMock.mockResolvedValueOnce({ price: 400 })
      repository.findOwnedListing.mockResolvedValueOnce(makeRecord({ status: lockedStatus }))
      const lockedRes = await patchListing(makeEvent(verifiedSeller))
      expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 409)
      expect(lockedRes).toMatchObject({ error: { code: ERROR_CODES.INVALID_STATE_TRANSITION } })
    }

    readBodyMock.mockResolvedValueOnce({ price: 400 })
    repository.findOwnedListing.mockResolvedValueOnce(null)
    const notFoundRes = await patchListing(makeEvent(otherUser))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 404)
    expect(notFoundRes).toMatchObject({ error: { code: ERROR_CODES.NOT_FOUND, message: '找不到刊登' } })
  })

  it('[FR-005][BR-002][NFR-005] POST /api/listings/:id/delist 檢查登入、停用、UUID、本人與 ACTIVE 前置條件', async () => {
    expect(await postDelist(makeEvent(null))).toMatchObject({ error: { code: ERROR_CODES.UNAUTHORIZED } })
    expect(await postDelist(makeEvent(suspendedSeller))).toMatchObject({ error: { code: ERROR_CODES.ACCOUNT_SUSPENDED } })

    getRouterParamMock.mockReturnValueOnce('bad-id')
    expect(await postDelist(makeEvent(verifiedSeller))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    repository.findOwnedListing.mockResolvedValueOnce(null)
    const missing = await postDelist(makeEvent(otherUser))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 404)
    expect(missing).toMatchObject({ error: { code: ERROR_CODES.NOT_FOUND, message: '找不到刊登' } })

    repository.findOwnedListing.mockResolvedValueOnce(makeRecord({ status: 'INACTIVE' }))
    const conflict = await postDelist(makeEvent(verifiedSeller))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 409)
    expect(conflict).toMatchObject({ error: { code: ERROR_CODES.INVALID_STATE_TRANSITION } })

    repository.findOwnedListing.mockResolvedValueOnce(makeRecord({ status: 'ACTIVE' }))
    const ok = await postDelist(makeEvent(unverifiedSeller)) as ListingDto
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 200)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(expect.anything(), 'Cache-Control', 'private, no-store')
    expect(repository.delistListing).toHaveBeenCalledExactlyOnceWith(SELLER_ID, LISTING_ID)
    expect(ok.status).toBe('INACTIVE')
  })

  it('[FR-005][FR-008][BR-013][NFR-005][NFR-007] POST /api/listings/:id/relist 驗證實名、持有確認、照片查驗與 INACTIVE 狀態', async () => {
    expect(await postRelist(makeEvent(null))).toMatchObject({ error: { code: ERROR_CODES.UNAUTHORIZED } })
    expect(await postRelist(makeEvent(suspendedSeller))).toMatchObject({ error: { code: ERROR_CODES.ACCOUNT_SUSPENDED } })
    expect(await postRelist(makeEvent(unverifiedSeller))).toMatchObject({ error: { code: ERROR_CODES.EMAIL_NOT_VERIFIED } })

    getRouterParamMock.mockReturnValueOnce('bad-id')
    expect(await postRelist(makeEvent(verifiedSeller))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockRejectedValueOnce(new Error('bad json'))
    expect(await postRelist(makeEvent(verifiedSeller))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockResolvedValueOnce({ ...validRelistBody, inStockConfirmed: false })
    expect(await postRelist(makeEvent(verifiedSeller))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockResolvedValueOnce({ ...validRelistBody, status: 'ACTIVE' })
    expect(await postRelist(makeEvent(verifiedSeller))).toMatchObject({ error: { code: ERROR_CODES.VALIDATION_ERROR } })

    readBodyMock.mockResolvedValueOnce(validRelistBody)
    repository.findOwnedListing.mockResolvedValueOnce(makeRecord({ status: 'ACTIVE' }))
    const wrongStatus = await postRelist(makeEvent(verifiedSeller))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 409)
    expect(wrongStatus).toMatchObject({ error: { code: ERROR_CODES.INVALID_STATE_TRANSITION } })

    readBodyMock.mockResolvedValueOnce(validRelistBody)
    repository.findOwnedListing.mockResolvedValueOnce(makeRecord({ status: 'INACTIVE' }))
    imageUpload.verifyOwnedImages.mockRejectedValueOnce(new AppError('IMAGE_NOT_FOUND'))
    const missingPhoto = await postRelist(makeEvent(verifiedSeller))
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 422)
    expect(missingPhoto).toMatchObject({ error: { code: ERROR_CODES.IMAGE_NOT_FOUND } })
    expect(repository.relistListing).not.toHaveBeenCalled()

    readBodyMock.mockResolvedValueOnce(validRelistBody)
    repository.findOwnedListing.mockResolvedValueOnce(makeRecord({ status: 'INACTIVE' }))
    const relisted = await postRelist(makeEvent(verifiedSeller)) as ListingDto
    expect(setResponseStatusMock).toHaveBeenCalledWith(expect.anything(), 200)
    expect(setResponseHeaderMock).toHaveBeenCalledWith(expect.anything(), 'Cache-Control', 'private, no-store')
    expect(repository.relistListing).toHaveBeenCalledExactlyOnceWith(SELLER_ID, LISTING_ID, validRelistBody)
    expect(relisted.status).toBe('ACTIVE')
  })
})
