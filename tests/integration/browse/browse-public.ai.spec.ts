/**
 * [FR-009][FR-010][INT-BRW-01] 搜尋路由輸入驗證與查詢委派。
 * [FR-004][FR-011][NFR-005][INT-BRW-02] 公開路由、no-store、回應投影與錯誤。
 * HTTP handler subset with an offline Data API. Real PostgREST, Listing ISBN,
 * role-specific RLS and account lifecycle still require the formal migrations.
 */
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ERROR_MESSAGES } from '#shared/constants/error-codes'
import type { AuthContext } from '#shared/types/auth'

const bookId = '10000000-0000-4000-8000-000000000001'
const sellerId = '30000000-0000-4000-8000-000000000001'
const listingId = '20000000-0000-4000-8000-000000000001'
const requestId = 'req_browse_http'
const supabaseUrl = 'https://browse.example.test'
const photoPath = `listing_photo/${sellerId}/40000000-0000-4000-8000-000000000001.jpg`
const bookDto = { id: bookId, title: 'Alpha%', author: 'Beta', category: 'SCIENCE', coverUrl: null }
const diagnostic = 'private test diagnostic'

const query = vi.fn()
const params = vi.fn()
const setStatus = vi.fn()
const setHeader = vi.fn()
let search: typeof import('~~/server/api/books/index.get').default
let detail: typeof import('~~/server/api/books/[id].get').default

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', <T>(handler: T) => handler)
  vi.stubGlobal('getQuery', query)
  vi.stubGlobal('getRouterParams', params)
  vi.stubGlobal('setResponseStatus', setStatus)
  vi.stubGlobal('setResponseHeader', setHeader)
  search = (await import('~~/server/api/books/index.get')).default
  detail = (await import('~~/server/api/books/[id].get')).default
})

beforeEach(() => {
  vi.clearAllMocks()
  query.mockReturnValue({})
  params.mockReturnValue({ id: bookId })
})

afterAll(() => vi.unstubAllGlobals())

const seller: AuthContext = {
  userId: sellerId, email: 'seller@example.test', role: 'MEMBER', isEmailVerified: true, isActive: true,
}
const otherMember = { ...seller, userId: '30000000-0000-4000-8000-000000000002', email: 'member@example.test' }

function request({ auth = null, missing = false, failed = false }: {
  auth?: AuthContext | null
  missing?: boolean
  failed?: boolean
} = {}) {
  const reads: URL[] = []
  const client = createClient(supabaseUrl, 'test-publishable-key', {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      fetch: async (input) => {
        const url = new URL(input instanceof Request ? input.url : input)
        reads.push(url)
        if (failed) return Response.json({ code: 'XX000', message: diagnostic }, { status: 500 })
        switch (url.pathname) {
          case '/rest/v1/books':
            return Response.json(missing ? [] : [{
              id: bookId, title: 'Alpha%', author: 'Beta', category: 'SCIENCE',
              cover_url: null, isbn: null, publisher: null, edition: null,
            }])
          case '/rest/v1/browse_active_listings':
            return Response.json(url.searchParams.has('listing_id') ? [] : [{
              listing_id: listingId, seller_id: sellerId, price: 150,
              condition_description: '書角有折痕', photo_paths: [photoPath],
            }])
          case '/rest/v1/public_user_profiles':
            return Response.json([
              { id: sellerId, nickname: '測試賣家', average_rating: 4.8, email: 'seller@example.test', role: 'MEMBER' },
            ])
          default:
            throw new Error(`Unexpected Browse test request: ${url.pathname}`)
        }
      },
    },
  })
  const getUserClient = vi.fn().mockResolvedValue(client)
  const getServiceRoleClient = vi.fn()
  const verifySession = vi.fn()
  const event = {
    context: {
      requestId,
      auth,
      authSource: { clients: { getUserClient, getServiceRoleClient }, verifySession },
    },
  } as Parameters<typeof search>[0]
  return { event, reads, getUserClient, getServiceRoleClient, verifySession }
}

