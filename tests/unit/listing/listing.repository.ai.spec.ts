/**
 * [FR-005][FR-007][FR-008][NFR-005][UT-LST-02] Align createListingError with shared AppError contract.
 * [FR-004][FR-005][FR-021][NFR-005][INT-LST-02] User-client read projections and RLS boundaries in SupabaseListingRepository.
 * [FR-005][FR-007][FR-008][FR-021][BR-001][BR-010][BR-013][UT-LST-08][UT-LST-09][UT-LST-10] Service-role RPC writes and error mapping in SupabaseListingRepository.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import { describe, expect, it, vi } from 'vitest'
import { AppError, ERROR_CODES, ERROR_MESSAGES } from '#shared/constants/error-codes'
import type { CreateListingInput, EditListingInput, RelistListingInput } from '#shared/types/listing'
import { createListingError } from '#server/modules/listing/listing.errors'
import { createListingRepository, SupabaseListingRepository } from '#server/modules/listing/listing.repository'
import type { SupabaseClientProvider } from '#server/modules/shared-infra/supabase.client'
import { toHttpError } from '#server/utils/http-error'

const SELLER_ID = '11111111-1111-4111-8111-111111111111'
const ADMIN_ID = '33333333-3333-4333-8333-333333333333'
const BOOK_ID = '44444444-4444-4444-8444-444444444444'
const LISTING_ID = '55555555-5555-4555-8555-555555555555'

const PHOTO_PATH_1 = `listing_photo/${SELLER_ID}/aaaaaaaa-aaaa-4aaa-8aaa-000000000001.jpg`
const PHOTO_PATH_2 = `listing_photo/${SELLER_ID}/aaaaaaaa-aaaa-4aaa-8aaa-000000000002.png`
const CREATED_AT = '2026-12-12T00:00:00.000Z'
const UPDATED_AT = '2026-12-12T01:00:00.000Z'

function makeDbBookRow(overrides: Record<string, unknown> = {}) {
  return {
    id: BOOK_ID,
    isbn: '9780804429573',
    title: '測試書甲',
    author: '作者甲',
    publisher: '測試出版社',
    edition: '初版',
    category: 'COMPUTER_IT',
    cover_url: 'https://example.test/cover.jpg',
    ...overrides,
  }
}

function makeDbListingJoinRow(overrides: Record<string, unknown> = {}) {
  return {
    id: LISTING_ID,
    book_id: BOOK_ID,
    seller_id: SELLER_ID,
    price: 250,
    condition_description: '封面折痕',
    status: 'ACTIVE',
    photo_declaration: true,
    created_at: CREATED_AT,
    updated_at: UPDATED_AT,
    books: makeDbBookRow(),
    listing_photos: [
      { position: 2, storage_path: PHOTO_PATH_2 },
      { position: 1, storage_path: PHOTO_PATH_1 },
    ],
    ...overrides,
  }
}

function makeDbRpcPayload(overrides: Record<string, unknown> = {}) {
  return {
    book: makeDbBookRow(),
    listing: {
      id: LISTING_ID,
      book_id: BOOK_ID,
      seller_id: SELLER_ID,
      price: 250,
      condition_description: '封面折痕',
      status: 'ACTIVE',
      photo_declaration: true,
      created_at: CREATED_AT,
      updated_at: UPDATED_AT,
    },
    photos: [
      { listing_id: LISTING_ID, position: 2, storage_path: PHOTO_PATH_2 },
      { listing_id: LISTING_ID, position: 1, storage_path: PHOTO_PATH_1 },
    ],
    ...overrides,
  }
}

function makeCreateInput(overrides: Partial<CreateListingInput> = {}): CreateListingInput {
  return {
    book: {
      isbn: '9780804429573',
      title: '測試書甲',
      author: '作者甲',
      publisher: '測試出版社',
      edition: '初版',
      category: 'COMPUTER_IT',
      coverUrl: 'https://example.test/cover.jpg',
    },
    conditionDescription: '封面折痕',
    price: 250,
    photoPaths: [PHOTO_PATH_1, PHOTO_PATH_2],
    photoDeclaration: true,
    ...overrides,
  }
}

function makeRelistInput(overrides: Partial<RelistListingInput> = {}): RelistListingInput {
  return {
    inStockConfirmed: true,
    conditionDescription: '重新確認書況',
    price: 280,
    photoPaths: [PHOTO_PATH_1],
    photoDeclaration: true,
    ...overrides,
  }
}

interface QueryResult {
  data?: unknown
  count?: number | null
  error: unknown
}

function setupRepository(
  userResultOrQueue: QueryResult | QueryResult[] = { data: null, error: null },
) {
  const queue = Array.isArray(userResultOrQueue) ? [...userResultOrQueue] : null
  const nextResult = (): QueryResult => {
    if (!queue) {
      return userResultOrQueue as QueryResult
    }
    return queue.shift() ?? { data: null, error: null }
  }
  const event = { context: {} } as H3Event
  const userQuery = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    maybeSingle: vi.fn(async () => nextResult()),
    then: (onFulfilled?: (value: QueryResult) => unknown, onRejected?: (reason: unknown) => unknown) =>
      Promise.resolve(nextResult()).then(onFulfilled, onRejected),
  }
  userQuery.select.mockReturnValue(userQuery)
  userQuery.eq.mockReturnValue(userQuery)
  userQuery.order.mockReturnValue(userQuery)
  userQuery.range.mockReturnValue(userQuery)

  const userFrom = vi.fn().mockReturnValue(userQuery)
  const userRpc = vi.fn()
  const userClient = { from: userFrom, rpc: userRpc } as unknown as SupabaseClient

  const serviceRpc = vi.fn()
  const serviceFrom = vi.fn()
  const serviceClient = { from: serviceFrom, rpc: serviceRpc } as unknown as SupabaseClient

  const clients: SupabaseClientProvider = {
    getUserClient: vi.fn(async () => userClient),
    getServiceRoleClient: vi.fn(() => serviceClient),
  }

  const repository = createListingRepository(event, clients)
  return { event, clients, repository, userFrom, userQuery, userRpc, serviceRpc, serviceFrom }
}

describe('[FR-005][FR-007][FR-008][NFR-005][UT-LST-02] createListingError 與共用 AppError 契約對齊', () => {
  it('[UT-LST-02] createListingError 建立 AppError 實例並保留 statusCode、details 與 SDS 公開訊息', () => {
    const notFound = createListingError(404, ERROR_CODES.NOT_FOUND, '找不到刊登')
    expect(notFound).toBeInstanceOf(AppError)
    expect(notFound.httpStatus).toBe(404)
    expect(notFound.statusCode).toBe(404)
    expect(notFound.code).toBe(ERROR_CODES.NOT_FOUND)
    expect(notFound.message).toBe('找不到刊登')

    const conflict = createListingError(409, ERROR_CODES.CONFLICT, '請確認 ISBN 與版次', {
      fields: ['book.edition'],
    })
    expect(conflict).toBeInstanceOf(AppError)
    expect(conflict.details).toStrictEqual({ fields: ['book.edition'] })

    expect(toHttpError(notFound, 'req_not_found')).toStrictEqual({
      statusCode: 404,
      body: {
        error: {
          code: ERROR_CODES.NOT_FOUND,
          message: '找不到刊登',
          details: null,
          requestId: 'req_not_found',
        },
      },
    })
    expect(toHttpError(conflict, 'req_conflict')).toStrictEqual({
      statusCode: 409,
      body: {
        error: {
          code: ERROR_CODES.CONFLICT,
          message: '請確認 ISBN 與版次',
          details: { fields: ['book.edition'] },
          requestId: 'req_conflict',
        },
      },
    })
  })

  it('[NFR-005][UT-LST-02] 500 INTERNAL_ERROR 經 toHttpError 脫敏且不外洩內部訊息', () => {
    const internal = createListingError(500, ERROR_CODES.INTERNAL_ERROR, 'raw internal detail')
    expect(internal).toBeInstanceOf(AppError)
    const response = toHttpError(internal, 'req_internal')
    expect(response.statusCode).toBe(500)
    expect(response.body.error.message).toBe(ERROR_MESSAGES.INTERNAL_ERROR)
    expect(response.body.error.message).not.toContain('raw internal detail')
  })
})

describe('[FR-004][FR-005][FR-021][NFR-005][INT-LST-02] SupabaseListingRepository 讀取查詢（僅用 User Client）', () => {
  it('[FR-005][NFR-005][INT-LST-02] findOwnedListings 僅用 User Client 依新到舊查詢並依 position 排序照片路徑', async () => {
    const f = setupRepository({
      data: [makeDbListingJoinRow()],
      error: null,
    })

    const records = await f.repository.findOwnedListings(SELLER_ID)

    expect(f.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
    expect(f.userFrom).toHaveBeenCalledExactlyOnceWith('listings')
    expect(f.userQuery.eq).toHaveBeenCalledWith('seller_id', SELLER_ID)
    expect(f.userQuery.order).toHaveBeenCalledWith('created_at', { ascending: false })
    expect(f.userQuery.order).toHaveBeenCalledWith('id', { ascending: false })
    expect(records).toStrictEqual([
      {
        id: LISTING_ID,
        book: {
          id: BOOK_ID,
          isbn: '9780804429573',
          title: '測試書甲',
          author: '作者甲',
          publisher: '測試出版社',
          edition: '初版',
          category: 'COMPUTER_IT',
          coverUrl: 'https://example.test/cover.jpg',
        },
        sellerId: SELLER_ID,
        price: 250,
        conditionDescription: '封面折痕',
        status: 'ACTIVE',
        photoDeclaration: true,
        photoPaths: [PHOTO_PATH_1, PHOTO_PATH_2],
        createdAt: CREATED_AT,
        updatedAt: UPDATED_AT,
      },
    ])
  })

  it('[FR-005][NFR-005][INT-LST-02] findOwnedListing 以 User Client 查詢單筆本人刊登，不存在回傳 null、DB 錯誤回 500', async () => {
    const found = setupRepository({ data: makeDbListingJoinRow(), error: null })
    const record = await found.repository.findOwnedListing(SELLER_ID, LISTING_ID)
    expect(found.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(found.event)
    expect(found.clients.getServiceRoleClient).not.toHaveBeenCalled()
    expect(found.userQuery.eq).toHaveBeenCalledWith('id', LISTING_ID)
    expect(found.userQuery.eq).toHaveBeenCalledWith('seller_id', SELLER_ID)
    expect(found.userQuery.maybeSingle).toHaveBeenCalledTimes(1)
    expect(record?.id).toBe(LISTING_ID)
    expect(record?.photoPaths).toStrictEqual([PHOTO_PATH_1, PHOTO_PATH_2])

    const missing = setupRepository({ data: null, error: null })
    await expect(missing.repository.findOwnedListing(SELLER_ID, LISTING_ID)).resolves.toBeNull()

    const failed = setupRepository({ data: null, error: { message: 'secret postgres stack' } })
    const promise = failed.repository.findOwnedListing(SELLER_ID, LISTING_ID)
    await expect(promise).rejects.toBeInstanceOf(AppError)
    await expect(promise).rejects.toMatchObject({ httpStatus: 500, code: ERROR_CODES.INTERNAL_ERROR })
    await expect(promise).rejects.not.toThrow('secret postgres stack')
  })

  it('[FR-004][NFR-005] countListingsBySeller 僅用 User Client 計算賣家刊登數量，缺 count 或錯誤回 500', async () => {
    const f = setupRepository({ count: 7, error: null })
    await expect(f.repository.countListingsBySeller(SELLER_ID)).resolves.toBe(7)
    expect(f.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
    expect(f.userFrom).toHaveBeenCalledExactlyOnceWith('listings')
    expect(f.userQuery.select).toHaveBeenCalledWith('id', { count: 'exact', head: true })
    expect(f.userQuery.eq).toHaveBeenCalledExactlyOnceWith('seller_id', SELLER_ID)

    const failed = setupRepository({ count: null, error: { message: 'rls detail' } })
    await expect(failed.repository.countListingsBySeller(SELLER_ID)).rejects.toMatchObject({
      httpStatus: 500,
      code: ERROR_CODES.INTERNAL_ERROR,
    })
  })

  it('[FR-021][NFR-005] listListingsForAdmin 僅用 User Client 依分頁範圍與 count=exact 回傳 AdminListingSummary Page', async () => {
    const f = setupRepository({
      data: [
        {
          id: LISTING_ID,
          book_id: BOOK_ID,
          seller_id: SELLER_ID,
          price: 250,
          status: 'ACTIVE',
          created_at: CREATED_AT,
          books: { title: '測試書甲' },
        },
      ],
      count: 23,
      error: null,
    })

    const page = await f.repository.listListingsForAdmin({ page: 2, pageSize: 10 })

    expect(f.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(f.event)
    expect(f.clients.getServiceRoleClient).not.toHaveBeenCalled()
    expect(f.userQuery.range).toHaveBeenCalledExactlyOnceWith(10, 19)
    expect(page).toStrictEqual({
      items: [
        {
          id: LISTING_ID,
          bookId: BOOK_ID,
          title: '測試書甲',
          sellerId: SELLER_ID,
          price: 250,
          status: 'ACTIVE',
          createdAt: CREATED_AT,
        },
      ],
      total: 23,
    })
  })

  it('[FR-021][NFR-005] listListingsForAdmin 遇到 PostgREST 416（PGRST103）超出範圍空頁時，以 User Client head count 回傳空陣列與正確 total；其餘錯誤仍脫敏回 500', async () => {
    const emptyNonZero = setupRepository([
      { data: null, count: null, error: { code: 'PGRST103', message: 'Requested range not satisfiable' } },
      { data: null, count: 5, error: null },
    ])
    const pageNonZero = await emptyNonZero.repository.listListingsForAdmin({ page: 2, pageSize: 10 })
    expect(pageNonZero).toStrictEqual({ items: [], total: 5 })
    expect(emptyNonZero.clients.getUserClient).toHaveBeenCalled()
    expect(emptyNonZero.clients.getServiceRoleClient).not.toHaveBeenCalled()
    expect(emptyNonZero.userFrom).toHaveBeenCalledTimes(2)
    expect(emptyNonZero.userFrom).toHaveBeenNthCalledWith(1, 'listings')
    expect(emptyNonZero.userFrom).toHaveBeenNthCalledWith(2, 'listings')
    expect(emptyNonZero.userQuery.range).toHaveBeenCalledExactlyOnceWith(10, 19)
    expect(emptyNonZero.userQuery.select).toHaveBeenNthCalledWith(2, 'id', { count: 'exact', head: true })

    const emptyZero = setupRepository([
      { data: null, count: null, error: { code: 'PGRST103', message: 'Requested range not satisfiable' } },
      { data: null, count: 0, error: null },
    ])
    await expect(emptyZero.repository.listListingsForAdmin({ page: 2, pageSize: 10 })).resolves.toStrictEqual({
      items: [],
      total: 0,
    })

    const countFailed = setupRepository([
      { data: null, count: null, error: { code: 'PGRST103', message: 'Requested range not satisfiable' } },
      { data: null, count: null, error: { message: 'secret count failure' } },
    ])
    const countPromise = countFailed.repository.listListingsForAdmin({ page: 2, pageSize: 10 })
    await expect(countPromise).rejects.toBeInstanceOf(AppError)
    await expect(countPromise).rejects.toMatchObject({ httpStatus: 500, code: ERROR_CODES.INTERNAL_ERROR })
    await expect(countPromise).rejects.not.toThrow('secret count failure')

    const nonRangeError = setupRepository({
      data: null,
      count: null,
      error: { code: '42501', message: 'permission denied secret' },
    })
    const errorPromise = nonRangeError.repository.listListingsForAdmin({ page: 2, pageSize: 10 })
    await expect(errorPromise).rejects.toBeInstanceOf(AppError)
    await expect(errorPromise).rejects.toMatchObject({ httpStatus: 500, code: ERROR_CODES.INTERNAL_ERROR })
    await expect(errorPromise).rejects.not.toThrow('permission denied secret')
    expect(nonRangeError.userFrom).toHaveBeenCalledTimes(1)
  })

  it('[FR-021][NFR-005] findListingForAdmin 僅用 User Client 依 listingId 查詢詳細記錄，無資料回傳 null', async () => {
    const found = setupRepository({ data: makeDbListingJoinRow(), error: null })
    const record = await found.repository.findListingForAdmin(LISTING_ID)
    expect(found.clients.getUserClient).toHaveBeenCalledExactlyOnceWith(found.event)
    expect(found.clients.getServiceRoleClient).not.toHaveBeenCalled()
    expect(found.userQuery.eq).toHaveBeenCalledExactlyOnceWith('id', LISTING_ID)
    expect(found.userQuery.maybeSingle).toHaveBeenCalledTimes(1)
    expect(record?.id).toBe(LISTING_ID)
    expect(record?.photoPaths).toStrictEqual([PHOTO_PATH_1, PHOTO_PATH_2])

    const missing = setupRepository({ data: null, error: null })
    await expect(missing.repository.findListingForAdmin(LISTING_ID)).resolves.toBeNull()
  })
})

describe('[FR-005][FR-007][FR-008][FR-021][BR-001][BR-010][BR-013][UT-LST-08][UT-LST-09][UT-LST-10] SupabaseListingRepository 核心寫入 RPC', () => {
  it('[FR-005][BR-001][BR-010][UT-LST-08][UT-LST-10] createListing 呼叫 listing_create 並映射書目、刊登與排序照片', async () => {
    const f = setupRepository()
    const input = makeCreateInput()
    f.serviceRpc.mockResolvedValueOnce({ data: makeDbRpcPayload(), error: null })

    const created = await f.repository.createListing(SELLER_ID, input)

    expect(f.clients.getServiceRoleClient).toHaveBeenCalledTimes(1)
    expect(f.clients.getUserClient).not.toHaveBeenCalled()
    expect(f.serviceRpc).toHaveBeenCalledExactlyOnceWith('listing_create', {
      p_actor_id: SELLER_ID,
      p_input: input,
    })
    expect(created.id).toBe(LISTING_ID)
    expect(created.book.isbn).toBe('9780804429573')
    expect(created.photoPaths).toStrictEqual([PHOTO_PATH_1, PHOTO_PATH_2])
  })

  it('[FR-005][FR-008][UT-LST-08] editListing 僅送出已定義欄位呼叫 listing_edit（含單純改價與替換照片兩種情境）', async () => {
    const f = setupRepository()
    f.serviceRpc.mockResolvedValueOnce({
      data: makeDbRpcPayload({ listing: { ...makeDbRpcPayload().listing, price: 320 } }),
      error: null,
    })

    const priceOnly: EditListingInput = {
      price: 320,
      conditionDescription: undefined,
      photoPaths: undefined,
      photoDeclaration: undefined,
    }
    const updatedPrice = await f.repository.editListing(SELLER_ID, LISTING_ID, priceOnly)

    expect(updatedPrice.price).toBe(320)
    expect(f.serviceRpc).toHaveBeenCalledWith('listing_edit', {
      p_actor_id: SELLER_ID,
      p_listing_id: LISTING_ID,
      p_input: { price: 320 },
    })
    const sentPayload = f.serviceRpc.mock.calls[0]?.[1]?.p_input as Record<string, unknown>
    expect(Object.keys(sentPayload)).toStrictEqual(['price'])

    f.serviceRpc.mockResolvedValueOnce({ data: makeDbRpcPayload(), error: null })
    await f.repository.editListing(SELLER_ID, LISTING_ID, {
      photoPaths: [PHOTO_PATH_1],
      photoDeclaration: true,
    })
    expect(f.serviceRpc).toHaveBeenLastCalledWith('listing_edit', {
      p_actor_id: SELLER_ID,
      p_listing_id: LISTING_ID,
      p_input: { photoPaths: [PHOTO_PATH_1], photoDeclaration: true },
    })
  })

  it('[FR-005][UT-LST-08] delistListing 與 relistListing 分別呼叫 listing_delist 與 listing_relist', async () => {
    const f = setupRepository()
    f.serviceRpc.mockResolvedValueOnce({
      data: makeDbRpcPayload({ listing: { ...makeDbRpcPayload().listing, status: 'INACTIVE' } }),
      error: null,
    })

    const delisted = await f.repository.delistListing(SELLER_ID, LISTING_ID)
    expect(delisted.status).toBe('INACTIVE')
    expect(f.serviceRpc).toHaveBeenCalledWith('listing_delist', {
      p_actor_id: SELLER_ID,
      p_listing_id: LISTING_ID,
    })

    const relistInput = makeRelistInput()
    f.serviceRpc.mockResolvedValueOnce({ data: makeDbRpcPayload(), error: null })
    const relisted = await f.repository.relistListing(SELLER_ID, LISTING_ID, relistInput)
    expect(relisted.status).toBe('ACTIVE')
    expect(f.serviceRpc).toHaveBeenLastCalledWith('listing_relist', {
      p_actor_id: SELLER_ID,
      p_listing_id: LISTING_ID,
      p_input: relistInput,
    })
  })

  it('[FR-021][NFR-005] forceDelistForAdmin 呼叫 listing_force_delist 且類別建構子可用', async () => {
    const f = setupRepository()
    const repo = new SupabaseListingRepository(f.event, f.clients)
    f.serviceRpc.mockResolvedValueOnce({
      data: makeDbRpcPayload({ listing: { ...makeDbRpcPayload().listing, status: 'INACTIVE' } }),
      error: null,
    })

    await expect(repo.forceDelistForAdmin(ADMIN_ID, LISTING_ID)).resolves.toBeUndefined()
    expect(f.clients.getServiceRoleClient).toHaveBeenCalledTimes(1)
    expect(f.serviceRpc).toHaveBeenCalledExactlyOnceWith('listing_force_delist', {
      p_actor_id: ADMIN_ID,
      p_listing_id: LISTING_ID,
    })
  })
})

describe('[FR-005][FR-007][FR-008][FR-021][NFR-005][UT-LST-02][UT-LST-08][UT-LST-10] SupabaseListingRepository RPC 錯誤碼映射', () => {
  it.each([
    {
      rpcMessage: 'ACCOUNT_SUSPENDED',
      expectedStatus: 403,
      expectedCode: ERROR_CODES.ACCOUNT_SUSPENDED,
      expectedMessage: '帳號已停用',
    },
    {
      rpcMessage: 'EMAIL_NOT_VERIFIED',
      expectedStatus: 403,
      expectedCode: ERROR_CODES.EMAIL_NOT_VERIFIED,
      expectedMessage: '請先完成 Email 驗證',
    },
    {
      rpcMessage: 'NOT_FOUND:LISTING_NOT_FOUND',
      expectedStatus: 404,
      expectedCode: ERROR_CODES.NOT_FOUND,
      expectedMessage: '找不到刊登',
    },
    {
      rpcMessage: 'CONFLICT:ISBN_EDITION_CONFLICT',
      expectedStatus: 409,
      expectedCode: ERROR_CODES.CONFLICT,
      expectedMessage: '請確認 ISBN 與版次',
    },
    {
      rpcMessage: 'INVALID_STATE_TRANSITION:LISTING_NOT_EDITABLE',
      expectedStatus: 409,
      expectedCode: ERROR_CODES.INVALID_STATE_TRANSITION,
      expectedMessage: '刊登狀態已變更或無法執行此操作',
    },
    {
      rpcMessage: 'INVALID_STATE_TRANSITION:LISTING_NOT_ACTIVE',
      expectedStatus: 409,
      expectedCode: ERROR_CODES.INVALID_STATE_TRANSITION,
      expectedMessage: '刊登狀態已變更或無法執行此操作',
    },
    {
      rpcMessage: 'INVALID_STATE_TRANSITION:LISTING_NOT_INACTIVE',
      expectedStatus: 409,
      expectedCode: ERROR_CODES.INVALID_STATE_TRANSITION,
      expectedMessage: '刊登狀態已變更或無法執行此操作',
    },
    {
      rpcMessage: 'FORBIDDEN:PHOTO_OWNER_MISMATCH',
      expectedStatus: 403,
      expectedCode: ERROR_CODES.FORBIDDEN,
      expectedMessage: '請使用本人上傳的刊登照片',
    },
    {
      rpcMessage: 'FORBIDDEN:ADMIN_REQUIRED',
      expectedStatus: 403,
      expectedCode: ERROR_CODES.FORBIDDEN,
      expectedMessage: '僅限管理員存取',
    },
    {
      rpcMessage: 'VALIDATION_ERROR:INVALID_LISTING_PRICE',
      expectedStatus: 400,
      expectedCode: ERROR_CODES.VALIDATION_ERROR,
      expectedMessage: ERROR_MESSAGES.VALIDATION_ERROR,
    },
  ])(
    '[UT-LST-08][UT-LST-10] 將 RPC 例外 $rpcMessage 轉為 $expectedStatus $expectedCode',
    async ({ rpcMessage, expectedStatus, expectedCode, expectedMessage }) => {
      const f = setupRepository()
      f.serviceRpc.mockResolvedValueOnce({ data: null, error: { message: rpcMessage } })

      const promise = f.repository.createListing(SELLER_ID, makeCreateInput())
      await expect(promise).rejects.toBeInstanceOf(AppError)
      await expect(promise).rejects.toMatchObject({
        httpStatus: expectedStatus,
        code: expectedCode,
        message: expectedMessage,
      })
    },
  )

  it('[NFR-005][UT-LST-02] 未識別的資料庫例外與空／異常 RPC 回傳一律脫敏回報 500 INTERNAL_ERROR', async () => {
    const f = setupRepository()
    f.serviceRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'ERROR: duplicate key value violates unique constraint books_isbn_uq' },
    })
    const sqlErr = f.repository.delistListing(SELLER_ID, LISTING_ID)
    await expect(sqlErr).rejects.toBeInstanceOf(AppError)
    await expect(sqlErr).rejects.toMatchObject({ httpStatus: 500, code: ERROR_CODES.INTERNAL_ERROR })
    await expect(sqlErr).rejects.not.toThrow('duplicate key')

    f.serviceRpc.mockResolvedValueOnce({ data: { listing: null }, error: null })
    const malformed = f.repository.forceDelistForAdmin(ADMIN_ID, LISTING_ID)
    await expect(malformed).rejects.toBeInstanceOf(AppError)
    await expect(malformed).rejects.toMatchObject({ httpStatus: 500, code: ERROR_CODES.INTERNAL_ERROR })
  })
})
