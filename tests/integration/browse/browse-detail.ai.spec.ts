/**
 * [FR-009][FR-011][INT-BRW-03] 超過單批上限的多批書籍詳情、照片順序與最後一筆下架後統一 404。
 * Uses the official Supabase 0000-0011 migrations and PostgREST 16.7 configured with PGRST_DB_MAX_ROWS=3.
 * Note: Real Supabase Storage listing-photos bucket HTTP 200 retention after delist is verified separately
 * against local Supabase in Step 4.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BookDetailDto, BrowseSearchDto } from '#shared/types/browse'
import { browseDatabase } from './browse-db.fixture'

const db = browseDatabase({ maxRows: 3 })
const bookIsbn = '9780201633610'

let sellerAId: string
let sellerBId: string
let bookId: string
const seededListings: Array<{ id: string, price: number, photos: string[], sellerNickname: string, averageRating: number | null }> = []

let handlers: Awaited<ReturnType<typeof db.loadBrowseHandlers>>

beforeAll(async () => {
  handlers = await db.loadBrowseHandlers()
  sellerAId = db.member({ nickname: '多批賣家甲', averageRating: 4.7 })
  sellerBId = db.member({ nickname: '多批賣家乙', averageRating: null })

  // Seed 7 ACTIVE listings on 1 book so PostgREST maxRows=3 forces 3 non-empty batches (3+3+1) + 1 empty batch.
  for (let index = 0; index < 7; index++) {
    const owner = index % 2 === 0 ? sellerAId : sellerBId
    const photoPaths = [db.photo(owner), db.photo(owner), db.photo(owner)]
    const price = 100 + index * 10
    const created = db.createListingViaRpc(owner, {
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
      price,
      photos: photoPaths,
      sellerNickname: owner === sellerAId ? '多批賣家甲' : '多批賣家乙',
      averageRating: owner === sellerAId ? 4.7 : null,
    })
  }
})

afterAll(() => {
  handlers?.restore()
})

describe('[FR-009][FR-011][INT-BRW-03] 多批詳情讀取與最後一筆下架', () => {
  it('[FR-011][INT-BRW-03] 超出 PostgREST 單批上限仍讀回全部 7 筆在售刊登與依序照片網址', async () => {
    const detail = await handlers.callDetail<BookDetailDto>(bookId)
    expect(detail.status).toBe(200)
    expect(detail.headers['Cache-Control']).toBe('no-store')

    const expectedSorted = [...seededListings].sort((a, b) => a.id.localeCompare(b.id))
    expect(detail.body.listings).toHaveLength(7)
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
      const owner = item.sellerNickname === '多批賣家甲' ? sellerAId : sellerBId
      db.delistViaRpc(owner, item.id)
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
    const lastOwner = lastItem.sellerNickname === '多批賣家甲' ? sellerAId : sellerBId
    db.delistViaRpc(lastOwner, lastItem.id)

    const searchAfterLast = await handlers.callSearch<BrowseSearchDto>({ q: 'Design Patterns' })
    expect(searchAfterLast.status).toBe(200)
    expect(searchAfterLast.body.books).toStrictEqual([])

    const anonDetailAfterLast = await handlers.callDetail<{ error: { code: string } }>(bookId)
    expect(anonDetailAfterLast.status).toBe(404)
    expect(anonDetailAfterLast.headers['Cache-Control']).toBe('no-store')
    expect(anonDetailAfterLast.body.error.code).toBe('NOT_FOUND')

    // Even the seller must receive 404 from Browse detail once no ACTIVE listings remain.
    const sellerDetailAfterLast = await handlers.callDetail<{ error: { code: string } }>(bookId, sellerAId)
    expect(sellerDetailAfterLast.status).toBe(404)
    expect(sellerDetailAfterLast.body.error.code).toBe('NOT_FOUND')
  })
})
