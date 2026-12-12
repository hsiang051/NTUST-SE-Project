/**
 * [FR-019][BR-009][UT-AFS-10] Only completed orders admit ratings from their participants.
 * [FR-019][BR-009][UT-AFS-11] Review deadline uses the request receipt timestamp.
 * [FR-019][BR-009][UT-AFS-12] One immutable review per order and reviewer.
 * [FR-019][UT-AFS-14] Paginated public reviews use the saved average.
 * [FR-019][FR-024][UT-AFS-15] Public attribution follows the current profile.
 */
import type { H3Event } from 'h3'
import type { ReviewRepository, ReviewViewRow } from '#server/modules/after-sales/after-sales.repository'
import type { OrderAfterSalesContext } from '#server/modules/after-sales/dispute.service'
import type { AuthContext } from '#shared/types/auth'
import { describe, expect, it, vi } from 'vitest'
import { ReviewService } from '#server/modules/after-sales/review.service'
import { SystemDeadlineClock } from '#server/modules/shared-infra/deadline-clock'
import { AppError } from '#shared/constants/error-codes'

const orderId = '10000000-0000-4000-8000-000000000001'
const buyerId = '10000000-0000-4000-8000-000000000002'
const sellerId = '10000000-0000-4000-8000-000000000003'
const strangerId = '10000000-0000-4000-8000-000000000004'
const listingId = '10000000-0000-4000-8000-000000000005'
const reviewId = '10000000-0000-4000-8000-000000000006'
const secondReviewId = '10000000-0000-4000-8000-000000000007'
const completedAt = Date.parse('2026-01-05T12:00:00.000Z')
const deadline = completedAt + 336 * 60 * 60 * 1000
const receivedAt = new Date(deadline - 1)
const input = { orderId, rating: 5, comment: '書況相符' }
const event = {} as H3Event

function member(userId: string): AuthContext {
  return { userId, email: 'fixture@example.invalid', role: 'MEMBER', isEmailVerified: true, isActive: true }
}

function setup(status: OrderAfterSalesContext['status'] = 'COMPLETED') {
  const order: OrderAfterSalesContext = {
    orderId,
    listingId,
    buyerId,
    sellerId,
    status,
    confirmDeadline: new Date(completedAt + 60_000).toISOString(),
    reviewDeadline: status === 'COMPLETED' ? new Date(deadline).toISOString() : null,
  }
  const row: ReviewViewRow = {
    id: reviewId,
    order_id: orderId,
    reviewer_id: buyerId,
    reviewee_id: sellerId,
    reviewer_nickname: '買家暱稱',
    rating: 5,
    comment: input.comment,
    created_at: receivedAt.toISOString(),
  }
  const repo = {
    submitReviewAtomic: vi.fn<ReviewRepository['submitReviewAtomic']>()
      .mockResolvedValue({ review: row, averageRating: 5 }),
    findReviewsByOrderId: vi.fn<ReviewRepository['findReviewsByOrderId']>().mockResolvedValue([row]),
    findReviewsByReviewee: vi.fn<ReviewRepository['findReviewsByReviewee']>(),
  } satisfies ReviewRepository
  const getOrderContextForAfterSales = vi.fn<(id: string) => Promise<OrderAfterSalesContext | null>>()
    .mockResolvedValue(order)
  const clock = new SystemDeadlineClock()
  vi.spyOn(clock, 'nowUtc').mockReturnValue(new Date(deadline + 1000))
  const service = new ReviewService({ repo, orderService: { getOrderContextForAfterSales }, clock })
  return { service, repo, row, getOrderContextForAfterSales }
}

describe('[FR-019][BR-009][UT-AFS-10] review eligibility', () => {
  const ineligible = ['PENDING_SHIPMENT', 'SHIPPING', 'PENDING_CONFIRMATION', 'DISPUTED', 'CANCELLED'] as const

  it.each(ineligible)('[FR-019][BR-009][UT-AFS-10] rejects an order in %s without writing', async (status) => {
    const { service, repo } = setup(status)

    await expect(service.submitReview(member(buyerId), input, receivedAt))
      .rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION', httpStatus: 409 })
    expect(repo.submitReviewAtomic).not.toHaveBeenCalled()
  })

  it('[FR-019][BR-009][NFR-005][UT-AFS-10] rejects a nonparticipant on a completed order', async () => {
    const { service, repo } = setup()

    await expect(service.submitReview(member(strangerId), input, receivedAt))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
    expect(repo.submitReviewAtomic).not.toHaveBeenCalled()
  })
})

