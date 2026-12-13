/**
 * [FR-011][UT-BRW-06] 查無書目及在售刊登消失
 * [FR-004][FR-011][UT-BRW-07] 賣家去重與公開投影
 * [FR-004][FR-011][UT-BRW-08] 詳情關聯缺漏或讀取失敗時停止回傳
 * [FR-011][UT-BRW-09] 短批次仍須讀完整刊登及有序照片
 */
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { SupabaseBrowseRepository } from '#server/modules/browse/browse.repository'
import { toHttpError } from '#server/utils/http-error'

const supabaseUrl = 'https://browse.example.test'
const bookId = '10000000-0000-4000-8000-000000000001'
const sellerA = '30000000-0000-4000-8000-000000000001'
const sellerB = '30000000-0000-4000-8000-000000000002'
const diagnostic = 'private database diagnostic'

const bookRow = {
  id: bookId,
  title: '測試書目',
  author: '測試作者',
  category: 'HUMANITIES',
  cover_url: null,
  isbn: null,
  publisher: null,
  edition: null,
}

const profileRows = [
  { id: sellerA, nickname: '賣家甲', average_rating: null, email: 'member@example.test' },
  { id: sellerB, nickname: '賣家乙', average_rating: 4.8, role: 'ADMIN', registered_at: '2026-01-01T00:00:00Z' },
]

