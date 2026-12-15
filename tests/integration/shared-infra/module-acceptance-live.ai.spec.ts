/**
 * [FR-005][FR-011][FR-020][NFR-005][INT-BRW-04] Admin, Listing and Browse over real Nitro routes and Session Cookies.
 * [FR-004][FR-011][FR-019][BR-009][INT-AFS-01] HTTP review submission feeds the public projections.
 * [FR-024][NFR-005][NFR-008][INT-ACC-05] A real dispute blocks Account deletion until adjudicated.
 * [FR-018][FR-023][NFR-005][INT-ADM-05] A signed-in Admin can download evidence from real Storage.
 */
import type { UserProfileDto, PublicUserProfileDto } from '#shared/types/account'
import type { DisputeDetailDto, PublicReviewListDto, ReviewDto } from '#shared/types/after-sales'
import type { BookDetailDto, BrowseSearchDto } from '#shared/types/browse'
import type { ListingDto } from '#shared/types/listing'
import type { OrderDetailDto } from '#shared/types/order'
import type { SignedUrlResult, UploadedImageDto, UploadPurpose } from '#shared/types/upload'
import { randomInt, randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { liveSupabaseFixture, liveSupabaseRequested, postJson } from '../after-sales/after-sales-live.fixture'

type LiveApp = ReturnType<typeof liveSupabaseFixture>

function syntheticIsbn() {
  const body = `978${String(randomInt(1_000_000_000)).padStart(9, '0')}`
  const sum = Array.from(body, (digit, position) => Number(digit) * (position % 2 === 0 ? 1 : 3))
    .reduce((total, value) => total + value, 0)
  return `${body}${(10 - sum % 10) % 10}`
}

async function uploadImage(app: LiveApp, purpose: UploadPurpose, cookie?: string) {
  const bytes = await sharp({ create: { width: 12, height: 10, channels: 3, background: '#bdc0ca' } })
    .png().toBuffer()
  const form = new FormData()
  form.set('purpose', purpose)
  form.set('file', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), 'synthetic.png')
  return app.json<UploadedImageDto>('/api/uploads/images', 201, { method: 'POST', body: form }, cookie)
}

function listingInput(title: string, photoPath: string, isbn: string | null = null) {
  return {
    book: { isbn, title, author: '合成作者', category: 'COMPUTER_IT' },
    price: 250,
    conditionDescription: '合成書況',
    photoPaths: [photoPath],
    photoDeclaration: true,
  }
}