describe('[FR-019][BR-009][UT-AFS-11] review deadline', () => {
  it.each([
    { party: 'buyer', reviewerId: buyerId, revieweeId: sellerId },
    { party: 'seller', reviewerId: sellerId, revieweeId: buyerId },
  ])('[FR-019][BR-009][UT-AFS-11] accepts the $party at D minus 1 ms', async ({ reviewerId, revieweeId }) => {
    const { service, repo, row, getOrderContextForAfterSales } = setup()
    repo.submitReviewAtomic.mockResolvedValueOnce({
      review: { ...row, reviewer_id: reviewerId, reviewee_id: revieweeId },
      averageRating: 4.8,
    })

    await expect(service.submitReview(member(reviewerId), input, receivedAt)).resolves.toEqual({
      id: reviewId,
      orderId,
      reviewerId,
      revieweeId,
      reviewerNickname: row.reviewer_nickname,
      rating: 5,
      comment: input.comment,
      createdAt: row.created_at,
    })
    expect(getOrderContextForAfterSales).toHaveBeenCalledExactlyOnceWith(orderId)
    expect(repo.submitReviewAtomic).toHaveBeenCalledExactlyOnceWith({ ...input, reviewerId, receivedAt })
  })

  it.each([0, 1])('[FR-019][BR-009][UT-AFS-11] rejects at D plus %i ms', async (offset) => {
    const { service, repo } = setup()

    await expect(service.submitReview(member(buyerId), input, new Date(deadline + offset)))
      .rejects.toMatchObject({ code: 'DEADLINE_EXPIRED', httpStatus: 422 })
    expect(repo.submitReviewAtomic).not.toHaveBeenCalled()
  })
})

describe('[FR-019][BR-009][UT-AFS-12] one review per party', () => {
  it('[FR-019][BR-009][UT-AFS-12] preserves the first rating when the RPC rejects a repeat', async () => {
    const { service, repo, row } = setup()
    repo.submitReviewAtomic.mockResolvedValueOnce({ review: row, averageRating: 5 })
      .mockRejectedValueOnce(new AppError('CONFLICT'))

    const first = await service.submitReview(member(buyerId), input, receivedAt)
    await expect(service.submitReview(member(buyerId), { ...input, rating: 1 }, receivedAt))
      .rejects.toMatchObject({ code: 'CONFLICT', httpStatus: 409 })
    await expect(service.listReviewsForOrder(member(buyerId), event, orderId)).resolves.toEqual([first])
    expect(first).toMatchObject({ id: reviewId, rating: 5 })
    expect(repo.submitReviewAtomic.mock.calls).toEqual([
      [{ ...input, reviewerId: buyerId, receivedAt }],
      [{ ...input, rating: 1, reviewerId: buyerId, receivedAt }],
    ])
    expect(repo.findReviewsByOrderId).toHaveBeenCalledExactlyOnceWith(event, orderId)
  })

  it('[FR-019][BR-009][NFR-005][UT-AFS-12] bars nonparticipants from the order review projection', async () => {
    const { service, repo } = setup()

    await expect(service.listReviewsForOrder(member(strangerId), event, orderId))
      .rejects.toMatchObject({ code: 'FORBIDDEN', httpStatus: 403 })
    expect(repo.findReviewsByOrderId).not.toHaveBeenCalled()
  })
})

describe('[FR-019][UT-AFS-14] public average rating', () => {
  it('[FR-019][UT-AFS-14] returns the same saved average for a five-star page and an empty page', async () => {
    const { service, repo, row } = setup()
    repo.findReviewsByReviewee
      .mockResolvedValueOnce({ items: [row], averageRating: 4.8, total: 4 })
      .mockResolvedValueOnce({ items: [], averageRating: 4.8, total: 4 })

    await expect(service.listReviewsForUser(event, sellerId, 1, 1)).resolves.toEqual({
      items: [{
        id: reviewId,
        reviewerNickname: row.reviewer_nickname,
        rating: 5,
        comment: input.comment,
        createdAt: row.created_at,
      }],
      averageRating: 4.8,
      total: 4,
    })
    await expect(service.listReviewsForUser(event, sellerId, 5, 1)).resolves.toEqual({
      items: [],
      averageRating: 4.8,
      total: 4,
    })
    expect(repo.findReviewsByReviewee.mock.calls).toEqual([
      [event, sellerId, { page: 1, pageSize: 1 }],
      [event, sellerId, { page: 5, pageSize: 1 }],
    ])
  })

  it('[FR-019][UT-AFS-14] keeps a null average when the profile has no reviews', async () => {
    const { service, repo } = setup()
    repo.findReviewsByReviewee.mockResolvedValue({ items: [], averageRating: null, total: 0 })

    await expect(service.listReviewsForUser(event, strangerId, 1, 20))
      .resolves.toEqual({ items: [], averageRating: null, total: 0 })
  })
})

describe('[FR-019][FR-024][UT-AFS-15] deleted review authors', () => {
  it('[FR-019][FR-024][UT-AFS-15] projects the current deleted-account name and retains review content', async () => {
    const { service, repo, row } = setup()
    repo.findReviewsByReviewee.mockResolvedValue({
      items: [{ ...row, id: secondReviewId, reviewer_nickname: '已刪除使用者', rating: 4 }],
      averageRating: 4,
      total: 1,
    })

    await expect(service.listReviewsForUser(event, sellerId, 1, 20)).resolves.toEqual({
      items: [{
        id: secondReviewId,
        reviewerNickname: '已刪除使用者',
        rating: 4,
        comment: '書況相符',
        createdAt: row.created_at,
      }],
      averageRating: 4,
      total: 1,
    })
  })
})
