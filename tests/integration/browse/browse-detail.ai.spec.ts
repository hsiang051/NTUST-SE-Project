/**
 * [FR-009][FR-011][INT-BRW-03] 超過單批上限的多批書籍詳情、多賣家公開檔案續查、照片順序與最後一筆下架後統一 404。
 * Uses the official Supabase 0000-0011 migrations and PostgREST 16.7 configured with PGRST_DB_MAX_ROWS=3.
 * Real Storage listing-photos bucket HTTP 200 retention after delist is verified separately against local Supabase.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BookDetailDto, BrowseSearchDto } from '#shared/types/browse'
import { browseDatabase } from './browse-db.fixture'

const db = browseDatabase({ maxRows: 3 })
const bookIsbn = '9780201633610'

const sellerConfigs = [
  { nickname: '多批賣家甲', averageRating: 4.7 },
  { nickname: '多批賣家乙', averageRating: null },
  { nickname: '多批賣家丙', averageRating: 5.0 },
  { nickname: '多批賣家丁', averageRating: 3.9 },
  { nickname: '多批賣家戊', averageRating: null },
] as const

let sellerIds: string[] = []
let bookId: string
const seededListings: Array<{
  id: string
  ownerId: string
  price: number
  photos: string[]
  sellerNickname: string
  averageRating: number | null
}> = []

let handlers: Awaited<ReturnType<typeof db.loadBrowseHandlers>>

beforeAll(async () => {
  handlers = await db.loadBrowseHandlers()
  sellerIds = sellerConfigs.map(config => db.member(config))

  // Seed 7 ACTIVE listings across 5 distinct sellers (> maxRows=3) on 1 book so both
  // browse_active_listings and public_user_profiles exceed PostgREST's PGRST_DB_MAX_ROWS=3 cap.
  for (let index = 0; index < 7; index++) {
    const sellerIndex = index % sellerIds.length
    const ownerId = sellerIds[sellerIndex]!
    const config = sellerConfigs[sellerIndex]!
    const photoPaths = [db.photo(ownerId), db.photo(ownerId), db.photo(ownerId)]
    const price = 100 + index * 10
    const created = db.createListingViaRpc(ownerId, {
      book: {
        title: 'Design Patterns',
        author: 'GoF',
        isbn: bookIsbn,
        publisher: 'Addison-Wesley',
        edition: '1st',
        category: 'COMPUTER_IT',
        coverUrl: null,
      },
      price,
      conditionDescription: `批次第 ${index + 1} 筆書況`,
      photoPaths,
      photoDeclaration: true,
    })
    bookId = created.book.id
    seededListings.push({
      id: created.listing.id,
      ownerId,
      price,
      photos: photoPaths,
      sellerNickname: config.nickname,
      averageRating: config.averageRating,
    })
  }
})

afterAll(() => {
  handlers?.restore()
})

describe('[FR-009][FR-011][INT-BRW-03] 多批詳情讀取與最後一筆下架', () => {
  it('[FR-011][INT-BRW-03] 超出 PostgREST 單批上限仍讀回全部 7 筆在售刊登、5 位不同賣家與依序照片網址', async () => {
    const detail = await handlers.callDetail<BookDetailDto>(bookId)
    expect(detail.status).toBe(200)
    expect(detail.headers['Cache-Control']).toBe('no-store')

    const expectedSorted = [...seededListings].sort((a, b) => a.id.localeCompare(b.id))
    expect(detail.body.listings).toHaveLength(7)
    expect(new Set(detail.body.listings.map(listing => listing.seller.nickname)).size).toBe(5)
    expect(detail.body.listings.map(listing => ({
      id: listing.id,
      price: listing.price,
      photoUrls: listing.photoUrls,
      seller: listing.seller,
    }))).toStrictEqual(expectedSorted.map(item => ({
      id: item.id,
      price: item.price,
      photoUrls: item.photos.map(path => `http://browse-official.local/storage/v1/object/public/listing-photos/${path}`),
      seller: { nickname: item.sellerNickname, averageRating: item.averageRating },
    })))
  })

  it('[FR-009][FR-011][INT-BRW-03] 逐筆下架至最後一筆後，書目退出搜尋且詳情回傳統一 404', async () => {
    // Delist the first 6 listings; book must remain searchable with the final listing.
    for (const item of seededListings.slice(0, 6)) {
      db.delistViaRpc(item.ownerId, item.id)
    }

    const searchBeforeLast = await handlers.callSearch<BrowseSearchDto>({ q: 'Design Patterns' })
    expect(searchBeforeLast.status).toBe(200)
    expect(searchBeforeLast.body.books.map(book => book.id)).toStrictEqual([bookId])

    const detailBeforeLast = await handlers.callDetail<BookDetailDto>(bookId)
    expect(detailBeforeLast.status).toBe(200)
    expect(detailBeforeLast.body.listings).toHaveLength(1)
    expect(detailBeforeLast.body.listings[0]?.id).toBe(seededListings[6]?.id)

    // Delist the last remaining ACTIVE listing.
    const lastItem = seededListings[6]!
    db.delistViaRpc(lastItem.ownerId, lastItem.id)

    const searchAfterLast = await handlers.callSearch<BrowseSearchDto>({ q: 'Design Patterns' })
    expect(searchAfterLast.status).toBe(200)
    expect(searchAfterLast.body.books).toStrictEqual([])

    const anonDetailAfterLast = await handlers.callDetail<{ error: { code: string } }>(bookId)
    expect(anonDetailAfterLast.status).toBe(404)
    expect(anonDetailAfterLast.headers['Cache-Control']).toBe('no-store')
    expect(anonDetailAfterLast.body.error.code).toBe('NOT_FOUND')

    // Even the seller must receive 404 from Browse detail once no ACTIVE listings remain.
    const sellerDetailAfterLast = await handlers.callDetail<{ error: { code: string } }>(bookId, lastItem.ownerId)
    expect(sellerDetailAfterLast.status).toBe(404)
    expect(sellerDetailAfterLast.body.error.code).toBe('NOT_FOUND')
  })
})