describe.skipIf(!liveSupabaseRequested)('[FR-005][FR-011][FR-020][NFR-005][INT-BRW-04] 正式停用、恢復與重上架', () => {
  it('[FR-005][FR-011][FR-020][NFR-005][INT-BRW-04] 真實 Cookie 權限及公開資料即時反映 Admin 異動', async () => {
    const app = liveSupabaseFixture()
    const [admin, seller, otherSeller, candidate] = await Promise.all([
      app.account('ADMIN', true), app.account('MEMBER', true), app.account('MEMBER', true), app.account('MEMBER', true),
    ])
    const title = `合成停用 ${randomUUID()}`
    const isbn = syntheticIsbn()
    const photo = await uploadImage(app, 'listing_photo', seller.cookie)
    const otherPhoto = await uploadImage(app, 'listing_photo', otherSeller.cookie)
    const shared = await app.json<ListingDto>('/api/listings', 201, postJson(listingInput(title, photo.path, isbn)), seller.cookie)
    const other = await app.json<ListingDto>('/api/listings', 201, postJson(listingInput(title, otherPhoto.path, isbn)), otherSeller.cookie)
    const solo = await app.json<ListingDto>('/api/listings', 201, postJson(listingInput(`${title} 獨賣`, photo.path)), seller.cookie)
    expect(other.book.id).toBe(shared.book.id)
    const searchPath = `/api/books?${new URLSearchParams({ q: title })}`
    const sharedPath = `/api/books/${shared.book.id}`
    const soloPath = `/api/books/${solo.book.id}`
    const searchIds = async () => (await app.json<BrowseSearchDto>(searchPath, 200)).books.map(book => book.id).sort()
    const sharedListingIds = async () => (await app.json<BookDetailDto>(sharedPath, 200)).listings.map(listing => listing.id).sort()
    const fullSearch = [shared.book.id, solo.book.id].sort()
    const bothListings = [shared.id, other.id].sort()

    expect(await searchIds()).toEqual(fullSearch)
    expect(await sharedListingIds()).toEqual(bothListings)
    expect((await app.request('/api/auth/me', undefined, seller.cookie)).status).toBe(200)
    expect((await app.request('/api/admin/users', undefined, candidate.cookie)).status).toBe(403)
    expect((await app.request(`/api/admin/users/${candidate.id}/grant-admin`, postJson({}), admin.cookie)).status).toBe(204)
    const promoted = await app.json<UserProfileDto>('/api/auth/me', 200, undefined, candidate.cookie)
    expect(promoted.role).toBe('ADMIN')
    expect((await app.request('/api/admin/users', undefined, candidate.cookie)).status).toBe(200)

    expect((await app.request(`/api/admin/users/${seller.id}/suspend`, postJson({}), candidate.cookie)).status).toBe(204)
    for (const [path, request] of [
      ['/api/auth/me', undefined],
      [`/api/listings/${solo.id}/relist`, postJson({})],
    ] as const) {
      expect(await app.json(path, 403, request, seller.cookie))
        .toMatchObject({ error: { code: 'ACCOUNT_SUSPENDED' } })
    }
    expect(await searchIds()).toEqual([shared.book.id])
    expect(await sharedListingIds()).toEqual([other.id])
    expect((await app.request(soloPath)).status).toBe(404)

    expect((await app.request(`/api/admin/users/${seller.id}/restore`, postJson({}), admin.cookie)).status).toBe(204)
    expect(await searchIds()).toEqual([shared.book.id])
    expect(await sharedListingIds()).toEqual([other.id])
    expect((await app.request(soloPath)).status).toBe(404)

    for (const listing of [shared, solo]) {
      const result = await app.json<ListingDto>(`/api/listings/${listing.id}/relist`, 200, postJson({
        inStockConfirmed: true,
        price: 260,
        photoPaths: [photo.path],
        conditionDescription: '重新確認仍持有',
        photoDeclaration: true,
      }), seller.cookie)
      expect(result).toMatchObject({ id: listing.id, status: 'ACTIVE', price: 260 })
    }
    expect(await searchIds()).toEqual(fullSearch)
    expect(await sharedListingIds()).toEqual(bothListings)
    expect((await app.json<BookDetailDto>(soloPath, 200)).listings.map(listing => listing.id)).toEqual([solo.id])
  }, 30_000)
})

