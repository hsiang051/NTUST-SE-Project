/**
 * Regression unit tests for nullable RPC/view boundary mapping (#65 review) and official OrderService wiring (#64).
 * [FR-017][FR-019][UT-AFS-01] Runtime composition wires official OrderService without temporary placeholders.
 * [FR-019][BR-009][UT-AFS-12] submitReviewAtomic maps nullable comment and numeric/string average ratings.
 * [FR-019][UT-AFS-14] Public and order review queries handle null averages, null comments, and malformed rows.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { H3Event } from 'h3'
import type { AuthContext } from '#shared/types/auth'
import { describe, expect, it, vi } from 'vitest'
import { SupabaseAfterSalesRepository } from '#server/modules/after-sales/after-sales.repository'
import { getAfterSales } from '#server/modules/after-sales/after-sales.runtime'
import { SystemDeadlineClock } from '#server/modules/shared-infra/deadline-clock'

const buyerId = '10000000-0000-4000-8000-000000000001'
const sellerId = '10000000-0000-4000-8000-000000000002'
const orderId = '10000000-0000-4000-8000-000000000003'
const reviewId = '10000000-0000-4000-8000-000000000004'
const receivedAt = new Date('2026-12-01T00:00:00.000Z')
const event = {} as H3Event

function createQueryChain() {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn(),
    maybeSingle: vi.fn(),
    overrideTypes: vi.fn().mockReturnThis(),
  }
}

function setupRepository() {
  const rpc = vi.fn()
  const userFrom = vi.fn()
  const serviceFrom = vi.fn()
  const getServiceRoleClient = vi.fn(() => ({ rpc, from: serviceFrom }) as unknown as SupabaseClient)
  const getUserClient = vi.fn(async () => ({ from: userFrom }) as unknown as SupabaseClient)
  const repo = new SupabaseAfterSalesRepository({ getUserClient, getServiceRoleClient }, event)
  return { repo, rpc, userFrom, serviceFrom, getUserClient, getServiceRoleClient }
}

function makeReviewRpcRow(overrides: Record<string, unknown> = {}) {
  return {
    review_id: reviewId,
    order_id: orderId,
    reviewer_id: buyerId,
    reviewee_id: sellerId,
    rating: 4,
    comment: null,
    created_at: receivedAt.toISOString(),
    updated_average_rating: 4.8,
    ...overrides,
  }
}

describe('[FR-019][BR-009][UT-AFS-12] submitReviewAtomic nullable and boundary mapping', () => {
  it.each([
    { label: 'null comment and numeric average', rpcRow: makeReviewRpcRow({ comment: null, updated_average_rating: 4.8 }), expectedComment: null, expectedAvg: 4.8 },
    { label: 'undefined comment and string average', rpcRow: makeReviewRpcRow({ comment: undefined, updated_average_rating: '4.5' }), expectedComment: null, expectedAvg: 4.5 },
    { label: 'string comment', rpcRow: makeReviewRpcRow({ comment: '書況良好', updated_average_rating: 5 }), expectedComment: '書況良好', expectedAvg: 5 },
  ])('[FR-019][BR-009][UT-AFS-12] maps $label cleanly', async ({ rpcRow, expectedComment, expectedAvg }) => {
    const { repo, rpc, serviceFrom } = setupRepository()
    const profileQuery = createQueryChain()
    profileQuery.maybeSingle.mockResolvedValue({ data: { nickname: '買家甲' }, error: null })
    serviceFrom.mockReturnValue(profileQuery)
    rpc.mockResolvedValue({ data: [rpcRow], error: null })

    await expect(repo.submitReviewAtomic({
      orderId,
      reviewerId: buyerId,
      rating: 4,
      receivedAt,
    })).resolves.toEqual({
      review: {
        id: reviewId,
        order_id: orderId,
        reviewer_id: buyerId,
        reviewee_id: sellerId,
        reviewer_nickname: '買家甲',
        rating: 4,
        comment: expectedComment,
        created_at: receivedAt.toISOString(),
      },
      averageRating: expectedAvg,
    })
  })

  it('[FR-019][BR-009][UT-AFS-12] rejects null or empty reviewer profile nickname with INTERNAL_ERROR', async () => {
    const { repo, rpc, serviceFrom } = setupRepository()
    const profileQuery = createQueryChain()
    profileQuery.maybeSingle.mockResolvedValue({ data: { nickname: null }, error: null })
    serviceFrom.mockReturnValue(profileQuery)

    await expect(repo.submitReviewAtomic({
      orderId,
      reviewerId: buyerId,
      rating: 5,
      receivedAt,
    })).rejects.toMatchObject({ code: 'INTERNAL_ERROR', httpStatus: 500 })
    expect(rpc).not.toHaveBeenCalled()
  })

  it.each([
    ['non-integer rating', makeReviewRpcRow({ rating: 4.5 })],
    ['non-string comment', makeReviewRpcRow({ comment: 123 })],
    ['out-of-range average rating', makeReviewRpcRow({ updated_average_rating: 5.5 })],
    ['non-numeric average rating', makeReviewRpcRow({ updated_average_rating: 'NaN' })],
  ])('[FR-019][BR-009][UT-AFS-12] rejects malformed RPC payload (%s)', async (_label, rpcRow) => {
    const { repo, rpc, serviceFrom } = setupRepository()
    const profileQuery = createQueryChain()
    profileQuery.maybeSingle.mockResolvedValue({ data: { nickname: '買家甲' }, error: null })
    serviceFrom.mockReturnValue(profileQuery)
    rpc.mockResolvedValue({ data: rpcRow, error: null })

    await expect(repo.submitReviewAtomic({
      orderId,
      reviewerId: buyerId,
      rating: 4,
      receivedAt,
    })).rejects.toMatchObject({ code: 'INTERNAL_ERROR', httpStatus: 500 })
  })
})

describe('[FR-019][UT-AFS-14] review query nullable mapping', () => {
  it('[FR-019][UT-AFS-14] preserves null average_rating, null comment, and string average_rating on public reads', async () => {
    const { repo, userFrom } = setupRepository()

    const unratedProfile = createQueryChain()
    unratedProfile.maybeSingle.mockResolvedValue({ data: { average_rating: null }, error: null })
    const emptyReviews = createQueryChain()
    emptyReviews.range.mockResolvedValue({ data: [], error: null, count: 0 })
    userFrom.mockImplementation(table => table === 'public_user_profiles' ? unratedProfile : emptyReviews)

    await expect(repo.findReviewsByReviewee(event, sellerId, { page: 1, pageSize: 20 }))
      .resolves.toEqual({ items: [], averageRating: null, total: 0 })

    const ratedProfile = createQueryChain()
    ratedProfile.maybeSingle.mockResolvedValue({ data: { average_rating: '4.8' }, error: null })
    const ratedReviews = createQueryChain()
    ratedReviews.range.mockResolvedValue({
      data: [{
        id: reviewId,
        reviewer_nickname: '已刪除使用者',
        rating: 5,
        comment: null,
        created_at: receivedAt.toISOString(),
      }],
      error: null,
      count: 4,
    })
    userFrom.mockImplementation(table => table === 'public_user_profiles' ? ratedProfile : ratedReviews)

    await expect(repo.findReviewsByReviewee(event, sellerId, { page: 1, pageSize: 1 }))
      .resolves.toEqual({
        items: [{
          id: reviewId,
          reviewer_nickname: '已刪除使用者',
          rating: 5,
          comment: null,
          created_at: receivedAt.toISOString(),
        }],
        averageRating: 4.8,
        total: 4,
      })
  })

  it('[FR-019][UT-AFS-14] handles PGRST103 out-of-range page and maps null comments in order reviews', async () => {
    const { repo, userFrom } = setupRepository()
    const profileQuery = createQueryChain()
    profileQuery.maybeSingle.mockResolvedValue({ data: { average_rating: 4.2 }, error: null })
    const rangeErrorQuery = createQueryChain()
    rangeErrorQuery.range.mockResolvedValue({ data: null, error: { code: 'PGRST103', message: 'Requested range not satisfiable' }, count: null })
    const headCountQuery = createQueryChain()
    headCountQuery.eq.mockResolvedValue({ data: null, error: null, count: 3 })
    let publicReviewsCalls = 0
    userFrom.mockImplementation((table) => {
      if (table === 'public_user_profiles') return profileQuery
      publicReviewsCalls += 1
      return publicReviewsCalls === 1 ? rangeErrorQuery : headCountQuery
    })

    await expect(repo.findReviewsByReviewee(event, sellerId, { page: 5, pageSize: 20 }))
      .resolves.toEqual({ items: [], averageRating: 4.2, total: 3 })

    const orderReviewsQuery = createQueryChain()
    orderReviewsQuery.overrideTypes.mockResolvedValueOnce({
      data: [{
        id: reviewId,
        order_id: orderId,
        reviewer_id: buyerId,
        reviewee_id: sellerId,
        rating: 5,
        comment: null,
        created_at: receivedAt.toISOString(),
      }],
      error: null,
    })
    const reviewerProfilesQuery = createQueryChain()
    reviewerProfilesQuery.overrideTypes.mockResolvedValueOnce({
      data: [{ id: buyerId, nickname: '買家甲' }],
      error: null,
    })
    userFrom.mockImplementation(table => table === 'reviews' ? orderReviewsQuery : reviewerProfilesQuery)

    await expect(repo.findReviewsByOrderId(event, orderId)).resolves.toEqual([{
      id: reviewId,
      order_id: orderId,
      reviewer_id: buyerId,
      reviewee_id: sellerId,
      reviewer_nickname: '買家甲',
      rating: 5,
      comment: null,
      created_at: receivedAt.toISOString(),
    }])

    const missingNickReviews = createQueryChain()
    missingNickReviews.overrideTypes.mockResolvedValueOnce({
      data: [{
        id: reviewId,
        order_id: orderId,
        reviewer_id: buyerId,
        reviewee_id: sellerId,
        rating: 5,
        comment: null,
        created_at: receivedAt.toISOString(),
      }],
      error: null,
    })
    const emptyProfiles = createQueryChain()
    emptyProfiles.overrideTypes.mockResolvedValueOnce({ data: [], error: null })
    userFrom.mockImplementation(table => table === 'reviews' ? missingNickReviews : emptyProfiles)

    await expect(repo.findReviewsByOrderId(event, orderId))
      .rejects.toMatchObject({ code: 'INTERNAL_ERROR', httpStatus: 500 })
  })
})

describe('[FR-017][FR-019][UT-AFS-01] official OrderService runtime wiring', () => {
  it('[FR-017][FR-019][UT-AFS-01] wires official SupabaseOrderRepository and maps missing orders to 404 NOT_FOUND', async () => {
    const orderQuery = createQueryChain()
    orderQuery.maybeSingle.mockResolvedValue({ data: null, error: null })
    const serviceFrom = vi.fn(() => orderQuery)
    const fakeEvent = {
      context: {
        infra: {
          clients: {
            getUserClient: vi.fn(async () => ({ from: vi.fn() }) as unknown as SupabaseClient),
            getServiceRoleClient: vi.fn(() => ({ from: serviceFrom }) as unknown as SupabaseClient),
          },
          clock: new SystemDeadlineClock(),
          auditLog: { record: vi.fn() },
          emailGateway: {},
          bookClient: {},
          imageValidator: {},
          imageUpload: { uploadImage: vi.fn(), verifyOwnedImages: vi.fn() },
          storage: { createSignedUrl: vi.fn(), uploadObject: vi.fn(), exists: vi.fn(), deleteObject: vi.fn() },
        },
      },
    } as unknown as H3Event

    const actor: AuthContext = {
      userId: buyerId,
      email: 'buyer@example.invalid',
      role: 'MEMBER',
      isEmailVerified: true,
      isActive: true,
    }
    const { disputes, reviews } = await getAfterSales(fakeEvent)

    await expect(disputes.raiseDispute(actor, {
      orderId,
      reason: 'CONDITION_MISMATCH',
      description: '封面破損',
      evidencePhotoPaths: [`dispute_evidence/${buyerId}/${reviewId}.jpg`],
    }, receivedAt)).rejects.toMatchObject({ code: 'NOT_FOUND', httpStatus: 404 })

    await expect(reviews.submitReview(actor, { orderId, rating: 5 }, receivedAt))
      .rejects.toMatchObject({ code: 'NOT_FOUND', httpStatus: 404 })

    expect(serviceFrom).toHaveBeenCalledWith('orders')
    expect(orderQuery.eq).toHaveBeenCalledWith('id', orderId)
  })
})
