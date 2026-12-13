/**
 * [FR-005][FR-011][FR-020][INT-BRW-04] 賣家帳號停用立即退出公開可見範圍，恢復後須手動重新上架。
 * Uses official Account set_user_active_status and Listing listing_relist RPCs over migrations 0000-0011.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { BookDetailDto, BrowseSearchDto } from '#shared/types/browse'
import { browseDatabase } from './browse-db.fixture'

const db = browseDatabase()
const sharedIsbn = '9780132350884'

let adminId: string
let sellerAId: string
let sellerBId: string
let sharedBookId: string
let soloBookId: string
let sellerASharedListingId: string
let sellerBSharedListingId: string
let sellerASoloListingId: string
let sellerASharedPhoto: string
let sellerASoloPhoto: string

let handlers: Awaited<ReturnType<typeof db.loadBrowseHandlers>>

beforeAll(async () => {
  handlers = await db.loadBrowseHandlers()
  adminId = db.member({ role: 'ADMIN', nickname: '管理員' })
  sellerAId = db.member({ nickname: '被停用賣家甲', averageRating: 4.9 })
  sellerBId = db.member({ nickname: '正常賣家乙', averageRating: 4.3 })

  sellerASharedPhoto = db.photo(sellerAId)
  const createdSharedA = db.createListingViaRpc(sellerAId, {
    book: { title: 'Clean Code', author: 'Robert C. Martin', isbn: sharedIsbn, publisher: 'Prentice Hall', edition: null, category: 'COMPUTER_IT', coverUrl: null },
    price: 380,
    conditionDescription: '賣家甲的 Clean Code',
    photoPaths: [sellerASharedPhoto],
    photoDeclaration: true,
  })
  sharedBookId = createdSharedA.book.id
  sellerASharedListingId = createdSharedA.listing.id

  const createdSharedB = db.createListingViaRpc(sellerBId, {
    book: { title: 'Clean Code', author: 'Robert C. Martin', isbn: sharedIsbn, publisher: 'Prentice Hall', edition: null, category: 'COMPUTER_IT', coverUrl: null },
    price: 420,
    conditionDescription: '賣家乙的 Clean Code',
    photoPaths: [db.photo(sellerBId)],
    photoDeclaration: true,
  })
  sellerBSharedListingId = createdSharedB.listing.id

  sellerASoloPhoto = db.photo(sellerAId)
  const createdSoloA = db.createListingViaRpc(sellerAId, {
    book: { title: 'Clean Architecture', author: 'Robert C. Martin', isbn: null, publisher: null, edition: null, category: 'COMPUTER_IT', coverUrl: null },
    price: 350,
    conditionDescription: '賣家甲獨賣書籍',
    photoPaths: [sellerASoloPhoto],
    photoDeclaration: true,
  })
  soloBookId = createdSoloA.book.id
  sellerASoloListingId = createdSoloA.listing.id
})

afterAll(() => {
  handlers?.restore()
})

describe('[FR-005][FR-011][FR-020][INT-BRW-04] 賣家停用、恢復與手動重上架對搜尋及詳情的影響', () => {
  it('[FR-005][FR-011][FR-020][INT-BRW-04] 停用下架不影響同書其他賣家，恢復後須手動重上架才再現', async () => {
    // Baseline: both books and all active listings are visible.
    const initialSearch = await handlers.callSearch<BrowseSearchDto>({ q: 'Clean' })
    expect(initialSearch.status).toBe(200)
    expect(initialSearch.body.books.map(book => book.id).sort()).toStrictEqual([sharedBookId, soloBookId].sort())

    const initialSharedDetail = await handlers.callDetail<BookDetailDto>(sharedBookId)
    expect(initialSharedDetail.status).toBe(200)
    expect(initialSharedDetail.body.listings.map(listing => listing.id).sort()).toStrictEqual(
      [sellerASharedListingId, sellerBSharedListingId].sort(),
    )

    // Step 1: Admin suspends Seller A -> Seller A's listings exit Browse immediately; Seller B stays visible.
    db.setUserActiveViaRpc(adminId, sellerAId, false)

    const afterSuspendSearch = await handlers.callSearch<BrowseSearchDto>({ q: 'Clean' })
    expect(afterSuspendSearch.status).toBe(200)
    expect(afterSuspendSearch.body.books.map(book => book.id)).toStrictEqual([sharedBookId])

    const afterSuspendSharedDetail = await handlers.callDetail<BookDetailDto>(sharedBookId)
    expect(afterSuspendSharedDetail.status).toBe(200)
    expect(afterSuspendSharedDetail.body.listings.map(listing => listing.id)).toStrictEqual([sellerBSharedListingId])

    const afterSuspendSoloDetail = await handlers.callDetail<{ error: { code: string } }>(soloBookId)
    expect(afterSuspendSoloDetail.status).toBe(404)
    expect(afterSuspendSoloDetail.body.error.code).toBe('NOT_FOUND')

    // Step 2a: Admin restores Seller A -> listings do NOT automatically relist.
    db.setUserActiveViaRpc(adminId, sellerAId, true)

    const afterRestoreBeforeRelistSearch = await handlers.callSearch<BrowseSearchDto>({ q: 'Clean' })
    expect(afterRestoreBeforeRelistSearch.status).toBe(200)
    expect(afterRestoreBeforeRelistSearch.body.books.map(book => book.id)).toStrictEqual([sharedBookId])

    const afterRestoreSharedDetail = await handlers.callDetail<BookDetailDto>(sharedBookId)
    expect(afterRestoreSharedDetail.status).toBe(200)
    expect(afterRestoreSharedDetail.body.listings.map(listing => listing.id)).toStrictEqual([sellerBSharedListingId])

    const afterRestoreSoloDetail = await handlers.callDetail<{ error: { code: string } }>(soloBookId)
    expect(afterRestoreSoloDetail.status).toBe(404)

    // Step 2b: Seller A manually relists via Listing's listing_relist RPC -> listings reappear.
    db.relistViaRpc(sellerAId, sellerASharedListingId, {
      inStockConfirmed: true,
      price: 390,
      conditionDescription: '恢復後重新確認書況',
      photoPaths: [sellerASharedPhoto],
      photoDeclaration: true,
    })
    db.relistViaRpc(sellerAId, sellerASoloListingId, {
      inStockConfirmed: true,
      price: 360,
      conditionDescription: '恢復後獨賣重上架',
      photoPaths: [sellerASoloPhoto],
      photoDeclaration: true,
    })

    const afterRelistSearch = await handlers.callSearch<BrowseSearchDto>({ q: 'Clean' })
    expect(afterRelistSearch.status).toBe(200)
    expect(afterRelistSearch.body.books.map(book => book.id).sort()).toStrictEqual([sharedBookId, soloBookId].sort())

    const afterRelistSharedDetail = await handlers.callDetail<BookDetailDto>(sharedBookId)
    expect(afterRelistSharedDetail.status).toBe(200)
    expect(afterRelistSharedDetail.body.listings.map(listing => listing.id).sort()).toStrictEqual(
      [sellerASharedListingId, sellerBSharedListingId].sort(),
    )
    const relistedEntry = afterRelistSharedDetail.body.listings.find(listing => listing.id === sellerASharedListingId)
    expect(relistedEntry?.price).toBe(390)

    const afterRelistSoloDetail = await handlers.callDetail<BookDetailDto>(soloBookId)
    expect(afterRelistSoloDetail.status).toBe(200)
    expect(afterRelistSoloDetail.body.listings.map(listing => listing.id)).toStrictEqual([sellerASoloListingId])
  })
})