describe.skipIf(!liveSupabaseRequested)('[FR-004][FR-011][FR-019][BR-009][INT-AFS-01] 正式送評後的公開資料', () => {
  it('[FR-004][FR-011][FR-019][BR-009][INT-AFS-01] 經公開刊登、履約與買賣互評後，同步讀到保存的平均值', async () => {
    const app = liveSupabaseFixture()
    const [buyer, seller] = await Promise.all([app.account('MEMBER', true), app.account('MEMBER', true)])
    const title = `合成互評 ${randomUUID()}`
    const photo = await uploadImage(app, 'listing_photo', seller.cookie)
    const input = listingInput(title, photo.path, syntheticIsbn())
    const sale = await app.json<ListingDto>('/api/listings', 201, postJson(input), seller.cookie)
    const visible = await app.json<ListingDto>('/api/listings', 201, postJson(input), seller.cookie)
    const profilePath = `/api/users/${seller.id}/public`
    const detailPath = `/api/books/${sale.book.id}`
    const search = await app.json<BrowseSearchDto>(`/api/books?${new URLSearchParams({ q: title })}`, 200)
    expect(search.books.map(book => book.id)).toEqual([sale.book.id])
    const before = await app.json<BookDetailDto>(detailPath, 200)
    expect(before.listings.find(listing => listing.id === sale.id))
      .toMatchObject({ price: 250, photoUrls: [photo.publicUrl], seller: { averageRating: null } })
    expect(await app.json<PublicUserProfileDto>(profilePath, 200)).toMatchObject({ averageRating: null })

    const order = await app.json<OrderDetailDto>('/api/orders', 201, postJson({
      listingId: sale.id,
      deliveryType: 'HOME_DELIVERY',
      recipientName: '合成收件人',
      recipientPhone: '0911111111',
      recipientAddress: '合成地址',
    }), buyer.cookie)
    expect(order.status).toBe('PENDING_SHIPMENT')
    expect(order.closingPrice).toBe(250)
    const orderPath = `/api/orders/${order.id}`
    const shipped = await app.json<OrderDetailDto>(`${orderPath}/ship`, 200, postJson({
      shippingMethod: '模擬宅配', trackingNumber: 'ACCEPTANCE-01',
    }), seller.cookie)
    expect(shipped.status).toBe('SHIPPING')
    const pickedUp = await app.json<OrderDetailDto>(`${orderPath}/pickup`, 200, { method: 'POST' }, buyer.cookie)
    expect(pickedUp.status).toBe('PENDING_CONFIRMATION')
    const completed = await app.json<OrderDetailDto>(`${orderPath}/confirm`, 200, { method: 'POST' }, buyer.cookie)
    expect(completed.status).toBe('COMPLETED')
    expect(await app.json<ListingDto>(`/api/listings/${sale.id}`, 200, undefined, seller.cookie))
      .toMatchObject({ status: 'SOLD' })

    const buyerReview = await app.json<ReviewDto>('/api/reviews', 201, postJson({
      orderId: order.id, rating: 4, comment: '合成買家評語',
    }), buyer.cookie)
    const sellerReview = await app.json<ReviewDto>('/api/reviews', 201, postJson({
      orderId: order.id, rating: 5,
    }), seller.cookie)
    expect(buyerReview).toMatchObject({ reviewerId: buyer.id, revieweeId: seller.id, rating: 4 })
    expect(sellerReview).toMatchObject({ reviewerId: seller.id, revieweeId: buyer.id, rating: 5, comment: null })

    const sellerReviewsPath = `/api/reviews?userId=${seller.id}`
    const [reviews, buyerReviews, profile, detail, stored] = await Promise.all([
      app.json<PublicReviewListDto>(sellerReviewsPath, 200),
      app.json<PublicReviewListDto>(`/api/reviews?userId=${buyer.id}`, 200),
      app.json<PublicUserProfileDto>(profilePath, 200),
      app.json<BookDetailDto>(detailPath, 200),
      app.service.from('users').select('average_rating').eq('id', seller.id).single(),
    ])
    expect(stored.error?.code ?? null).toBeNull()
    expect(stored.data?.average_rating).toBe(4)
    expect(reviews).toMatchObject({ averageRating: 4, total: 1, items: [{ id: buyerReview.id, rating: 4 }] })
    expect(buyerReviews).toMatchObject({ averageRating: 5, total: 1, items: [{ id: sellerReview.id, rating: 5 }] })
    expect(profile.averageRating).toBe(4)
    expect(detail.listings).toMatchObject([{ id: visible.id, sellerId: seller.id, seller: { averageRating: 4 } }])
  }, 30_000)
})

