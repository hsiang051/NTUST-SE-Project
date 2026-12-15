/**
 * [FR-004][FR-011][NFR-005][INT-BRW-02] 所有訪客與角色在正式資料庫 RLS 下只見公開在售資料與最小賣家投影。
 * Uses the official Supabase 0000-0011 migrations and real PostgREST 16.7.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AuthContext } from '#shared/types/auth'
import type { BookDetailDto, BrowseSearchDto } from '#shared/types/browse'
import { browseDatabase, quote } from './browse-db.fixture'

const db = browseDatabase()

let sellerId: string
let sellerTwoId: string
let unverifiedId: string
let otherMemberId: string
let adminId: string
let mixedBookId: string
let hiddenBookId: string
let activeListingOneId: string
let activeListingTwoId: string
let sellerPrivateHiddenIds: string[]

let handlers: Awaited<ReturnType<typeof db.loadBrowseHandlers>>

beforeAll(async () => {
  handlers = await db.loadBrowseHandlers()
  sellerId = db.member({ nickname: '賣家一號', averageRating: 4.8 })
  sellerTwoId = db.member({ nickname: '無評價賣家', averageRating: null })
  unverifiedId = db.member({ verified: false, nickname: '未驗證會員' })
  otherMemberId = db.member({ nickname: '其他會員' })
  adminId = db.member({ role: 'ADMIN', nickname: '平台管理員' })

  const mixedIsbn = '9780134685991'
  const firstActive = db.createListingViaRpc(sellerId, {
    book: { title: '公開可見書籍', author: '測試作者', isbn: mixedIsbn, publisher: null, edition: null, category: 'COMPUTER_IT', coverUrl: null },
    price: 250,
    conditionDescription: '在售一號',
    photoPaths: [db.photo(sellerId)],
    photoDeclaration: true,
  })
  mixedBookId = firstActive.book.id
  activeListingOneId = firstActive.listing.id

  const secondActive = db.createListingViaRpc(sellerTwoId, {
    book: { title: '公開可見書籍', author: '測試作者', isbn: mixedIsbn, publisher: null, edition: null, category: 'COMPUTER_IT', coverUrl: null },
    price: 300,
    conditionDescription: '在售二號',
    photoPaths: [db.photo(sellerTwoId)],
    photoDeclaration: true,
  })
  activeListingTwoId = secondActive.listing.id

  // Add LOCKED, SOLD, and INACTIVE listings on the same book.
  sellerPrivateHiddenIds = []
  for (const status of ['LOCKED', 'SOLD', 'INACTIVE'] as const) {
    const id = randomUUID()
    sellerPrivateHiddenIds.push(id)
    db.sql(`BEGIN;
      INSERT INTO public.listings (id, book_id, seller_id, price, condition_description, photo_declaration, status)
      VALUES ('${id}', '${mixedBookId}', '${sellerId}', 180, ${quote(`隱藏狀態 ${status}`)}, true, '${status}');
      INSERT INTO public.listing_photos (listing_id, position, storage_path)
      VALUES ('${id}', 1, ${quote(db.photo(sellerId))});
      COMMIT;`)
  }

  // Book B has only non-ACTIVE listings owned by sellerId.
  const hiddenOnly = db.createListingViaRpc(sellerId, {
    book: { title: '完全隱藏書籍', author: '測試作者', isbn: null, publisher: null, edition: null, category: 'OTHER', coverUrl: null },
    price: 220,
    conditionDescription: '將改為非在售',
    photoPaths: [db.photo(sellerId)],
    photoDeclaration: true,
  })
  hiddenBookId = hiddenOnly.book.id
  db.delistViaRpc(sellerId, hiddenOnly.listing.id)
})

afterAll(() => {
  handlers?.restore()
})

describe('[FR-004][FR-011][NFR-005][INT-BRW-02] 真實資料庫與 PostgREST 公開投影', () => {
  const roles = (): Array<{ label: string, actor?: string, auth: AuthContext | null }> => [
    { label: '匿名訪客', actor: undefined, auth: null },
    { label: '未驗證會員', actor: unverifiedId, auth: { userId: unverifiedId, email: `${unverifiedId}@example.invalid`, role: 'MEMBER', isEmailVerified: false, isActive: true } },
    { label: '刊登賣家', actor: sellerId, auth: { userId: sellerId, email: `${sellerId}@example.invalid`, role: 'MEMBER', isEmailVerified: true, isActive: true } },
    { label: '其他會員', actor: otherMemberId, auth: { userId: otherMemberId, email: `${otherMemberId}@example.invalid`, role: 'MEMBER', isEmailVerified: true, isActive: true } },
    { label: '管理員', actor: adminId, auth: { userId: adminId, email: `${adminId}@example.invalid`, role: 'ADMIN', isEmailVerified: true, isActive: true } },
  ]

  it('[FR-011][NFR-005][INT-BRW-02] 五種身分取得一致公開結果、僅見 ACTIVE 且回應標記 no-store', async () => {
    const snapshots: Array<{ search: BrowseSearchDto, detail: BookDetailDto }> = []

    for (const role of roles()) {
      const searchRes = await handlers.callSearch<BrowseSearchDto>({}, role.actor, role.auth)
      expect(searchRes.status).toBe(200)
      expect(searchRes.headers['Cache-Control']).toBe('no-store')
      expect(searchRes.body.books.map(book => book.id)).toStrictEqual([mixedBookId])

      const detailRes = await handlers.callDetail<BookDetailDto>(mixedBookId, role.actor, role.auth)
      expect(detailRes.status).toBe(200)
      expect(detailRes.headers['Cache-Control']).toBe('no-store')
      expect(detailRes.body.listings.map(listing => listing.id).sort()).toStrictEqual(
        [activeListingOneId, activeListingTwoId].sort(),
      )
      for (const hiddenId of sellerPrivateHiddenIds) {
        expect(detailRes.body.listings.some(listing => listing.id === hiddenId)).toBe(false)
      }

      const hiddenDetailRes = await handlers.callDetail<{ error: { code: string } }>(hiddenBookId, role.actor, role.auth)
      expect(hiddenDetailRes.status).toBe(404)
      expect(hiddenDetailRes.headers['Cache-Control']).toBe('no-store')
      expect(hiddenDetailRes.body.error.code).toBe('NOT_FOUND')

      snapshots.push({ search: searchRes.body, detail: detailRes.body })
    }

    for (const snapshot of snapshots.slice(1)) {
      expect(snapshot).toStrictEqual(snapshots[0])
    }

    // Confirm seller & admin actually see non-ACTIVE rows on public.listings, proving browse_active_listings isolates them.
    const sellerDirect = await db.restRequest(`/listings?book_id=eq.${hiddenBookId}&select=id,status`, sellerId)
    expect(sellerDirect.status).toBe(200)
    expect(sellerDirect.body).toHaveLength(1)

    const adminDirect = await db.restRequest(`/listings?book_id=eq.${hiddenBookId}&select=id,status`, adminId)
    expect(adminDirect.status).toBe(200)
    expect(adminDirect.body).toHaveLength(1)

    const outsiderDirect = await db.restRequest(`/listings?book_id=eq.${hiddenBookId}&select=id,status`, otherMemberId)
    expect(outsiderDirect.status).toBe(200)
    expect(outsiderDirect.body).toStrictEqual([])
  })

  it('[FR-004][FR-011][NFR-005][INT-BRW-02] 賣家子物件與 public_user_profiles 不外洩私人或收件欄位', async () => {
    const detailRes = await handlers.callDetail<BookDetailDto>(mixedBookId)
    expect(detailRes.status).toBe(200)

    const byNickname = new Map(detailRes.body.listings.map(listing => [listing.seller.nickname, listing.seller]))
    expect(byNickname.get('賣家一號')).toStrictEqual({ nickname: '賣家一號', averageRating: 4.8 })
    expect(byNickname.get('無評價賣家')).toStrictEqual({ nickname: '無評價賣家', averageRating: null })

    const expectedSellers = new Map([
      [activeListingOneId, sellerId],
      [activeListingTwoId, sellerTwoId],
    ])
    expect(detailRes.body.listings).toHaveLength(expectedSellers.size)
    for (const listing of detailRes.body.listings) {
      expect(Object.keys(listing).sort()).toStrictEqual(['conditionDescription', 'id', 'photoUrls', 'price', 'seller', 'sellerId'])
      expect(listing).toHaveProperty('sellerId', expectedSellers.get(listing.id))
      expect(Object.keys(listing.seller).sort()).toStrictEqual(['averageRating', 'nickname'])
    }
    const serialized = JSON.stringify(detailRes.body)
    expect(serialized).not.toContain('@example.invalid')
    // The public profile link and storage path are the only permitted uses of the seller UUID.
    const withoutPublicIdentifiers = JSON.stringify({
      book: detailRes.body.book,
      listings: detailRes.body.listings.map(({ photoUrls: _photos, sellerId: _profileId, ...rest }) => rest),
    })
    expect(withoutPublicIdentifiers).not.toContain(sellerId)
    expect(withoutPublicIdentifiers).not.toContain(sellerTwoId)

    for (const actor of [undefined, unverifiedId, sellerId, otherMemberId, adminId]) {
      const publicProfiles = await db.restRequest(`/public_user_profiles?id=in.(${sellerId},${sellerTwoId})`, actor)
      expect(publicProfiles.status).toBe(200)
      const rows = publicProfiles.body as Array<Record<string, unknown>>
      expect(rows).toHaveLength(2)
      for (const row of rows) {
        expect(Object.keys(row).sort()).toStrictEqual(['average_rating', 'id', 'nickname'])
      }
    }

    const anonUsers = await db.restRequest('/users?select=id,email', undefined)
    expect(anonUsers.status).toBe(401)

    const otherMemberReadingSeller = await db.restRequest(`/users?id=eq.${sellerId}&select=id,email`, otherMemberId)
    expect(otherMemberReadingSeller.status).toBe(200)
    expect(otherMemberReadingSeller.body).toStrictEqual([])
  })
})
