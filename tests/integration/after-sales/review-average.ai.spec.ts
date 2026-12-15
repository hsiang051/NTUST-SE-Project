/**
 * [FR-004][FR-011][FR-019][BR-009][INT-AFS-01] PostgreSQL's saved average and three live public APIs.
 * Uses a disposable local Supabase instance and the production Nuxt routes.
 */
import { describe, expect, it } from 'vitest'
import { missingMigrations } from './after-sales-db.fixture'
import { liveSupabaseFixture, liveSupabaseRequested } from './after-sales-live.fixture'

const missing = missingMigrations(9)

describe.skipIf(!liveSupabaseRequested || missing.length > 0)('[FR-004][FR-011][FR-019][BR-009][INT-AFS-01] stored average across live public APIs', () => {
  it('[FR-004][FR-011][FR-019][BR-009][INT-AFS-01] shows 4.8 on a page with one five-star review and null for an unrated seller', async () => {
    const app = liveSupabaseFixture()
    const [buyer, seller, unrated, bookId] = await Promise.all([app.account(), app.account(), app.account(), app.book()])
    const [sellerListing, unratedListing] = await Promise.all([
      app.listing(bookId, seller.id, 'ACTIVE'),
      app.listing(bookId, unrated.id, 'ACTIVE'),
    ])
    let updatedAverage: number | undefined
    for (const rating of [4, 5, 5, 5]) {
      const orderId = await app.order(bookId, buyer.id, seller.id, 'COMPLETED')
      const { data, error } = await app.service.rpc('submit_review_atomic', {
        p_order_id: orderId,
        p_reviewer_id: buyer.id,
        p_rating: rating,
        p_received_at: new Date().toISOString(),
        p_comment: null,
      }).single<{ updated_average_rating: number }>()
      expect(error?.code ?? null).toBeNull()
      updatedAverage = data?.updated_average_rating
    }
    expect(updatedAverage).toBe(4.8)
    const { data, error } = await app.service.from('users').select('id, average_rating')
      .in('id', [seller.id, unrated.id])
    expect(error?.code ?? null).toBeNull()
    expect(data).toEqual(expect.arrayContaining([
      { id: seller.id, average_rating: 4.8 },
      { id: unrated.id, average_rating: null },
    ]))

    const byUser = (id: string) => app.json<unknown>(`/api/reviews?userId=${id}&page=1&pageSize=1`, 200)
    const profile = (id: string) => app.json<unknown>(`/api/users/${id}/public`, 200)
    const [reviews, unratedReviews, sellerProfile, unratedProfile, book] = await Promise.all([
      byUser(seller.id), byUser(unrated.id), profile(seller.id), profile(unrated.id),
      app.json<{ listings: { id: string, seller: { averageRating: number | null } }[] }>(`/api/books/${bookId}`, 200),
    ])
    expect(reviews).toMatchObject({ averageRating: 4.8, total: 4, items: [{ rating: 5 }] })
    expect(unratedReviews).toEqual({ averageRating: null, total: 0, items: [] })
    expect(sellerProfile).toMatchObject({ averageRating: 4.8 })
    expect(unratedProfile).toMatchObject({ averageRating: null })
    expect(book.listings.find(listing => listing.id === sellerListing)?.seller.averageRating).toBe(4.8)
    expect(book.listings.find(listing => listing.id === unratedListing)?.seller.averageRating).toBeNull()
  }, 30_000)
})
