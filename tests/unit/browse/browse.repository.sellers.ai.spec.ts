/**
 * [FR-004][FR-011][UT-BRW-07][UT-BRW-09] 當公開檔案回傳受 Data API 列數上限截斷時，仍須續查其餘賣家。
 * [FR-004][FR-011][UT-BRW-08] 賣家公開列缺漏且查詢無進展時立即停止並回可公開 500，不陷入無限迴圈。
 */
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { SupabaseBrowseRepository } from '#server/modules/browse/browse.repository'

const supabaseUrl = 'https://browse.example.test'
const bookId = '10000000-0000-4000-8000-000000000001'
const sellerIds = Array.from({ length: 5 }, (_, index) => `30000000-0000-4000-8000-00000000000${index + 1}`)

const bookRow = {
  id: bookId,
  title: '多賣家測試書目',
  author: '測試作者',
  category: 'SCIENCE',
  cover_url: null,
  isbn: null,
  publisher: null,
  edition: null,
}

const allProfiles = sellerIds.map((id, index) => ({
  id,
  nickname: `賣家${index + 1}`,
  average_rating: index % 2 === 0 ? 4.5 + index * 0.1 : null,
}))

const listingRows = sellerIds.map((sellerId, index) => ({
  listing_id: `20000000-0000-4000-8000-00000000000${index + 1}`,
  book_id: bookId,
  seller_id: sellerId,
  price: 100 + index * 20,
  condition_description: `賣家 ${index + 1} 書況`,
  photo_paths: [`listing_photo/${sellerId}/40000000-0000-4000-8000-000000000001.jpg`],
}))

function parseInIds(param: string | null): string[] {
  if (!param?.startsWith('in.(') || !param.endsWith(')')) return []
  return param.slice(4, -1).split(',').filter(Boolean)
}

function mockCappedSellers({ missingSellerId }: { missingSellerId?: string } = {}) {
  const profileRequests: string[][] = []
  let listingCalls = 0
  const maxRows = 2

  const client = createClient(supabaseUrl, 'test-publishable-key', {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      fetch: async (input) => {
        const url = new URL(input instanceof Request ? input.url : input)
        const relation = url.pathname.split('/').at(-1)
        switch (relation) {
          case 'books':
            return Response.json([bookRow])
          case 'browse_active_listings':
            listingCalls += 1
            return Response.json(listingCalls === 1 ? listingRows : [])
          case 'public_user_profiles': {
            const requested = parseInIds(url.searchParams.get('id'))
            profileRequests.push(requested)
            if (profileRequests.length > 10) {
              throw new Error('findSellerProfiles exceeded expected retry bound')
            }
            const matching = allProfiles
              .filter(profile => requested.includes(profile.id) && profile.id !== missingSellerId)
              .slice(0, maxRows)
            return Response.json(matching)
          }
          default:
            throw new Error(`Unexpected Browse test request: ${url.pathname}`)
        }
      },
    },
  })

  return { repository: new SupabaseBrowseRepository(client), profileRequests }
}

describe('[FR-004][FR-011][UT-BRW-07][UT-BRW-09] findSellerProfiles 受回傳列數上限截斷', () => {
  it('[FR-004][FR-011][UT-BRW-07][UT-BRW-09] 單批超過回傳上限的 5 位不同賣家仍完整續查並回傳', async () => {
    const { repository, profileRequests } = mockCappedSellers()

    const detail = await repository.findBookDetail(bookId)

    expect(profileRequests).toStrictEqual([
      sellerIds,
      sellerIds.slice(2),
      sellerIds.slice(4),
    ])
    expect(detail?.listings.map(listing => listing.seller)).toStrictEqual(
      allProfiles.map(({ nickname, average_rating: averageRating }) => ({ nickname, averageRating })),
    )
  })

  it('[FR-004][FR-011][UT-BRW-08] 截斷後續查仍缺賣家列時在零進展即停止並回 500', async () => {
    const missingId = sellerIds[4]!
    const { repository, profileRequests } = mockCappedSellers({ missingSellerId: missingId })

    const error = await repository.findBookDetail(bookId).then(
      () => { throw new Error('預期缺賣家列時失敗') },
      caught => caught,
    )

    expect(profileRequests).toStrictEqual([
      sellerIds,
      sellerIds.slice(2),
      [missingId],
    ])
    expect(error).toMatchObject({ code: 'INTERNAL_ERROR', httpStatus: 500 })
  })
})