describe.skipIf(!liveSupabaseRequested)('[FR-018][FR-023][FR-024][NFR-005][NFR-008][INT-ACC-05][INT-ADM-05] 爭議結案才能自助刪帳', () => {
  it('[FR-018][FR-023][FR-024][NFR-005][NFR-008][INT-ACC-05][INT-ADM-05] 未決爭議時保留登入，正式裁決後刪除 Auth 並保留交易', async () => {
    const app = liveSupabaseFixture()
    const [buyer, seller, admin] = await Promise.all([
      app.account('MEMBER', true), app.account(), app.account('ADMIN', true),
    ])
    const currentPassword = randomUUID()
    const { data, error } = await app.service.auth.admin.updateUserById(seller.id, { password: currentPassword })
    if (error || !data.user?.email) throw new Error('Could not prepare a synthetic seller password')

    const login = () => app.request('/api/auth/login', postJson({ email: data.user.email, password: currentPassword }))
    const loginResponse = await login()
    expect(loginResponse.status).toBe(200)
    const cookie = loginResponse.headers.getSetCookie().map(value => value.split(';', 1)[0]).join('; ')
    expect(Boolean(cookie)).toBe(true)

    const bookId = app.book()
    const historyId = await app.order(bookId, buyer.id, seller.id, 'COMPLETED')
    const historicalReview = await app.json<ReviewDto>('/api/reviews', 201, postJson({
      orderId: historyId, rating: 5, comment: '合成歷史評語',
    }), cookie)
    const orderId = await app.order(bookId, buyer.id, seller.id, 'PENDING_CONFIRMATION')
    const photo = await uploadImage(app, 'dispute_evidence', buyer.cookie)
    const dispute = await app.json<DisputeDetailDto>('/api/disputes', 201, postJson({
      orderId, reason: 'CONDITION_MISMATCH', description: '合成書況不符', evidencePhotoPaths: [photo.path],
    }), buyer.cookie)
    const deletePath = '/api/auth/account/delete'
    const submitDelete = postJson({ currentPassword })
    expect(await app.json(deletePath, 409, submitDelete, cookie)).toMatchObject({ error: { code: 'CONFLICT' } })
    expect((await app.request('/api/auth/me', undefined, cookie)).status).toBe(200)
    const disputed = await app.json<OrderDetailDto>(`/api/orders/${orderId}`, 200, undefined, cookie)
    expect(disputed.status).toBe('DISPUTED')
    expect(disputed.isRecipientPiiMasked).toBe(true)
    expect(disputed.recipientPii === null).toBe(true)

    const sellerEvidence = await uploadImage(app, 'dispute_evidence', cookie)
    await app.json<DisputeDetailDto>(`/api/disputes/${dispute.id}/respond`, 200, postJson({
      response: '合成答覆', evidencePhotoPaths: [sellerEvidence.path],
    }), cookie)
    for (const path of [photo.path, sellerEvidence.path]) {
      const query = new URLSearchParams({ disputeId: dispute.id, path })
      const { signedUrl } = await app.json<SignedUrlResult>(`/api/uploads/signed-url?${query}`, 200, undefined, admin.cookie)
      let downloaded: boolean
      try {
        const response = await fetch(signedUrl, { cache: 'no-store', redirect: 'error' })
        downloaded = response.ok && (await response.arrayBuffer()).byteLength > 0
      }
      catch {
        throw new Error('Could not download the synthetic evidence from local Storage')
      }
      expect(downloaded).toBe(true)
    }

    const decision = await app.request(`/api/admin/disputes/${dispute.id}/adjudicate`, postJson({
      ruling: 'BUYER_FAVORED',
    }), admin.cookie)
    expect(decision.status).toBe(204)
    expect(await app.json(deletePath, 200, submitDelete, cookie)).toEqual({ deleted: true })
    expect((await login()).status).toBe(401)
    const authAfterDeletion = await app.service.auth.admin.getUserById(seller.id)
    expect(authAfterDeletion.error?.status).toBe(404)
    expect(await app.json<PublicUserProfileDto>(`/api/users/${seller.id}/public`, 200))
      .toMatchObject({ id: seller.id, nickname: '已刪除使用者' })
    const cancelled = await app.json<OrderDetailDto>(`/api/orders/${orderId}`, 200, undefined, buyer.cookie)
    expect(cancelled.status).toBe('CANCELLED')
    expect(cancelled.sellerId).toBe(seller.id)
    const listing = await app.json<{ status: string }>(
      `/api/admin/listings/${disputed.listingId}`, 200, undefined, admin.cookie,
    )
    expect(listing.status).toBe('INACTIVE')
    const reviews = await app.json<PublicReviewListDto>(`/api/reviews?userId=${buyer.id}`, 200)
    expect(reviews.items).toContainEqual(expect.objectContaining({
      id: historicalReview.id, reviewerNickname: '已刪除使用者', rating: 5, comment: '合成歷史評語',
    }))
    expect(await app.json<DisputeDetailDto>(`/api/disputes/${dispute.id}`, 200, undefined, buyer.cookie))
      .toMatchObject({ id: dispute.id, orderId, ruling: 'BUYER_FAVORED', ruledByAdminId: admin.id })
  }, 30_000)
})