function listingRow(index: number, sellerId = sellerA) {
  const firstPhoto = `listing_photo/${sellerId}/40000000-0000-4000-8000-000000000001.jpg`
  const secondPhoto = `listing_photo/${sellerId}/40000000-0000-4000-8000-000000000002.png`
  return {
    listing_id: `20000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    book_id: bookId,
    seller_id: sellerId,
    price: 100 + index,
    condition_description: `書況 ${index}`,
    photo_paths: index % 2 === 0 ? [firstPhoto, secondPhoto] : [secondPhoto, firstPhoto],
  }
}

type DetailRelation = 'books' | 'browse_active_listings' | 'public_user_profiles'

function mockDetail({
  bookExists = true,
  batches = [[listingRow(1)], []],
  profiles = profileRows,
  failingRelation,
}: {
  bookExists?: boolean
  batches?: ReturnType<typeof listingRow>[][]
  profiles?: typeof profileRows
  failingRelation?: DetailRelation
} = {}) {
  const requests: URL[] = []
  const listingBatches = batches.values()
  const client = createClient(supabaseUrl, 'test-publishable-key', {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      fetch: async (input) => {
        const url = new URL(input instanceof Request ? input.url : input)
        requests.push(url)
        const relation = url.pathname.split('/').at(-1)
        if (relation === failingRelation) {
          return Response.json({ code: 'XX000', message: diagnostic, details: diagnostic }, { status: 500 })
        }
        switch (relation) {
          case 'books':
            return Response.json(bookExists ? [bookRow] : [])
          case 'browse_active_listings':
            return Response.json(listingBatches.next().value ?? [])
          case 'public_user_profiles':
            return Response.json(profiles)
          default:
            throw new Error(`Unexpected Browse test request: ${url.pathname}`)
        }
      },
    },
  })
  return { repository: new SupabaseBrowseRepository(client), requests }
}

describe('[FR-011][UT-BRW-06] 查無書目及在售刊登消失', () => {
  it('[FR-011][UT-BRW-06] 搜不到在售書目時直接回空詳情', async () => {
    const { repository, requests } = mockDetail({ bookExists: false })

    await expect(repository.findBookDetail(bookId)).resolves.toBeNull()
    expect(requests.map(url => url.pathname)).toStrictEqual(['/rest/v1/books'])
    expect(requests[0]?.searchParams.get('id')).toBe(`eq.${bookId}`)
    expect(requests[0]?.searchParams.get('offer')).toBe('not.is.null')
  })

  it('[FR-011][UT-BRW-06] 查到書目後若明細已無在售刊登，停止查賣家', async () => {
    const { repository, requests } = mockDetail({ batches: [[]] })

    await expect(repository.findBookDetail(bookId)).resolves.toBeNull()
    expect(requests.map(url => url.pathname)).toStrictEqual([
      '/rest/v1/books',
      '/rest/v1/browse_active_listings',
    ])
  })
})

describe('[FR-004][FR-011][UT-BRW-07] 賣家去重與公開投影', () => {
  it('[FR-004][FR-011][UT-BRW-07] 查詢不同賣家一次，回應只投影暱稱與平均評價', async () => {
    const { repository, requests } = mockDetail({
      batches: [[listingRow(1, sellerA), listingRow(2, sellerB), listingRow(3, sellerA)], []],
    })

    const detail = await repository.findBookDetail(bookId)

    const profileQueries = requests.filter(url => url.pathname === '/rest/v1/public_user_profiles')
    expect(profileQueries).toHaveLength(1)
    expect(profileQueries[0]?.searchParams.get('id')).toBe(`in.(${sellerA},${sellerB})`)
    expect(profileQueries[0]?.searchParams.get('select')).toBe('id,nickname,average_rating')
    expect(detail?.listings.map(listing => listing.seller)).toStrictEqual([
      { nickname: '賣家甲', averageRating: null },
      { nickname: '賣家乙', averageRating: 4.8 },
      { nickname: '賣家甲', averageRating: null },
    ])
  })
})

describe('[FR-004][FR-011][UT-BRW-08] 詳情關聯缺漏或讀取失敗時停止回傳', () => {
  it.each([
    { reason: '書目讀取失敗', failingRelation: 'books' },
    { reason: '在售刊登讀取失敗', failingRelation: 'browse_active_listings' },
    { reason: '公開檔案讀取失敗', failingRelation: 'public_user_profiles' },
    { reason: '缺少對應賣家公開列', profiles: [profileRows[1]!] },
  ] satisfies Array<{
    reason: string
    failingRelation?: DetailRelation
    profiles?: typeof profileRows
  }>)('[FR-004][FR-011][UT-BRW-08] $reason 時僅回可公開的 500', async ({ failingRelation, profiles }) => {
    const { repository, requests } = mockDetail({ failingRelation, profiles })

    const mapped = await repository.findBookDetail(bookId).then(
      () => { throw new Error('預期查詢失敗且不回部分詳情') },
      error => toHttpError(error, 'browse-08-test'),
    )

    expect(requests.at(-1)?.pathname).toBe(`/rest/v1/${failingRelation ?? 'public_user_profiles'}`)
    expect(mapped).toMatchObject({
      statusCode: 500,
      body: { error: { code: 'INTERNAL_ERROR', details: null, requestId: 'browse-08-test' } },
    })
    expect(JSON.stringify(mapped)).not.toContain(diagnostic)
  })
})

describe('[FR-011][UT-BRW-09] 短批次仍須讀完整刊登及有序照片', () => {
  it('[FR-011][UT-BRW-09] 依刊登 ID 續查至空批，並維持照片排列', async () => {
    const rows = [listingRow(1), listingRow(2), listingRow(3, sellerB), listingRow(4), listingRow(5)]
    const { repository, requests } = mockDetail({
      batches: [rows.slice(0, 2), rows.slice(2, 3), rows.slice(3), []],
    })

    const detail = await repository.findBookDetail(bookId)

    const listingQueries = requests.filter(url => url.pathname === '/rest/v1/browse_active_listings')
    expect(listingQueries.map(url => url.searchParams.get('listing_id'))).toStrictEqual([
      null,
      `gt.${rows[1]?.listing_id}`,
      `gt.${rows[2]?.listing_id}`,
      `gt.${rows[4]?.listing_id}`,
    ])
    for (const url of listingQueries) {
      expect(url.searchParams.get('book_id')).toBe(`eq.${bookId}`)
      expect(url.searchParams.get('order')).toBe('listing_id.asc')
      expect(Number(url.searchParams.get('limit'))).toBeGreaterThan(2)
      expect(Number(url.searchParams.get('limit'))).toBeLessThanOrEqual(100)
    }
    expect(detail?.listings.map(({ id, price, conditionDescription, photoUrls }) => ({
      id, price, conditionDescription, photoUrls,
    }))).toStrictEqual(rows.map(row => ({
      id: row.listing_id,
      price: row.price,
      conditionDescription: row.condition_description,
      photoUrls: row.photo_paths.map(path => `${supabaseUrl}/storage/v1/object/public/listing-photos/${path}`),
    })))
  })
})