describe('[FR-009][FR-010][INT-BRW-01] 公開搜尋路由的離線驗證', () => {
  it('[FR-009][FR-010][INT-BRW-01] 正規化參數並以 User Client 執行搜尋', async () => {
    query.mockReturnValue({ q: ' Alpha% ', category: 'SCIENCE', minPrice: '100', page: '2' })
    const req = request()

    await expect(search(req.event)).resolves.toStrictEqual({ books: [bookDto], page: 2, hasNext: false })
    expect(req.getUserClient).toHaveBeenCalledExactlyOnceWith(req.event)
    expect(setHeader).toHaveBeenCalledWith(req.event, 'Cache-Control', 'no-store')
    expect(req.reads[0]?.searchParams.get('or')).toContain('title.imatch."***=Alpha%"')
    expect(req.reads[0]?.searchParams.get('category')).toBe('eq.SCIENCE')
    expect(req.reads[0]?.searchParams.get('offer.price')).toBe('gte.100')
    expect(req.reads[0]?.searchParams.get('offset')).toBe('24')
  })

  it.each([
    { invalid: { q: ['乙', '甲'] }, field: 'q' },
    { invalid: { minPrice: '101', maxPrice: '100' }, field: 'maxPrice' },
  ])('[FR-009][FR-010][INT-BRW-01] 在讀資料前以 400 拒絕不合法的 $field', async ({ invalid, field }) => {
    query.mockReturnValue(invalid)
    const req = request()

    await expect(search(req.event)).resolves.toStrictEqual({
      error: { code: 'VALIDATION_ERROR', message: ERROR_MESSAGES.VALIDATION_ERROR, details: { fields: [field] }, requestId },
    })
    expect(setHeader).toHaveBeenCalledWith(req.event, 'Cache-Control', 'no-store')
    expect(setStatus).toHaveBeenCalledWith(req.event, 400)
    expect(req.getUserClient).not.toHaveBeenCalled()
  })
})

describe('[FR-004][FR-011][NFR-005][INT-BRW-02] 公開詳情路由的離線驗證', () => {
  const roles: { label: string, auth: AuthContext | null }[] = [
    { label: '訪客', auth: null },
    { label: '未驗證會員', auth: { ...otherMember, isEmailVerified: false } },
    { label: '刊登賣家', auth: seller },
    { label: '其他會員', auth: otherMember },
    { label: '管理員', auth: { ...otherMember, role: 'ADMIN' } },
  ]

  it.each(roles)('[FR-004][FR-011][NFR-005][INT-BRW-02] $label 使用公開 API 契約', async ({ auth }) => {
    const searchRequest = request({ auth })
    await expect(search(searchRequest.event)).resolves.toStrictEqual({ books: [bookDto], page: 1, hasNext: false })

    const detailRequest = request({ auth })
    await expect(detail(detailRequest.event)).resolves.toStrictEqual({
      book: { ...bookDto, isbn: null, publisher: null, edition: null },
      listings: [{
        id: listingId,
        sellerId,
        price: 150,
        conditionDescription: '書角有折痕',
        photoUrls: [`${supabaseUrl}/storage/v1/object/public/listing-photos/${photoPath}`],
        seller: { nickname: '測試賣家', averageRating: 4.8 },
      }],
    })

    for (const req of [searchRequest, detailRequest]) {
      expect(setHeader).toHaveBeenCalledWith(req.event, 'Cache-Control', 'no-store')
      expect(req.getUserClient).toHaveBeenCalledExactlyOnceWith(req.event)
      expect(req.getServiceRoleClient).not.toHaveBeenCalled()
      expect(req.verifySession).not.toHaveBeenCalled()
    }
  })

  it('[FR-011][INT-BRW-02] 詳情路徑 UUID 不合法時回 400，先停在驗證', async () => {
    params.mockReturnValue({ id: 'not-a-uuid' })
    const req = request()

    await expect(detail(req.event)).resolves.toStrictEqual({
      error: { code: 'VALIDATION_ERROR', message: ERROR_MESSAGES.VALIDATION_ERROR, details: { fields: ['id'] }, requestId },
    })
    expect(setHeader).toHaveBeenCalledWith(req.event, 'Cache-Control', 'no-store')
    expect(setStatus).toHaveBeenCalledWith(req.event, 400)
    expect(req.getUserClient).not.toHaveBeenCalled()
  })

  it('[FR-011][INT-BRW-02] 無公開詳情時回傳 no-store 與 404', async () => {
    const req = request({ missing: true })

    await expect(detail(req.event)).resolves.toStrictEqual({
      error: { code: 'NOT_FOUND', message: '找不到可瀏覽的書籍', details: null, requestId },
    })
    expect(setHeader).toHaveBeenCalledWith(req.event, 'Cache-Control', 'no-store')
    expect(setStatus).toHaveBeenCalledWith(req.event, 404)
  })

  it.each(['搜尋', '詳情'])('[FR-011][NFR-005][INT-BRW-02] %s 讀取失敗只回共用 500 錯誤', async (route) => {
    const handler = route === '搜尋' ? search : detail
    const req = request({ failed: true })

    await expect(handler(req.event)).resolves.toStrictEqual({
      error: { code: 'INTERNAL_ERROR', message: ERROR_MESSAGES.INTERNAL_ERROR, details: null, requestId },
    })
    expect(setHeader).toHaveBeenCalledWith(req.event, 'Cache-Control', 'no-store')
    expect(setStatus).toHaveBeenCalledWith(req.event, 500)
  })
})
